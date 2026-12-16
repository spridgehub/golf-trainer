/**
 * Client-side golf swing biomechanics, multi-swing segmentation,
 * PGA/LPGA benchmarks, pro style matching, and guided training routines.
 */
window.GolfEngine = (() => {
  const COACHING_SOURCES = [
    { name: "Titleist Performance Institute (TPI)", focus: "Posture, spine retention, early extension, knee flex" },
    { name: "GEARS Golf 3D / PGA & LPGA Biomechanics", focus: "Address-to-impact kinematics and head stability" },
    { name: "Tour Tempo (John Novosel)", focus: "Backswing-to-downswing 3:1 rhythm standard" },
  ];

  const MALE_PRO_PROFILES = [
    {
      name: "Rory McIlroy", tour: "PGA Tour",
      spine_addr: 34, spine_delta: 2.0, trail_knee_top: 158, head_move_pct: 2.2, pelvis_toward_pct: 1.4, tempo: 2.9,
      why: (v) => `Your athletic knee flex and crisp ${v.tempo.toFixed(1)}:1 rhythm echo Rory's dynamic transition. Like McIlroy, keeping your chest over the ball through impact unlocks effortless speed.`,
    },
    {
      name: "Collin Morikawa", tour: "PGA Tour",
      spine_addr: 35, spine_delta: 1.8, trail_knee_top: 160, head_move_pct: 1.4, pelvis_toward_pct: 1.0, tempo: 3.0,
      why: (v) => `Your quiet head (${v.headIn.toFixed(1)}" shift) and steady spine angle resemble Collin Morikawa's compact, repeatable motion. That stillness makes centered contact much easier swing after swing.`,
    },
    {
      name: "Fred Couples", tour: "PGA Tour",
      spine_addr: 28, spine_delta: 3.0, trail_knee_top: 164, head_move_pct: 2.5, pelvis_toward_pct: 2.0, tempo: 3.4,
      why: (v) => `Your taller address posture (${Math.round(v.spineAddr)}° bend) and unhurried ${v.tempo.toFixed(1)}:1 rhythm mirror Fred Couples' smooth tempo. Letting the club drop naturally from the top keeps that easy power working for you.`,
    },
    {
      name: "Jon Rahm", tour: "PGA Tour",
      spine_addr: 36, spine_delta: 2.5, trail_knee_top: 154, head_move_pct: 1.9, pelvis_toward_pct: 1.5, tempo: 2.5,
      why: (v) => `Your brisk ${v.tempo.toFixed(1)}:1 tempo and sturdy knee flex look a lot like Jon Rahm's compact, powerful move. Short, connected swings like this stay very consistent under pressure.`,
    },
    {
      name: "Tiger Woods", tour: "PGA Tour",
      spine_addr: 34, spine_delta: 2.2, trail_knee_top: 155, head_move_pct: 2.8, pelvis_toward_pct: 1.1, tempo: 3.0,
      why: (v) => `Your sturdy trail-knee brace (${Math.round(v.trailKnee)}° at top) and committed downswing transition channel classic Tiger Woods fundamentals. Holding your spine tilt as your lead leg firms up gives you crisp compression.`,
    },
    {
      name: "Scottie Scheffler", tour: "PGA Tour",
      spine_addr: 33, spine_delta: 2.4, trail_knee_top: 156, head_move_pct: 2.1, pelvis_toward_pct: 1.3, tempo: 3.1,
      why: (v) => `Your steady ${v.tempo.toFixed(1)}:1 rhythm and strong lower-body drive mirror Scottie Scheffler's athletic sequence. Staying centered over the ball while letting your legs lead creates tour-level ball striking.`,
    },
  ];

  const FEMALE_PRO_PROFILES = [
    {
      name: "Nelly Korda", tour: "LPGA Tour",
      spine_addr: 32, spine_delta: 1.9, trail_knee_top: 158, head_move_pct: 1.7, pelvis_toward_pct: 1.2, tempo: 3.05,
      why: (v) => `Your balanced ${v.tempo.toFixed(1)}:1 rhythm and clean ${Math.round(v.spineAddr)}° address posture reflect Nelly Korda's textbook LPGA symmetry. Everything moves together effortlessly without forcing speed from the arms.`,
    },
    {
      name: "Lydia Ko", tour: "LPGA Tour",
      spine_addr: 31, spine_delta: 1.8, trail_knee_top: 161, head_move_pct: 1.3, pelvis_toward_pct: 1.0, tempo: 3.2,
      why: (v) => `Your quiet head (${v.headIn.toFixed(1)}" shift) and unhurried ${v.tempo.toFixed(1)}:1 rhythm resemble Lydia Ko's ultra-repeatable motion. That calm center makes flushing irons and wedges feel automatic.`,
    },
    {
      name: "Jin Young Ko", tour: "LPGA Tour",
      spine_addr: 34, spine_delta: 1.6, trail_knee_top: 155, head_move_pct: 1.5, pelvis_toward_pct: 1.1, tempo: 3.0,
      why: (v) => `Your disciplined spine hold and sturdy trail-knee flex (${Math.round(v.trailKnee)}° at top) channel Jin Young Ko's metronomic ball-striking. Holding your posture through impact keeps your dispersion tight.`,
    },
    {
      name: "Brooke Henderson", tour: "LPGA Tour",
      spine_addr: 35, spine_delta: 2.6, trail_knee_top: 151, head_move_pct: 2.5, pelvis_toward_pct: 1.6, tempo: 2.65,
      why: (v) => `Your energetic ${v.tempo.toFixed(1)}:1 tempo and athletic knee flex mirror Brooke Henderson's dynamic power move. Pairing that brisk transition with a steady chest over the ball maximizes distance.`,
    },
    {
      name: "Annika Sörenstam", tour: "LPGA Hall of Fame",
      spine_addr: 29, spine_delta: 2.1, trail_knee_top: 162, head_move_pct: 1.9, pelvis_toward_pct: 1.3, tempo: 3.3,
      why: (v) => `Your poised ${Math.round(v.spineAddr)}° setup and smooth ${v.tempo.toFixed(1)}:1 rhythm recall Annika Sörenstam's timeless fundamentals. Staying balanced from start to finish makes your swing hold up on every hole.`,
    },
    {
      name: "Charley Hull", tour: "LPGA Tour",
      spine_addr: 33, spine_delta: 2.4, trail_knee_top: 154, head_move_pct: 2.2, pelvis_toward_pct: 1.5, tempo: 2.55,
      why: (v) => `Your snappy ${v.tempo.toFixed(1)}:1 rhythm and committed lower-body coil resemble Charley Hull's athletic, aggressive strike. Keeping your hips back through the ball lets you swing freely with control.`,
    },
  ];

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const dist2 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const round1 = (v) => Math.round(v * 10) / 10;
  const round2 = (v) => Math.round(v * 100) / 100;

  function angle3pts(a, b, c) {
    const bax = a[0] - b[0], bay = a[1] - b[1];
    const bcx = c[0] - b[0], bcy = c[1] - b[1];
    const n1 = Math.hypot(bax, bay), n2 = Math.hypot(bcx, bcy);
    if (n1 < 1e-6 || n2 < 1e-6) return 180;
    const cos = clamp((bax * bcx + bay * bcy) / (n1 * n2), -1, 1);
    return (Math.acos(cos) * 180) / Math.PI;
  }

  function angleFromVertical(pBot, pTop) {
    const vx = pTop[0] - pBot[0], vy = pTop[1] - pBot[1];
    const n = Math.hypot(vx, vy);
    if (n < 1e-6) return 0;
    return (Math.acos(clamp(-vy / n, -1, 1)) * 180) / Math.PI;
  }

  function smooth1D(arr, win = 5) {
    if (arr.length < win || win <= 1) return arr.slice();
    const half = Math.floor(win / 2);
    const out = new Array(arr.length);
    for (let i = 0; i < arr.length; i++) {
      let s = 0, c = 0;
      for (let k = -half; k <= half; k++) {
        const idx = clamp(i + k, 0, arr.length - 1);
        s += arr[idx];
        c++;
      }
      out[i] = s / c;
    }
    return out;
  }

  function percentile(arr, p) {
    if (!arr.length) return 0;
    const s = arr.slice().sort((a, b) => a - b);
    const idx = clamp((p / 100) * (s.length - 1), 0, s.length - 1);
    const lo = Math.floor(idx), hi = Math.ceil(idx);
    return s[lo] + (s[hi] - s[lo]) * (idx - lo);
  }

  function ptPx(lm, name, w, h) {
    const p = lm[name];
    return [p[0] * w, p[1] * h];
  }

  function detectCameraView(frames, w, h) {
    const ratios = [];
    const lim = Math.min(frames.length, 45);
    for (let i = 0; i < lim; i++) {
      const lm = frames[i].landmarks;
      const ls = ptPx(lm, "left_shoulder", w, h);
      const rs = ptPx(lm, "right_shoulder", w, h);
      const lh = ptPx(lm, "left_hip", w, h);
      const rh = ptPx(lm, "right_hip", w, h);
      const shW = Math.abs(ls[0] - rs[0]);
      const torsoH = Math.max(dist2([(ls[0] + rs[0]) / 2, (ls[1] + rs[1]) / 2], [(lh[0] + rh[0]) / 2, (lh[1] + rh[1]) / 2]), 1);
      ratios.push(shW / torsoH);
    }
    return percentile(ratios, 50) > 0.52 ? "face_on" : "dtl";
  }

  function findSpeedPeaks(speed, minDist, minHeight) {
    const peaks = [];
    for (let i = 2; i < speed.length - 2; i++) {
      if (speed[i] >= minHeight && speed[i] >= speed[i - 1] && speed[i] >= speed[i + 1] && speed[i] >= speed[i - 2] && speed[i] >= speed[i + 2]) {
        if (peaks.length && i - peaks[peaks.length - 1] < minDist) {
          if (speed[i] > speed[peaks[peaks.length - 1]]) peaks[peaks.length - 1] = i;
        } else {
          peaks.push(i);
        }
      }
    }
    return peaks;
  }

  function segmentSwings(handsPx, golferH, fps) {
    const n = handsPx.length;
    if (n < 8) {
      return [{ start: 0, address: 0, backswing_start: 0, top: Math.max(1, Math.floor(n / 3)), impact: Math.max(2, Math.floor((2 * n) / 3)), finish: n - 1, end: n - 1 }];
    }
    const rawSpeed = new Array(n).fill(0);
    for (let i = 1; i < n; i++) {
      rawSpeed[i] = (dist2(handsPx[i], handsPx[i - 1]) / Math.max(golferH, 1)) * fps;
    }
    const win = Math.max(3, Math.round(fps * 0.1));
    const speed = smooth1D(rawSpeed, win);
    const handElev = smooth1D(handsPx.map((p) => -p[1] / Math.max(golferH, 1)), win);

    const minDist = Math.max(Math.round(fps * 1.8), 12);
    const thresh = Math.max(percentile(speed, 75) * 0.55, 0.35);
    let peaks = findSpeedPeaks(speed, minDist, thresh);
    if (!peaks.length) {
      let maxI = 0;
      for (let i = 1; i < n; i++) if (speed[i] > speed[maxI]) maxI = i;
      peaks = [maxI];
    }

    return peaks.map((pk, idx) => {
      const prevBound = idx > 0 ? clamp(Math.round(peaks[idx - 1] + fps * 0.7), 0, pk) : 0;
      const nextBound = idx + 1 < peaks.length ? clamp(Math.round(peaks[idx + 1] - fps * 0.7), pk, n - 1) : n - 1;

      const topLo = Math.max(prevBound, Math.round(pk - fps * 1.1));
      const topHi = Math.max(topLo + 1, pk - Math.max(2, Math.round(fps * 0.08)));
      let topF = topLo;
      for (let i = topLo; i < topHi; i++) if (handElev[i] > handElev[topF]) topF = i;

      const impLo = Math.min(nextBound, topF + Math.max(2, Math.round(fps * 0.12)));
      const impHi = Math.min(nextBound, topF + Math.max(4, Math.round(fps * 0.62)));
      let impactF = Math.min(nextBound, Math.max(topF + 1, pk));
      if (impHi > impLo) {
        let eMin = Infinity, eMax = -Infinity, sMin = Infinity, sMax = -Infinity;
        for (let i = impLo; i <= impHi; i++) {
          if (handElev[i] < eMin) eMin = handElev[i];
          if (handElev[i] > eMax) eMax = handElev[i];
          if (speed[i] < sMin) sMin = speed[i];
          if (speed[i] > sMax) sMax = speed[i];
        }
        let bestS = -Infinity;
        for (let i = impLo; i <= impHi; i++) {
          const en = (handElev[i] - eMin) / Math.max(eMax - eMin, 1e-5);
          const sn = (speed[i] - sMin) / Math.max(sMax - sMin, 1e-5);
          const sc = (1 - en) * 0.65 + sn * 0.35;
          if (sc > bestS) { bestS = sc; impactF = i; }
        }
      }

      const addrLo = Math.max(prevBound, Math.round(topF - fps * 1.9));
      const addrHi = Math.max(addrLo + 1, topF - Math.max(3, Math.round(fps * 0.32)));
      let addrF = prevBound;
      if (addrHi > addrLo) {
        let sMin = Infinity, sMax = -Infinity, eMin = Infinity, eMax = -Infinity;
        for (let i = addrLo; i < addrHi; i++) {
          if (speed[i] < sMin) sMin = speed[i];
          if (speed[i] > sMax) sMax = speed[i];
          if (handElev[i] < eMin) eMin = handElev[i];
          if (handElev[i] > eMax) eMax = handElev[i];
        }
        let bestA = Infinity;
        for (let i = addrLo; i < addrHi; i++) {
          const sn = (speed[i] - sMin) / Math.max(sMax - sMin, 1e-5);
          const en = (handElev[i] - eMin) / Math.max(eMax - eMin, 1e-5);
          const sc = sn * 0.55 + en * 0.45;
          if (sc < bestA) { bestA = sc; addrF = i; }
        }
      }

      let bsStart = addrF;
      if (topF > addrF + 2) {
        const threshElev = handElev[addrF] + 0.08 * Math.max(handElev[topF] - handElev[addrF], 0.02);
        for (let i = addrF; i < topF; i++) {
          if (handElev[i] >= threshElev) { bsStart = Math.max(addrF, i - 1); break; }
        }
      }

      const finLo = Math.min(nextBound, impactF + Math.max(2, Math.round(fps * 0.25)));
      const finHi = Math.min(nextBound, impactF + Math.max(5, Math.round(fps * 1.35)));
      let finishF = nextBound;
      if (finHi > finLo) {
        finishF = finLo;
        for (let i = finLo; i <= finHi; i++) if (handElev[i] > handElev[finishF]) finishF = i;
      }

      return {
        start: Math.max(prevBound, Math.round(addrF - fps * 0.35)),
        address: addrF,
        backswing_start: bsStart,
        top: topF,
        impact: impactF,
        finish: finishF,
        end: Math.min(nextBound, Math.round(finishF + fps * 0.35)),
      };
    });
  }

  function rateBand(v, gLo, gHi, yLo, yHi) {
    if (v >= gLo && v <= gHi) return "green";
    if (v >= yLo && v <= yHi) return "yellow";
    return "red";
  }

  function buildImprovementPlan(rows, primaryKey, vals) {
    const catalog = {
      pelvis_extension: {
        title: "Eliminate Early Extension (Keep Hips Back)",
        what_happens: `Your pelvis shifts +${vals.pelvis_pct.toFixed(1)}% (${vals.pelvis_in.toFixed(1)}") toward the ball by impact (pro target: ≤ +2.2%).`,
        ball_flight_impact: "Crowds your hands through the hitting zone, leading to thin shots, heel contact, or a sudden block/hook.",
        how_to_fix: [
          "At address, feel your weight balanced over the balls of your feet — not back on your heels.",
          "Start the downswing by pushing your lead hip straight back behind you instead of thrusting toward the ball.",
          "Keep your chest pointed at the turf until your trail arm straightens past impact.",
        ],
        drill_name: "Chair / Bag Glute-Wall Drill",
        reps: "3 sets × 10 slow-motion swings (then 5 half-speed balls)",
        cue: 'Prompt: "Lead hip back to the wall — leave room for the hands."',
        target_metric: "Pelvis toward ball ≤ +2.2% on your next recorded clip",
      },
      spine_hold: {
        title: "Hold Your Spine Angle Through Impact",
        what_happens: `Your spine angle changes by ${vals.spine_delta.toFixed(1)}° from address to impact (pro target: ≤ 4.5°).`,
        ball_flight_impact: "Lifting out of posture raises the low point of your arc, causing topped irons and inconsistent strike height.",
        how_to_fix: [
          "Keep the magenta address spine line as your mental rail — stay on that same tilt through impact.",
          "Avoid trying to 'help' the ball into the air; let the club loft lift it.",
          "Hold your chest down for a split second after contact before rotating up to finish.",
        ],
        drill_name: "Crossed-Arms Chest-to-Ball Turn",
        reps: "3 sets × 12 reps without a ball, then 10 punch 7-irons",
        cue: 'Prompt: "Cover the ball with your chest — stay down through the strike."',
        target_metric: "Spine bend shift ≤ 4.5° from address to impact",
      },
      head_stability: {
        title: "Quiet Vertical Head Movement",
        what_happens: `Your head moves ${vals.head_in.toFixed(1)}" (${vals.head_pct.toFixed(1)}% of height) vertically during the swing (pro target: ≤ 2.2").`,
        ball_flight_impact: "Excessive bobbing shifts your swing bottom unpredictably, producing alternating fat and thin strikes.",
        how_to_fix: [
          "Rotate your shoulders around a steady spine instead of swaying or dipping down on the backswing.",
          "Keep your chin up off your chest at setup so your lead shoulder can turn cleanly underneath.",
          "Watch the back of the ball stay the exact same distance from your eyes until impact.",
        ],
        drill_name: "Shadow / Hat-Brim Stability Drill",
        reps: "3 sets × 8 three-quarter swings at 70% speed",
        cue: 'Prompt: "Quiet eyes, level turn — rotate around a steady center."',
        target_metric: "Head vertical movement ≤ 2.2 inches",
      },
      tempo: {
        title: "Lock In Tour 3:1 Swing Tempo",
        what_happens: `Your backswing-to-downswing ratio is ${vals.tempo.toFixed(2)}:1 (tour standard: 2.8–3.2:1).`,
        ball_flight_impact: vals.tempo < 2.7
          ? "A rushed transition throws the club off plane and costs clubhead speed right before impact."
          : "A long pause at the top breaks rhythm and makes timing the release harder.",
        how_to_fix: [
          "Take the club back smoothly with your shoulders and arms moving together as one unit.",
          "Use an audible count: '1-2-3' to the top, '4' through impact.",
          "Let gravity start the downswing from the ground up rather than yanking the handle from the top.",
        ],
        drill_name: "1-2-3-4 Metronome Rhythm Drill",
        reps: "20 balls counting aloud (10 wedges, 10 mid-irons)",
        cue: 'Prompt: "Smooth 1-2-3 back, crisp 4 through the ball."',
        target_metric: "Tempo ratio between 2.8:1 and 3.2:1",
      },
      trail_knee_top: {
        title: "Keep Athletic Flex in Your Trail Knee",
        what_happens: `Your trail knee reaches ${Math.round(vals.trail_knee_top)}° at the top (pro target: 150–168°).`,
        ball_flight_impact: "Locking the trail leg straight tilts your spine toward the target (reverse pivot) and kills hip torque.",
        how_to_fix: [
          "Keep a soft, athletic bend in your trail knee as you load into the inside of your trail heel.",
          "Feel your trail glute turning behind you while the knee stays flexed over the instep.",
          "Check the green '3' badge at the top of your backswing on playback.",
        ],
        drill_name: "Trail-Foot Resistance Turn",
        reps: "3 sets × 10 backswing rehearsals + 10 full swings",
        cue: 'Prompt: "Load into a soft trail knee — coil, don\'t lock."',
        target_metric: "Trail knee angle 150–168° at top of backswing",
      },
      spine_addr: {
        title: "Dial In Athletic Setup Posture",
        what_happens: `Your address spine bend is ${Math.round(vals.spine_addr)}° (pro target: 30–38°).`,
        ball_flight_impact: "Standing too upright or bending too far over forces compensations on the way back and down.",
        how_to_fix: [
          "Stand tall, unlock your knees slightly, then hinge from the hip creases until your arms hang straight down.",
          "Check that your armpits, knees, and balls of your feet stack vertically on the side view.",
          "Keep your back flat and relaxed — no slouching over the handle.",
        ],
        drill_name: "Club-Along-Spine Hinge Check",
        reps: "10 setup rehearsals before every range bucket",
        cue: 'Prompt: "Hinge from the hips, arms hang free."',
        target_metric: "Address spine bend between 30° and 38°",
      },
      lead_knee_impact: {
        title: "Post Up Into a Firm Lead Leg at Impact",
        what_happens: `Your lead knee is ${Math.round(vals.lead_knee_impact)}° at impact (pro target: 162–176°).`,
        ball_flight_impact: "A collapsing lead knee leaks power and causes inconsistent strike depth.",
        how_to_fix: [
          "Shift pressure into your lead foot just before the backswing finishes.",
          "As the club approaches the ball, push down into your lead foot so the lead leg firms up like a brake.",
          "Finish tall and balanced on your lead side with your belt buckle facing the target.",
        ],
        drill_name: "Step-Through Lead-Side Post Drill",
        reps: "3 sets × 8 half-to-full swings finishing balanced on lead foot",
        cue: 'Prompt: "Push into the lead foot and post up through impact."',
        target_metric: "Lead knee 162–176° at impact",
      },
    };

    const byKey = Object.fromEntries(rows.map((r) => [r.key, r]));
    const priorityOrder = ["pelvis_extension", "spine_hold", "head_stability", "tempo", "trail_knee_top", "spine_addr", "lead_knee_impact"];
    const chosen = [];
    for (const st of ["red", "yellow"]) {
      for (const k of priorityOrder) {
        if (byKey[k] && byKey[k].status === st && !chosen.includes(k)) chosen.push(k);
      }
    }
    if (!chosen.length) chosen.push(primaryKey, "tempo");

    const actions = chosen.slice(0, 3).map((k) => ({
      ...catalog[k],
      key: k,
      priority: byKey[k]?.status === "red" ? "High" : byKey[k]?.status === "yellow" ? "Medium" : "Polish",
    }));

    const lead = actions[0];
    const second = actions[1] || catalog.tempo;
    return {
      actions,
      routine: {
        duration_min: 20,
        focus_title: lead.title,
        blocks: [
          {
            phase: "1. Warm-Up & Feel (5 min)",
            goal: "Groove the right body feel without worrying about ball flight.",
            prompts: [
              `Run 10 slow-motion rehearsals of the ${lead.drill_name} (${lead.reps}).`,
              lead.cue,
              "Record 2 rehearsal swings and check the coloured reference lines on playback.",
            ],
          },
          {
            phase: "2. Block Practice Drills (10 min)",
            goal: `Hit your target number: ${lead.target_metric}.`,
            prompts: [
              `Hit 10 balls at 75% speed focusing ONLY on: ${lead.how_to_fix[0]}`,
              `Add secondary focus (${second.drill_name}): ${second.cue}`,
              "Record a 3-swing clip and verify the green checkmarks turn on in Telemetry.",
            ],
          },
          {
            phase: "3. Course Transfer & Pressure (5 min)",
            goal: "Take one simple swing thought to the course.",
            prompts: [
              "Switch clubs every shot (wedge → 7-iron → driver) with a full pre-shot routine.",
              `Use only ONE verbal cue over the ball: ${lead.cue.replace("Prompt: ", "")}`,
              "Score your final 5 swings — aim for 4/5 Good or Okay before finishing.",
            ],
          },
        ],
      },
    };
  }

  function evaluateSwingVsPros(swing, gender = "male") {
    const isFemale = String(gender).toLowerCase() === "female";
    const tourLabel = isFemale ? "LPGA Pro" : "PGA Pro";
    const amateurLabel = isFemale ? "Women's Am" : "Men's Am";
    const proPool = isFemale ? FEMALE_PRO_PROFILES : MALE_PRO_PROFILES;

    const { address: addr, top, impact } = swing.positions;
    const spineAddr = addr.spine_bend_deg;
    const spineTop = top.spine_bend_deg;
    const spineImp = impact.spine_bend_deg;
    const spineDeltaImp = Math.abs(spineImp - spineAddr);
    const spineDeltaTop = Math.abs(spineTop - spineAddr);
    const trailKneeTop = top.trail_knee_deg;
    const leadKneeImp = impact.lead_knee_deg;
    const headRangePct = swing.summary.head_vertical_range_pct;
    const headRangeIn = swing.summary.head_vertical_range_in;
    const pelvisImpPct = impact.pelvis_toward_ball_pct;
    const pelvisMaxPct = swing.summary.pelvis_max_toward_pct;
    const pelvisMaxIn = swing.summary.pelvis_max_toward_in;
    const tempo = swing.tempo.ratio;

    const rows = [
      {
        metric: "Spine forward bend (address)",
        yours: `${Math.round(spineAddr)}°`,
        amateur: isFemale ? "20–44°" : "20–45°",
        pro: isFemale ? "28–36°" : "30–38°",
        status: rateBand(spineAddr, isFemale ? 26 : 28, isFemale ? 38 : 40, 21, 45),
        source: "TPI", key: "spine_addr",
      },
      {
        metric: "Spine bend held (addr → impact)",
        yours: `${spineDeltaImp.toFixed(1)}° shift`,
        amateur: isFemale ? "6–13° shift" : "7–14° shift",
        pro: "≤ 4.5° shift",
        status: rateBand(spineDeltaImp, 0, 5.0, 0, 9.0),
        source: "TPI / GEARS", key: "spine_hold",
      },
      {
        metric: "Trail knee flex (top)",
        yours: `${Math.round(trailKneeTop)}°`,
        amateur: "169–178° (locked)",
        pro: isFemale ? "148–166°" : "150–168°",
        status: rateBand(trailKneeTop, isFemale ? 144 : 146, isFemale ? 168 : 169, 138, 174),
        source: "TPI", key: "trail_knee_top",
      },
      {
        metric: "Lead knee post-up (impact)",
        yours: `${Math.round(leadKneeImp)}°`,
        amateur: "142–158°",
        pro: isFemale ? "160–175°" : "162–176°",
        status: rateBand(leadKneeImp, isFemale ? 156 : 158, 177, 146, 180),
        source: "GEARS 3D", key: "lead_knee_impact",
      },
      {
        metric: "Head stability (vertical range)",
        yours: `${headRangeIn.toFixed(1)} in (${headRangePct.toFixed(1)}%)`,
        amateur: isFemale ? "3.2–5.5 in" : "3.5–6.0 in",
        pro: isFemale ? "≤ 2.0 in (≤ 3.1%)" : "≤ 2.2 in (≤ 3.2%)",
        status: rateBand(headRangePct, 0, 3.6, 0, 6.0),
        source: "GEARS 3D", key: "head_stability",
      },
      {
        metric: "Pelvis toward ball (early ext.)",
        yours: `+${pelvisMaxPct.toFixed(1)}% (${pelvisMaxIn.toFixed(1)} in)`,
        amateur: "+4.0–7.5%",
        pro: "≤ +2.2%",
        status: rateBand(pelvisMaxPct, -3.0, 2.5, -5.0, 4.5),
        source: "TPI", key: "pelvis_extension",
      },
      {
        metric: "Swing tempo (back : down)",
        yours: `${tempo.toFixed(2)} : 1`,
        amateur: isFemale ? "2.2–2.6 : 1" : "2.1–2.5 : 1",
        pro: isFemale ? "2.9–3.3 : 1" : "2.8–3.2 : 1",
        status: rateBand(tempo, isFemale ? 2.7 : 2.6, isFemale ? 3.5 : 3.4, 2.1, 4.0),
        source: "Tour Tempo", key: "tempo",
      },
    ];

    const checks = [
      { label: "Trail knee keeps flex at top", passed: trailKneeTop >= 144 && trailKneeTop <= 170, detail: `${Math.round(trailKneeTop)}°` },
      { label: "Spine bend held at top", passed: spineDeltaTop <= 6.0, detail: `${spineTop - spineAddr >= 0 ? "+" : ""}${Math.round(spineTop - spineAddr)}°` },
      { label: "Spine bend held at impact", passed: spineDeltaImp <= 6.0, detail: `${spineImp - spineAddr >= 0 ? "+" : ""}${Math.round(spineImp - spineAddr)}°` },
      { label: "Head stays steady", passed: headRangePct <= 4.0, detail: `${headRangeIn.toFixed(1)} in` },
      { label: "No early extension", passed: pelvisImpPct <= 2.8, detail: `${pelvisImpPct >= 0 ? "+" : ""}${pelvisImpPct.toFixed(1)}%` },
      { label: "Tempo near 3:1", passed: tempo >= 2.5 && tempo <= 3.5, detail: `${tempo.toFixed(1)}:1` },
    ];

    const scoreMap = { green: 100, yellow: 68, red: 32 };
    const score = Math.round(rows.reduce((s, r) => s + scoreMap[r.status], 0) / rows.length);
    const grade = score >= 80 ? "Good" : score >= 60 ? "Okay" : "Poor";

    let bestPro = proPool[0], bestDist = Infinity;
    for (const p of proPool) {
      const d =
        Math.abs(spineAddr - p.spine_addr) / 10 +
        Math.abs(spineDeltaImp - p.spine_delta) / 4 +
        Math.abs(trailKneeTop - p.trail_knee_top) / 12 +
        Math.abs(headRangePct - p.head_move_pct) / 2.5 +
        Math.abs(pelvisMaxPct - p.pelvis_toward_pct) / 2.5 +
        Math.abs(tempo - p.tempo) / 0.6;
      if (d < bestDist) { bestDist = d; bestPro = p; }
    }

    const strengthCopy = {
      spine_addr: `Balanced setup posture (${Math.round(spineAddr)}° forward bend) puts your arms in a natural hanging position.`,
      spine_hold: `You hold your spine angle nicely through impact (only ${spineDeltaImp.toFixed(1)}° change), helping solid contact.`,
      trail_knee_top: `Your trail knee keeps athletic flex (${Math.round(trailKneeTop)}°) at the top instead of locking straight.`,
      lead_knee_impact: `Your lead leg firms up cleanly into impact (${Math.round(leadKneeImp)}°), creating a solid brace to swing against.`,
      head_stability: `Very steady head height (${headRangeIn.toFixed(1)}" total movement), which keeps the bottom of your swing consistent.`,
      pelvis_extension: `Your hips stay back nicely through impact (+${pelvisMaxPct.toFixed(1)}%), giving your arms plenty of room.`,
      tempo: `Smooth ${tempo.toFixed(2)}:1 swing rhythm — right in the tour sweet spot for timing and balance.`,
    };

    const greens = rows.filter((r) => r.status === "green");
    const yellows = rows.filter((r) => r.status === "yellow");
    const reds = rows.filter((r) => r.status === "red");
    const strongPoints = [...greens, ...yellows].slice(0, 2).map((r) => strengthCopy[r.key]);
    if (strongPoints.length < 2) strongPoints.push("You completed a full, balanced swing sequence from address to finish.");

    const priorityOrder = ["pelvis_extension", "spine_hold", "head_stability", "tempo", "trail_knee_top", "spine_addr", "lead_knee_impact"];
    let primaryKey = "tempo";
    for (const bucket of [reds, yellows]) {
      const byK = Object.fromEntries(bucket.map((r) => [r.key, r]));
      const found = priorityOrder.find((k) => byK[k]);
      if (found) { primaryKey = found; break; }
    }

    const improvementPlan = buildImprovementPlan(rows, primaryKey, {
      spine_addr: spineAddr, spine_delta: spineDeltaImp, trail_knee_top: trailKneeTop,
      lead_knee_impact: leadKneeImp, head_in: headRangeIn, head_pct: headRangePct,
      pelvis_pct: pelvisMaxPct, pelvis_in: pelvisMaxIn, tempo,
    });

    return {
      score, grade,
      gender: isFemale ? "female" : "male",
      tour_label: tourLabel,
      amateur_label: amateurLabel,
      table: rows,
      checks,
      pro_match: {
        name: bestPro.name,
        tour: bestPro.tour,
        explanation: bestPro.why({ tempo, spineAddr, headIn: headRangeIn, trailKnee: trailKneeTop }),
      },
      strong_points: strongPoints,
      top_fix: improvementPlan.actions[0].how_to_fix[0] + " " + improvementPlan.actions[0].cue,
      improvement_plan: improvementPlan,
      sources: COACHING_SOURCES,
    };
  }

  function analyzeSession(tracking, opts = {}) {
    const heightInches = opts.heightInches || 70;
    const handedness = opts.handedness || "right";
    const gender = opts.gender === "female" ? "female" : "male";
    const video = tracking.video;
    const frames = tracking.frames;
    const w = video.width, h = video.height, fps = video.fps || 30;
    const n = frames.length;

    const detectedView = opts.cameraView && opts.cameraView !== "auto" ? opts.cameraView : detectCameraView(frames, w, h);
    const leadSide = handedness === "right" ? "left" : "right";

    const headPx = [], shMidPx = [], hipMidPx = [], handsPx = [];
    let spineBend = [], leadKnee = [], trailKnee = [], bodyHeights = [];

    for (let i = 0; i < n; i++) {
      const lm = frames[i].landmarks;
      const nose = ptPx(lm, "nose", w, h);
      const le = ptPx(lm, "left_ear", w, h), re = ptPx(lm, "right_ear", w, h);
      const head = [0.5 * nose[0] + 0.25 * le[0] + 0.25 * re[0], 0.5 * nose[1] + 0.25 * le[1] + 0.25 * re[1]];
      const ls = ptPx(lm, "left_shoulder", w, h), rs = ptPx(lm, "right_shoulder", w, h);
      const lh = ptPx(lm, "left_hip", w, h), rh = ptPx(lm, "right_hip", w, h);
      const lk = ptPx(lm, "left_knee", w, h), rk = ptPx(lm, "right_knee", w, h);
      const la = ptPx(lm, "left_ankle", w, h), ra = ptPx(lm, "right_ankle", w, h);
      const lw = ptPx(lm, "left_wrist", w, h), rw = ptPx(lm, "right_wrist", w, h);

      const shMid = [(ls[0] + rs[0]) / 2, (ls[1] + rs[1]) / 2];
      const hipMid = [(lh[0] + rh[0]) / 2, (lh[1] + rh[1]) / 2];
      const hands = [(lw[0] + rw[0]) / 2, (lw[1] + rw[1]) / 2];

      headPx.push(head);
      shMidPx.push(shMid);
      hipMidPx.push(hipMid);
      handsPx.push(hands);

      spineBend.push(angleFromVertical(hipMid, shMid));
      if (leadSide === "left") {
        leadKnee.push(angle3pts(lh, lk, la));
        trailKnee.push(angle3pts(rh, rk, ra));
      } else {
        leadKnee.push(angle3pts(rh, rk, ra));
        trailKnee.push(angle3pts(lh, lk, la));
      }

      const ankleY = Math.max(la[1], ra[1]);
      bodyHeights.push(Math.max(ankleY - nose[1], 10) * 1.11);
    }

    const golferPxH = Math.max(percentile(bodyHeights, 90), h * 0.25);
    const pxPerInch = golferPxH / Math.max(heightInches, 36);
    spineBend = smooth1D(spineBend, 3);
    leadKnee = smooth1D(leadKnee, 3);
    trailKnee = smooth1D(trailKnee, 3);

    const rawSwings = segmentSwings(handsPx, golferPxH, fps);
    const firstAddr = rawSwings[0].address;
    const ballSign = handsPx[firstAddr][0] - hipMidPx[firstAddr][0] >= 0 ? 1 : -1;

    const frameToSwing = new Array(n).fill(0);
    rawSwings.forEach((sw, sIdx) => {
      const lo = sIdx > 0 ? sw.start : 0;
      const hi = sIdx < rawSwings.length - 1 ? sw.end : n - 1;
      for (let fi = lo; fi <= hi; fi++) frameToSwing[fi] = sIdx;
    });

    const frameMetrics = [];
    for (let i = 0; i < n; i++) {
      const sIdx = frameToSwing[i];
      const sw = rawSwings[sIdx];
      const addrF = sw.address;
      const swSign = handsPx[addrF][0] - hipMidPx[addrF][0] >= 0 ? 1 : ballSign;
      const headRisePx = headPx[addrF][1] - headPx[i][1];
      const pelvisPx = (hipMidPx[i][0] - hipMidPx[addrF][0]) * swSign;
      const torsoH = Math.max(hipMidPx[i][1] - shMidPx[i][1], golferPxH * 0.15);
      const handsAbovePct = ((hipMidPx[i][1] - handsPx[i][1]) / torsoH) * 100;

      let phase = "follow";
      if (i <= sw.backswing_start) phase = "address";
      else if (i <= sw.top) phase = "backswing";
      else if (i <= sw.impact) phase = "downswing";

      frameMetrics.push({
        frame: i,
        t: frames[i].t,
        swing_index: sIdx,
        phase,
        spine_bend_deg: round1(spineBend[i]),
        lead_knee_deg: round1(leadKnee[i]),
        trail_knee_deg: round1(trailKnee[i]),
        head_rise_pct: round1((headRisePx / golferPxH) * 100),
        head_rise_in: round2(headRisePx / pxPerInch),
        pelvis_toward_ball_pct: round1((pelvisPx / golferPxH) * 100),
        pelvis_toward_ball_in: round2(pelvisPx / pxPerInch),
        hands_above_hips_pct: Math.round(handsAbovePct),
      });
    }

    const swingsOut = rawSwings.map((sw, sIdx) => {
      const bsS = Math.max((sw.top - sw.backswing_start) / Math.max(fps, 1), 0.25);
      const dsS = Math.max((sw.impact - sw.top) / Math.max(fps, 1), 0.12);
      const ratio = clamp(bsS / dsS, 1.2, 5.5);
      const winM = frameMetrics.slice(sw.address, sw.impact + 1);
      const headPcts = winM.map((m) => m.head_rise_pct);
      const headIns = winM.map((m) => m.head_rise_in);
      const pelvPcts = winM.map((m) => m.pelvis_toward_ball_pct);
      const pelvIns = winM.map((m) => m.pelvis_toward_ball_in);

      const swObj = {
        index: sIdx,
        number: sIdx + 1,
        frames: sw,
        positions: {
          address: frameMetrics[sw.address],
          top: frameMetrics[sw.top],
          impact: frameMetrics[sw.impact],
          finish: frameMetrics[sw.finish],
        },
        tempo: {
          backswing_ms: Math.round(bsS * 1000),
          downswing_ms: Math.round(dsS * 1000),
          ratio: round2(ratio),
          label: `${ratio.toFixed(1)}:1`,
        },
        summary: {
          head_vertical_range_pct: round1(Math.max(...headPcts) - Math.min(...headPcts)),
          head_vertical_range_in: round2(Math.max(...headIns) - Math.min(...headIns)),
          pelvis_max_toward_pct: round1(Math.max(...pelvPcts)),
          pelvis_max_toward_in: round2(Math.max(...pelvIns)),
          spine_delta_impact_deg: round1(Math.abs(frameMetrics[sw.impact].spine_bend_deg - frameMetrics[sw.address].spine_bend_deg)),
        },
      };
      swObj.evaluation = evaluateSwingVsPros(swObj, gender);
      return swObj;
    });

    const counts = { Good: 0, Okay: 0, Poor: 0 };
    let bestStreak = 0, currStreak = 0;
    swingsOut.forEach((s) => {
      counts[s.evaluation.grade]++;
      if (s.evaluation.grade === "Good") { currStreak++; bestStreak = Math.max(bestStreak, currStreak); }
      else currStreak = 0;
    });

    const bestSw = swingsOut.reduce((a, b) => (b.evaluation.score > a.evaluation.score ? b : a));
    const worstSw = swingsOut.reduce((a, b) => (b.evaluation.score < a.evaluation.score ? b : a));
    let bestVsWorst = `Single swing scored ${bestSw.evaluation.score}/100 (${bestSw.evaluation.grade}). Record a multi-swing bucket to compare best vs worst and track fatigue.`;
    if (swingsOut.length > 1) {
      const parts = [];
      const dp = worstSw.summary.pelvis_max_toward_pct - bestSw.summary.pelvis_max_toward_pct;
      const ds = worstSw.summary.spine_delta_impact_deg - bestSw.summary.spine_delta_impact_deg;
      const dh = worstSw.summary.head_vertical_range_in - bestSw.summary.head_vertical_range_in;
      if (Math.abs(dp) >= 1.0) parts.push(`pelvis moved ${Math.abs(dp).toFixed(1)}% more toward the ball`);
      if (Math.abs(ds) >= 2.0) parts.push(`spine angle shifted ${Math.abs(ds).toFixed(1)}° more by impact`);
      if (Math.abs(dh) >= 0.7) parts.push(`head moved ${Math.abs(dh).toFixed(1)}" more vertically`);
      if (!parts.length) parts.push(`tempo shifted from ${bestSw.tempo.label} to ${worstSw.tempo.label}`);
      bestVsWorst = `Swing #${bestSw.number} (${bestSw.evaluation.score}/100) vs Swing #${worstSw.number} (${worstSw.evaluation.score}/100): on the weaker swing, ${parts.slice(0, 2).join(" and ")}.`;
    }

    let drift = null;
    if (swingsOut.length >= 2) {
      const k = Math.min(10, Math.floor(swingsOut.length / 2));
      const first = swingsOut.slice(0, k), last = swingsOut.slice(-k);
      const avg = (arr, fn) => arr.reduce((s, x) => s + fn(x), 0) / arr.length;
      const fSc = round1(avg(first, (s) => s.evaluation.score));
      const lSc = round1(avg(last, (s) => s.evaluation.score));
      const delta = round1(lSc - fSc);
      drift = {
        window_size: k,
        first_avg_score: fSc,
        last_avg_score: lSc,
        score_delta: delta,
        first_avg_tempo: round2(avg(first, (s) => s.tempo.ratio)),
        last_avg_tempo: round2(avg(last, (s) => s.tempo.ratio)),
        first_avg_spine_delta: round1(avg(first, (s) => s.summary.spine_delta_impact_deg)),
        last_avg_spine_delta: round1(avg(last, (s) => s.summary.spine_delta_impact_deg)),
        verdict: delta >= 3
          ? `Warming up nicely: score improved +${delta} pts over the session.`
          : delta <= -3
            ? `Fatigue showing: score dipped ${delta} pts on the final ${k} swings.`
            : `Rock-solid consistency: form held steady (${delta >= 0 ? "+" : ""}${delta} pts) across the session.`,
      };
    }

    return {
      meta: { height_inches: heightInches, handedness, gender, camera_view: detectedView },
      video,
      ball: tracking.ball || null,
      swings: swingsOut,
      session: {
        total_swings: swingsOut.length,
        counts,
        good_pct: round1((100 * counts.Good) / Math.max(swingsOut.length, 1)),
        best_streak: bestStreak,
        best_swing_number: bestSw.number,
        worst_swing_number: worstSw.number,
        best_vs_worst: bestVsWorst,
        drift,
      },
      frame_metrics: frameMetrics,
      frames,
    };
  }

  return { analyzeSession };
})();
