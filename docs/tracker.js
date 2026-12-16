/**
 * Client-side MediaPipe Pose Landmarker (WASM/WebGL) video tracker,
 * 3-swing canvas demo generator, and 1080x1350 coach video exporter.
 */
window.GolfTracker = (() => {
  const LANDMARK_INDICES = {
    nose: 0, left_ear: 7, right_ear: 8,
    left_shoulder: 11, right_shoulder: 12,
    left_elbow: 13, right_elbow: 14,
    left_wrist: 15, right_wrist: 16,
    left_hip: 23, right_hip: 24,
    left_knee: 25, right_knee: 26,
    left_ankle: 27, right_ankle: 28,
    left_heel: 29, right_heel: 30,
    left_foot: 31, right_foot: 32,
  };
  const LM_NAMES = Object.keys(LANDMARK_INDICES);

  const SKELETON_EDGES = [
    ["left_shoulder", "right_shoulder"], ["left_shoulder", "left_elbow"], ["left_elbow", "left_wrist"],
    ["right_shoulder", "right_elbow"], ["right_elbow", "right_wrist"],
    ["left_shoulder", "left_hip"], ["right_shoulder", "right_hip"], ["left_hip", "right_hip"],
    ["left_hip", "left_knee"], ["left_knee", "left_ankle"],
    ["right_hip", "right_knee"], ["right_knee", "right_ankle"],
  ];
  const JOINT_KEYS = [
    "left_shoulder", "right_shoulder", "left_elbow", "right_elbow", "left_wrist", "right_wrist",
    "left_hip", "right_hip", "left_knee", "right_knee", "left_ankle", "right_ankle",
  ];

  let landmarkerPromise = null;

  async function getPoseLandmarker(onProgress) {
    if (!landmarkerPromise) {
      landmarkerPromise = (async () => {
        if (onProgress) onProgress(0.06, "Loading MediaPipe Pose AI (first run caches locally)...");
        const vision = await import("https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/vision_bundle.mjs");
        const { FilesetResolver, PoseLandmarker } = vision;
        const fileset = await FilesetResolver.forVisionTasks(
          "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm"
        );
        const modelAssetPath =
          "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/latest/pose_landmarker_full.task";
        try {
          return await PoseLandmarker.createFromOptions(fileset, {
            baseOptions: { modelAssetPath, delegate: "GPU" },
            runningMode: "VIDEO",
            numPoses: 1,
            minPoseDetectionConfidence: 0.35,
            minPosePresenceConfidence: 0.35,
            minTrackingConfidence: 0.35,
          });
        } catch (_) {
          return await PoseLandmarker.createFromOptions(fileset, {
            baseOptions: { modelAssetPath, delegate: "CPU" },
            runningMode: "VIDEO",
            numPoses: 1,
            minPoseDetectionConfidence: 0.35,
            minPosePresenceConfidence: 0.35,
            minTrackingConfidence: 0.35,
          });
        }
      })();
    }
    return landmarkerPromise;
  }

  function seekVideo(video, timeSec) {
    return new Promise((resolve) => {
      const target = Math.min(Math.max(timeSec, 0), Math.max((video.duration || 0.1) - 0.01, 0));
      if (Math.abs(video.currentTime - target) < 0.005) {
        resolve();
        return;
      }
      const onSeeked = () => {
        video.removeEventListener("seeked", onSeeked);
        resolve();
      };
      video.addEventListener("seeked", onSeeked, { once: true });
      video.currentTime = target;
    });
  }

  function estimateClubhead(lm, handedness) {
    const lw = lm.left_wrist, rw = lm.right_wrist;
    const le = lm.left_elbow, re = lm.right_elbow;
    const ls = lm.left_shoulder, rs = lm.right_shoulder;
    const hx = 0.5 * (lw[0] + rw[0]);
    const hy = 0.5 * (lw[1] + rw[1]);
    const fx = handedness === "left" ? rw[0] - re[0] : lw[0] - le[0];
    const fy = handedness === "left" ? rw[1] - re[1] : lw[1] - le[1];
    const armLen = handedness === "left"
      ? Math.hypot(rw[0] - re[0], rw[1] - re[1]) + Math.hypot(re[0] - rs[0], re[1] - rs[1])
      : Math.hypot(lw[0] - le[0], lw[1] - le[1]) + Math.hypot(le[0] - ls[0], le[1] - ls[1]);
    const fn = Math.hypot(fx, fy) || 1;
    const dx = fx / fn, dy = fy / fn;
    const clubLen = Math.max(0.14, Math.min(0.35, armLen * 1.15));
    return [
      Math.max(0.01, Math.min(0.99, hx + dx * clubLen)),
      Math.max(0.01, Math.min(0.99, hy + dy * clubLen)),
    ];
  }

  function interpolateFrames(samples, totalOutFrames, fps, handedness) {
    const valid = samples.filter((s) => s.lm !== null);
    if (!valid.length) {
      throw new Error("No golfer pose detected. Make sure your full body is visible in frame.");
    }
    const out = [];
    for (let i = 0; i < totalOutFrames; i++) {
      const t = i / fps;
      // Find bracketing valid samples
      let a = valid[0], b = valid[valid.length - 1];
      for (let j = 0; j < valid.length - 1; j++) {
        if (valid[j].t <= t && valid[j + 1].t >= t) {
          a = valid[j];
          b = valid[j + 1];
          break;
        }
      }
      if (t <= valid[0].t) { a = b = valid[0]; }
      else if (t >= valid[valid.length - 1].t) { a = b = valid[valid.length - 1]; }
      const u = b.t > a.t ? (t - a.t) / (b.t - a.t) : 0;

      const lm = {};
      for (const name of LM_NAMES) {
        const pa = a.lm[name], pb = b.lm[name];
        lm[name] = [
          Math.round((pa[0] + (pb[0] - pa[0]) * u) * 10000) / 10000,
          Math.round((pa[1] + (pb[1] - pa[1]) * u) * 10000) / 10000,
          Math.round((pa[2] + (pb[2] - pa[2]) * u) * 1000) / 1000,
        ];
      }
      const hands = [
        Math.round(0.5 * (lm.left_wrist[0] + lm.right_wrist[0]) * 10000) / 10000,
        Math.round(0.5 * (lm.left_wrist[1] + lm.right_wrist[1]) * 10000) / 10000,
      ];
      const clubhead = estimateClubhead(lm, handedness).map((v) => Math.round(v * 10000) / 10000);
      out.push({ frame: i, t: Math.round(t * 10000) / 10000, landmarks: lm, hands, clubhead });
    }
    return out;
  }

  async function trackVideoFile(file, opts = {}, onProgress) {
    const handedness = opts.handedness || "right";
    const videoUrl = URL.createObjectURL(file);

    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    video.src = videoUrl;

    await new Promise((resolve, reject) => {
      video.onloadedmetadata = resolve;
      video.onerror = () => reject(new Error("Could not read this video format in your browser."));
    });

    const width = video.videoWidth || 720;
    const height = video.videoHeight || 1280;
    const duration = Math.min(video.duration || 3, 60); // cap at 60s for mobile memory safety
    const outFps = 30;
    const totalOutFrames = Math.max(12, Math.round(duration * outFps));

    // Adaptive sample rate: ~15 fps for short clips, ~10 fps for longer sessions (max ~180 samples)
    const sampleCount = Math.min(Math.max(Math.round(duration * 14), 24), 180);
    const landmarker = await getPoseLandmarker(onProgress);

    const samples = [];
    let lastTs = -1;
    for (let s = 0; s < sampleCount; s++) {
      const t = (s / Math.max(sampleCount - 1, 1)) * Math.max(duration - 0.03, 0.01);
      await seekVideo(video, t);
      let tsMs = Math.round(t * 1000);
      if (tsMs <= lastTs) tsMs = lastTs + 1;
      lastTs = tsMs;

      const res = landmarker.detectForVideo(video, tsMs);
      let lmMap = null;
      if (res.landmarks && res.landmarks.length > 0) {
        const lms = res.landmarks[0];
        lmMap = {};
        for (const name of LM_NAMES) {
          const pt = lms[LANDMARK_INDICES[name]];
          lmMap[name] = [pt.x, pt.y, pt.visibility ?? 1.0];
        }
      }
      samples.push({ t, lm: lmMap });
      if (onProgress && s % 3 === 0) {
        onProgress(0.12 + 0.72 * (s / sampleCount), `Tracking pose (${s + 1}/${sampleCount} samples)...`);
      }
    }

    if (onProgress) onProgress(0.86, "Smoothing skeleton & club path...");
    const frames = interpolateFrames(samples, totalOutFrames, outFps, handedness);

    return {
      videoUrl,
      videoElement: video,
      tracking: {
        video: {
          width, height, fps: outFps,
          frame_count: frames.length,
          duration_s: Math.round(duration * 1000) / 1000,
          detected_frames: samples.filter((s) => s.lm).length,
        },
        ball: null,
        frames,
      },
    };
  }

  /**
   * Draw the exact Slide-1 multi-coloured line overlays onto any 2D canvas context.
   */
  function drawColouredOverlays(ctx, analysis, frameIdx, rect, toggles = {}) {
    const { offX, offY, drawW, drawH, dpr = 1 } = rect;
    const f = analysis.frames[frameIdx];
    const m = analysis.frame_metrics[frameIdx];
    if (!f || !m) return;
    const sw = analysis.swings[m.swing_index];
    const lm = f.landmarks;
    const pt = (arr) => [offX + arr[0] * drawW, offY + arr[1] * drawH];

    // 1. Gold Pelvis Wall + Gold Head Level + Pink Address Spine & Torsion Plane
    if (toggles.ref !== false) {
      const alm = analysis.frames[sw.frames.address].landmarks;
      const aHip = pt([(alm.left_hip[0] + alm.right_hip[0]) / 2, (alm.left_hip[1] + alm.right_hip[1]) / 2]);
      const aSh = pt([(alm.left_shoulder[0] + alm.right_shoulder[0]) / 2, (alm.left_shoulder[1] + alm.right_shoulder[1]) / 2]);
      const aHead = pt(alm.nose);
      const aAnkleY = Math.max(pt(alm.left_ankle)[1], pt(alm.right_ankle)[1]);

      ctx.strokeStyle = "rgba(244, 196, 48, 0.82)";
      ctx.lineWidth = 2 * dpr;
      ctx.setLineDash([7 * dpr, 5 * dpr]);
      ctx.beginPath();
      ctx.moveTo(aHip[0], Math.max(offY + 12 * dpr, aSh[1] - 24 * dpr));
      ctx.lineTo(aHip[0], Math.min(offY + drawH - 8 * dpr, aAnkleY + 6 * dpr));
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(aHead[0] - 34 * dpr, aHead[1] - 14 * dpr);
      ctx.lineTo(aHead[0] + 34 * dpr, aHead[1] - 14 * dpr);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.strokeStyle = "rgba(255, 94, 168, 0.9)";
      ctx.lineWidth = 2.6 * dpr;
      ctx.beginPath();
      ctx.moveTo(aHip[0], aHip[1]);
      ctx.lineTo(aSh[0], aSh[1]);
      ctx.stroke();

      const ls = pt(lm.left_shoulder), rs = pt(lm.right_shoulder);
      const lh = pt(lm.left_hip), rh = pt(lm.right_hip);
      ctx.strokeStyle = "rgba(255, 94, 168, 0.72)";
      ctx.lineWidth = 1.8 * dpr;
      ctx.beginPath();
      ctx.moveTo(ls[0], ls[1]); ctx.lineTo(rh[0], rh[1]);
      ctx.moveTo(rs[0], rs[1]); ctx.lineTo(lh[0], lh[1]);
      ctx.stroke();
    }

    // 2. Clubhead & hand path glowing curve
    if (toggles.path !== false) {
      const startTrail = Math.max(sw.frames.backswing_start, frameIdx - 45);
      if (frameIdx > startTrail) {
        ctx.strokeStyle = "rgba(255, 94, 168, 0.65)";
        ctx.lineWidth = 2 * dpr;
        ctx.beginPath();
        for (let k = startTrail; k <= frameIdx; k++) {
          const hp = pt(analysis.frames[k].hands);
          if (k === startTrail) ctx.moveTo(hp[0], hp[1]);
          else ctx.lineTo(hp[0], hp[1]);
        }
        ctx.stroke();

        for (let k = startTrail + 1; k <= frameIdx; k++) {
          const p0 = pt(analysis.frames[k - 1].clubhead);
          const p1 = pt(analysis.frames[k].clubhead);
          const alpha = (k - startTrail) / Math.max(frameIdx - startTrail, 1);
          ctx.strokeStyle = `rgba(63, 212, 255, ${0.28 + 0.72 * alpha})`;
          ctx.lineWidth = (2.2 + 3.2 * alpha) * dpr;
          ctx.beginPath();
          ctx.moveTo(p0[0], p0[1]);
          ctx.lineTo(p1[0], p1[1]);
          ctx.stroke();
        }
        const hPt = pt(f.hands), cPt = pt(f.clubhead);
        ctx.strokeStyle = "#3fd4ff";
        ctx.lineWidth = 2.6 * dpr;
        ctx.beginPath();
        ctx.moveTo(hPt[0], hPt[1]);
        ctx.lineTo(cPt[0], cPt[1]);
        ctx.stroke();
        ctx.fillStyle = "#f4c430";
        ctx.beginPath();
        ctx.arc(cPt[0], cPt[1], 5.5 * dpr, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 3. Neon lime skeleton + Cyan live spine + numbered badges
    if (toggles.skeleton !== false) {
      ctx.strokeStyle = "#b8ff42";
      ctx.lineWidth = 2.8 * dpr;
      ctx.lineCap = "round";
      for (const [a, b] of SKELETON_EDGES) {
        const pa = pt(lm[a]), pb = pt(lm[b]);
        ctx.beginPath();
        ctx.moveTo(pa[0], pa[1]);
        ctx.lineTo(pb[0], pb[1]);
        ctx.stroke();
      }

      const hipMid = pt([(lm.left_hip[0] + lm.right_hip[0]) / 2, (lm.left_hip[1] + lm.right_hip[1]) / 2]);
      const shMid = pt([(lm.left_shoulder[0] + lm.right_shoulder[0]) / 2, (lm.left_shoulder[1] + lm.right_shoulder[1]) / 2]);
      ctx.strokeStyle = "#3fd4ff";
      ctx.lineWidth = 3 * dpr;
      ctx.beginPath();
      ctx.moveTo(hipMid[0], hipMid[1]);
      ctx.lineTo(shMid[0], shMid[1]);
      ctx.stroke();

      for (const k of JOINT_KEYS) {
        const p = pt(lm[k]);
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(p[0], p[1], 4 * dpr, 0, Math.PI * 2);
        ctx.fill();
      }

      const rh = analysis.meta.handedness === "right";
      const leadK = pt(lm[rh ? "left_knee" : "right_knee"]);
      const trailK = pt(lm[rh ? "right_knee" : "left_knee"]);
      const nose = pt(lm.nose);
      const badges = [
        ["1", hipMid[0], hipMid[1] - 10 * dpr],
        ["2", leadK[0] + 12 * dpr, leadK[1]],
        ["3", trailK[0] - 12 * dpr, trailK[1]],
        ["4", nose[0] + 16 * dpr, nose[1] - 12 * dpr],
      ];
      ctx.font = `800 ${11 * dpr}px -apple-system, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (const [num, bx, by] of badges) {
        ctx.fillStyle = "#b8ff42";
        ctx.beginPath();
        ctx.arc(bx, by, 9.5 * dpr, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#06140c";
        ctx.fillText(num, bx, by + 0.5 * dpr);
      }
    }

    if (analysis.ball) {
      const bp = pt(analysis.ball);
      ctx.strokeStyle = "#f4c430";
      ctx.lineWidth = 2.2 * dpr;
      ctx.beginPath();
      ctx.arc(bp[0], bp[1], 9 * dpr, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  async function captureVerificationFrames(videoEl, analysis, demoRenderer) {
    const sw = analysis.swings[0];
    const targets = [
      ["ADDRESS", sw.frames.address],
      ["TOP OF BACKSWING", sw.frames.top],
      ["IMPACT", sw.frames.impact],
    ];
    const cw = 540, ch = 810;
    const canvas = document.createElement("canvas");
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext("2d");
    const fps = analysis.video.fps || 30;
    const urls = [];

    for (const [label, fIdx] of targets) {
      ctx.fillStyle = "#06110c";
      ctx.fillRect(0, 0, cw, ch);
      if (demoRenderer) {
        demoRenderer(ctx, fIdx, cw, ch);
      } else if (videoEl) {
        await seekVideo(videoEl, fIdx / fps);
        const va = (videoEl.videoWidth || 720) / (videoEl.videoHeight || 1280);
        const ba = cw / ch;
        let dw = cw, dh = ch, ox = 0, oy = 0;
        if (va > ba) { dw = ch * va; ox = (cw - dw) / 2; }
        else { dh = cw / va; oy = (ch - dh) / 2; }
        ctx.drawImage(videoEl, ox, oy, dw, dh);
        drawColouredOverlays(ctx, analysis, fIdx, { offX: ox, offY: oy, drawW: dw, drawH: dh, dpr: 1.1 });
      }
      if (demoRenderer) {
        drawColouredOverlays(ctx, analysis, fIdx, { offX: 0, offY: 0, drawW: cw, drawH: ch, dpr: 1.1 });
      }
      ctx.fillStyle = "rgba(7, 18, 14, 0.85)";
      ctx.fillRect(14, 14, 210, 38);
      ctx.fillStyle = "#f4c430";
      ctx.font = "800 15px -apple-system, sans-serif";
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(label, 24, 33);
      urls.push(canvas.toDataURL("image/jpeg", 0.86));
    }
    return urls;
  }

  /**
   * Instant 3-swing driving-range demo generator (100% in-browser).
   */
  function createDemoSession() {
    const w = 720, h = 1280, fps = 30, perSwing = 90, numSwings = 3;
    const lerp = (a, b, t) => a + (b - a) * t;
    const ease = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
    const profiles = [
      { pelvis_ext: 0.012, head_bob: -0.014, spine_shift: 0.012, top_f: 46, imp_f: 56 },
      { pelvis_ext: 0.048, head_bob: -0.045, spine_shift: 0.055, top_f: 42, imp_f: 55 },
      { pelvis_ext: 0.016, head_bob: -0.018, spine_shift: 0.018, top_f: 47, imp_f: 57 },
    ];
    const frames = [];
    for (let s = 0; s < numSwings; s++) {
      const p = profiles[s];
      const addrF = 16, topF = p.top_f, impF = p.imp_f, finF = 76;
      for (let lf = 0; lf < perSwing; lf++) {
        const gf = s * perSwing + lf;
        let bs = 0, ds = 0, ft = 0;
        if (lf > addrF && lf <= topF) bs = ease((lf - addrF) / (topF - addrF));
        else if (lf > topF && lf <= impF) { bs = 1; ds = ease((lf - topF) / (impF - topF)); }
        else if (lf > impF && lf <= finF) { bs = 1; ds = 1; ft = ease((lf - impF) / (finF - impF)); }
        else if (lf > finF) { bs = 1; ds = 1; ft = 1; }

        const la = [0.39, 0.84, 0.99], ra = [0.33, 0.85, 0.99];
        const lk = [0.43 + 0.012 * bs - 0.018 * ds, 0.695, 0.99];
        const rk = [0.36 - 0.010 * bs + 0.022 * ds, 0.705, 0.99];
        const pdx = p.pelvis_ext * ds - 0.008 * bs + 0.012 * ft;
        const lh = [0.35 + pdx, 0.56, 0.99], rh = [0.29 + pdx, 0.565, 0.99];
        const sLift = p.spine_shift * ds + 0.045 * ft;
        const sx = 0.46 - 0.03 * bs + 0.015 * ds - 0.05 * ft;
        const sy = 0.385 - sLift;
        const ls = [sx + 0.025, sy, 0.99], rs = [sx - 0.035, sy + 0.015, 0.99];
        const hdy = p.head_bob * Math.sin(Math.PI * Math.max(bs, ds)) - 0.025 * ft;
        const nose = [sx + 0.06, sy - 0.065 + hdy, 0.99];
        const le = [nose[0] - 0.025, nose[1] - 0.005, 0.95], re = [nose[0] - 0.045, nose[1] - 0.005, 0.95];

        let hx, hy, ang;
        if (lf <= topF) { hx = lerp(0.51, 0.30, bs); hy = lerp(0.57, 0.31, bs); ang = lerp(1.15, -2.55, bs); }
        else if (lf <= impF) { hx = lerp(0.30, 0.52, ds); hy = lerp(0.31, 0.56, ds); ang = lerp(-2.55, 1.18, ds); }
        else { hx = lerp(0.52, 0.36, ft); hy = lerp(0.56, 0.28, ft); ang = lerp(1.18, -2.30, ft); }

        const lw = [hx + 0.01, hy, 0.99], rw = [hx - 0.01, hy + 0.008, 0.99];
        const lelb = [0.5 * (ls[0] + lw[0]) + 0.01, 0.5 * (ls[1] + lw[1]) + 0.02, 0.98];
        const relb = [0.5 * (rs[0] + rw[0]) - 0.02, 0.5 * (rs[1] + rw[1]) + 0.03, 0.98];
        const ch = [
          Math.max(0.05, Math.min(0.95, hx + Math.cos(ang) * 0.22 * (h / w) * 0.55)),
          Math.max(0.05, Math.min(0.92, hy + Math.sin(ang) * 0.22)),
        ];

        frames.push({
          frame: gf, t: Math.round((gf / fps) * 10000) / 10000,
          local_f: lf, imp_f: impF,
          landmarks: {
            nose, left_ear: le, right_ear: re, left_shoulder: ls, right_shoulder: rs,
            left_elbow: lelb, right_elbow: relb, left_wrist: lw, right_wrist: rw,
            left_hip: lh, right_hip: rh, left_knee: lk, right_knee: rk,
            left_ankle: la, right_ankle: ra,
            left_heel: [la[0] - 0.01, la[1] + 0.01, 0.95], right_heel: [ra[0] - 0.01, ra[1] + 0.01, 0.95],
            left_foot: [la[0] + 0.04, la[1] + 0.015, 0.95], right_foot: [ra[0] + 0.04, ra[1] + 0.015, 0.95],
          },
          hands: [hx, hy], clubhead: ch,
        });
      }
    }

    function drawDemoFrame(ctx, frameIdx, cw, ch) {
      const f = frames[frameIdx];
      if (!f) return;
      // Sunset sky
      const sky = ctx.createLinearGradient(0, 0, 0, ch * 0.46);
      sky.addColorStop(0, "#7b93b8"); sky.addColorStop(1, "#dcb596");
      ctx.fillStyle = sky; ctx.fillRect(0, 0, cw, ch * 0.46);
      // Fairway turf
      const turf = ctx.createLinearGradient(0, ch * 0.45, 0, ch * 0.8);
      turf.addColorStop(0, "#466e38"); turf.addColorStop(1, "#2f5629");
      ctx.fillStyle = turf; ctx.fillRect(0, ch * 0.45, cw, ch * 0.36);
      // Mat
      ctx.fillStyle = "#223e24"; ctx.fillRect(0, ch * 0.8, cw, ch * 0.2);
      ctx.strokeStyle = "#3f6542"; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(0, ch * 0.8); ctx.lineTo(cw, ch * 0.8); ctx.stroke();

      // Ball
      const bx = 0.64 * cw, by = 0.835 * ch;
      ctx.fillStyle = "#f8faf8";
      if (f.local_f <= f.imp_f + 1) {
        ctx.beginPath(); ctx.arc(bx, by, 5.5, 0, Math.PI * 2); ctx.fill();
      } else {
        const ft = (f.local_f - f.imp_f) / 18;
        ctx.beginPath(); ctx.arc(bx + ft * cw * 0.2, by - ft * ch * 0.3 + ft * ft * ch * 0.08, 3.8, 0, Math.PI * 2); ctx.fill();
      }

      const P = (n) => [f.landmarks[n][0] * cw, f.landmarks[n][1] * ch];
      const seg = (a, b, col, lw) => {
        ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.lineCap = "round";
        ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
      };
      seg(P("right_hip"), P("right_knee"), "#1c2024", cw * 0.032);
      seg(P("right_knee"), P("right_ankle"), "#1c2024", cw * 0.025);
      seg(P("left_hip"), P("left_knee"), "#262b30", cw * 0.032);
      seg(P("left_knee"), P("left_ankle"), "#262b30", cw * 0.025);
      ctx.fillStyle = "#20252a";
      ctx.beginPath();
      ctx.moveTo(...P("left_shoulder")); ctx.lineTo(...P("right_shoulder"));
      ctx.lineTo(...P("right_hip")); ctx.lineTo(...P("left_hip"));
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#6c5848";
      ctx.beginPath(); ctx.arc(...P("nose"), cw * 0.036, 0, Math.PI * 2); ctx.fill();
      seg(P("right_shoulder"), P("right_elbow"), "#2b3036", cw * 0.022);
      seg(P("right_elbow"), P("right_wrist"), "#2b3036", cw * 0.018);
      seg(P("left_shoulder"), P("left_elbow"), "#343a40", cw * 0.022);
      seg(P("left_elbow"), P("left_wrist"), "#343a40", cw * 0.018);
      seg([f.hands[0] * cw, f.hands[1] * ch], [f.clubhead[0] * cw, f.clubhead[1] * ch], "#cbd2d8", 3.5);
    }

    return {
      tracking: {
        video: { width: w, height: h, fps, frame_count: frames.length, duration_s: frames.length / fps, detected_frames: frames.length },
        ball: [0.64, 0.835],
        frames,
      },
      drawDemoFrame,
    };
  }

  /**
   * Client-side 1080x1350 Coach Video Export using Canvas + MediaRecorder.
   */
  async function exportCoachVideo(videoEl, analysis, demoRenderer, onProgress) {
    if (typeof MediaRecorder === "undefined") {
      throw new Error("Video export is not supported in this browser.");
    }
    const W = 1080, H = 1350, LW = 640, RW = 440;
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");

    const mimeCandidates = ["video/mp4;codecs=avc1", "video/mp4", "video/webm;codecs=vp9", "video/webm"];
    const mimeType = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || "";
    const stream = canvas.captureStream(30);
    const recorder = new MediaRecorder(stream, mimeType ? { mimeType, videoBitsPerSecond: 3_500_000 } : undefined);
    const chunks = [];
    recorder.ondataavailable = (e) => { if (e.data && e.data.size > 0) chunks.push(e.data); };

    const donePromise = new Promise((resolve) => {
      recorder.onstop = () => {
        const blob = new Blob(chunks, { type: mimeType || "video/webm" });
        const ext = (mimeType || "").includes("mp4") ? "mp4" : "webm";
        resolve({ url: URL.createObjectURL(blob), ext });
      };
    });

    recorder.start();
    const fps = analysis.video.fps || 30;
    const total = analysis.frames.length;

    for (let i = 0; i < total; i++) {
      // Left video pane
      ctx.fillStyle = "#06110c";
      ctx.fillRect(0, 0, LW, H);
      if (demoRenderer) {
        demoRenderer(ctx, i, LW, H);
        drawColouredOverlays(ctx, analysis, i, { offX: 0, offY: 0, drawW: LW, drawH: H, dpr: 1.35 });
      } else if (videoEl) {
        await seekVideo(videoEl, i / fps);
        const va = (videoEl.videoWidth || 720) / (videoEl.videoHeight || 1280);
        const ba = LW / H;
        let dw = LW, dh = H, ox = 0, oy = 0;
        if (va > ba) { dw = H * va; ox = (LW - dw) / 2; }
        else { dh = LW / va; oy = (H - dh) / 2; }
        ctx.save();
        ctx.beginPath(); ctx.rect(0, 0, LW, H); ctx.clip();
        ctx.drawImage(videoEl, ox, oy, dw, dh);
        drawColouredOverlays(ctx, analysis, i, { offX: ox, offY: oy, drawW: dw, drawH: dh, dpr: 1.35 });
        ctx.restore();
      }

      // Right dark telemetry HUD
      drawHudCanvas(ctx, LW, RW, H, analysis, i);

      if (onProgress && i % 5 === 0) {
        onProgress(i / total, `Exporting 1080×1350 coach video (${i + 1}/${total})...`);
      }
      await new Promise((r) => setTimeout(r, 16));
    }

    recorder.stop();
    return donePromise;
  }

  function drawHudCanvas(ctx, x0, rw, h, analysis, frameIdx) {
    const fm = analysis.frame_metrics[frameIdx];
    const sw = analysis.swings[fm.swing_index];
    ctx.fillStyle = "#08140f";
    ctx.fillRect(x0, 0, rw, h);
    ctx.strokeStyle = "#1e3d2f"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x0, 0); ctx.lineTo(x0, h); ctx.stroke();

    const pad = 22;
    let y = 44;
    ctx.fillStyle = "#f3f7f4"; ctx.font = "800 22px -apple-system, sans-serif"; ctx.textAlign = "left";
    ctx.fillText("GOLF COACH", x0 + pad, y);
    ctx.fillStyle = "#f4c430"; ctx.font = "700 14px -apple-system, sans-serif"; ctx.textAlign = "right";
    ctx.fillText(analysis.meta.gender === "female" ? "LPGA LAB" : "PGA LAB", x0 + rw - pad, y);
    y += 28;

    // Phase pills
    const phases = ["address", "backswing", "downswing", "follow"];
    const pw = (rw - pad * 2 - 18) / 4;
    phases.forEach((ph, idx) => {
      const px = x0 + pad + idx * (pw + 6);
      const act = ph === fm.phase;
      ctx.fillStyle = act ? "#19d68c" : "#11241b";
      ctx.fillRect(px, y, pw, 32);
      ctx.fillStyle = act ? "#05150d" : "#93b0a2";
      ctx.font = "700 13px -apple-system, sans-serif"; ctx.textAlign = "center";
      ctx.fillText(ph, px + pw / 2, y + 21);
    });
    y += 72;

    // Live numbers
    ctx.textAlign = "left";
    ctx.fillStyle = "#93b0a2"; ctx.font = "700 15px -apple-system, sans-serif";
    ctx.fillText("LIVE METRICS", x0 + pad, y);
    y += 32;
    const rows = [
      ["1 Spine forward bend", `${Math.round(fm.spine_bend_deg)}°`, "#b8ff42"],
      ["2 Lead knee", `${Math.round(fm.lead_knee_deg)}°`, "#b8ff42"],
      ["3 Trail knee", `${Math.round(fm.trail_knee_deg)}°`, "#b8ff42"],
      ["4 Head rise", `${fm.head_rise_pct >= 0 ? "+" : ""}${fm.head_rise_pct.toFixed(1)}%`, "#b8ff42"],
      ["Pelvis toward ball", `${fm.pelvis_toward_ball_pct >= 0 ? "+" : ""}${fm.pelvis_toward_ball_pct.toFixed(1)}%`, "#3fd4ff"],
      ["Hands above hips", `${Math.round(fm.hands_above_hips_pct)}%`, "#f3f7f4"],
    ];
    rows.forEach(([lbl, val, col]) => {
      ctx.fillStyle = "#f3f7f4"; ctx.font = "600 17px -apple-system, sans-serif"; ctx.textAlign = "left";
      ctx.fillText(lbl, x0 + pad, y);
      ctx.fillStyle = col; ctx.font = "800 18px -apple-system, sans-serif"; ctx.textAlign = "right";
      ctx.fillText(val, x0 + rw - pad, y);
      y += 40;
    });

    y += 24;
    ctx.textAlign = "left"; ctx.fillStyle = "#93b0a2"; ctx.font = "700 15px -apple-system, sans-serif";
    ctx.fillText(`TEMPO: ${sw.tempo.label}  •  SCORE: ${sw.evaluation.score}/100 (${sw.evaluation.grade})`, x0 + pad, y);
    y += 42;

    ctx.fillStyle = "#93b0a2"; ctx.fillText("PIN-HIGH CHECKS", x0 + pad, y);
    y += 30;
    sw.evaluation.checks.forEach((c) => {
      ctx.fillStyle = c.passed ? "#38e58d" : "#ff6274";
      ctx.fillRect(x0 + pad, y - 13, 14, 14);
      ctx.fillStyle = "#f3f7f4"; ctx.font = "600 15px -apple-system, sans-serif"; ctx.textAlign = "left";
      ctx.fillText(c.label, x0 + pad + 24, y);
      ctx.fillStyle = c.passed ? "#38e58d" : "#ff6274"; ctx.textAlign = "right";
      ctx.fillText(c.detail, x0 + rw - pad, y);
      y += 36;
    });
  }

  return {
    trackVideoFile,
    drawColouredOverlays,
    captureVerificationFrames,
    createDemoSession,
    exportCoachVideo,
  };
})();
