# EFT instructor media

The web app plays pre-rendered MP4s. It needs no inference service or API key for Maya. The voice, facial expression and hand motion are baked together. Changing the recorded script requires a new render.

## Build a performance

Use a Python environment with the dependencies in requirements.txt, a working Ditto talking-head checkout with its Python dependencies, and the v0.4 HuBERT PyTorch checkpoints. On Apple silicon this build used the MPS-compatible checkout and configuration. The renderer prefers v0.4_hubert_cfg_mps.pkl when present. Use only trusted checkpoints and configurations.

From the app root, set DITTO_DIR to that checkout and CACHE to an empty directory outside public, unique to this avatar and voice.

```sh
python scripts/avatars/build_talking_avatar.py maya --ditto-dir "$DITTO_DIR" --cache "$CACHE"
```

To iterate on poses with unchanged audio, portrait and expression settings, keep the same cache and run the following command. The compositing pass only needs requirements.txt.

```sh
python scripts/avatars/build_talking_avatar.py maya --cache "$CACHE" --reuse --steps karate-chop,under-nose
```

After every render, master the voice once so all points share the same loudness and soft, warm tone. Only the audio is re-encoded, so lip sync is unchanged.

```sh
python scripts/avatars/master_voice.py maya
```

After re-rendering only some points, pass the same list (for example `--steps eyebrow,side-eye`) so clips that were already mastered are left alone.

All eight cues in public/audio/eft must come from one voice (scripts/generate-eft-audio.mjs uses Gemini "Kore") or the instructor will sound like a different person between points. Regenerating a cue requires re-rendering that point.

The older build_avatar_videos.py builds silent motion studies. Running its renderer on the same avatar may overwrite the talking media.

## Add another instructor

1. Copy the maya directory. Set the id, name, step list and render dimensions in avatar.json. Supply a clean portrait in frames/base.png and a matching frames/<step>/contact.jpg per point. Keep the camera, body position and illumination consistent between poses. The recorded cues live in public/audio/eft.
2. Trace poses.json in rendered pixel coordinates from the upper left. Define the moving arm outline and a separate torso polygon for the fixed shoulder. The tipRadius preserves a hand-traced boundary where fingers overlap skin. Set elbow, wrist and tip in pixels. The three swing angles in degrees control the forearm, wrist and finger bases. Negative values turn counterclockwise in the rendered frame. Use retract for additional wrist travel and contactOffset for a fixed alignment correction. The hand and fingers rotate at unit scale. For two-hand poses, trace the support and configure palm.edge, visibleStrip, clearFrom and fade to reconstruct the occluded strip from adjacent palm texture. The old motion fields in avatar.json apply only to the silent renderer.
3. Render and inspect lift, approach, contact and release. Check the mouth and eyes during speech. Each clip has 360 frames at 25 fps with contacts at frames 10, 30, …, 350.
4. Supply public/avatars/<id>/thumbnail.jpg and register the avatar in avatars.ts. Enter focus coordinates as percentages and speech end times including the quarter-second lead-in. Change revision when replacing published clips.

## Filmed footage

The five-point demo uses [A Woman Having an EFT Session by Leeloo The First](https://www.pexels.com/video/a-woman-having-an-eft-session-8426294/) under the [Pexels license](https://www.pexels.com/license/). It uses the first 434 frames at native speed, cropped to 720 × 900 at (194, 72), with no audio. The chapter markers in EFTFilmedDemo.tsx track the performer. This clip runs separately from the counted session.

A fully recorded instructor can use the same player without the Python renderer. Supply one portrait H.264 MP4 per point in public/avatars/<id>/videos, matching posters, and a thumbnail. For the current round timing each take should have 18 contacts at 0.4 + 0.8n seconds, a 14.4 second duration, and its own synchronized voice track. Register it with definePhotorealAvatar in avatars.ts. Avoid re-timing a short loop to imitate a complete performance.

## Browser check

Install Playwright in a development environment with Chrome available. With a local Vite preview running, execute the following from the app root. The check uses real-time playback for all eight Maya clips, writes screenshots, and exercises playback, switching instructors and mobile layout.

```sh
node scripts/check-eft.cjs 'http://127.0.0.1:4173/#/eft' work/eft-check
```
