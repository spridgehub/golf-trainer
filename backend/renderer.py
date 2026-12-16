"""Render 1080x1350 broadcast coach MP4 and 3 verification still frames."""

from __future__ import annotations

import subprocess
from pathlib import Path
from typing import Any, Callable

import cv2
import numpy as np


OUT_W = 1080
OUT_H = 1350
LEFT_W = 640
RIGHT_W = OUT_W - LEFT_W  # 440

# BGR color palette matching Slide 1 dark telemetry aesthetic
BG_DARK = (20, 16, 12)
PANEL_CARD = (32, 24, 18)
BORDER_COL = (62, 48, 36)
TEXT_WHITE = (245, 242, 238)
TEXT_MUTED = (160, 148, 136)
LIME = (60, 255, 195)       # neon lime-green
CYAN = (255, 212, 66)       # bright sky/cyan
BLUE_ACTIVE = (245, 165, 45)
PINK = (155, 95, 245)       # spine/club highlight
AMBER = (50, 200, 255)
GREEN_OK = (115, 225, 75)
RED_BAD = (85, 85, 245)

SKELETON_EDGES = [
    ("left_shoulder", "right_shoulder"),
    ("left_shoulder", "left_elbow"),
    ("left_elbow", "left_wrist"),
    ("right_shoulder", "right_elbow"),
    ("right_elbow", "right_wrist"),
    ("left_shoulder", "left_hip"),
    ("right_shoulder", "right_hip"),
    ("left_hip", "right_hip"),
    ("left_hip", "left_knee"),
    ("left_knee", "left_ankle"),
    ("right_hip", "right_knee"),
    ("right_knee", "right_ankle"),
]

JOINT_KEYS = [
    "left_shoulder",
    "right_shoulder",
    "left_elbow",
    "right_elbow",
    "left_wrist",
    "right_wrist",
    "left_hip",
    "right_hip",
    "left_knee",
    "right_knee",
    "left_ankle",
    "right_ankle",
]


def _compute_crop_transform(
    src_w: int,
    src_h: int,
    frames: list[dict[str, Any]],
    target_w: int = LEFT_W,
    target_h: int = OUT_H,
) -> tuple[float, float, float]:
    """Compute scale and (x_offset, y_offset) to cover target_w x target_h centered on golfer."""
    scale = max(target_w / max(src_w, 1), target_h / max(src_h, 1))
    scaled_w = src_w * scale
    scaled_h = src_h * scale

    # Center horizontally around median golfer hip X
    xs = []
    for f in frames[:: max(1, len(frames) // 30)]:
        lm = f["landmarks"]
        xs.append(0.5 * (lm["left_hip"][0] + lm["right_hip"][0]))
    center_x_norm = float(np.median(xs)) if xs else 0.5

    center_x_scaled = center_x_norm * scaled_w
    crop_x0 = center_x_scaled - target_w / 2.0
    crop_x0 = max(0.0, min(crop_x0, scaled_w - target_w))
    crop_y0 = max(0.0, (scaled_h - target_h) / 2.0)
    return scale, crop_x0, crop_y0


def _map_pt(pt_norm: list[float], src_w: int, src_h: int, scale: float, x0: float, y0: float) -> tuple[int, int]:
    px = int(round(pt_norm[0] * src_w * scale - x0))
    py = int(round(pt_norm[1] * src_h * scale - y0))
    return px, py


def draw_pose_overlay(
    canvas: np.ndarray,
    frame_data: dict[str, Any],
    all_frames: list[dict[str, Any]],
    swing: dict[str, Any],
    ball: list[float] | None,
    handedness: str,
    src_w: int,
    src_h: int,
    scale: float,
    x0: float,
    y0: float,
) -> None:
    """Draw neon skeleton, reference spine line, club/hand path curve, numbered badges, and ball."""
    lm = frame_data["landmarks"]
    f_idx = frame_data["frame"]
    addr_idx = swing["frames"]["address"]
    addr_lm = all_frames[addr_idx]["landmarks"]

    def mpt(name: str, src_lm: dict[str, list[float]] = lm) -> tuple[int, int]:
        return _map_pt(src_lm[name], src_w, src_h, scale, x0, y0)

    # 1. Address reference guides: Gold Pelvis Wall + Gold Head Level + Pink Address Spine & Plane
    addr_hip = (
        int(round(0.5 * (mpt("left_hip", addr_lm)[0] + mpt("right_hip", addr_lm)[0]))),
        int(round(0.5 * (mpt("left_hip", addr_lm)[1] + mpt("right_hip", addr_lm)[1]))),
    )
    addr_sh = (
        int(round(0.5 * (mpt("left_shoulder", addr_lm)[0] + mpt("right_shoulder", addr_lm)[0]))),
        int(round(0.5 * (mpt("left_shoulder", addr_lm)[1] + mpt("right_shoulder", addr_lm)[1]))),
    )
    addr_head = mpt("nose", addr_lm)
    addr_ankle_y = max(mpt("left_ankle", addr_lm)[1], mpt("right_ankle", addr_lm)[1])

    # Gold vertical pelvis wall line at address hip X
    cv2.line(canvas, (addr_hip[0], max(40, addr_sh[1] - 40)), (addr_hip[0], min(OUT_H - 20, addr_ankle_y + 10)), (48, 196, 244), 2, cv2.LINE_AA)
    # Gold horizontal head-level reference bar at address head Y
    cv2.line(canvas, (addr_head[0] - 58, addr_head[1] - 24), (addr_head[0] + 58, addr_head[1] - 24), (48, 196, 244), 2, cv2.LINE_AA)
    # Magenta/Pink address spine line (compare vs live cyan spine!)
    cv2.line(canvas, addr_hip, addr_sh, (168, 94, 255), 3, cv2.LINE_AA)
    # Magenta/Pink diagonal shoulder-to-opposite-hip torsion line (Slide 1 style)
    cv2.line(canvas, mpt("left_shoulder"), mpt("right_hip"), (168, 94, 255), 2, cv2.LINE_AA)
    cv2.line(canvas, mpt("right_shoulder"), mpt("left_hip"), (168, 94, 255), 2, cv2.LINE_AA)

    # 2. Bright glowing clubhead & hand path curve for current swing
    start_trail = max(swing["frames"]["backswing_start"], f_idx - 45)
    if f_idx > start_trail:
        club_pts = [
            _map_pt(all_frames[k]["clubhead"], src_w, src_h, scale, x0, y0)
            for k in range(start_trail, f_idx + 1)
        ]
        hand_pts = [
            _map_pt(all_frames[k]["hands"], src_w, src_h, scale, x0, y0)
            for k in range(start_trail, f_idx + 1)
        ]
        for k in range(1, len(club_pts)):
            alpha = k / max(len(club_pts), 1)
            col = (
                int(255 * alpha + 60 * (1 - alpha)),
                int(190 * alpha + 80 * (1 - alpha)),
                int(40 * alpha + 245 * (1 - alpha)),
            )
            thickness = max(2, int(2 + 4 * alpha))
            cv2.line(canvas, club_pts[k - 1], club_pts[k], col, thickness, cv2.LINE_AA)
        for k in range(1, len(hand_pts)):
            cv2.line(canvas, hand_pts[k - 1], hand_pts[k], (200, 140, 255), 2, cv2.LINE_AA)

        # Draw club shaft from hands to current clubhead
        cv2.line(canvas, hand_pts[-1], club_pts[-1], CYAN, 3, cv2.LINE_AA)
        cv2.circle(canvas, club_pts[-1], 7, CYAN, -1, cv2.LINE_AA)

    # 3. Skeleton limbs (neon lime)
    for a, b in SKELETON_EDGES:
        cv2.line(canvas, mpt(a), mpt(b), LIME, 3, cv2.LINE_AA)

    # Live spine midline (bright cyan-blue)
    hip_mid = (
        (mpt("left_hip")[0] + mpt("right_hip")[0]) // 2,
        (mpt("left_hip")[1] + mpt("right_hip")[1]) // 2,
    )
    sh_mid = (
        (mpt("left_shoulder")[0] + mpt("right_shoulder")[0]) // 2,
        (mpt("left_shoulder")[1] + mpt("right_shoulder")[1]) // 2,
    )
    cv2.line(canvas, hip_mid, sh_mid, CYAN, 3, cv2.LINE_AA)

    # 4. Joint dots
    for j_name in JOINT_KEYS:
        p = mpt(j_name)
        cv2.circle(canvas, p, 5, (255, 255, 255), -1, cv2.LINE_AA)
        cv2.circle(canvas, p, 5, (30, 30, 30), 1, cv2.LINE_AA)

    # 5. Numbered badges matching Slide 1 (1=spine/pelvis, 2=lead knee, 3=trail knee, 4=head)
    lead_k = mpt("left_knee" if handedness == "right" else "right_knee")
    trail_k = mpt("right_knee" if handedness == "right" else "left_knee")
    head_p = mpt("nose")
    badges = [
        ("1", (hip_mid[0], hip_mid[1] - 12)),
        ("2", (lead_k[0] + 14, lead_k[1])),
        ("3", (trail_k[0] - 14, trail_k[1])),
        ("4", (head_p[0] + 22, head_p[1] - 16)),
    ]
    for txt, (bx, by) in badges:
        cv2.circle(canvas, (bx, by), 13, LIME, -1, cv2.LINE_AA)
        cv2.circle(canvas, (bx, by), 13, (20, 20, 20), 2, cv2.LINE_AA)
        cv2.putText(
            canvas,
            txt,
            (bx - 5, by + 5),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.52,
            (15, 18, 15),
            2,
            cv2.LINE_AA,
        )

    # 6. Ball marker
    if ball is not None:
        bp = _map_pt(ball, src_w, src_h, scale, x0, y0)
        cv2.circle(canvas, bp, 12, AMBER, 2, cv2.LINE_AA)
        cv2.circle(canvas, bp, 4, AMBER, -1, cv2.LINE_AA)


def _draw_sparkline(
    panel: np.ndarray,
    x: int,
    y: int,
    w: int,
    h: int,
    title: str,
    values: list[float],
    curr_rel_idx: int,
    color: tuple[int, int, int],
    y_min: float,
    y_max: float,
) -> None:
    cv2.putText(panel, title, (x, y - 8), cv2.FONT_HERSHEY_SIMPLEX, 0.45, TEXT_MUTED, 1, cv2.LINE_AA)
    cv2.rectangle(panel, (x, y), (x + w, y + h), PANEL_CARD, -1)
    cv2.rectangle(panel, (x, y), (x + w, y + h), BORDER_COL, 1)

    # Zero line
    if y_min < 0 < y_max:
        zy = int(y + h - ((0 - y_min) / (y_max - y_min)) * h)
        cv2.line(panel, (x + 2, zy), (x + w - 2, zy), (58, 52, 46), 1, cv2.LINE_AA)

    n = len(values)
    if n < 2:
        return

    pts = []
    for i, v in enumerate(values):
        px = int(x + 4 + (i / max(n - 1, 1)) * (w - 8))
        vc = max(y_min, min(y_max, v))
        py = int(y + h - 4 - ((vc - y_min) / max(y_max - y_min, 1e-5)) * (h - 8))
        pts.append((px, py))

    upto = min(max(curr_rel_idx + 1, 2), len(pts))
    for i in range(1, upto):
        cv2.line(panel, pts[i - 1], pts[i], color, 2, cv2.LINE_AA)

    # Current playhead vertical marker
    cx = pts[min(curr_rel_idx, len(pts) - 1)][0]
    cy = pts[min(curr_rel_idx, len(pts) - 1)][1]
    cv2.line(panel, (cx, y + 2), (cx, y + h - 2), (120, 120, 220), 1, cv2.LINE_AA)
    cv2.circle(panel, (cx, cy), 4, color, -1, cv2.LINE_AA)


def draw_hud_panel(
    panel: np.ndarray,
    f_metric: dict[str, Any],
    swing: dict[str, Any],
    all_metrics: list[dict[str, Any]],
    total_swings: int,
) -> None:
    """Draw the Slide-1-inspired dark telemetry sidebar (440x1350)."""
    panel[:] = BG_DARK
    cv2.line(panel, (0, 0), (0, OUT_H), BORDER_COL, 2)

    pad = 22
    pw = RIGHT_W - 2 * pad
    y = 38

    # Header
    cv2.putText(panel, "GOLF COACH", (pad, y), cv2.FONT_HERSHEY_SIMPLEX, 0.72, TEXT_WHITE, 2, cv2.LINE_AA)
    sw_label = f"SWING {swing['number']}/{total_swings}" if total_swings > 1 else "LIVE TELEMETRY"
    cv2.putText(panel, sw_label, (RIGHT_W - pad - 145, y), cv2.FONT_HERSHEY_SIMPLEX, 0.48, CYAN, 1, cv2.LINE_AA)
    y += 22

    # 4 Phase pills
    phases = ["address", "backswing", "downswing", "follow"]
    pill_w = (pw - 18) // 4
    curr_phase = f_metric["phase"]
    for idx_p, ph in enumerate(phases):
        px = pad + idx_p * (pill_w + 6)
        active = ph == curr_phase
        bg = BLUE_ACTIVE if active else PANEL_CARD
        fg = (15, 18, 22) if active else TEXT_MUTED
        cv2.rectangle(panel, (px, y), (px + pill_w, y + 32), bg, -1)
        cv2.rectangle(panel, (px, y), (px + pill_w, y + 32), BLUE_ACTIVE if active else BORDER_COL, 1)
        cv2.putText(panel, ph, (px + 8, y + 21), cv2.FONT_HERSHEY_SIMPLEX, 0.42, fg, 1 if not active else 2, cv2.LINE_AA)
    y += 62

    # Sparklines for current swing
    s_start = swing["frames"]["start"]
    s_end = swing["frames"]["end"]
    seg = all_metrics[s_start : s_end + 1]
    rel_idx = max(0, min(f_metric["frame"] - s_start, len(seg) - 1))

    pelvis_series = [m["pelvis_toward_ball_pct"] for m in seg]
    head_series = [m["head_rise_pct"] for m in seg]

    _draw_sparkline(panel, pad, y, pw, 96, "Pelvis toward ball (% of height)", pelvis_series, rel_idx, CYAN, -8.0, 10.0)
    y += 126
    _draw_sparkline(panel, pad, y, pw, 96, "Head rise (% of height)", head_series, rel_idx, LIME, -10.0, 10.0)
    y += 130

    # Live section
    cv2.putText(panel, "Live", (pad, y), cv2.FONT_HERSHEY_SIMPLEX, 0.56, TEXT_MUTED, 1, cv2.LINE_AA)
    y += 14
    cv2.line(panel, (pad, y), (RIGHT_W - pad, y), BORDER_COL, 1)
    y += 28

    live_rows = [
        ("1  Spine forward bend", f"{f_metric['spine_bend_deg']:.0f} deg", LIME),
        ("2  Lead knee", f"{f_metric['lead_knee_deg']:.0f} deg", LIME),
        ("3  Trail knee", f"{f_metric['trail_knee_deg']:.0f} deg", LIME),
        ("4  Head rise", f"{f_metric['head_rise_pct']:+.1f} %", LIME),
        ("   Pelvis toward ball", f"{f_metric['pelvis_toward_ball_pct']:+.1f} %", CYAN),
        ("   Hands above hips", f"{f_metric['hands_above_hips_pct']:.0f} %", TEXT_WHITE),
    ]
    for label, val, col in live_rows:
        cv2.putText(panel, label, (pad, y), cv2.FONT_HERSHEY_SIMPLEX, 0.52, TEXT_WHITE, 1, cv2.LINE_AA)
        cv2.putText(panel, val, (RIGHT_W - pad - 102, y), cv2.FONT_HERSHEY_SIMPLEX, 0.54, col, 2, cv2.LINE_AA)
        y += 34

    y += 12
    # Positions matrix (addr | top | impact)
    cv2.putText(panel, "Positions", (pad, y), cv2.FONT_HERSHEY_SIMPLEX, 0.56, TEXT_MUTED, 1, cv2.LINE_AA)
    col_x = [RIGHT_W - pad - 175, RIGHT_W - pad - 110, RIGHT_W - pad - 48]
    cv2.putText(panel, "addr", (col_x[0], y), cv2.FONT_HERSHEY_SIMPLEX, 0.45, TEXT_MUTED, 1, cv2.LINE_AA)
    cv2.putText(panel, "top", (col_x[1], y), cv2.FONT_HERSHEY_SIMPLEX, 0.45, TEXT_MUTED, 1, cv2.LINE_AA)
    cv2.putText(panel, "imp", (col_x[2], y), cv2.FONT_HERSHEY_SIMPLEX, 0.45, TEXT_MUTED, 1, cv2.LINE_AA)
    y += 12
    cv2.line(panel, (pad, y), (RIGHT_W - pad, y), BORDER_COL, 1)
    y += 28

    f_idx = f_metric["frame"]
    pos = swing["positions"]
    show_addr = f_idx >= swing["frames"]["address"]
    show_top = f_idx >= swing["frames"]["top"]
    show_imp = f_idx >= swing["frames"]["impact"]

    pos_rows = [
        ("Spine bend", "spine_bend_deg", "{:.0f}"),
        ("Lead knee", "lead_knee_deg", "{:.0f}"),
        ("Trail knee", "trail_knee_deg", "{:.0f}"),
        ("Head rise %", "head_rise_pct", "{:+.1f}"),
        ("Pelvis to ball %", "pelvis_toward_ball_pct", "{:+.1f}"),
    ]
    for label, key, fmt in pos_rows:
        cv2.putText(panel, label, (pad, y), cv2.FONT_HERSHEY_SIMPLEX, 0.48, TEXT_MUTED, 1, cv2.LINE_AA)
        vals = [
            fmt.format(pos["address"][key]) if show_addr else "--",
            fmt.format(pos["top"][key]) if show_top else "--",
            fmt.format(pos["impact"][key]) if show_imp else "--",
        ]
        for cx, v in zip(col_x, vals):
            cv2.putText(panel, v, (cx, y), cv2.FONT_HERSHEY_SIMPLEX, 0.48, TEXT_WHITE, 1, cv2.LINE_AA)
        y += 30

    y += 14
    # Tempo
    cv2.putText(panel, "Tempo", (pad, y), cv2.FONT_HERSHEY_SIMPLEX, 0.56, TEXT_MUTED, 1, cv2.LINE_AA)
    if show_imp:
        t_str = f"{swing['tempo']['label']}  ({swing['tempo']['backswing_ms']}/{swing['tempo']['downswing_ms']} ms)"
        cv2.putText(panel, t_str, (pad + 95, y), cv2.FONT_HERSHEY_SIMPLEX, 0.50, CYAN, 2, cv2.LINE_AA)
    else:
        cv2.putText(panel, "waiting...", (pad + 95, y), cv2.FONT_HERSHEY_SIMPLEX, 0.48, TEXT_MUTED, 1, cv2.LINE_AA)
    y += 36

    # Checks
    cv2.putText(panel, "Checks", (pad, y), cv2.FONT_HERSHEY_SIMPLEX, 0.56, TEXT_MUTED, 1, cv2.LINE_AA)
    y += 12
    cv2.line(panel, (pad, y), (RIGHT_W - pad, y), BORDER_COL, 1)
    y += 28

    for chk in swing["evaluation"]["checks"]:
        passed = chk["passed"]
        col = GREEN_OK if passed else RED_BAD
        if not show_imp:
            col = (80, 75, 70)
        cv2.rectangle(panel, (pad, y - 13), (pad + 14, y + 1), col, -1)
        cv2.putText(panel, chk["label"], (pad + 24, y), cv2.FONT_HERSHEY_SIMPLEX, 0.46, TEXT_WHITE, 1, cv2.LINE_AA)
        detail = chk["detail"] if show_imp else "--"
        cv2.putText(panel, detail, (RIGHT_W - pad - 68, y), cv2.FONT_HERSHEY_SIMPLEX, 0.46, col if show_imp else TEXT_MUTED, 1, cv2.LINE_AA)
        y += 32


def _draw_result_flash(left_canvas: np.ndarray, swing: dict[str, Any]) -> None:
    """Flash the swing grade banner for ~1 second after finish."""
    grade = swing["evaluation"]["grade"]
    score = swing["evaluation"]["score"]
    badge_col = GREEN_OK if grade == "Good" else (AMBER if grade == "Okay" else RED_BAD)

    overlay = left_canvas.copy()
    y0, y1 = OUT_H - 220, OUT_H - 95
    cv2.rectangle(overlay, (24, y0), (LEFT_W - 24, y1), (18, 16, 14), -1)
    cv2.addWeighted(overlay, 0.82, left_canvas, 0.18, 0, left_canvas)
    cv2.rectangle(left_canvas, (24, y0), (LEFT_W - 24, y1), badge_col, 3)

    cv2.putText(
        left_canvas,
        f"SWING #{swing['number']}  •  {grade.upper()} ({score}/100)",
        (44, y0 + 50),
        cv2.FONT_HERSHEY_SIMPLEX,
        0.82,
        badge_col,
        2,
        cv2.LINE_AA,
    )
    plan = swing["evaluation"].get("improvement_plan") or {}
    lead_cue = ""
    if plan.get("actions"):
        lead_cue = plan["actions"][0].get("cue", "")
    cv2.putText(
        left_canvas,
        f"Tempo {swing['tempo']['label']}  |  Spine {swing['summary']['spine_delta_impact_deg']:.1f} deg  |  Head {swing['summary']['head_vertical_range_in']:.1f} in",
        (44, y0 + 82),
        cv2.FONT_HERSHEY_SIMPLEX,
        0.46,
        TEXT_WHITE,
        1,
        cv2.LINE_AA,
    )
    if lead_cue:
        cv2.putText(
            left_canvas,
            lead_cue[:54],
            (44, y0 + 110),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.44,
            AMBER,
            1,
            cv2.LINE_AA,
        )


def _draw_running_scoreboard(left_canvas: np.ndarray, completed_counts: dict[str, int], curr_num: int, total: int) -> None:
    overlay = left_canvas.copy()
    cv2.rectangle(overlay, (16, 16), (345, 76), (18, 16, 14), -1)
    cv2.addWeighted(overlay, 0.78, left_canvas, 0.22, 0, left_canvas)
    cv2.rectangle(left_canvas, (16, 16), (345, 76), BORDER_COL, 1)
    cv2.putText(
        left_canvas,
        f"SESSION  SWING {curr_num}/{total}",
        (28, 39),
        cv2.FONT_HERSHEY_SIMPLEX,
        0.46,
        CYAN,
        1,
        cv2.LINE_AA,
    )
    cv2.putText(
        left_canvas,
        f"GOOD {completed_counts['Good']}   OKAY {completed_counts['Okay']}   POOR {completed_counts['Poor']}",
        (28, 64),
        cv2.FONT_HERSHEY_SIMPLEX,
        0.52,
        TEXT_WHITE,
        2,
        cv2.LINE_AA,
    )


def _build_session_summary_card(analysis: dict[str, Any]) -> np.ndarray:
    """Full 1080x1350 end summary card for multi-swing practice sessions."""
    card = np.zeros((OUT_H, OUT_W, 3), dtype=np.uint8)
    card[:] = BG_DARK
    sess = analysis["session"]
    counts = sess["counts"]

    cv2.putText(card, "PRACTICE SESSION SUMMARY", (70, 120), cv2.FONT_HERSHEY_SIMPLEX, 1.35, TEXT_WHITE, 3, cv2.LINE_AA)
    cv2.line(card, (70, 148), (OUT_W - 70, 148), CYAN, 2)

    # Big stat boxes
    boxes = [
        ("TOTAL SWINGS", str(sess["total_swings"]), CYAN),
        ("GOOD", str(counts["Good"]), GREEN_OK),
        ("OKAY", str(counts["Okay"]), AMBER),
        ("POOR", str(counts["Poor"]), RED_BAD),
    ]
    bw = 215
    for idx, (lbl, val, col) in enumerate(boxes):
        bx = 70 + idx * (bw + 26)
        cv2.rectangle(card, (bx, 200), (bx + bw, 350), PANEL_CARD, -1)
        cv2.rectangle(card, (bx, 200), (bx + bw, 350), col, 2)
        cv2.putText(card, lbl, (bx + 20, 240), cv2.FONT_HERSHEY_SIMPLEX, 0.55, TEXT_MUTED, 1, cv2.LINE_AA)
        cv2.putText(card, val, (bx + 20, 320), cv2.FONT_HERSHEY_SIMPLEX, 1.8, col, 3, cv2.LINE_AA)

    y = 430
    cv2.putText(
        card,
        f"Best Good Streak: {sess['best_streak']}    |    Good Rate: {sess['good_pct']}%",
        (70, y),
        cv2.FONT_HERSHEY_SIMPLEX,
        0.85,
        TEXT_WHITE,
        2,
        cv2.LINE_AA,
    )
    y += 70

    # Best vs Worst
    cv2.putText(card, "BEST VS WORST SWING", (70, y), cv2.FONT_HERSHEY_SIMPLEX, 0.72, CYAN, 2, cv2.LINE_AA)
    y += 42
    for line in _wrap_text(sess["best_vs_worst"], 58):
        cv2.putText(card, line, (70, y), cv2.FONT_HERSHEY_SIMPLEX, 0.68, TEXT_WHITE, 1, cv2.LINE_AA)
        y += 38

    drift = sess.get("drift")
    if drift:
        y += 36
        cv2.putText(
            card,
            f"FATIGUE CHECK (FIRST {drift['window_size']} VS LAST {drift['window_size']})",
            (70, y),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.72,
            LIME,
            2,
            cv2.LINE_AA,
        )
        y += 46
        cv2.putText(
            card,
            f"Avg Score: {drift['first_avg_score']} -> {drift['last_avg_score']} ({drift['score_delta']:+.1f} pts)",
            (70, y),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.75,
            TEXT_WHITE,
            2,
            cv2.LINE_AA,
        )
        y += 42
        cv2.putText(
            card,
            f"Avg Tempo: {drift['first_avg_tempo']:.2f}:1 -> {drift['last_avg_tempo']:.2f}:1   |   Spine shift: {drift['first_avg_spine_delta']} -> {drift['last_avg_spine_delta']} deg",
            (70, y),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.62,
            TEXT_MUTED,
            1,
            cv2.LINE_AA,
        )
        y += 48
        for line in _wrap_text(drift["verdict"], 58):
            cv2.putText(card, line, (70, y), cv2.FONT_HERSHEY_SIMPLEX, 0.68, LIME, 2, cv2.LINE_AA)
            y += 38

    return card


def _wrap_text(text: str, max_chars: int) -> list[str]:
    words = text.split()
    lines: list[str] = []
    curr = ""
    for w in words:
        if len(curr) + len(w) + 1 <= max_chars:
            curr = (curr + " " + w).strip()
        else:
            if curr:
                lines.append(curr)
            curr = w
    if curr:
        lines.append(curr)
    return lines


def export_verification_frames(
    video_path: Path,
    analysis: dict[str, Any],
    out_dir: Path,
) -> list[str]:
    """Export 3 annotated verification JPG frames (Address, Top, Impact) of Swing 1."""
    out_dir.mkdir(parents=True, exist_ok=True)
    swing = analysis["swings"][0]
    targets = [
        ("address", swing["frames"]["address"]),
        ("top", swing["frames"]["top"]),
        ("impact", swing["frames"]["impact"]),
    ]
    cap = cv2.VideoCapture(str(video_path))
    if not cap.isOpened():
        return []
    src_w = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
    src_h = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    scale, x0, y0 = _compute_crop_transform(src_w, src_h, analysis["frames"], LEFT_W, OUT_H)

    saved: list[str] = []
    for label, f_idx in targets:
        cap.set(cv2.CAP_PROP_POS_FRAMES, f_idx)
        ok, frame = cap.read()
        if not ok:
            continue
        resized = cv2.resize(frame, (int(round(src_w * scale)), int(round(src_h * scale))), interpolation=cv2.INTER_LINEAR)
        ix0, iy0 = int(round(x0)), int(round(y0))
        crop = resized[iy0 : iy0 + OUT_H, ix0 : ix0 + LEFT_W].copy()
        if crop.shape[0] != OUT_H or crop.shape[1] != LEFT_W:
            crop = cv2.resize(crop, (LEFT_W, OUT_H))
        draw_pose_overlay(
            crop,
            analysis["frames"][f_idx],
            analysis["frames"],
            swing,
            analysis.get("ball"),
            analysis["meta"]["handedness"],
            src_w,
            src_h,
            scale,
            x0,
            y0,
        )
        cv2.rectangle(crop, (16, 16), (220, 62), (18, 16, 14), -1)
        cv2.putText(crop, label.upper(), (30, 48), cv2.FONT_HERSHEY_SIMPLEX, 0.85, LIME, 2, cv2.LINE_AA)
        fname = f"check_{label}.jpg"
        cv2.imwrite(str(out_dir / fname), crop, [int(cv2.IMWRITE_JPEG_QUALITY), 88])
        saved.append(fname)
    cap.release()
    return saved


def render_coach_mp4(
    video_path: Path,
    analysis: dict[str, Any],
    output_mp4: Path,
    progress_cb: Callable[[float, str], None] | None = None,
) -> Path:
    """Render the full 1080x1350 coach MP4 with skeleton overlay and dark telemetry HUD."""
    output_mp4.parent.mkdir(parents=True, exist_ok=True)
    cap = cv2.VideoCapture(str(video_path))
    if not cap.isOpened():
        raise RuntimeError(f"Could not open video for rendering: {video_path}")

    src_w = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
    src_h = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    fps = float(analysis["video"]["fps"] or 30.0)
    total_frames = len(analysis["frames"])
    swings = analysis["swings"]
    all_metrics = analysis["frame_metrics"]
    handedness = analysis["meta"]["handedness"]
    ball = analysis.get("ball")

    scale, x0, y0 = _compute_crop_transform(src_w, src_h, analysis["frames"], LEFT_W, OUT_H)
    scaled_w = int(round(src_w * scale))
    scaled_h = int(round(src_h * scale))
    ix0, iy0 = int(round(x0)), int(round(y0))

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
        f"{OUT_W}x{OUT_H}",
        "-r",
        f"{fps:.3f}",
        "-i",
        "-",
        "-c:v",
        "libx264",
        "-preset",
        "fast",
        "-crf",
        "21",
        "-pix_fmt",
        "yuv420p",
        "-movflags",
        "+faststart",
        str(output_mp4),
    ]
    proc = subprocess.Popen(ffmpeg_cmd, stdin=subprocess.PIPE, stderr=subprocess.PIPE)
    assert proc.stdin is not None

    out_frame = np.zeros((OUT_H, OUT_W, 3), dtype=np.uint8)
    right_panel = np.zeros((OUT_H, RIGHT_W, 3), dtype=np.uint8)
    flash_len = int(round(fps * 1.0))

    completed_counts = {"Good": 0, "Okay": 0, "Poor": 0}
    counted_swings: set[int] = set()

    try:
        for i in range(total_frames):
            ok, frame = cap.read()
            if not ok:
                break

            resized = cv2.resize(frame, (scaled_w, scaled_h), interpolation=cv2.INTER_LINEAR)
            left_crop = resized[iy0 : iy0 + OUT_H, ix0 : ix0 + LEFT_W].copy()
            if left_crop.shape[0] != OUT_H or left_crop.shape[1] != LEFT_W:
                left_crop = cv2.resize(left_crop, (LEFT_W, OUT_H))

            fm = all_metrics[i]
            sw = swings[fm["swing_index"]]

            if i >= sw["frames"]["impact"] and sw["index"] not in counted_swings:
                counted_swings.add(sw["index"])
                completed_counts[sw["evaluation"]["grade"]] += 1

            draw_pose_overlay(
                left_crop,
                analysis["frames"][i],
                analysis["frames"],
                sw,
                ball,
                handedness,
                src_w,
                src_h,
                scale,
                x0,
                y0,
            )

            if len(swings) > 1:
                _draw_running_scoreboard(left_crop, completed_counts, sw["number"], len(swings))

            # Flash swing result for 1 second after finish
            fin_f = sw["frames"]["finish"]
            if fin_f <= i <= fin_f + flash_len:
                _draw_result_flash(left_crop, sw)

            draw_hud_panel(right_panel, fm, sw, all_metrics, len(swings))

            out_frame[:, :LEFT_W] = left_crop
            out_frame[:, LEFT_W:] = right_panel
            proc.stdin.write(out_frame.tobytes())

            if progress_cb and i % max(1, total_frames // 25) == 0:
                progress_cb(i / max(total_frames, 1), f"Rendering coach MP4 ({i}/{total_frames})...")

        # Append 2.5s session summary card for multi-swing sessions
        if len(swings) > 1:
            card = _build_session_summary_card(analysis)
            card_bytes = card.tobytes()
            for _ in range(int(round(fps * 2.5))):
                proc.stdin.write(card_bytes)

        proc.stdin.close()
        stderr_data = proc.stderr.read().decode("utf-8", errors="ignore") if proc.stderr else ""
        ret = proc.wait()
        if ret != 0:
            raise RuntimeError(f"ffmpeg render failed: {stderr_data[-500:]}")
    finally:
        cap.release()

    return output_mp4
