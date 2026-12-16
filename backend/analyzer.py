"""Golf swing biomechanics, multi-swing segmentation, height calibration, and session scoring."""

from __future__ import annotations

import math
from typing import Any

import numpy as np
from scipy.signal import find_peaks

from backend.benchmarks import evaluate_swing_vs_pros


def _angle_3pts(a: np.ndarray, b: np.ndarray, c: np.ndarray) -> float:
    """Interior angle at vertex b (in degrees, 0-180)."""
    ba = a - b
    bc = c - b
    n1 = float(np.linalg.norm(ba))
    n2 = float(np.linalg.norm(bc))
    if n1 < 1e-6 or n2 < 1e-6:
        return 180.0
    cos_v = float(np.clip(np.dot(ba, bc) / (n1 * n2), -1.0, 1.0))
    return math.degrees(math.acos(cos_v))


def _angle_from_vertical(p_bottom: np.ndarray, p_top: np.ndarray) -> float:
    """Angle in degrees between vector (p_bottom -> p_top) and upward vertical (0, -1)."""
    v = p_top - p_bottom
    n = float(np.linalg.norm(v))
    if n < 1e-6:
        return 0.0
    # Upward vertical in image coords (y increases downward) is (0, -1)
    cos_v = float(np.clip(-v[1] / n, -1.0, 1.0))
    return math.degrees(math.acos(cos_v))


def _smooth_1d(arr: np.ndarray, window: int = 5) -> np.ndarray:
    if len(arr) < window or window <= 1:
        return arr.copy()
    pad = window // 2
    padded = np.pad(arr, (pad, pad), mode="edge")
    kernel = np.ones(window) / window
    return np.convolve(padded, kernel, mode="valid")[: len(arr)]


def _pt_px(lm: dict[str, list[float]], name: str, w: float, h: float) -> np.ndarray:
    p = lm[name]
    return np.array([p[0] * w, p[1] * h], dtype=float)


def _detect_camera_view(frames: list[dict[str, Any]], w: float, h: float) -> str:
    """Heuristically distinguish Down-the-Line (dtl) from Face-On (face_on)."""
    ratios = []
    for f in frames[: min(len(frames), 45)]:
        lm = f["landmarks"]
        ls = _pt_px(lm, "left_shoulder", w, h)
        rs = _pt_px(lm, "right_shoulder", w, h)
        lh = _pt_px(lm, "left_hip", w, h)
        rh = _pt_px(lm, "right_hip", w, h)
        sh_w = abs(ls[0] - rs[0])
        torso_h = max(float(np.linalg.norm(0.5 * (ls + rs) - 0.5 * (lh + rh))), 1.0)
        ratios.append(sh_w / torso_h)
    med_ratio = float(np.median(ratios)) if ratios else 0.5
    return "face_on" if med_ratio > 0.52 else "dtl"


def _segment_swings(
    hands_px: np.ndarray,
    golfer_h: float,
    fps: float,
) -> list[dict[str, int]]:
    """Find every golf swing in the clip and identify address, top, impact, finish frames."""
    n = len(hands_px)
    if n < 8:
        return [
            {
                "start": 0,
                "address": 0,
                "backswing_start": 0,
                "top": max(1, n // 3),
                "impact": max(2, (2 * n) // 3),
                "finish": n - 1,
                "end": n - 1,
            }
        ]

    # Hand speed in body-heights per second
    vel = np.linalg.norm(np.diff(hands_px, axis=0, prepend=hands_px[:1]), axis=1)
    speed = _smooth_1d((vel / max(golfer_h, 1.0)) * fps, window=max(3, int(round(fps * 0.1))))
    # Higher value = hands higher on screen (smaller y)
    hand_elev = _smooth_1d(-hands_px[:, 1] / max(golfer_h, 1.0), window=max(3, int(round(fps * 0.1))))

    # Combined swing energy signal: rapid hand speed marks downswing/impact
    min_dist = max(int(fps * 2.0), 12)
    speed_thresh = max(float(np.percentile(speed, 75)) * 0.55, 0.35)
    peaks, _ = find_peaks(speed, distance=min_dist, prominence=max(speed_thresh * 0.35, 0.15), height=speed_thresh)

    if len(peaks) == 0:
        # Fallback: single swing centered on highest speed peak
        peaks = np.array([int(np.argmax(speed))])

    swings: list[dict[str, int]] = []
    for idx_i, pk in enumerate(peaks):
        pk = int(pk)
        prev_bound = int(peaks[idx_i - 1] + fps * 0.7) if idx_i > 0 else 0
        next_bound = int(peaks[idx_i + 1] - fps * 0.7) if idx_i + 1 < len(peaks) else n - 1
        prev_bound = max(0, min(prev_bound, pk))
        next_bound = min(n - 1, max(next_bound, pk))

        # 1. Top of backswing: highest hand elevation in [pk - 1.1s, pk - 0.08s]
        top_lo = max(prev_bound, pk - int(fps * 1.1))
        top_hi = max(top_lo + 1, pk - max(2, int(fps * 0.08)))
        if top_hi > top_lo:
            top_f = top_lo + int(np.argmax(hand_elev[top_lo:top_hi]))
        else:
            top_f = max(prev_bound, pk - 2)

        # 2. Impact: lowest hand point (min elevation) or speed peak in [top_f + 0.12s, top_f + 0.60s]
        imp_lo = min(next_bound, top_f + max(2, int(fps * 0.12)))
        imp_hi = min(next_bound, top_f + max(4, int(fps * 0.62)))
        if imp_hi > imp_lo:
            # Blend low hand elevation + high speed to pinpoint bottom of arc
            elev_seg = hand_elev[imp_lo : imp_hi + 1]
            spd_seg = speed[imp_lo : imp_hi + 1]
            elev_norm = (elev_seg - elev_seg.min()) / max(float(elev_seg.max() - elev_seg.min()), 1e-5)
            spd_norm = (spd_seg - spd_seg.min()) / max(float(spd_seg.max() - spd_seg.min()), 1e-5)
            imp_score = (1.0 - elev_norm) * 0.65 + spd_norm * 0.35
            impact_f = imp_lo + int(np.argmax(imp_score))
        else:
            impact_f = min(next_bound, max(top_f + 1, pk))

        # 3. Address: quietest low-hand frame in [top_f - 1.9s, top_f - 0.35s]
        addr_lo = max(prev_bound, top_f - int(fps * 1.9))
        addr_hi = max(addr_lo + 1, top_f - max(3, int(fps * 0.32)))
        if addr_hi > addr_lo:
            seg_spd = speed[addr_lo:addr_hi]
            seg_elev = hand_elev[addr_lo:addr_hi]
            # Quietest + lowest hands
            s_n = (seg_spd - seg_spd.min()) / max(float(seg_spd.max() - seg_spd.min()), 1e-5)
            e_n = (seg_elev - seg_elev.min()) / max(float(seg_elev.max() - seg_elev.min()), 1e-5)
            addr_f = addr_lo + int(np.argmin(s_n * 0.55 + e_n * 0.45))
        else:
            addr_f = prev_bound

        # Backswing start: last moment before top where hands leave address zone
        bs_start = addr_f
        if top_f > addr_f + 2:
            addr_elev = hand_elev[addr_f]
            top_elev = hand_elev[top_f]
            thresh_elev = addr_elev + 0.08 * max(top_elev - addr_elev, 0.02)
            for f_i in range(addr_f, top_f):
                if hand_elev[f_i] >= thresh_elev:
                    bs_start = max(addr_f, f_i - 1)
                    break

        # 4. Finish: highest follow-through point in [impact_f + 0.25s, impact_f + 1.3s]
        fin_lo = min(next_bound, impact_f + max(2, int(fps * 0.25)))
        fin_hi = min(next_bound, impact_f + max(5, int(fps * 1.35)))
        if fin_hi > fin_lo:
            finish_f = fin_lo + int(np.argmax(hand_elev[fin_lo : fin_hi + 1]))
        else:
            finish_f = next_bound

        start_f = max(prev_bound, addr_f - int(fps * 0.35))
        end_f = min(next_bound, finish_f + int(fps * 0.35))

        swings.append(
            {
                "start": int(start_f),
                "address": int(addr_f),
                "backswing_start": int(bs_start),
                "top": int(top_f),
                "impact": int(impact_f),
                "finish": int(finish_f),
                "end": int(end_f),
            }
        )

    return swings


def analyze_session(
    tracking: dict[str, Any],
    height_inches: float = 70.0,
    handedness: str = "right",
    camera_view: str = "auto",
    gender: str = "male",
) -> dict[str, Any]:
    """Compute per-frame biomechanics, multi-swing breakdown, pro comparison, and session score."""
    video = tracking["video"]
    frames = tracking["frames"]
    w = float(video["width"])
    h = float(video["height"])
    fps = float(video["fps"])
    n = len(frames)

    if camera_view == "auto":
        detected_view = _detect_camera_view(frames, w, h)
    else:
        detected_view = camera_view

    lead_side = "left" if handedness == "right" else "right"
    trail_side = "right" if handedness == "right" else "left"

    # Extract pixel arrays for key joints
    head_px = np.zeros((n, 2), dtype=float)
    sh_mid_px = np.zeros((n, 2), dtype=float)
    hip_mid_px = np.zeros((n, 2), dtype=float)
    hands_px = np.zeros((n, 2), dtype=float)
    spine_bend = np.zeros(n, dtype=float)
    lead_knee = np.zeros(n, dtype=float)
    trail_knee = np.zeros(n, dtype=float)
    hip_widths = np.zeros(n, dtype=float)
    body_heights = np.zeros(n, dtype=float)

    for i, f in enumerate(frames):
        lm = f["landmarks"]
        nose = _pt_px(lm, "nose", w, h)
        le = _pt_px(lm, "left_ear", w, h)
        re = _pt_px(lm, "right_ear", w, h)
        head = 0.5 * nose + 0.25 * le + 0.25 * re

        ls = _pt_px(lm, "left_shoulder", w, h)
        rs = _pt_px(lm, "right_shoulder", w, h)
        lh = _pt_px(lm, "left_hip", w, h)
        rh = _pt_px(lm, "right_hip", w, h)
        lk = _pt_px(lm, "left_knee", w, h)
        rk = _pt_px(lm, "right_knee", w, h)
        la = _pt_px(lm, "left_ankle", w, h)
        ra = _pt_px(lm, "right_ankle", w, h)
        lw = _pt_px(lm, "left_wrist", w, h)
        rw = _pt_px(lm, "right_wrist", w, h)

        sh_mid = 0.5 * (ls + rs)
        hip_mid = 0.5 * (lh + rh)
        hands = 0.5 * (lw + rw)

        head_px[i] = head
        sh_mid_px[i] = sh_mid
        hip_mid_px[i] = hip_mid
        hands_px[i] = hands

        spine_bend[i] = _angle_from_vertical(hip_mid, sh_mid)

        if lead_side == "left":
            lead_knee[i] = _angle_3pts(lh, lk, la)
            trail_knee[i] = _angle_3pts(rh, rk, ra)
        else:
            lead_knee[i] = _angle_3pts(rh, rk, ra)
            trail_knee[i] = _angle_3pts(lh, lk, la)

        hip_widths[i] = float(np.linalg.norm(lh - rh))
        ankle_y = max(la[1], ra[1])
        # Head top is ~11% above nose relative to nose-to-ankle span
        span = max(ankle_y - nose[1], 10.0)
        body_heights[i] = span * 1.11

    golfer_px_h = float(np.percentile(body_heights, 90))
    golfer_px_h = max(golfer_px_h, h * 0.25)
    px_per_inch = golfer_px_h / max(height_inches, 36.0)
    max_hip_w = max(float(np.percentile(hip_widths, 95)), 1.0)

    # Smooth raw angle signals slightly
    spine_bend = _smooth_1d(spine_bend, 3)
    lead_knee = _smooth_1d(lead_knee, 3)
    trail_knee = _smooth_1d(trail_knee, 3)

    # Segment swings
    raw_swings = _segment_swings(hands_px, golfer_px_h, fps)

    # Determine ball direction from first swing's address
    first_addr = raw_swings[0]["address"]
    ball_sign = 1.0 if (hands_px[first_addr, 0] - hip_mid_px[first_addr, 0]) >= 0 else -1.0

    # Assign per-frame phase, swing_id, and relative metrics
    frame_metrics: list[dict[str, Any]] = [None] * n  # type: ignore

    # Default baseline = first swing address
    base_head_y = head_px[first_addr, 1]
    base_hip_x = hip_mid_px[first_addr, 0]

    # Map each frame to its owning swing
    frame_to_swing: list[int] = [0] * n
    for s_idx, sw in enumerate(raw_swings):
        lo = sw["start"] if s_idx > 0 else 0
        hi = sw["end"] if s_idx < len(raw_swings) - 1 else n - 1
        for fi in range(lo, hi + 1):
            frame_to_swing[fi] = s_idx

    for i in range(n):
        s_idx = frame_to_swing[i]
        sw = raw_swings[s_idx]
        addr_f = sw["address"]
        base_head_y = head_px[addr_f, 1]
        base_hip_x = hip_mid_px[addr_f, 0]
        sw_ball_sign = 1.0 if (hands_px[addr_f, 0] - hip_mid_px[addr_f, 0]) >= 0 else ball_sign

        # Upward head movement is positive (smaller y in image coords)
        head_rise_px = base_head_y - head_px[i, 1]
        head_rise_pct = (head_rise_px / golfer_px_h) * 100.0
        head_rise_in = head_rise_px / px_per_inch

        # Pelvis toward ball is positive
        pelvis_shift_px = (hip_mid_px[i, 0] - base_hip_x) * sw_ball_sign
        pelvis_pct = (pelvis_shift_px / golfer_px_h) * 100.0
        pelvis_in = pelvis_shift_px / px_per_inch

        torso_h = max(hip_mid_px[i, 1] - sh_mid_px[i, 1], golfer_px_h * 0.15)
        hands_above_hips_pct = ((hip_mid_px[i, 1] - hands_px[i, 1]) / torso_h) * 100.0

        # Hip turn proxy (0-90 deg from foreshortening)
        ratio_hw = float(np.clip(hip_widths[i] / max_hip_w, 0.0, 1.0))
        hip_turn_deg = math.degrees(math.acos(ratio_hw))

        if i <= sw["backswing_start"]:
            phase = "address"
        elif i <= sw["top"]:
            phase = "backswing"
        elif i <= sw["impact"]:
            phase = "downswing"
        else:
            phase = "follow"

        frame_metrics[i] = {
            "frame": i,
            "t": frames[i]["t"],
            "swing_index": s_idx,
            "phase": phase,
            "spine_bend_deg": round(float(spine_bend[i]), 1),
            "lead_knee_deg": round(float(lead_knee[i]), 1),
            "trail_knee_deg": round(float(trail_knee[i]), 1),
            "head_rise_pct": round(float(head_rise_pct), 1),
            "head_rise_in": round(float(head_rise_in), 2),
            "pelvis_toward_ball_pct": round(float(pelvis_pct), 1),
            "pelvis_toward_ball_in": round(float(pelvis_in), 2),
            "hands_above_hips_pct": round(float(hands_above_hips_pct), 0),
            "hip_turn_deg": round(float(hip_turn_deg), 1),
        }

    # Build structured swing objects + pro evaluation
    swings_out: list[dict[str, Any]] = []
    for s_idx, sw in enumerate(raw_swings):
        addr_f = sw["address"]
        bs_f = sw["backswing_start"]
        top_f = sw["top"]
        imp_f = sw["impact"]
        fin_f = sw["finish"]

        backswing_s = max((top_f - bs_f) / max(fps, 1.0), 0.25)
        downswing_s = max((imp_f - top_f) / max(fps, 1.0), 0.12)
        tempo_ratio = float(np.clip(backswing_s / downswing_s, 1.2, 5.5))

        win_metrics = frame_metrics[addr_f : imp_f + 1]
        head_vals_pct = [m["head_rise_pct"] for m in win_metrics]
        head_vals_in = [m["head_rise_in"] for m in win_metrics]
        pelvis_vals_pct = [m["pelvis_toward_ball_pct"] for m in win_metrics]
        pelvis_vals_in = [m["pelvis_toward_ball_in"] for m in win_metrics]

        head_range_pct = round(max(head_vals_pct) - min(head_vals_pct), 1) if head_vals_pct else 0.0
        head_range_in = round(max(head_vals_in) - min(head_vals_in), 2) if head_vals_in else 0.0
        pelvis_max_pct = round(max(pelvis_vals_pct), 1) if pelvis_vals_pct else 0.0
        pelvis_max_in = round(max(pelvis_vals_in), 2) if pelvis_vals_in else 0.0
        hip_turn_top = frame_metrics[top_f]["hip_turn_deg"]

        swing_obj: dict[str, Any] = {
            "index": s_idx,
            "number": s_idx + 1,
            "frames": sw,
            "positions": {
                "address": frame_metrics[addr_f],
                "top": frame_metrics[top_f],
                "impact": frame_metrics[imp_f],
                "finish": frame_metrics[fin_f],
            },
            "tempo": {
                "backswing_ms": round(backswing_s * 1000),
                "downswing_ms": round(downswing_s * 1000),
                "ratio": round(tempo_ratio, 2),
                "label": f"{tempo_ratio:.1f}:1",
            },
            "summary": {
                "head_vertical_range_pct": head_range_pct,
                "head_vertical_range_in": head_range_in,
                "pelvis_max_toward_pct": pelvis_max_pct,
                "pelvis_max_toward_in": pelvis_max_in,
                "hip_turn_top_deg": hip_turn_top,
                "spine_delta_impact_deg": round(
                    abs(frame_metrics[imp_f]["spine_bend_deg"] - frame_metrics[addr_f]["spine_bend_deg"]), 1
                ),
            },
        }
        swing_obj["evaluation"] = evaluate_swing_vs_pros(swing_obj, gender=gender)
        swings_out.append(swing_obj)

    # Session-level scoring & fatigue analysis (Slide 6)
    counts = {"Good": 0, "Okay": 0, "Poor": 0}
    best_streak = 0
    curr_streak = 0
    for sw in swings_out:
        g = sw["evaluation"]["grade"]
        counts[g] += 1
        if g == "Good":
            curr_streak += 1
            best_streak = max(best_streak, curr_streak)
        else:
            curr_streak = 0

    best_sw = max(swings_out, key=lambda s: s["evaluation"]["score"])
    worst_sw = min(swings_out, key=lambda s: s["evaluation"]["score"])

    if len(swings_out) > 1:
        diff_parts = []
        d_spine = worst_sw["summary"]["spine_delta_impact_deg"] - best_sw["summary"]["spine_delta_impact_deg"]
        d_pelvis = worst_sw["summary"]["pelvis_max_toward_pct"] - best_sw["summary"]["pelvis_max_toward_pct"]
        d_head = worst_sw["summary"]["head_vertical_range_in"] - best_sw["summary"]["head_vertical_range_in"]
        if abs(d_pelvis) >= 1.0:
            diff_parts.append(f"pelvis moved {abs(d_pelvis):.1f}% more toward the ball")
        if abs(d_spine) >= 2.0:
            diff_parts.append(f"spine angle shifted {abs(d_spine):.1f}° more by impact")
        if abs(d_head) >= 0.7:
            diff_parts.append(f"head moved {abs(d_head):.1f}\" more vertically")
        if not diff_parts:
            diff_parts.append(
                f"tempo shifted from {best_sw['tempo']['label']} to {worst_sw['tempo']['label']}"
            )
        best_vs_worst = (
            f"Swing #{best_sw['number']} ({best_sw['evaluation']['score']}/100) vs "
            f"Swing #{worst_sw['number']} ({worst_sw['evaluation']['score']}/100): on the weaker swing, "
            + " and ".join(diff_parts[:2])
            + "."
        )
    else:
        best_vs_worst = (
            f"Single swing scored {best_sw['evaluation']['score']}/100 ({best_sw['evaluation']['grade']}). "
            "Upload a multi-swing range clip to compare your best vs worst swings and track fatigue."
        )

    # First-half (or first 10) vs last-half (or last 10) fatigue/drift comparison
    drift_summary = None
    if len(swings_out) >= 2:
        k = min(10, len(swings_out) // 2)
        first_grp = swings_out[:k]
        last_grp = swings_out[-k:]
        avg_first_score = round(float(np.mean([s["evaluation"]["score"] for s in first_grp])), 1)
        avg_last_score = round(float(np.mean([s["evaluation"]["score"] for s in last_grp])), 1)
        avg_first_tempo = round(float(np.mean([s["tempo"]["ratio"] for s in first_grp])), 2)
        avg_last_tempo = round(float(np.mean([s["tempo"]["ratio"] for s in last_grp])), 2)
        avg_first_spine = round(float(np.mean([s["summary"]["spine_delta_impact_deg"] for s in first_grp])), 1)
        avg_last_spine = round(float(np.mean([s["summary"]["spine_delta_impact_deg"] for s in last_grp])), 1)
        delta = round(avg_last_score - avg_first_score, 1)
        if delta >= 3:
            verdict = f"Warming up nicely: score improved +{delta} pts over the session."
        elif delta <= -3:
            verdict = f"Fatigue showing: score dipped {delta} pts on the final {k} swings."
        else:
            verdict = f"Rock-solid consistency: form held steady ({delta:+.1f} pts) across the session."
        drift_summary = {
            "window_size": k,
            "first_avg_score": avg_first_score,
            "last_avg_score": avg_last_score,
            "score_delta": delta,
            "first_avg_tempo": avg_first_tempo,
            "last_avg_tempo": avg_last_tempo,
            "first_avg_spine_delta": avg_first_spine,
            "last_avg_spine_delta": avg_last_spine,
            "verdict": verdict,
        }

    return {
        "meta": {
            "height_inches": height_inches,
            "px_per_inch": round(px_per_inch, 2),
            "golfer_px_height": round(golfer_px_h, 1),
            "handedness": handedness,
            "gender": "female" if str(gender).lower() == "female" else "male",
            "camera_view": detected_view,
            "ball_direction": "right" if ball_sign > 0 else "left",
        },
        "video": video,
        "ball": tracking["ball"],
        "swings": swings_out,
        "session": {
            "total_swings": len(swings_out),
            "counts": counts,
            "good_pct": round(100.0 * counts["Good"] / max(len(swings_out), 1), 1),
            "best_streak": best_streak,
            "best_swing_number": best_sw["number"],
            "worst_swing_number": worst_sw["number"],
            "best_vs_worst": best_vs_worst,
            "drift": drift_summary,
        },
        "frame_metrics": frame_metrics,
        "frames": frames,
    }
