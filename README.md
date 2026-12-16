# Golf Trainer

Phone-friendly AI golf swing pose tracking, biomechanics telemetry, pro benchmarking, multi-swing practice scoring, and 1080×1350 coach MP4 export.

## Features
- **Pose & Club Path Tracking**: MediaPipe PoseLandmarker tracks shoulders, elbows, wrists, hips, knees, ankles, plus estimated clubhead arc and golf ball detection.
- **Height-Calibrated Biomechanics**: Spine forward bend, lead/trail knee flex, head rise (% & inches), pelvis toward ball (early extension), hands above hips, and backswing:downswing tempo.
- **Pro & Amateur Benchmarks**: Compares your swing against curated TPI / GEARS 3D / Tour Tempo ranges with green/yellow/red ratings, closest pro style match, 2 strong points, and 1 top fix.
- **Multi-Swing Practice Sessions**: Automatically detects every swing in longer videos, tracks Good/Okay/Poor running score, best streak, best vs worst swing, and first-vs-last fatigue drift.
- **1080×1350 Coach MP4 Export**: Broadcast-ready 4:5 portrait MP4 with neon skeleton overlay, glowing club path curve, live dark telemetry HUD, 1-second result flashes, and session summary card.

## Run Locally
```bash
.venv/bin/uvicorn backend.app:app --host 0.0.0.0 --port 8842
```
