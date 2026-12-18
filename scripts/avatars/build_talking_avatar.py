#!/usr/bin/env python3
"""Bake one speech-driven, articulated performance per EFT point."""
from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path

import cv2
from arm import Arm

try:
    import imageio_ffmpeg

    FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()
except Exception:
    FFMPEG = "ffmpeg"

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_avatar_videos import find_frame, load  # noqa: E402

FPS = 25
TAP_FRAMES = 20  # 0.80s per tap at 25fps -> contact peaks at 0.40s, 1.20s, 2.00s...
TAPS_TOTAL = 18  # 3 rounds x 6 taps
TOTAL_FRAMES = TAP_FRAMES * TAPS_TOTAL  # 360 frames = 14.40s

EMOTION_PRESETS = {
    "calm": 4,       # neutral-warm calm (default for EFT)
    "warm": 3,       # gentle happy smile
    "serene": 4,
    "encouraging": 3,
}


def pad_audio_to_duration(src_audio: Path, dst_wav: Path, duration_sec: float, lead_in: float = 0.25) -> None:
    """Create a 16kHz mono WAV padded with clean silence to exact duration_sec."""
    cmd = [
        FFMPEG, "-y", "-loglevel", "error",
        "-i", str(src_audio),
        "-af", f"adelay={int(lead_in * 1000)}|{int(lead_in * 1000)},apad=whole_dur={duration_sec:.3f}",
        "-t", f"{duration_sec:.3f}",
        "-ar", "16000", "-ac", "1",
        str(dst_wav),
    ]
    subprocess.run(cmd, check=True)


def encode_video_with_audio(arm: Arm, performance: Path, audio_wav: Path, out_mp4: Path, crf: int = 20) -> None:
    out_mp4.parent.mkdir(parents=True, exist_ok=True)
    h, w = arm.plate.shape[:2]
    cmd = [
        FFMPEG, "-y", "-loglevel", "error",
        "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{w}x{h}", "-r", str(FPS), "-i", "-",
        "-i", str(audio_wav),
        "-map", "0:v:0", "-map", "1:a:0",
        "-c:v", "libx264", "-pix_fmt", "yuv420p", "-profile:v", "high",
        "-preset", "medium", "-crf", str(crf),
        "-c:a", "aac", "-b:a", "128k",
        "-shortest", "-movflags", "+faststart",
        str(out_mp4),
    ]
    cap = cv2.VideoCapture(str(performance))
    try:
        with subprocess.Popen(cmd, stdin=subprocess.PIPE) as proc:
            for i in range(TOTAL_FRAMES):
                ok, image = cap.read()
                if not ok:
                    raise ValueError(f"{performance} ends early at frame {i}")
                clean = cv2.resize(image, (w,h), interpolation=cv2.INTER_AREA)
                frame = arm.frame(clean, i)
                if i == TAP_FRAMES//2:
                    poster = frame
                proc.stdin.write(frame.tobytes())
        if proc.returncode:
            raise RuntimeError(f"Encoding failed for {out_mp4}")
        return poster
    finally:
        cap.release()


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("avatar", help="Avatar id under scripts/avatars/<id>")
    ap.add_argument("--ditto-dir", help="Path to ditto-talkinghead checkout")
    ap.add_argument("--steps", default="", help="Comma-separated subset of steps")
    ap.add_argument("--emotion", default="calm", choices=list(EMOTION_PRESETS.keys()))
    ap.add_argument("--sampling-steps", type=int, default=20)
    ap.add_argument("--reuse", action="store_true", help="Use pre-rendered clean performances from --cache")
    ap.add_argument("--cache", type=Path, required=True)
    args = ap.parse_args()

    avatar_dir = ROOT / "scripts" / "avatars" / args.avatar
    cfg = json.loads((avatar_dir / "avatar.json").read_text())
    out_dir = ROOT / "public" / "avatars" / args.avatar
    audio_dir = ROOT / "public" / "audio" / "eft"

    w, h = int(cfg["render"]["width"]), int(cfg["render"]["height"])
    poses = json.loads((avatar_dir / "poses.json").read_text())
    crf = int(cfg["render"].get("crf", 19))
    base_path = find_frame(avatar_dir / "frames", "base")
    if not args.reuse:
        if not args.ditto_dir:
            ap.error("--ditto-dir is needed to generate clean performances")
        ditto_dir = Path(args.ditto_dir).resolve()
        sys.path.insert(0, str(ditto_dir))
        from inference import run as ditto_run, seed_everything
        from stream_pipeline_offline import StreamSDK

        checkpoints = ditto_dir / "checkpoints"
        config = checkpoints / "ditto_cfg" / "v0.4_hubert_cfg_mps.pkl"
        if not config.exists():
            config = config.with_name("v0.4_hubert_cfg_pytorch.pkl")
        SDK = StreamSDK(str(config), str(checkpoints / "ditto_pytorch"))

    step_ids = [s for s in args.steps.split(",") if s] or list(cfg["steps"].keys())
    emo_code = EMOTION_PRESETS[args.emotion]
    duration_sec = TOTAL_FRAMES / float(FPS)  # 14.40s
    (out_dir / "posters").mkdir(parents=True, exist_ok=True)

    with tempfile.TemporaryDirectory() as tmpdir:
        tmp = Path(tmpdir)
        if not args.reuse and Path(FFMPEG).is_file():
            (tmp / "ffmpeg").symlink_to(FFMPEG)
            os.environ["PATH"] = f"{tmp}:{os.environ['PATH']}"
        for step_id in step_ids:
            audio_mp3 = audio_dir / f"{step_id}.mp3"
            if not audio_mp3.exists():
                raise FileNotFoundError(f"Missing audio file: {audio_mp3}")

            padded_wav = tmp / f"{step_id}_padded.wav"
            pad_audio_to_duration(audio_mp3, padded_wav, duration_sec, lead_in=0.25)

            args.cache.mkdir(parents=True, exist_ok=True)
            ditto_mp4 = args.cache / f"{step_id}.mp4"
            if not args.reuse:
                seed_everything(42 + list(cfg["steps"]).index(step_id) * 7)
                ditto_run(
                    SDK,
                    audio_path=str(padded_wav),
                    source_path=str(base_path),
                    output_path=str(ditto_mp4),
                    more_kwargs={
                        "run_kwargs": {"fade_in": 6, "fade_out": 24},
                        "setup_kwargs": {
                            "emo": emo_code,
                            "use_d_keys": {"exp": 0.88, "pitch": 0.32, "yaw": 0.33, "roll": 0.32, "t": 0.18},
                            "overall_ctrl_info": {},
                            "fade_type": "s",
                            "fade_out_keys": ("exp", "pitch", "yaw", "roll", "t"),
                            "drive_eye": True,
                            "sampling_timesteps": args.sampling_steps,
                        }
                    },
                )
            photo = load(find_frame(avatar_dir / "frames" / step_id, "contact"), (w,h))
            arm = Arm(photo, poses[step_id])
            destination = out_dir / "videos" / f"{step_id}.mp4"
            destination.parent.mkdir(parents=True, exist_ok=True)
            staging = destination.with_suffix(".partial.mp4")
            try:
                poster = encode_video_with_audio(arm, ditto_mp4, padded_wav, staging, crf)
                staging.replace(destination)
            finally:
                staging.unlink(missing_ok=True)
            if not cv2.imwrite(str(out_dir / "posters" / f"{step_id}.jpg"), poster):
                raise IOError(f"Failed to save poster for {step_id}")
            print(f"Rendered {step_id}")


if __name__ == "__main__":
    main()
