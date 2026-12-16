"""Video normalization, MediaPipe PoseLandmarker tracking, and club/ball path estimation."""

from __future__ import annotations

import math
import subprocess
from pathlib import Path
from typing import Any, Callable

import cv2
import mediapipe as mp
import numpy as np
from mediapipe.tasks import python as mp_python
from mediapipe.tasks.python import vision as mp_vision


PROJECT_ROOT = Path(__file__).resolve().parent.parent
MODEL_PATH = PROJECT_ROOT / "models" / "pose_landmarker_full.task"

# Subset of MediaPipe 33 pose landmarks used for golf biomechanics & rendering
LANDMARK_INDICES: dict[str, int] = {
    "nose": 0,
    "left_ear": 7,
    "right_ear": 8,
    "left_shoulder": 11,
    "right_shoulder": 12,
    "left_elbow": 13,
    "right_elbow": 14,
    "left_wrist": 15,
    "right_wrist": 16,
    "left_hip": 23,
    "right_hip": 24,
    "left_knee": 25,
    "right_knee": 26,
    "left_ankle": 27,
    "right_ankle": 28,
    "left_heel": 29,
    "right_heel": 30,
    "left_foot": 31,
    "right_foot": 32,
}

LANDMARK_NAMES = list(LANDMARK_INDICES.keys())


def normalize_video(input_path: Path, output_path: Path, max_dim: int = 1280) -> dict[str, Any]:
    """Transcode uploaded phone video to web-safe H.264 MP4 with baked rotation."""
    output_path.parent.mkdir(parents=True, exist_ok=True)
    # Keep aspect ratio, cap longest side at max_dim, force even dimensions, cap fps at 60
    scale_filter = (
        f"scale='if(gte(iw,ih),min({max_dim},iw),-2)':'if(gte(iw,ih),-2,min({max_dim},ih))',"
        "fps=fps=min(source_fps\\,60)"
    )
    cmd = [
        "ffmpeg",
        "-y",
        "-i",
        str(input_path),
        "-vf",
        scale_filter,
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
        "-an",
        str(output_path),
    ]
    res = subprocess.run(cmd, capture_output=True, text=True)
    if res.returncode != 0:
        raise RuntimeError(f"ffmpeg normalize failed: {res.stderr[-500:]}")

    cap = cv2.VideoCapture(str(output_path))
    if not cap.isOpened():
        raise RuntimeError("Could not open normalized video.")
    width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
    height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    fps = float(cap.get(cv2.CAP_PROP_FPS) or 30.0)
    frame_count = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    cap.release()
    return {
        "width": width,
        "height": height,
        "fps": round(fps, 3),
        "frame_count": frame_count,
        "duration_s": round(frame_count / max(fps, 1.0), 3),
    }


def _interpolate_series(values: np.ndarray, valid_mask: np.ndarray) -> np.ndarray:
    """Linearly interpolate missing entries in a (T, D) array along axis 0."""
    t_len = values.shape[0]
    out = values.copy()
    valid_idx = np.where(valid_mask)[0]
    if len(valid_idx) == 0:
        return out
    all_idx = np.arange(t_len)
    for d in range(values.shape[1]):
        out[:, d] = np.interp(all_idx, valid_idx, values[valid_idx, d])
    return out


def _moving_avg(arr: np.ndarray, window: int = 5) -> np.ndarray:
    if len(arr) < window or window <= 1:
        return arr.copy()
    pad = window // 2
    padded = np.pad(arr, ((pad, pad), (0, 0)), mode="edge")
    kernel = np.ones(window) / window
    out = np.empty_like(arr)
    for c in range(arr.shape[1]):
        out[:, c] = np.convolve(padded[:, c], kernel, mode="valid")[: len(arr)]
    return out


def _detect_ball_near_ground(
    frame_bgr: np.ndarray,
    landmarks: dict[str, list[float]],
    width: int,
    height: int,
) -> list[float] | None:
    """Look for a small bright golf ball near the golfer's ground plane."""
    la = landmarks.get("left_ankle")
    ra = landmarks.get("right_ankle")
    if not la or not ra:
        return None
    foot_y = max(la[1], ra[1]) * height
    foot_x = 0.5 * (la[0] + ra[0]) * width

    # Search band near the feet
    y0 = max(0, int(foot_y - height * 0.08))
    y1 = min(height, int(foot_y + height * 0.14))
    x0 = max(0, int(foot_x - width * 0.42))
    x1 = min(width, int(foot_x + width * 0.42))
    if y1 - y0 < 16 or x1 - x0 < 16:
        return None

    roi = frame_bgr[y0:y1, x0:x1]
    hsv = cv2.cvtColor(roi, cv2.COLOR_BGR2HSV)
    # Golf balls are high-value, low-saturation bright spots
    mask = cv2.inRange(hsv, np.array([0, 0, 200]), np.array([180, 65, 255]))
    mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)

    best_ball = None
    best_score = 0.0
    min_area = max(8.0, (width * height) * 0.000015)
    max_area = (width * height) * 0.0012

    for cnt in contours:
        area = cv2.contourArea(cnt)
        if not (min_area <= area <= max_area):
            continue
        perim = cv2.arcLength(cnt, True)
        if perim <= 0:
            continue
        circularity = 4.0 * math.pi * area / (perim * perim)
        if circularity < 0.55:
            continue
        m = cv2.moments(cnt)
        if m["m00"] == 0:
            continue
        cx = x0 + m["m10"] / m["m00"]
        cy = y0 + m["m01"] / m["m00"]
        # Prefer balls slightly offset horizontally from feet, close to ground line
        horiz_dist = abs(cx - foot_x) / max(width, 1)
        if horiz_dist < 0.03:
            continue
        score = circularity * (1.0 - abs(cy - foot_y) / max(height * 0.2, 1.0))
        if score > best_score:
            best_score = score
            best_ball = [round(cx / width, 4), round(cy / height, 4)]

    return best_ball


def _estimate_clubhead_point(
    lm: dict[str, list[float]],
    handedness: str,
    prev_gray: np.ndarray | None,
    curr_gray: np.ndarray | None,
    width: int,
    height: int,
) -> list[float]:
    """Estimate clubhead tip from wrist/forearm geometry refined with local motion energy."""
    lw = np.array(lm["left_wrist"][:2], dtype=float)
    rw = np.array(lm["right_wrist"][:2], dtype=float)
    le = np.array(lm["left_elbow"][:2], dtype=float)
    re = np.array(lm["right_elbow"][:2], dtype=float)
    ls = np.array(lm["left_shoulder"][:2], dtype=float)
    rs = np.array(lm["right_shoulder"][:2], dtype=float)

    hands = 0.5 * (lw + rw)
    # Lead arm vector for RH is left elbow -> left wrist; for LH is right elbow -> right wrist
    if handedness == "left":
        forearm = rw - re
        arm_len = np.linalg.norm(rw - re) + np.linalg.norm(re - rs)
    else:
        forearm = lw - le
        arm_len = np.linalg.norm(lw - le) + np.linalg.norm(le - ls)

    fnorm = np.linalg.norm(forearm)
    if fnorm < 1e-5:
        direction = np.array([0.0, 1.0])
    else:
        direction = forearm / fnorm

    # Typical golf club extends ~1.15x arm length beyond the hands in 2D projection
    club_len = max(0.14, min(0.36, arm_len * 1.15))
    est = hands + direction * club_len

    # Refine with motion energy along a fan around the forearm ray if motion exists
    if prev_gray is not None and curr_gray is not None:
        diff = cv2.absdiff(prev_gray, curr_gray)
        best_pt = est
        best_energy = 0.0
        base_angle = math.atan2(direction[1], direction[0])
        for deg_off in (-35, -20, -10, 0, 10, 20, 35):
            ang = base_angle + math.radians(deg_off)
            cand = hands + np.array([math.cos(ang), math.sin(ang)]) * club_len
            px = int(np.clip(cand[0] * width, 4, width - 5))
            py = int(np.clip(cand[1] * height, 4, height - 5))
            patch = diff[py - 4 : py + 5, px - 4 : px + 5]
            energy = float(patch.mean()) * (1.0 - abs(deg_off) / 90.0)
            if energy > best_energy and energy > 12.0:
                best_energy = energy
                best_pt = cand
        est = 0.55 * est + 0.45 * best_pt

    return [
        float(np.clip(est[0], 0.01, 0.99)),
        float(np.clip(est[1], 0.01, 0.99)),
    ]


def track_video(
    video_path: Path,
    handedness: str = "right",
    stride: int | None = None,
    progress_cb: Callable[[float, str], None] | None = None,
) -> dict[str, Any]:
    """Run MediaPipe PoseLandmarker on video_path and return interpolated per-frame tracks."""
    if not MODEL_PATH.exists():
        raise FileNotFoundError(
            f"MediaPipe pose model not found at {MODEL_PATH}. Download pose_landmarker_full.task."
        )

    cap = cv2.VideoCapture(str(video_path))
    if not cap.isOpened():
        raise RuntimeError(f"Could not open video: {video_path}")

    width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
    height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    fps = float(cap.get(cv2.CAP_PROP_FPS) or 30.0)
    total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    if total_frames <= 0:
        # Count manually
        total_frames = 0
        while cap.grab():
            total_frames += 1
        cap.set(cv2.CAP_PROP_POS_FRAMES, 0)

    if stride is None:
        if total_frames <= 90:
            stride = 1
        elif total_frames <= 300:
            stride = 2
        else:
            stride = 3

    num_lm = len(LANDMARK_NAMES)
    raw_coords = np.zeros((total_frames, num_lm * 3), dtype=np.float32)
    valid_mask = np.zeros((total_frames,), dtype=bool)
    club_raw = np.zeros((total_frames, 2), dtype=np.float32)
    club_valid = np.zeros((total_frames,), dtype=bool)

    base_options = mp_python.BaseOptions(model_asset_path=str(MODEL_PATH))
    options = mp_vision.PoseLandmarkerOptions(
        base_options=base_options,
        running_mode=mp_vision.RunningMode.VIDEO,
        num_poses=1,
        min_pose_detection_confidence=0.35,
        min_pose_presence_confidence=0.35,
        min_tracking_confidence=0.35,
    )

    ball_candidates: list[list[float]] = []
    prev_gray: np.ndarray | None = None

    with mp_vision.PoseLandmarker.create_from_options(options) as landmarker:
        frame_idx = 0
        last_ts_ms = -1
        while frame_idx < total_frames:
            ok, frame_bgr = cap.read()
            if not ok:
                break

            if frame_idx % stride == 0 or frame_idx == total_frames - 1:
                frame_rgb = cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2RGB)
                mp_img = mp.Image(image_format=mp.ImageFormat.SRGB, data=frame_rgb)
                ts_ms = int(round((frame_idx / max(fps, 1.0)) * 1000.0))
                if ts_ms <= last_ts_ms:
                    ts_ms = last_ts_ms + 1
                last_ts_ms = ts_ms

                result = landmarker.detect_for_video(mp_img, ts_ms)
                if result.pose_landmarks and len(result.pose_landmarks) > 0:
                    lms = result.pose_landmarks[0]
                    vec = []
                    lm_dict: dict[str, list[float]] = {}
                    for name in LANDMARK_NAMES:
                        pt = lms[LANDMARK_INDICES[name]]
                        vis = float(getattr(pt, "visibility", 1.0) or 1.0)
                        vec.extend([float(pt.x), float(pt.y), vis])
                        lm_dict[name] = [float(pt.x), float(pt.y), vis]
                    raw_coords[frame_idx] = vec
                    valid_mask[frame_idx] = True

                    curr_gray = cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2GRAY)
                    club_pt = _estimate_clubhead_point(
                        lm_dict, handedness, prev_gray, curr_gray, width, height
                    )
                    club_raw[frame_idx] = club_pt
                    club_valid[frame_idx] = True
                    prev_gray = curr_gray

                    # Sample ball near early frames
                    if len(ball_candidates) < 8 and frame_idx < min(total_frames, int(fps * 2.5)):
                        b = _detect_ball_near_ground(frame_bgr, lm_dict, width, height)
                        if b is not None:
                            ball_candidates.append(b)

                if progress_cb and frame_idx % max(stride * 5, 1) == 0:
                    pct = min(0.75, 0.05 + 0.70 * (frame_idx / max(total_frames, 1)))
                    progress_cb(pct, f"Tracking pose ({frame_idx}/{total_frames} frames)...")

            frame_idx += 1

    cap.release()
    actual_frames = frame_idx
    raw_coords = raw_coords[:actual_frames]
    valid_mask = valid_mask[:actual_frames]
    club_raw = club_raw[:actual_frames]
    club_valid = club_valid[:actual_frames]

    detected_count = int(valid_mask.sum())
    if detected_count == 0:
        raise RuntimeError(
            "No golfer pose was detected in the video. Make sure the full body is visible in good lighting."
        )

    # Interpolate & gently smooth landmarks and clubhead path
    interp_coords = _interpolate_series(raw_coords, valid_mask)
    smooth_window = 5 if fps >= 25 else 3
    smooth_coords = _moving_avg(interp_coords, window=smooth_window)

    interp_club = _interpolate_series(club_raw, club_valid)
    smooth_club = _moving_avg(interp_club, window=3)

    # Median ball position if detected
    ball_pos: list[float] | None = None
    if ball_candidates:
        arr_b = np.array(ball_candidates)
        ball_pos = [round(float(np.median(arr_b[:, 0])), 4), round(float(np.median(arr_b[:, 1])), 4)]

    frames_out: list[dict[str, Any]] = []
    for i in range(actual_frames):
        lm_map: dict[str, list[float]] = {}
        row = smooth_coords[i]
        for j, name in enumerate(LANDMARK_NAMES):
            lm_map[name] = [
                round(float(row[j * 3]), 4),
                round(float(row[j * 3 + 1]), 4),
                round(float(row[j * 3 + 2]), 3),
            ]
        lw = lm_map["left_wrist"]
        rw = lm_map["right_wrist"]
        hands = [round(0.5 * (lw[0] + rw[0]), 4), round(0.5 * (lw[1] + rw[1]), 4)]
        frames_out.append(
            {
                "frame": i,
                "t": round(i / max(fps, 1.0), 4),
                "landmarks": lm_map,
                "hands": hands,
                "clubhead": [round(float(smooth_club[i, 0]), 4), round(float(smooth_club[i, 1]), 4)],
            }
        )

    return {
        "video": {
            "width": width,
            "height": height,
            "fps": round(fps, 3),
            "frame_count": actual_frames,
            "duration_s": round(actual_frames / max(fps, 1.0), 3),
            "stride": stride,
            "detected_frames": detected_count,
        },
        "ball": ball_pos,
        "frames": frames_out,
    }
