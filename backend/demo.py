"""Generate a realistic 3-swing driving-range demo session for instant preview & testing."""

from __future__ import annotations

import math
import subprocess
from pathlib import Path
from typing import Any

import cv2
import numpy as np


def _lerp(a: float, b: float, t: float) -> float:
    return a + (b - a) * t


def _ease_in_out(t: float) -> float:
    t = max(0.0, min(1.0, t))
    return t * t * (3.0 - 2.0 * t)


def generate_demo_session(out_video: Path, num_swings: int = 3) -> dict[str, Any]:
    """Create a 3-swing driving-range MP4 and matching tracking structure."""
    out_video.parent.mkdir(parents=True, exist_ok=True)
    w, h = 720, 1280
    fps = 30.0
    frames_per_swing = 90  # 3.0s per swing
    total_frames = frames_per_swing * num_swings

    # Pre-render static driving-range background
    bg = np.zeros((h, w, 3), dtype=np.uint8)
    # Sunset sky gradient
    for y in range(int(h * 0.45)):
        r = y / (h * 0.45)
        bg[y, :] = (
            int(_lerp(185, 165, r)),
            int(_lerp(150, 185, r)),
            int(_lerp(125, 220, r)),
        )
    # Range turf
    for y in range(int(h * 0.45), int(h * 0.80)):
        r = (y - h * 0.45) / (h * 0.35)
        bg[y, :] = (
            int(_lerp(52, 38, r)),
            int(_lerp(105, 86, r)),
            int(_lerp(68, 52, r)),
        )
    # Driving range net poles
    for px in range(60, w, 95):
        cv2.line(bg, (px, int(h * 0.25)), (px, int(h * 0.46)), (70, 75, 72), 2)
    # Hitting mat
    cv2.rectangle(bg, (0, int(h * 0.80)), (w, h), (34, 62, 36), -1)
    cv2.line(bg, (0, int(h * 0.80)), (w, int(h * 0.80)), (60, 95, 62), 3)
    # 50-yard marker
    cv2.rectangle(bg, (470, int(h * 0.46)), (512, int(h * 0.49)), (180, 110, 45), -1)
    cv2.putText(bg, "50", (478, int(h * 0.483)), cv2.FONT_HERSHEY_SIMPLEX, 0.55, (250, 250, 250), 2, cv2.LINE_AA)

    ball_norm = [0.64, 0.835]
    ball_px = (int(ball_norm[0] * w), int(ball_norm[1] * h))

    ffmpeg_cmd = [
        "ffmpeg",
        "-y",
        "-f",
        "rawvideo",
        "-vcodec",
        "rawvideo",
        "-pix_fmt",
        "bgr24",
        "-s",
        f"{w}x{h}",
        "-r",
        f"{fps:.3f}",
        "-i",
        "-",
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "23",
        "-pix_fmt",
        "yuv420p",
        "-movflags",
        "+faststart",
        str(out_video),
    ]
    proc = subprocess.Popen(ffmpeg_cmd, stdin=subprocess.PIPE, stderr=subprocess.PIPE)
    assert proc.stdin is not None

    # Swing quality profiles: Swing 1 = Good, Swing 2 = Okay (early extension + head bob), Swing 3 = Good
    profiles = [
        {"pelvis_ext": 0.012, "head_bob": -0.014, "spine_shift": 0.012, "top_f": 46, "imp_f": 56},
        {"pelvis_ext": 0.048, "head_bob": -0.045, "spine_shift": 0.055, "top_f": 42, "imp_f": 55},
        {"pelvis_ext": 0.016, "head_bob": -0.018, "spine_shift": 0.018, "top_f": 47, "imp_f": 57},
    ]

    frames_data: list[dict[str, Any]] = []

    for s_idx in range(num_swings):
        prof = profiles[s_idx % len(profiles)]
        addr_f = 16
        top_f = prof["top_f"]
        imp_f = prof["imp_f"]
        fin_f = 76

        for local_f in range(frames_per_swing):
            global_f = s_idx * frames_per_swing + local_f

            # Phase interpolation scalar u in [0, 1] per phase
            if local_f <= addr_f:
                phase_k = 0.0
                bs_u = 0.0
                ds_u = 0.0
                ft_u = 0.0
            elif local_f <= top_f:
                bs_u = _ease_in_out((local_f - addr_f) / max(top_f - addr_f, 1))
                ds_u = 0.0
                ft_u = 0.0
            elif local_f <= imp_f:
                bs_u = 1.0
                ds_u = _ease_in_out((local_f - top_f) / max(imp_f - top_f, 1))
                ft_u = 0.0
            elif local_f <= fin_f:
                bs_u = 1.0
                ds_u = 1.0
                ft_u = _ease_in_out((local_f - imp_f) / max(fin_f - imp_f, 1))
            else:
                bs_u = 1.0
                ds_u = 1.0
                ft_u = 1.0

            # Articulated DTL golfer normalized coords
            # Ankles planted
            la = [0.39, 0.84, 0.99]
            ra = [0.33, 0.85, 0.99]
            # Knees flex slightly
            lk_x = 0.43 + 0.012 * bs_u - 0.018 * ds_u
            rk_x = 0.36 - 0.010 * bs_u + 0.022 * ds_u
            lk = [lk_x, 0.695, 0.99]
            rk = [rk_x, 0.705, 0.99]

            # Hips (early extension shifts hips right toward ball during downswing)
            pelvis_dx = prof["pelvis_ext"] * ds_u - 0.008 * bs_u + 0.012 * ft_u
            lh = [0.35 + pelvis_dx, 0.56, 0.99]
            rh = [0.29 + pelvis_dx, 0.565, 0.99]

            # Shoulders & Spine
            spine_lift = prof["spine_shift"] * ds_u + 0.045 * ft_u
            sh_x_base = 0.46 - 0.03 * bs_u + 0.015 * ds_u - 0.05 * ft_u
            sh_y_base = 0.385 - spine_lift
            ls = [sh_x_base + 0.025, sh_y_base, 0.99]
            rs = [sh_x_base - 0.035, sh_y_base + 0.015, 0.99]

            # Head
            head_dy = prof["head_bob"] * math.sin(math.pi * max(bs_u, ds_u)) - 0.025 * ft_u
            nose = [sh_x_base + 0.06, sh_y_base - 0.065 + head_dy, 0.99]
            le = [nose[0] - 0.025, nose[1] - 0.005, 0.95]
            re = [nose[0] - 0.045, nose[1] - 0.005, 0.95]

            # Hands & Arms swing arc
            if local_f <= top_f:
                # Address -> Top of backswing
                hx = _lerp(0.51, 0.30, bs_u)
                hy = _lerp(0.57, 0.31, bs_u)
                ang = _lerp(1.15, -2.55, bs_u)
            elif local_f <= imp_f:
                # Top -> Impact
                hx = _lerp(0.30, 0.52, ds_u)
                hy = _lerp(0.31, 0.56, ds_u)
                ang = _lerp(-2.55, 1.18, ds_u)
            else:
                # Impact -> High Follow-through
                hx = _lerp(0.52, 0.36, ft_u)
                hy = _lerp(0.56, 0.28, ft_u)
                ang = _lerp(1.18, -2.30, ft_u)

            lw = [hx + 0.01, hy, 0.99]
            rw = [hx - 0.01, hy + 0.008, 0.99]
            lelb = [0.5 * (ls[0] + lw[0]) + 0.01, 0.5 * (ls[1] + lw[1]) + 0.02, 0.98]
            relb = [0.5 * (rs[0] + rw[0]) - 0.02, 0.5 * (rs[1] + rw[1]) + 0.03, 0.98]

            club_len = 0.22
            ch = [
                float(np.clip(hx + math.cos(ang) * club_len * (h / w) * 0.55, 0.05, 0.95)),
                float(np.clip(hy + math.sin(ang) * club_len, 0.05, 0.92)),
            ]

            lm = {
                "nose": [round(v, 4) for v in nose],
                "left_ear": [round(v, 4) for v in le],
                "right_ear": [round(v, 4) for v in re],
                "left_shoulder": [round(v, 4) for v in ls],
                "right_shoulder": [round(v, 4) for v in rs],
                "left_elbow": [round(v, 4) for v in lelb],
                "right_elbow": [round(v, 4) for v in relb],
                "left_wrist": [round(v, 4) for v in lw],
                "right_wrist": [round(v, 4) for v in rw],
                "left_hip": [round(v, 4) for v in lh],
                "right_hip": [round(v, 4) for v in rh],
                "left_knee": [round(v, 4) for v in lk],
                "right_knee": [round(v, 4) for v in rk],
                "left_ankle": [round(v, 4) for v in la],
                "right_ankle": [round(v, 4) for v in ra],
                "left_heel": [round(la[0] - 0.01, 4), round(la[1] + 0.01, 4), 0.95],
                "right_heel": [round(ra[0] - 0.01, 4), round(ra[1] + 0.01, 4), 0.95],
                "left_foot": [round(la[0] + 0.04, 4), round(la[1] + 0.015, 4), 0.95],
                "right_foot": [round(ra[0] + 0.04, 4), round(ra[1] + 0.015, 4), 0.95],
            }

            # Draw golfer silhouette onto video frame
            frame = bg.copy()
            # Draw golf ball (disappears right after impact!)
            if local_f <= imp_f + 1:
                cv2.circle(frame, ball_px, 6, (248, 248, 248), -1, cv2.LINE_AA)
            else:
                # Ball flying downrange
                flight_t = (local_f - imp_f) / 18.0
                fx = int(ball_px[0] + flight_t * 140)
                fy = int(ball_px[1] - flight_t * 360 + (flight_t ** 2) * 90)
                if 0 <= fx < w and 0 <= fy < h:
                    cv2.circle(frame, (fx, fy), 4, (250, 250, 250), -1, cv2.LINE_AA)

            def P(name: str) -> tuple[int, int]:
                return (int(lm[name][0] * w), int(lm[name][1] * h))

            # Draw athletic dark clothing body segments
            body_col = (28, 30, 34)
            shoe_col = (210, 212, 215)
            # Legs
            cv2.line(frame, P("right_hip"), P("right_knee"), body_col, 24, cv2.LINE_AA)
            cv2.line(frame, P("right_knee"), P("right_ankle"), body_col, 18, cv2.LINE_AA)
            cv2.line(frame, P("left_hip"), P("left_knee"), (38, 40, 44), 24, cv2.LINE_AA)
            cv2.line(frame, P("left_knee"), P("left_ankle"), (38, 40, 44), 18, cv2.LINE_AA)
            # Shoes
            cv2.ellipse(frame, (P("right_ankle")[0] + 12, P("right_ankle")[1] + 8), (22, 10), 0, 0, 360, shoe_col, -1)
            cv2.ellipse(frame, (P("left_ankle")[0] + 12, P("left_ankle")[1] + 8), (22, 10), 0, 0, 360, shoe_col, -1)
            # Torso polygon
            torso_pts = np.array([P("left_shoulder"), P("right_shoulder"), P("right_hip"), P("left_hip")], dtype=np.int32)
            cv2.fillPoly(frame, [torso_pts], (34, 36, 40))
            # Head
            cv2.circle(frame, P("nose"), 26, (72, 88, 118), -1, cv2.LINE_AA)
            # Arms
            cv2.line(frame, P("right_shoulder"), P("right_elbow"), (42, 44, 48), 16, cv2.LINE_AA)
            cv2.line(frame, P("right_elbow"), P("right_wrist"), (42, 44, 48), 13, cv2.LINE_AA)
            cv2.line(frame, P("left_shoulder"), P("left_elbow"), (52, 54, 58), 16, cv2.LINE_AA)
            cv2.line(frame, P("left_elbow"), P("left_wrist"), (52, 54, 58), 13, cv2.LINE_AA)
            # Golf club shaft & head
            h_px = (int(hx * w), int(hy * h))
            c_px = (int(ch[0] * w), int(ch[1] * h))
            cv2.line(frame, h_px, c_px, (200, 205, 210), 4, cv2.LINE_AA)
            cv2.circle(frame, c_px, 8, (150, 155, 165), -1, cv2.LINE_AA)

            proc.stdin.write(frame.tobytes())

            frames_data.append(
                {
                    "frame": global_f,
                    "t": round(global_f / fps, 4),
                    "landmarks": lm,
                    "hands": [round(hx, 4), round(hy, 4)],
                    "clubhead": [round(ch[0], 4), round(ch[1], 4)],
                }
            )

    proc.stdin.close()
    ret = proc.wait()
    if ret != 0:
        err = proc.stderr.read().decode("utf-8", errors="ignore") if proc.stderr else ""
        raise RuntimeError(f"Demo ffmpeg failed: {err[-400:]}")

    return {
        "video": {
            "width": w,
            "height": h,
            "fps": fps,
            "frame_count": total_frames,
            "duration_s": round(total_frames / fps, 3),
            "stride": 1,
            "detected_frames": total_frames,
        },
        "ball": ball_norm,
        "frames": frames_data,
    }
