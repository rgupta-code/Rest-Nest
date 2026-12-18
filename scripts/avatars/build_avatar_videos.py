#!/usr/bin/env python3
"""
Build seamless, photoreal EFT tapping loops for an avatar.

Each avatar lives in  scripts/avatars/<avatar-id>/  and contains:
  avatar.json                       -> metadata + generation prompts (see maya/avatar.json)
  frames/<step-id>/contact.png      -> photo with fingertips touching the tapping point
  frames/<step-id>/lifted.png       -> same photo with fingertips lifted (mid-tap)
  frames/<step-id>/blink.png        -> (optional) same as contact.png with eyes closed

For every step this script:
  1. Aligns `lifted` (and `blink`) onto `contact` (feature matching + similarity
     transform) so the camera never jitters between generated stills.
  2. Finds the region that actually changes (hand/arm) and keeps everything else
     locked to the contact photo, so the face/background stay perfectly stable.
  3. Synthesises the in-between motion with bidirectional optical-flow warping
     (DIS optical flow) – the hand travels instead of cross-fading.
  4. Adds subtle breathing and an optional blink, then encodes a 2.40 s, 30 fps
     seamless H.264 loop with 3 taps whose contact peaks land at 0.40 s, 1.20 s
     and 2.00 s (the timing EFTInstructorStage expects).

Outputs go to  public/avatars/<avatar-id>/  (videos/<step>.mp4, posters/<step>.jpg,
thumbnail.jpg).

Requirements:  pip install -r scripts/avatars/requirements.txt
Usage:         python scripts/avatars/build_avatar_videos.py maya [--steps chin,eyebrow]
"""
from __future__ import annotations

import argparse
import json
import math
import subprocess
import sys
from pathlib import Path

import cv2
import numpy as np

try:
    import imageio_ffmpeg

    FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()
except Exception:  # pragma: no cover - fall back to system ffmpeg
    FFMPEG = "ffmpeg"

ROOT = Path(__file__).resolve().parents[2]
FPS = 30
TOTAL_FRAMES = 72  # 2.40 s
TAPS_PER_LOOP = 3


# ----------------------------------------------------------------------------
# Image helpers
# ----------------------------------------------------------------------------

def load(path: Path, size: tuple[int, int] | None = None) -> np.ndarray:
    if not path.exists():
        for ext in (".png", ".jpg", ".jpeg", ".webp"):
            alt = path.with_suffix(ext)
            if alt.exists():
                path = alt
                break
    img = cv2.imread(str(path), cv2.IMREAD_COLOR)
    if img is None:
        raise FileNotFoundError(path)
    if size and (img.shape[1], img.shape[0]) != size:
        img = cv2.resize(img, size, interpolation=cv2.INTER_AREA)
    return img


def align_to(reference: np.ndarray, moving: np.ndarray) -> np.ndarray:
    """Similarity-align `moving` onto `reference` using SIFT/ORB + RANSAC."""
    g1 = cv2.cvtColor(reference, cv2.COLOR_BGR2GRAY)
    g2 = cv2.cvtColor(moving, cv2.COLOR_BGR2GRAY)
    try:
        det = cv2.SIFT_create(6000)
        norm = cv2.NORM_L2
    except AttributeError:  # pragma: no cover
        det = cv2.ORB_create(6000)
        norm = cv2.NORM_HAMMING
    k1, d1 = det.detectAndCompute(g1, None)
    k2, d2 = det.detectAndCompute(g2, None)
    if d1 is None or d2 is None or len(k1) < 12 or len(k2) < 12:
        return moving
    matcher = cv2.BFMatcher(norm)
    raw = matcher.knnMatch(d2, d1, k=2)
    good = [m for m, n in (p for p in raw if len(p) == 2) if m.distance < 0.72 * n.distance]
    if len(good) < 12:
        return moving
    src = np.float32([k2[m.queryIdx].pt for m in good])
    dst = np.float32([k1[m.trainIdx].pt for m in good])
    M, inliers = cv2.estimateAffinePartial2D(src, dst, method=cv2.RANSAC, ransacReprojThreshold=2.0)
    if M is None:
        return moving
    h, w = reference.shape[:2]
    return cv2.warpAffine(moving, M, (w, h), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT)


def match_color(reference: np.ndarray, moving: np.ndarray, keep_mask: np.ndarray) -> np.ndarray:
    """Match global colour stats of `moving` to `reference` over the static area."""
    ref_lab = cv2.cvtColor(reference, cv2.COLOR_BGR2LAB).astype(np.float32)
    mov_lab = cv2.cvtColor(moving, cv2.COLOR_BGR2LAB).astype(np.float32)
    sel = keep_mask > 0.5
    if sel.sum() < 1000:
        return moving
    for c in range(3):
        rm, rs = ref_lab[..., c][sel].mean(), ref_lab[..., c][sel].std() + 1e-3
        mm, ms = mov_lab[..., c][sel].mean(), mov_lab[..., c][sel].std() + 1e-3
        mov_lab[..., c] = (mov_lab[..., c] - mm) * (rs / ms) + rm
    return cv2.cvtColor(np.clip(mov_lab, 0, 255).astype(np.uint8), cv2.COLOR_LAB2BGR)


def change_mask(a: np.ndarray, b: np.ndarray, grow: int = 25, feather: int = 31) -> np.ndarray:
    """Soft mask (0..1) of the region that differs between a and b."""
    la = cv2.GaussianBlur(cv2.cvtColor(a, cv2.COLOR_BGR2LAB), (0, 0), 2.0).astype(np.int16)
    lb = cv2.GaussianBlur(cv2.cvtColor(b, cv2.COLOR_BGR2LAB), (0, 0), 2.0).astype(np.int16)
    diff = np.abs(la - lb).sum(axis=2).astype(np.float32)
    m = (diff > 22).astype(np.uint8)
    m = cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
    # keep only meaningful blobs
    n, labels, stats, _ = cv2.connectedComponentsWithStats(m, 8)
    keep = np.zeros_like(m)
    area_min = max(150, int(0.0004 * m.size))
    for i in range(1, n):
        if stats[i, cv2.CC_STAT_AREA] >= area_min:
            keep[labels == i] = 1
    keep = cv2.dilate(keep, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (grow * 2 + 1, grow * 2 + 1)))
    keep = cv2.morphologyEx(keep, cv2.MORPH_CLOSE, np.ones((31, 31), np.uint8))
    soft = cv2.GaussianBlur(keep.astype(np.float32), (0, 0), feather / 3)
    return np.clip(soft * 1.15, 0, 1)


# ----------------------------------------------------------------------------
# Optical-flow interpolation
# ----------------------------------------------------------------------------

def dense_flow(a: np.ndarray, b: np.ndarray) -> np.ndarray:
    ga = cv2.cvtColor(a, cv2.COLOR_BGR2GRAY)
    gb = cv2.cvtColor(b, cv2.COLOR_BGR2GRAY)
    dis = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM)
    dis.setFinestScale(0)
    dis.setPatchSize(12)
    dis.setPatchStride(4)
    dis.setGradientDescentIterations(25)
    dis.setVariationalRefinementIterations(10)
    return dis.calc(ga, gb, None)


def warp(img: np.ndarray, flow: np.ndarray, t: float) -> np.ndarray:
    """Backward-warp img by t * flow (flow defined on the *target* grid approx)."""
    h, w = img.shape[:2]
    gx, gy = np.meshgrid(np.arange(w, dtype=np.float32), np.arange(h, dtype=np.float32))
    mx = gx + flow[..., 0] * t
    my = gy + flow[..., 1] * t
    return cv2.remap(img, mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)


class Interpolator:
    """Produces frame(alpha) where alpha=0 -> lifted, alpha=1 -> contact."""

    def __init__(self, lifted: np.ndarray, contact: np.ndarray, mask: np.ndarray):
        self.lifted = lifted
        self.contact = contact
        self.mask = mask[..., None]
        # flows: f_lc maps lifted->contact pixel offsets (computed on lifted grid)
        self.f_cl = dense_flow(contact, lifted)  # for pixel p in contact, where it is in lifted
        self.f_lc = dense_flow(lifted, contact)  # for pixel p in lifted, where it is in contact
        self.cache: dict[int, np.ndarray] = {}

    def frame(self, alpha: float) -> np.ndarray:
        key = int(round(alpha * 400))
        if key in self.cache:
            return self.cache[key]
        a = key / 400.0
        if a <= 0.0005:
            moving = self.lifted
        elif a >= 0.9995:
            moving = self.contact
        else:
            # Intermediate at time a: sample lifted moved forward by a, contact moved back by (1-a)
            from_l = warp(self.lifted, self.f_cl, 1.0 - a)  # approx: positions drift toward contact
            from_c = warp(self.contact, self.f_lc, a)
            # smootherstep blending weight so ghosting is minimal
            w = a * a * (3 - 2 * a)
            moving = cv2.addWeighted(from_l, 1 - w, from_c, w, 0)
        out = (moving.astype(np.float32) * self.mask + self.contact.astype(np.float32) * (1 - self.mask))
        res = np.clip(out, 0, 255).astype(np.uint8)
        self.cache[key] = res
        return res


def find_frame(frames_dir: Path, name: str) -> Path | None:
    for ext in (".png", ".jpg", ".jpeg", ".webp"):
        p = frames_dir / f"{name}{ext}"
        if p.exists():
            return p
    return None


# ----------------------------------------------------------------------------
# Synthetic lift (when only a CONTACT still exists)
# ----------------------------------------------------------------------------

class SyntheticLift:
    """Animates the hand lifting off the tapping point from a single CONTACT still.

    The moving layer is the arm/hand: pixels that differ from the neutral base
    portrait *and* lie inside a capsule around the pivot->fingertip axis. The
    layer is bent with a displacement field that grows from 0 at the pivot
    (elbow/shoulder) to `lift` at the fingertips, approximating a rotation about
    the elbow. Skin revealed under the fingertips comes from the base portrait
    (a clean plate: same person, same framing, no hand).
    """

    def __init__(self, contact: np.ndarray, base: np.ndarray, motion: dict, scale: float):
        h, w = contact.shape[:2]
        self.contact = contact
        F = np.array(motion["fingertip"], np.float32) * scale
        P = np.array(motion["pivot"], np.float32) * scale
        self.L = np.array(motion["lift"], np.float32) * scale
        radius = float(motion.get("armRadius", 120)) * scale
        hand_radius = float(motion.get("handRadius", 150)) * scale

        gx, gy = np.meshgrid(np.arange(w, dtype=np.float32), np.arange(h, dtype=np.float32))
        axis = F - P
        axis_len2 = float(axis @ axis) or 1.0
        t = ((gx - P[0]) * axis[0] + (gy - P[1]) * axis[1]) / axis_len2
        tc = np.clip(t, 0, 1)
        # distance to the pivot->fingertip segment
        px = P[0] + tc * axis[0]
        py = P[1] + tc * axis[1]
        perp = np.hypot(gx - px, gy - py)
        dist_f = np.hypot(gx - F[0], gy - F[1])
        capsule = np.maximum(
            np.clip(1.0 - (perp - radius) / (radius * 0.6), 0, 1),
            np.clip(1.0 - (dist_f - hand_radius) / (hand_radius * 0.5), 0, 1),
        )
        capsule[t < -0.15] = 0

        # Pixels that changed vs. the neutral base = arm/hand (plus some noise)
        la = cv2.GaussianBlur(cv2.cvtColor(base, cv2.COLOR_BGR2LAB), (0, 0), 1.5).astype(np.int16)
        lb = cv2.GaussianBlur(cv2.cvtColor(contact, cv2.COLOR_BGR2LAB), (0, 0), 1.5).astype(np.int16)
        diff_hard = (np.abs(la - lb).sum(axis=2) > int(motion.get("diffThreshold", 20))).astype(np.uint8)
        ycc = cv2.cvtColor(contact, cv2.COLOR_BGR2YCrCb)
        skin = cv2.inRange(ycc, (35, 133, 70), (255, 185, 135)) > 0
        cand = (diff_hard > 0) & (capsule > 0.5)
        if motion.get("skinOnly", True):
            cand &= skin
        cand = cand.astype(np.uint8)
        k = max(3, int(round(7 * scale)) | 1)
        cand = cv2.morphologyEx(cand, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k * 2 + 1, k * 2 + 1)))
        cand = cv2.morphologyEx(cand, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5)))
        # fill holes (gaps between fingers, specular highlights)
        flood = cand.copy()
        ff = np.zeros((h + 2, w + 2), np.uint8)
        cv2.floodFill(flood, ff, (0, 0), 1)
        holes = (flood == 0).astype(np.uint8)
        n_h, lab_h, st_h, _ = cv2.connectedComponentsWithStats(holes, 8)
        for i in range(1, n_h):
            if st_h[i, cv2.CC_STAT_AREA] < 0.004 * h * w:
                cand[lab_h == i] = 1
        # keep components that reach the moving part of the arm
        n, labels, stats, _ = cv2.connectedComponentsWithStats(cand, 8)
        keep = np.zeros_like(cand)
        tt = np.clip(t, 0, 1)
        for i in range(1, n):
            comp = labels == i
            if stats[i, cv2.CC_STAT_AREA] > 0.0015 * h * w and tt[comp].max() > 0.55:
                keep[comp] = 1
        for poly in motion.get("static", []):
            cv2.fillPoly(keep, [np.int32(np.array(poly, np.float32) * scale)], 0)
        self.layer = cv2.GaussianBlur(keep.astype(np.float32), (0, 0), 1.1)

        # Influence falls off smoothly from fingertips (1) to pivot (0)
        influence = np.clip(t, 0, 1) ** float(motion.get("falloff", 1.4))
        self.influence = influence.astype(np.float32)
        self.gx, self.gy = gx, gy

        # Clean plate: neutral base portrait behind the moving hand, but only where
        # the hand actually travels far enough to reveal anything.
        kd = max(5, int(round(10 * scale)))
        near = cv2.dilate(keep, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (kd * 2 + 1, kd * 2 + 1))).astype(np.float32)
        ramp = np.clip((influence - 0.08) / 0.25, 0, 1)
        pm = cv2.GaussianBlur(near * ramp, (0, 0), 2.0)[..., None]
        plate = contact.astype(np.float32) * (1 - pm) + base.astype(np.float32) * pm
        for poly in motion.get("inpaint", []):
            region = np.zeros((h, w), np.uint8)
            cv2.fillPoly(region, [np.int32(np.array(poly, np.float32) * scale)], 1)
            hole = (region & keep).astype(np.uint8)
            src = contact.copy()
            filled = cv2.inpaint(src, hole * 255, max(3, int(9 * scale)), cv2.INPAINT_TELEA)
            rm = cv2.GaussianBlur(region.astype(np.float32), (0, 0), 2.0)[..., None]
            plate = plate * (1 - rm) + filled.astype(np.float32) * rm
        self.plate = plate
        self.contact_f = contact.astype(np.float32)
        self.cache: dict[int, np.ndarray] = {}

    def frame(self, alpha: float) -> np.ndarray:
        """alpha=1 -> contact (touching), alpha=0 -> fully lifted."""
        key = int(round(alpha * 400))
        if key in self.cache:
            return self.cache[key]
        lift = 1.0 - key / 400.0
        if lift <= 0.0005:
            res = self.contact
        else:
            dx = self.L[0] * lift * self.influence
            dy = self.L[1] * lift * self.influence
            mx = self.gx - dx
            my = self.gy - dy
            moved = cv2.remap(self.contact_f, mx, my, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT)
            mlayer = cv2.remap(self.layer, mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT)[..., None]
            out = moved * mlayer + self.plate * (1 - mlayer)
            res = np.clip(out, 0, 255).astype(np.uint8)
        self.cache[key] = res
        return res


# ----------------------------------------------------------------------------
# Timeline
# ----------------------------------------------------------------------------

def contact_curve(frame: int) -> float:
    u = frame / TOTAL_FRAMES
    phase = (u * TAPS_PER_LOOP) % 1.0
    raw = 0.5 - 0.5 * math.cos(phase * math.pi * 2)  # peaks at phase 0.5
    # Sharper "tap" feel: dwell near the top, quick contact.
    return raw ** 1.6


def breathe(img: np.ndarray, frame: int, amount: float) -> np.ndarray:
    if amount <= 0:
        return img
    u = frame / TOTAL_FRAMES
    s = 1.0 + amount * (0.5 - 0.5 * math.cos(u * math.pi * 2))
    h, w = img.shape[:2]
    M = cv2.getRotationMatrix2D((w / 2, h * 0.92), 0, s)
    return cv2.warpAffine(img, M, (w, h), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT)


def blink_weight(frame: int, start: int = 40, length: int = 6) -> float:
    if frame < start or frame >= start + length:
        return 0.0
    x = (frame - start) / (length - 1)
    return math.sin(x * math.pi)


# ----------------------------------------------------------------------------
# Encoding
# ----------------------------------------------------------------------------

def encode(frames: list[np.ndarray], out: Path, crf: int = 19) -> None:
    out.parent.mkdir(parents=True, exist_ok=True)
    h, w = frames[0].shape[:2]
    cmd = [
        FFMPEG, "-y", "-loglevel", "error",
        "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{w}x{h}", "-r", str(FPS), "-i", "-",
        "-an", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-profile:v", "high",
        "-preset", "slow", "-crf", str(crf), "-movflags", "+faststart", str(out),
    ]
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    assert proc.stdin
    for f in frames:
        proc.stdin.write(f.tobytes())
    proc.stdin.close()
    if proc.wait() != 0:
        raise RuntimeError(f"ffmpeg failed for {out}")


# ----------------------------------------------------------------------------
# Main
# ----------------------------------------------------------------------------

def build_step(avatar_dir: Path, out_dir: Path, step_id: str, cfg: dict, debug_dir: Path | None) -> None:
    width, height = cfg["render"]["width"], cfg["render"]["height"]
    frames_dir = avatar_dir / "frames" / step_id
    step_cfg = cfg["steps"].get(step_id, {})
    if isinstance(step_cfg, str):
        step_cfg = {"prompt": step_cfg}
    contact_path = find_frame(frames_dir, "contact")
    lifted_path = find_frame(frames_dir, "lifted")
    contact = load(contact_path, (width, height))

    motion = step_cfg.get("motion")
    use_synthetic = motion is not None and (lifted_path is None or step_cfg.get("preferSynthetic", True))
    if use_synthetic:
        base_path = find_frame(avatar_dir / "frames", "base")
        if base_path is None:
            raise FileNotFoundError("synthetic lift needs frames/base.png")
        base = align_to(contact, load(base_path, (width, height)))
        src_w = float(cfg["render"].get("sourceWidth", width))
        interp = SyntheticLift(contact, base, motion, scale=width / src_w)
        mask = interp.layer
    else:
        if lifted_path is None:
            raise FileNotFoundError(f"{step_id}: need lifted.png or a `motion` config")
        lifted = align_to(contact, load(lifted_path, (width, height)))
        mask = change_mask(contact, lifted)
        lifted = match_color(contact, lifted, 1 - mask)
        mask = change_mask(contact, lifted)
        interp = Interpolator(lifted, contact, mask)

    blink = None
    blink_mask = None
    blink_path = find_frame(frames_dir, "blink")
    if blink_path is not None:
        blink = align_to(contact, load(blink_path, (width, height)))
        blink = match_color(contact, blink, np.ones(contact.shape[:2], np.float32))
        blink_mask = change_mask(contact, blink, grow=10, feather=21)[..., None]
        # don't let the blink touch the hand region
        blink_mask = blink_mask * (1 - mask[..., None])

    breath_amt = float(cfg["render"].get("breathingScale", 0.004))

    frames = []
    for f in range(TOTAL_FRAMES):
        img = interp.frame(contact_curve(f))
        if blink is not None and blink_mask is not None:
            bw = blink_weight(f)
            if bw > 0:
                m = blink_mask * bw
                img = np.clip(blink.astype(np.float32) * m + img.astype(np.float32) * (1 - m), 0, 255).astype(np.uint8)
        frames.append(breathe(img, f, breath_amt))

    encode(frames, out_dir / "videos" / f"{step_id}.mp4", crf=int(cfg["render"].get("crf", 19)))
    (out_dir / "posters").mkdir(parents=True, exist_ok=True)
    cv2.imwrite(str(out_dir / "posters" / f"{step_id}.jpg"), frames[12], [cv2.IMWRITE_JPEG_QUALITY, 88])

    if debug_dir:
        debug_dir.mkdir(parents=True, exist_ok=True)
        cv2.imwrite(str(debug_dir / f"{step_id}_mask.png"), (mask * 255).astype(np.uint8))
        sel = (0, 3, 6, 9, 12)
        strip = np.hstack([cv2.resize(frames[i], (width // 2, height // 2)) for i in sel])
        cv2.imwrite(str(debug_dir / f"{step_id}_strip.jpg"), strip, [cv2.IMWRITE_JPEG_QUALITY, 85])
    print(f"  ✓ {step_id}: {len(frames)} frames -> videos/{step_id}.mp4")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("avatar")
    ap.add_argument("--steps", default="")
    ap.add_argument("--debug", default="")
    args = ap.parse_args()

    avatar_dir = ROOT / "scripts" / "avatars" / args.avatar
    cfg = json.loads((avatar_dir / "avatar.json").read_text())
    out_dir = ROOT / "public" / "avatars" / args.avatar
    steps = [s for s in args.steps.split(",") if s] or list(cfg["steps"].keys())
    debug_dir = Path(args.debug) if args.debug else None

    print(f"Building avatar '{args.avatar}' ({len(steps)} steps) with {FFMPEG}")
    for step_id in steps:
        if find_frame(avatar_dir / "frames" / step_id, "contact") is None:
            print(f"  - skipping {step_id}: frames missing")
            continue
        build_step(avatar_dir, out_dir, step_id, cfg, debug_dir)

    base = find_frame(avatar_dir / "frames", "base")
    if base is not None:
        w, h = cfg["render"]["width"], cfg["render"]["height"]
        img = load(base, (w, h))
        thumb = cv2.resize(img[: int(h * 0.62)], (240, int(240 * (h * 0.62) / w)), interpolation=cv2.INTER_AREA)
        cv2.imwrite(str(out_dir / "thumbnail.jpg"), thumb, [cv2.IMWRITE_JPEG_QUALITY, 88])
    print("Done.")


if __name__ == "__main__":
    sys.exit(main())
