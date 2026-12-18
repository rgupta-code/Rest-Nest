#!/usr/bin/env python3
"""Give every EFT voice clip the same loudness and a soft, warm tone.

Video frames are stream-copied and the audio keeps its sample clock, so the
lip sync baked in by build_talking_avatar.py is untouched. Run it once per
render: every pass stacks the tone EQ again.

    python scripts/avatars/master_voice.py maya
    python scripts/avatars/master_voice.py maya --steps eyebrow,side-eye
"""
from __future__ import annotations

import argparse
import json
import re
import subprocess
from pathlib import Path

try:
    import imageio_ffmpeg

    FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()
except Exception:
    FFMPEG = "ffmpeg"

ROOT = Path(__file__).resolve().parents[2]

TARGET_LUFS = -20.0
TRUE_PEAK = -3.0
LOUDNESS_RANGE = 7.0
# Spectral centroid the brighter clips are pulled down towards.
TARGET_BRIGHTNESS_HZ = 2100.0


def tone_filters(brightness_hz: float) -> str:
    # Brighter takes get a deeper high-shelf cut so every point sounds alike.
    extra = max(0.0, min(4.0, (brightness_hz - TARGET_BRIGHTNESS_HZ) / 250.0))
    return ",".join([
        "highpass=f=75",
        "equalizer=f=220:t=q:w=1.0:g=1.5",
        "equalizer=f=3800:t=q:w=1.4:g=-2.5",
        f"highshelf=f=5000:g={-2.0 - extra:.2f}",
        "deesser=i=0.35",
    ])


def brightness(path: Path) -> float:
    out = subprocess.run(
        [FFMPEG, "-hide_banner", "-nostats", "-i", str(path), "-vn",
         "-af", "aspectralstats=measure=centroid,ametadata=print:file=-", "-f", "null", "-"],
        capture_output=True, text=True, check=True,
    ).stdout
    values = [float(v) for v in re.findall(r"centroid=([\d.]+)", out) if float(v) > 0]
    if not values:
        return TARGET_BRIGHTNESS_HZ
    values.sort()
    return values[len(values) // 2]


def measure(path: Path, tone: str) -> dict:
    err = subprocess.run(
        [FFMPEG, "-hide_banner", "-nostats", "-i", str(path), "-vn",
         "-af", f"{tone},loudnorm=I={TARGET_LUFS}:TP={TRUE_PEAK}:LRA={LOUDNESS_RANGE}:print_format=json",
         "-f", "null", "-"],
        capture_output=True, text=True, check=True,
    ).stderr
    return json.loads(err[err.rindex("{"):err.rindex("}") + 1])


def master(path: Path) -> None:
    tone = tone_filters(brightness(path))
    m = measure(path, tone)
    chain = (
        f"{tone},loudnorm=I={TARGET_LUFS}:TP={TRUE_PEAK}:LRA={LOUDNESS_RANGE}"
        f":measured_I={m['input_i']}:measured_TP={m['input_tp']}:measured_LRA={m['input_lra']}"
        f":measured_thresh={m['input_thresh']}:offset={m['target_offset']}:linear=true"
    )
    staging = path.with_name(path.stem + ".mastering" + path.suffix)
    if path.suffix == ".mp4":
        sample_rate = subprocess.run(
            ["ffprobe", "-v", "error", "-select_streams", "a:0", "-show_entries", "stream=sample_rate",
             "-of", "csv=p=0", str(path)], capture_output=True, text=True, check=True,
        ).stdout.strip()
        codec = ["-map", "0:v:0", "-map", "0:a:0", "-c:v", "copy",
                 "-c:a", "aac", "-b:a", "96k", "-ar", sample_rate, "-movflags", "+faststart"]
    else:
        codec = ["-c:a", "libmp3lame", "-q:a", "3", "-ar", "24000"]
    try:
        subprocess.run(
            [FFMPEG, "-y", "-loglevel", "error", "-i", str(path), "-af", chain, *codec, str(staging)],
            check=True,
        )
        staging.replace(path)
    finally:
        staging.unlink(missing_ok=True)
    print(f"Mastered {path.relative_to(ROOT)} (was {float(m['input_i']):.1f} LUFS)")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("avatar", nargs="?", default="maya")
    ap.add_argument("--steps", default="", help="Comma-separated subset of steps")
    ap.add_argument("--skip-cues", action="store_true", help="Leave public/audio/eft untouched")
    ap.add_argument("--skip-videos", action="store_true", help="Leave the avatar videos untouched")
    args = ap.parse_args()

    steps = {s for s in args.steps.split(",") if s}
    clips = []
    if not args.skip_videos:
        clips += sorted((ROOT / "public" / "avatars" / args.avatar / "videos").glob("*.mp4"))
    if not args.skip_cues:
        clips += sorted((ROOT / "public" / "audio" / "eft").glob("*.mp3"))
    if steps:
        clips = [c for c in clips if c.stem in steps]
    for clip in clips:
        master(clip)


if __name__ == "__main__":
    main()
