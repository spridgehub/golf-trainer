"""Curated golf biomechanics benchmarks, pro style matching, and plain-English coaching."""

from __future__ import annotations
from typing import Any


COACHING_SOURCES = [
    {
        "name": "Titleist Performance Institute (TPI)",
        "focus": "Posture, spine angle retention, early extension, and lower-body stability",
    },
    {
        "name": "GEARS Golf 3D / PGA Tour Biomechanics",
        "focus": "Address-to-impact kinematics, head stability, and knee flex profiles",
    },
    {
        "name": "Tour Tempo (John Novosel)",
        "focus": "Backswing-to-downswing timing ratio (~3:1 tour standard)",
    },
]


MALE_PRO_PROFILES = [
    {
        "name": "Rory McIlroy",
        "tour": "PGA Tour",
        "archetype": "Athletic, dynamic tempo with strong posture retention",
        "spine_addr": 34.0,
        "spine_delta": 2.0,
        "trail_knee_top": 158.0,
        "head_move_pct": 2.2,
        "pelvis_toward_pct": 1.4,
        "tempo": 2.9,
        "why_template": (
            "Your athletic knee flex and crisp {tempo:.1f}:1 rhythm echo Rory's dynamic transition. "
            "Like McIlroy, keeping your chest over the ball through impact unlocks effortless speed."
        ),
    },
    {
        "name": "Collin Morikawa",
        "tour": "PGA Tour",
        "archetype": "Ultra-stable head and repeatable iron-striker posture",
        "spine_addr": 35.0,
        "spine_delta": 1.8,
        "trail_knee_top": 160.0,
        "head_move_pct": 1.4,
        "pelvis_toward_pct": 1.0,
        "tempo": 3.0,
        "why_template": (
            "Your quiet head ({head_in:.1f}\" shift) and steady spine angle resemble Collin Morikawa's compact, repeatable motion. "
            "That stillness makes centered contact much easier swing after swing."
        ),
    },
    {
        "name": "Fred Couples",
        "tour": "PGA Tour",
        "archetype": "Silky, unhurried backswing tempo and tall posture",
        "spine_addr": 28.0,
        "spine_delta": 3.0,
        "trail_knee_top": 164.0,
        "head_move_pct": 2.5,
        "pelvis_toward_pct": 2.0,
        "tempo": 3.4,
        "why_template": (
            "Your taller address posture ({spine_addr:.0f}° bend) and unhurried {tempo:.1f}:1 rhythm mirror Fred Couples' smooth tempo. "
            "Letting the club drop naturally from the top keeps that easy power working for you."
        ),
    },
    {
        "name": "Jon Rahm",
        "tour": "PGA Tour",
        "archetype": "Compact, snappy transition with firm lower body",
        "spine_addr": 36.0,
        "spine_delta": 2.5,
        "trail_knee_top": 154.0,
        "head_move_pct": 1.9,
        "pelvis_toward_pct": 1.5,
        "tempo": 2.5,
        "why_template": (
            "Your brisk {tempo:.1f}:1 tempo and sturdy knee flex look a lot like Jon Rahm's compact, powerful move. "
            "Short, connected swings like this stay very consistent under pressure."
        ),
    },
    {
        "name": "Tiger Woods",
        "tour": "PGA Tour",
        "archetype": "Strong lower-body brace and decisive lead-leg post-up",
        "spine_addr": 34.0,
        "spine_delta": 2.2,
        "trail_knee_top": 155.0,
        "head_move_pct": 2.8,
        "pelvis_toward_pct": 1.1,
        "tempo": 3.0,
        "why_template": (
            "Your sturdy trail-knee brace ({trail_knee:.0f}° at top) and committed downswing transition channel classic Tiger Woods fundamentals. "
            "Holding your spine tilt as your lead leg firms up gives you crisp compression."
        ),
    },
    {
        "name": "Scottie Scheffler",
        "tour": "PGA Tour",
        "archetype": "Balanced tempo with athletic lower-body drive through impact",
        "spine_addr": 33.0,
        "spine_delta": 2.4,
        "trail_knee_top": 156.0,
        "head_move_pct": 2.1,
        "pelvis_toward_pct": 1.3,
        "tempo": 3.1,
        "why_template": (
            "Your steady {tempo:.1f}:1 rhythm and strong lower-body drive mirror Scottie Scheffler's athletic sequence. "
            "Staying centered over the ball while letting your legs lead creates tour-level ball striking."
        ),
    },
]

FEMALE_PRO_PROFILES = [
    {
        "name": "Nelly Korda",
        "tour": "LPGA Tour",
        "archetype": "Textbook balanced 3:1 tempo and classic athletic angles",
        "spine_addr": 32.0,
        "spine_delta": 1.9,
        "trail_knee_top": 158.0,
        "head_move_pct": 1.7,
        "pelvis_toward_pct": 1.2,
        "tempo": 3.05,
        "why_template": (
            "Your balanced {tempo:.1f}:1 rhythm and clean {spine_addr:.0f}° address posture reflect Nelly Korda's textbook LPGA symmetry. "
            "Everything moves together effortlessly without forcing speed from the arms."
        ),
    },
    {
        "name": "Lydia Ko",
        "tour": "LPGA Tour",
        "archetype": "Ultra-quiet head and smooth, repeatable precision tempo",
        "spine_addr": 31.0,
        "spine_delta": 1.8,
        "trail_knee_top": 161.0,
        "head_move_pct": 1.3,
        "pelvis_toward_pct": 1.0,
        "tempo": 3.2,
        "why_template": (
            "Your quiet head ({head_in:.1f}\" shift) and unhurried {tempo:.1f}:1 rhythm resemble Lydia Ko's ultra-repeatable motion. "
            "That calm center makes flushing irons and wedges feel automatic."
        ),
    },
    {
        "name": "Jin Young Ko",
        "tour": "LPGA Tour",
        "archetype": "Rock-solid spine retention and crisp iron compression",
        "spine_addr": 34.0,
        "spine_delta": 1.6,
        "trail_knee_top": 155.0,
        "head_move_pct": 1.5,
        "pelvis_toward_pct": 1.1,
        "tempo": 3.0,
        "why_template": (
            "Your disciplined spine hold and sturdy trail-knee flex ({trail_knee:.0f}° at top) channel Jin Young Ko's metronomic ball-striking. "
            "Holding your posture through impact keeps your dispersion tight."
        ),
    },
    {
        "name": "Brooke Henderson",
        "tour": "LPGA Tour",
        "archetype": "Dynamic, athletic power move with brisk transition",
        "spine_addr": 35.0,
        "spine_delta": 2.6,
        "trail_knee_top": 151.0,
        "head_move_pct": 2.5,
        "pelvis_toward_pct": 1.6,
        "tempo": 2.65,
        "why_template": (
            "Your energetic {tempo:.1f}:1 tempo and athletic knee flex mirror Brooke Henderson's dynamic power move. "
            "Pairing that brisk transition with a steady chest over the ball maximizes distance."
        ),
    },
    {
        "name": "Annika Sörenstam",
        "tour": "LPGA Hall of Fame",
        "archetype": "Classic, smooth tempo with effortless posture stability",
        "spine_addr": 29.0,
        "spine_delta": 2.1,
        "trail_knee_top": 162.0,
        "head_move_pct": 1.9,
        "pelvis_toward_pct": 1.3,
        "tempo": 3.3,
        "why_template": (
            "Your poised {spine_addr:.0f}° setup and smooth {tempo:.1f}:1 rhythm recall Annika Sörenstam's timeless fundamentals. "
            "Staying balanced from start to finish makes your swing hold up on every hole."
        ),
    },
    {
        "name": "Charley Hull",
        "tour": "LPGA Tour",
        "archetype": "Fast, fearless tempo with strong lower-body turn",
        "spine_addr": 33.0,
        "spine_delta": 2.4,
        "trail_knee_top": 154.0,
        "head_move_pct": 2.2,
        "pelvis_toward_pct": 1.5,
        "tempo": 2.55,
        "why_template": (
            "Your snappy {tempo:.1f}:1 rhythm and committed lower-body coil resemble Charley Hull's athletic, aggressive strike. "
            "Keeping your hips back through the ball lets you swing freely with control."
        ),
    },
]


def _rate_band(
    value: float,
    green_lo: float,
    green_hi: float,
    yellow_lo: float,
    yellow_hi: float,
) -> str:
    if green_lo <= value <= green_hi:
        return "green"
    if yellow_lo <= value <= yellow_hi:
        return "yellow"
    return "red"


def evaluate_swing_vs_pros(swing: dict[str, Any], gender: str = "male") -> dict[str, Any]:
    """Compare a single swing's metrics against male (PGA) or female (LPGA) benchmarks."""
    is_female = str(gender).lower() == "female"
    tour_label = "LPGA Pro" if is_female else "PGA Pro"
    amateur_label = "Women's Am" if is_female else "Men's Am"
    pro_pool = FEMALE_PRO_PROFILES if is_female else MALE_PRO_PROFILES

    pos = swing["positions"]
    addr = pos["address"]
    top = pos["top"]
    impact = pos["impact"]

    spine_addr = float(addr["spine_bend_deg"])
    spine_top = float(top["spine_bend_deg"])
    spine_impact = float(impact["spine_bend_deg"])
    spine_delta_impact = abs(spine_impact - spine_addr)
    spine_delta_top = abs(spine_top - spine_addr)

    trail_knee_top = float(top["trail_knee_deg"])
    lead_knee_impact = float(impact["lead_knee_deg"])

    head_range_pct = float(swing["summary"]["head_vertical_range_pct"])
    head_range_in = float(swing["summary"]["head_vertical_range_in"])

    pelvis_impact_pct = float(impact["pelvis_toward_ball_pct"])
    pelvis_max_pct = float(swing["summary"]["pelvis_max_toward_pct"])
    pelvis_max_in = float(swing["summary"]["pelvis_max_toward_in"])

    tempo = float(swing["tempo"]["ratio"])

    spine_pro_str = "28–36°" if is_female else "30–38°"
    spine_g_lo, spine_g_hi = (26, 38) if is_female else (28, 40)
    trail_pro_str = "148–166°" if is_female else "150–168°"
    trail_g_lo, trail_g_hi = (144, 168) if is_female else (146, 169)
    head_pro_str = "≤ 2.0 in (≤ 3.1%)" if is_female else "≤ 2.2 in (≤ 3.2%)"
    tempo_pro_str = "2.9–3.3 : 1" if is_female else "2.8–3.2 : 1"
    tempo_g_lo, tempo_g_hi = (2.7, 3.5) if is_female else (2.6, 3.4)

    rows = [
        {
            "metric": "Spine forward bend (address)",
            "yours": f"{spine_addr:.0f}°",
            "amateur": "20–44°" if is_female else "20–45°",
            "pro": spine_pro_str,
            "status": _rate_band(spine_addr, spine_g_lo, spine_g_hi, 21, 45),
            "source": "TPI",
            "raw": spine_addr,
            "key": "spine_addr",
        },
        {
            "metric": "Spine bend held (addr → impact)",
            "yours": f"{spine_delta_impact:.1f}° shift",
            "amateur": "6–13° shift" if is_female else "7–14° shift",
            "pro": "≤ 4.5° shift",
            "status": _rate_band(spine_delta_impact, 0, 5.0, 0, 9.0),
            "source": "TPI / GEARS",
            "raw": spine_delta_impact,
            "key": "spine_hold",
        },
        {
            "metric": "Trail knee flex (top)",
            "yours": f"{trail_knee_top:.0f}°",
            "amateur": "169–178° (locked)",
            "pro": trail_pro_str,
            "status": _rate_band(trail_knee_top, trail_g_lo, trail_g_hi, 138, 174),
            "source": "TPI",
            "raw": trail_knee_top,
            "key": "trail_knee_top",
        },
        {
            "metric": "Lead knee post-up (impact)",
            "yours": f"{lead_knee_impact:.0f}°",
            "amateur": "142–158°",
            "pro": "160–175°" if is_female else "162–176°",
            "status": _rate_band(lead_knee_impact, 156 if is_female else 158, 177, 146, 180),
            "source": "GEARS 3D",
            "raw": lead_knee_impact,
            "key": "lead_knee_impact",
        },
        {
            "metric": "Head stability (vertical range)",
            "yours": f"{head_range_in:.1f} in ({head_range_pct:.1f}%)",
            "amateur": "3.2–5.5 in" if is_female else "3.5–6.0 in",
            "pro": head_pro_str,
            "status": _rate_band(head_range_pct, 0, 3.6, 0, 6.0),
            "source": "GEARS 3D",
            "raw": head_range_pct,
            "key": "head_stability",
        },
        {
            "metric": "Pelvis toward ball (early ext.)",
            "yours": f"+{pelvis_max_pct:.1f}% ({pelvis_max_in:.1f} in)",
            "amateur": "+4.0–7.5%",
            "pro": "≤ +2.2%",
            "status": _rate_band(pelvis_max_pct, -3.0, 2.5, -5.0, 4.5),
            "source": "TPI",
            "raw": pelvis_max_pct,
            "key": "pelvis_extension",
        },
        {
            "metric": "Swing tempo (back : down)",
            "yours": f"{tempo:.2f} : 1",
            "amateur": "2.2–2.6 : 1" if is_female else "2.1–2.5 : 1",
            "pro": tempo_pro_str,
            "status": _rate_band(tempo, tempo_g_lo, tempo_g_hi, 2.1, 4.0),
            "source": "Tour Tempo",
            "raw": tempo,
            "key": "tempo",
        },
    ]

    # Live checks shown in the right-hand HUD panel (Slide 1 style)
    checks = [
        {
            "label": "Trail knee keeps flex at top",
            "passed": 144 <= trail_knee_top <= 170,
            "detail": f"{trail_knee_top:.0f}°",
        },
        {
            "label": "Spine bend held at top",
            "passed": spine_delta_top <= 6.0,
            "detail": f"{spine_top - spine_addr:+.0f}°",
        },
        {
            "label": "Spine bend held at impact",
            "passed": spine_delta_impact <= 6.0,
            "detail": f"{spine_impact - spine_addr:+.0f}°",
        },
        {
            "label": "Head stays steady",
            "passed": head_range_pct <= 4.0,
            "detail": f"{head_range_in:.1f} in",
        },
        {
            "label": "No early extension",
            "passed": pelvis_impact_pct <= 2.8,
            "detail": f"{pelvis_impact_pct:+.1f}%",
        },
        {
            "label": "Tempo near 3:1",
            "passed": 2.5 <= tempo <= 3.5,
            "detail": f"{tempo:.1f}:1",
        },
    ]

    # Score (0-100) and grade (Good / Okay / Poor)
    score_map = {"green": 100, "yellow": 68, "red": 32}
    score = round(sum(score_map[r["status"]] for r in rows) / len(rows))
    if score >= 80:
        grade = "Good"
    elif score >= 60:
        grade = "Okay"
    else:
        grade = "Poor"

    # Closest Pro match (filtered to PGA Tour for male, LPGA Tour for female)
    best_pro = None
    best_dist = float("inf")
    for p in pro_pool:
        dist = (
            abs(spine_addr - p["spine_addr"]) / 10.0
            + abs(spine_delta_impact - p["spine_delta"]) / 4.0
            + abs(trail_knee_top - p["trail_knee_top"]) / 12.0
            + abs(head_range_pct - p["head_move_pct"]) / 2.5
            + abs(pelvis_max_pct - p["pelvis_toward_pct"]) / 2.5
            + abs(tempo - p["tempo"]) / 0.6
        )
        if dist < best_dist:
            best_dist = dist
            best_pro = p

    assert best_pro is not None
    pro_match = {
        "name": best_pro["name"],
        "tour": best_pro.get("tour", tour_label),
        "archetype": best_pro["archetype"],
        "explanation": best_pro["why_template"].format(
            tempo=tempo,
            spine_addr=spine_addr,
            head_in=head_range_in,
            trail_knee=trail_knee_top,
        ),
    }

    # 2 Strong points + 1 Top fix (plain beginner-friendly words, no medical advice)
    strength_copy = {
        "spine_addr": f"Balanced setup posture ({spine_addr:.0f}° forward bend) puts your arms in a natural hanging position.",
        "spine_hold": f"You hold your spine angle nicely through impact (only {spine_delta_impact:.1f}° change), helping solid contact.",
        "trail_knee_top": f"Your trail knee keeps athletic flex ({trail_knee_top:.0f}°) at the top instead of locking straight.",
        "lead_knee_impact": f"Your lead leg firms up cleanly into impact ({lead_knee_impact:.0f}°), creating a solid brace to swing against.",
        "head_stability": f"Very steady head height ({head_range_in:.1f}\" total movement), which keeps the bottom of your swing consistent.",
        "pelvis_extension": f"Your hips stay back nicely through impact (+{pelvis_max_pct:.1f}%), giving your arms plenty of room.",
        "tempo": f"Smooth {tempo:.2f}:1 swing rhythm — right in the tour sweet spot for timing and balance.",
    }

    fix_copy = {
        "pelvis_extension": (
            "Keep your hips back through impact: your pelvis moves toward the ball by "
            f"+{pelvis_max_pct:.1f}% ({pelvis_max_in:.1f}\"). Practice slow swings with your glutes lightly touching a chair or alignment rod behind you through impact."
        ),
        "spine_hold": (
            f"Stay in your posture through the ball: your spine angle changes by {spine_delta_impact:.1f}° by impact. "
            "Feel your chest stay pointed down at the tee until after the club passes the ball."
        ),
        "head_stability": (
            f"Quiet your head movement ({head_range_in:.1f}\" vertical shift). "
            "Try half-speed swings focusing on keeping your eyes the same distance from the ball until impact."
        ),
        "trail_knee_top": (
            f"Keep a soft bend in your trail knee at the top ({trail_knee_top:.0f}° now). "
            "Instead of locking it straight, feel like you're rotating your trail hip back while keeping slight athletic flex."
        ),
        "tempo": (
            f"Smooth out your tempo ({tempo:.2f}:1 now vs 3:1 tour average). "
            + (
                "Your downswing is a bit rushed — count '1-2-3' on the backswing and '4' through impact."
                if tempo < 2.6
                else "Avoid pausing too long at the top — let the club flow smoothly into a crisp '1-2-3, 4' rhythm."
            )
        ),
        "spine_addr": (
            f"Dial in your setup tilt ({spine_addr:.0f}° now, aim for ~32–36°). "
            "Hinge slightly from the hips with soft knees so your arms hang straight down under your shoulders."
        ),
        "lead_knee_impact": (
            f"Brace your lead leg through impact ({lead_knee_impact:.0f}° now). "
            "As you start down, push gently into the ground with your lead foot so your lead leg firms up as the club arrives."
        ),
    }

    greens = [r for r in rows if r["status"] == "green"]
    yellows = [r for r in rows if r["status"] == "yellow"]
    reds = [r for r in rows if r["status"] == "red"]

    strong_candidates = greens + yellows
    strong_points = [strength_copy[r["key"]] for r in strong_candidates[:2]]
    if len(strong_points) < 2:
        strong_points.append("You completed a full, balanced swing sequence from address to finish.")

    # Prioritize highest-impact fix among reds, then yellows
    fix_priority = [
        "pelvis_extension",
        "spine_hold",
        "head_stability",
        "tempo",
        "trail_knee_top",
        "spine_addr",
        "lead_knee_impact",
    ]
    top_fix = "Your core numbers are all in the pro window — focus on repeating this same rhythm at 80% effort."
    primary_key = "tempo"
    for bucket in (reds, yellows):
        by_key = {r["key"]: r for r in bucket}
        found = False
        for k in fix_priority:
            if k in by_key:
                top_fix = fix_copy[k]
                primary_key = k
                found = True
                break
        if found:
            break

    improvement_plan = _build_improvement_plan(rows, primary_key, {
        "spine_addr": spine_addr,
        "spine_delta": spine_delta_impact,
        "trail_knee_top": trail_knee_top,
        "lead_knee_impact": lead_knee_impact,
        "head_in": head_range_in,
        "head_pct": head_range_pct,
        "pelvis_pct": pelvis_max_pct,
        "pelvis_in": pelvis_max_in,
        "tempo": tempo,
    })

    return {
        "score": score,
        "grade": grade,
        "gender": "female" if is_female else "male",
        "tour_label": tour_label,
        "amateur_label": amateur_label,
        "table": rows,
        "checks": checks,
        "pro_match": pro_match,
        "strong_points": strong_points,
        "top_fix": top_fix,
        "improvement_plan": improvement_plan,
        "sources": COACHING_SOURCES,
    }


def _build_improvement_plan(
    rows: list[dict[str, Any]],
    primary_key: str,
    vals: dict[str, float],
) -> dict[str, Any]:
    """Generate explicit ways to improve + structured range training routine & prompts."""
    catalog: dict[str, dict[str, Any]] = {
        "pelvis_extension": {
            "title": "Eliminate Early Extension (Keep Hips Back)",
            "what_happens": f"Your pelvis shifts +{vals['pelvis_pct']:.1f}% ({vals['pelvis_in']:.1f}\") toward the ball by impact (pro target: ≤ +2.2%).",
            "ball_flight_impact": "Crowds your hands through the hitting zone, leading to thin shots, heel contact, or a sudden block/hook.",
            "how_to_fix": [
                "At address, feel your weight balanced over the balls of your feet — not back on your heels.",
                "Start the downswing by pushing your lead hip straight back behind you instead of thrusting toward the ball.",
                "Keep your chest pointed at the turf until your trail arm straightens past impact.",
            ],
            "drill_name": "Chair / Bag Glute-Wall Drill",
            "reps": "3 sets × 10 slow-motion swings (then 5 half-speed balls)",
            "cue": "Prompt: \"Lead hip back to the wall — leave room for the hands.\"",
            "target_metric": "Pelvis toward ball ≤ +2.2% on your next recorded clip",
        },
        "spine_hold": {
            "title": "Hold Your Spine Angle Through Impact",
            "what_happens": f"Your spine angle changes by {vals['spine_delta']:.1f}° from address to impact (pro target: ≤ 4.5°).",
            "ball_flight_impact": "Lifting out of posture raises the low point of your arc, causing topped irons and inconsistent strike height.",
            "how_to_fix": [
                "Keep the magenta address spine line as your mental rail — stay on that same tilt through impact.",
                "Avoid trying to 'help' the ball into the air; let the club loft lift it.",
                "Hold your chest down for a split second after contact before rotating up to finish.",
            ],
            "drill_name": "Crossed-Arms Chest-to-Ball Turn",
            "reps": "3 sets × 12 reps without a ball, then 10 punch 7-irons",
            "cue": "Prompt: \"Cover the ball with your chest — stay down through the strike.\"",
            "target_metric": "Spine bend shift ≤ 4.5° from address to impact",
        },
        "head_stability": {
            "title": "Quiet Vertical Head Movement",
            "what_happens": f"Your head moves {vals['head_in']:.1f}\" ({vals['head_pct']:.1f}% of height) vertically during the swing (pro target: ≤ 2.2\").",
            "ball_flight_impact": "Excessive bobbing shifts your swing bottom unpredictably, producing alternating fat and thin strikes.",
            "how_to_fix": [
                "Rotate your shoulders around a steady spine instead of swaying or dipping down on the backswing.",
                "Keep your chin up off your chest at setup so your lead shoulder can turn cleanly underneath.",
                "Watch the back of the ball stay the exact same distance from your eyes until impact.",
            ],
            "drill_name": "Shadow / Hat-Brim Stability Drill",
            "reps": "3 sets × 8 three-quarter swings at 70% speed",
            "cue": "Prompt: \"Quiet eyes, level turn — rotate around a steady center.\"",
            "target_metric": "Head vertical movement ≤ 2.2 inches",
        },
        "tempo": {
            "title": "Lock In Tour 3:1 Swing Tempo",
            "what_happens": f"Your backswing-to-downswing ratio is {vals['tempo']:.2f}:1 (tour standard: 2.8–3.2:1).",
            "ball_flight_impact": (
                "A rushed transition throws the club off plane and costs clubhead speed right before impact."
                if vals["tempo"] < 2.7
                else "A long pause at the top breaks rhythm and makes timing the release harder."
            ),
            "how_to_fix": [
                "Take the club back smoothly with your shoulders and arms moving together as one unit.",
                "Use an audible count: '1-2-3' to the top, '4' through impact.",
                "Let gravity start the downswing from the ground up rather than yanking the handle from the top.",
            ],
            "drill_name": "1-2-3-4 Metronome Rhythm Drill",
            "reps": "20 balls counting aloud (10 wedges, 10 mid-irons)",
            "cue": "Prompt: \"Smooth 1-2-3 back, crisp 4 through the ball.\"",
            "target_metric": "Tempo ratio between 2.8:1 and 3.2:1",
        },
        "trail_knee_top": {
            "title": "Keep Athletic Flex in Your Trail Knee",
            "what_happens": f"Your trail knee reaches {vals['trail_knee_top']:.0f}° at the top (pro target: 150–168°).",
            "ball_flight_impact": "Locking the trail leg straight tilts your spine toward the target (reverse pivot) and kills hip torque.",
            "how_to_fix": [
                "Keep a soft, athletic bend in your trail knee as you load into the inside of your trail heel.",
                "Feel your trail glute turning behind you while the knee stays flexed over the instep.",
                "Check the green '3' badge at the top of your backswing on playback.",
            ],
            "drill_name": "Trail-Foot Resistance Turn",
            "reps": "3 sets × 10 backswing rehearsals + 10 full swings",
            "cue": "Prompt: \"Load into a soft trail knee — coil, don't lock.\"",
            "target_metric": "Trail knee angle 150–168° at top of backswing",
        },
        "spine_addr": {
            "title": "Dial In Athletic Setup Posture",
            "what_happens": f"Your address spine bend is {vals['spine_addr']:.0f}° (pro target: 30–38°).",
            "ball_flight_impact": "Standing too upright or bending too far over forces compensations on the way back and down.",
            "how_to_fix": [
                "Stand tall, unlock your knees slightly, then hinge from the hip creases (not the waist) until your arms hang straight down.",
                "Check that your armpits, knees, and balls of your feet stack vertically on the side view.",
                "Keep your back flat and relaxed — no slouching over the handle.",
            ],
            "drill_name": "Club-Along-Spine Hinge Check",
            "reps": "10 setup rehearsals before every range bucket",
            "cue": "Prompt: \"Hinge from the hips, arms hang free.\"",
            "target_metric": "Address spine bend between 30° and 38°",
        },
        "lead_knee_impact": {
            "title": "Post Up Into a Firm Lead Leg at Impact",
            "what_happens": f"Your lead knee is {vals['lead_knee_impact']:.0f}° at impact (pro target: 162–176°).",
            "ball_flight_impact": "A collapsing lead knee leaks power and causes inconsistent strike depth.",
            "how_to_fix": [
                "Shift pressure into your lead foot just before the backswing finishes.",
                "As the club approaches the ball, push down into your lead foot so the lead leg firms up and acts like a brake.",
                "Finish tall and balanced on your lead side with your belt buckle facing the target.",
            ],
            "drill_name": "Step-Through Lead-Side Post Drill",
            "reps": "3 sets × 8 half-to-full swings finishing balanced on lead foot",
            "cue": "Prompt: \"Push into the lead foot and post up through impact.\"",
            "target_metric": "Lead knee 162–176° at impact",
        },
    }

    # Build up to 3 explicit action cards: all reds first, then yellows, fallback to primary
    by_key = {r["key"]: r for r in rows}
    ordered_keys = []
    for status_target in ("red", "yellow"):
        for k in ("pelvis_extension", "spine_hold", "head_stability", "tempo", "trail_knee_top", "spine_addr", "lead_knee_impact"):
            if k in by_key and by_key[k]["status"] == status_target and k not in ordered_keys:
                ordered_keys.append(k)
    if not ordered_keys:
        ordered_keys = [primary_key, "tempo"]

    action_cards = []
    for k in ordered_keys[:3]:
        item = catalog[k].copy()
        item["key"] = k
        item["priority"] = "High" if by_key.get(k, {}).get("status") == "red" else ("Medium" if by_key.get(k, {}).get("status") == "yellow" else "Polish")
        action_cards.append(item)

    lead = action_cards[0]
    second = action_cards[1] if len(action_cards) > 1 else catalog["tempo"]

    routine = {
        "duration_min": 20,
        "focus_title": lead["title"],
        "blocks": [
            {
                "phase": "1. Warm-Up & Feel (5 min)",
                "goal": "Groove the right body feel without worrying about ball flight.",
                "prompts": [
                    f"Run 10 slow-motion rehearsals of the {lead['drill_name']} ({lead['reps']}).",
                    lead["cue"],
                    "Record 2 rehearsal swings and check the coloured reference lines on playback.",
                ],
            },
            {
                "phase": "2. Block Practice Drills (10 min)",
                "goal": f"Hit your target number: {lead['target_metric']}.",
                "prompts": [
                    f"Hit 10 balls at 75% speed focusing ONLY on: {lead['how_to_fix'][0]}",
                    f"Add secondary focus ({second['drill_name']}): {second['cue']}",
                    "Record a 3-swing clip and verify the green checkmarks turn on in Telemetry.",
                ],
            },
            {
                "phase": "3. Course Transfer & Pressure (5 min)",
                "goal": "Take one simple swing thought to the course.",
                "prompts": [
                    "Switch clubs every shot (wedge → 7-iron → driver) with a full pre-shot routine.",
                    f"Use only ONE verbal cue over the ball: {lead['cue'].replace('Prompt: ', '')}",
                    "Score your final 5 swings — aim for 4/5 Good or Okay before finishing.",
                ],
            },
        ],
    }

    return {
        "actions": action_cards,
        "routine": routine,
    }
