/**
 * Golf Trainer — Standalone Client-Side App (GitHub Pages / PWA)
 * Runs MediaPipe Pose Landmarker, biomechanics, PGA/LPGA coaching,
 * localStorage individual golfer profiles, and 1080x1350 coach video export in-browser.
 */
(() => {
  const $ = (id) => document.getElementById(id);

  const STORE_USERS = "gt_users_v1";
  const STORE_CURR = "gt_current_user_v1";
  const STORE_SESSIONS = "gt_sessions_v1";
  const AVATAR_COLORS = ["#19d68c", "#f4c430", "#3fd4ff", "#b8ff42", "#ff8a5b"];

  const state = {
    user: null,
    authMode: "login",
    regHand: "right",
    regGender: "male",
    profHand: "right",
    profCam: "auto",
    profGender: "male",
    analysis: null,
    title: "Golf Session",
    videoUrl: null,
    videoEl: null,
    demoRenderer: null,
    demoPlaying: false,
    demoLastTs: 0,
    demoSpeed: 0.5,
    checkFrames: [],
    activeSwingIdx: 0,
    currentFrameIdx: 0,
    handedness: "right",
    cameraView: "auto",
    gender: "male",
    useMetric: false,
    rafId: null,
  };

  function showView(name) {
    $("uploadView").style.display = name === "upload" ? "block" : "none";
    $("progressView").style.display = name === "progress" ? "block" : "none";
    $("dashboardView").style.display = name === "dashboard" ? "block" : "none";
    $("newUploadBtn").style.display = name === "dashboard" ? "inline-flex" : "none";
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  function inchesToFtIn(totalIn) {
    const r = Math.round(totalIn || 70);
    return [Math.floor(r / 12), r % 12];
  }

  function getHeightInches() {
    if (state.useMetric) return (parseFloat($("heightCm").value) || 178) / 2.54;
    return (parseFloat($("heightFt").value) || 5) * 12 + (parseFloat($("heightIn").value) || 10);
  }

  // --- LocalStorage Golfer Profiles ---
  function loadUsers() {
    try { return JSON.parse(localStorage.getItem(STORE_USERS) || "[]"); } catch { return []; }
  }
  function saveUsers(users) {
    localStorage.setItem(STORE_USERS, JSON.stringify(users));
  }
  function loadSessionHistory() {
    try { return JSON.parse(localStorage.getItem(STORE_SESSIONS) || "[]"); } catch { return []; }
  }
  function saveSessionHistory(list) {
    localStorage.setItem(STORE_SESSIONS, JSON.stringify(list.slice(0, 30)));
  }

  async function hashPassword(pw, salt) {
    const data = new TextEncoder().encode(`${salt}:${pw}`);
    if (crypto && crypto.subtle) {
      const buf = await crypto.subtle.digest("SHA-256", data);
      return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
    }
    return btoa(`${salt}:${pw}`);
  }

  function getUserStats(username) {
    const hist = loadSessionHistory().filter((s) => s.owner === username);
    const swings = hist.reduce((sum, s) => sum + (s.total_swings || 1), 0);
    const avg = hist.length ? Math.round((hist.reduce((sum, s) => sum + (s.avg_score || 0), 0) / hist.length) * 10) / 10 : 0;
    return { sessions: hist.length, swings, avg_score: avg };
  }

  function recordSessionSummary(title, analysis) {
    const owner = state.user ? state.user.username : "__guest__";
    const swings = analysis.swings || [];
    const avgScore = swings.length ? Math.round((swings.reduce((s, x) => s + x.evaluation.score, 0) / swings.length) * 10) / 10 : 0;
    const list = loadSessionHistory();
    list.unshift({
      id: Date.now().toString(36),
      owner,
      title,
      created_at: Date.now(),
      total_swings: analysis.session.total_swings,
      counts: analysis.session.counts,
      good_pct: analysis.session.good_pct,
      avg_score: avgScore,
      gender: analysis.meta.gender,
    });
    saveSessionHistory(list);
    renderAuthUI();
    renderRecentSessions();
  }

  function applyUserDefaultsToUpload(user) {
    if (!user) return;
    const [ft, inch] = inchesToFtIn(user.height_inches);
    $("heightFt").value = ft;
    $("heightIn").value = inch;
    $("heightCm").value = Math.round((user.height_inches || 70) * 2.54);

    state.handedness = user.handedness || "right";
    $("handednessSeg").querySelectorAll(".seg").forEach((b) => b.classList.toggle("active", b.dataset.val === state.handedness));

    state.cameraView = user.camera_view || "auto";
    $("cameraSeg").querySelectorAll(".seg").forEach((b) => b.classList.toggle("active", b.dataset.val === state.cameraView));

    state.gender = user.gender === "female" ? "female" : "male";
    $("genderSeg").querySelectorAll(".seg").forEach((b) => b.classList.toggle("active", b.dataset.val === state.gender));
  }

  function renderAuthUI() {
    const u = state.user;
    if (!u) {
      $("authOpenBtn").style.display = "inline-flex";
      $("profileChipBtn").style.display = "none";
      $("guestProfileBanner").style.display = "flex";
      $("memberProfileCard").style.display = "none";
      return;
    }
    const initial = (u.display_name || u.username || "G").charAt(0).toUpperCase();
    const color = u.avatar_color || "#19d68c";
    $("authOpenBtn").style.display = "none";
    $("profileChipBtn").style.display = "inline-flex";
    $("navAvatar").textContent = initial;
    $("navAvatar").style.background = color;
    $("navName").textContent = u.display_name || u.username;

    $("guestProfileBanner").style.display = "none";
    $("memberProfileCard").style.display = "flex";
    $("memberAvatar").textContent = initial;
    $("memberAvatar").style.background = color;
    $("memberName").textContent = u.display_name || u.username;

    if (u.handicap) {
      $("memberHcp").textContent = `HCP ${u.handicap}`;
      $("memberHcp").style.display = "inline-block";
    } else {
      $("memberHcp").style.display = "none";
    }

    const [ft, inch] = inchesToFtIn(u.height_inches);
    const handLabel = u.handedness === "left" ? "Left-handed" : "Right-handed";
    const genderLabel = u.gender === "female" ? "Female (LPGA)" : "Male (PGA)";
    $("memberMeta").textContent = `@${u.username} • ${genderLabel} • ${ft}'${inch}" • ${handLabel}`;

    const st = getUserStats(u.username);
    $("statSessions").textContent = st.sessions;
    $("statSwings").textContent = st.swings;
    $("statAvg").textContent = st.sessions > 0 ? st.avg_score : "--";

    applyUserDefaultsToUpload(u);
  }

  function loadCurrentUser() {
    const uname = localStorage.getItem(STORE_CURR);
    if (!uname) { state.user = null; renderAuthUI(); return; }
    const found = loadUsers().find((u) => u.username === uname) || null;
    state.user = found;
    renderAuthUI();
  }

  function renderRecentSessions() {
    const owner = state.user ? state.user.username : "__guest__";
    const items = loadSessionHistory().filter((s) => s.owner === owner);
    if (!items.length) { $("recentSection").style.display = "none"; return; }
    $("recentSection").style.display = "block";
    $("recentList").innerHTML = items.slice(0, 10).map((s) => `
      <div class="recent-item">
        <div>
          <div class="recent-title">${escapeHtml(s.title)}</div>
          <div class="recent-meta">${s.gender === "female" ? "LPGA" : "PGA"} • ${s.total_swings} swing${s.total_swings > 1 ? "s" : ""} • Good ${s.counts?.Good || 0} / Okay ${s.counts?.Okay || 0} / Poor ${s.counts?.Poor || 0}</div>
        </div>
        <span class="status-pill ${s.avg_score >= 80 ? "good" : s.avg_score >= 60 ? "okay" : "poor"}">${s.avg_score}/100</span>
      </div>
    `).join("");
  }

  // --- Upload, Record & Form Controls ---
  const videoInput = $("videoInput");
  const recordInput = $("recordInput");
  const dropzone = $("dropzone");
  let selectedVideoFile = null;

  function setSelectedFile(file) {
    if (!file) return;
    selectedVideoFile = file;
    $("fileLabel").textContent = file.name || "Recorded golf swing";
    $("analyzeBtn").disabled = false;
  }

  videoInput.addEventListener("change", () => setSelectedFile(videoInput.files[0]));
  if (recordInput) {
    recordInput.addEventListener("change", () => {
      if (recordInput.files[0]) {
        setSelectedFile(recordInput.files[0]);
        $("uploadForm").requestSubmit();
      }
    });
  }
  dropzone.addEventListener("dragover", (e) => { e.preventDefault(); dropzone.classList.add("dragover"); });
  dropzone.addEventListener("dragleave", () => dropzone.classList.remove("dragover"));
  dropzone.addEventListener("drop", (e) => {
    e.preventDefault();
    dropzone.classList.remove("dragover");
    if (e.dataTransfer.files && e.dataTransfer.files[0]) setSelectedFile(e.dataTransfer.files[0]);
  });

  $("unitToggle").addEventListener("click", () => {
    state.useMetric = !state.useMetric;
    $("heightImperial").style.display = state.useMetric ? "none" : "flex";
    $("heightMetric").style.display = state.useMetric ? "flex" : "none";
    $("unitToggle").textContent = state.useMetric ? "ft/in" : "cm";
  });

  $("genderSeg").addEventListener("click", (e) => {
    const b = e.target.closest(".seg");
    if (!b) return;
    $("genderSeg").querySelectorAll(".seg").forEach((x) => x.classList.remove("active"));
    b.classList.add("active");
    state.gender = b.dataset.val;
    if (!state.user) {
      $("heightFt").value = 5;
      $("heightIn").value = state.gender === "female" ? 5 : 10;
      $("heightCm").value = state.gender === "female" ? 165 : 178;
    }
  });

  $("handednessSeg").addEventListener("click", (e) => {
    const b = e.target.closest(".seg");
    if (!b) return;
    $("handednessSeg").querySelectorAll(".seg").forEach((x) => x.classList.remove("active"));
    b.classList.add("active");
    state.handedness = b.dataset.val;
  });

  $("cameraSeg").addEventListener("click", (e) => {
    const b = e.target.closest(".seg");
    if (!b) return;
    $("cameraSeg").querySelectorAll(".seg").forEach((x) => x.classList.remove("active"));
    b.classList.add("active");
    state.cameraView = b.dataset.val;
  });

  $("brandBtn").addEventListener("click", () => { stopLoop(); showView("upload"); renderAuthUI(); renderRecentSessions(); });
  $("newUploadBtn").addEventListener("click", () => { stopLoop(); showView("upload"); renderAuthUI(); renderRecentSessions(); });

  // Analyze recorded/uploaded video 100% client-side
  $("uploadForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = selectedVideoFile || videoInput.files[0];
    if (!f) return;

    showView("progress");
    $("progressTitle").textContent = "Tracking your golf swing...";
    $("progressMsg").textContent = "Initializing MediaPipe Pose AI on device...";
    $("progressBar").style.width = "5%";

    try {
      const { videoUrl, videoElement, tracking } = await window.GolfTracker.trackVideoFile(
        f,
        { handedness: state.handedness },
        (p, msg) => {
          $("progressBar").style.width = `${Math.max(5, Math.round(p * 100))}%`;
          $("progressMsg").textContent = msg;
        }
      );

      $("progressBar").style.width = "90%";
      $("progressMsg").textContent = "Computing biomechanics, pro benchmarks & training routine...";
      const analysis = window.GolfEngine.analyzeSession(tracking, {
        heightInches: getHeightInches(),
        handedness: state.handedness,
        cameraView: state.cameraView,
        gender: state.gender,
      });

      $("progressBar").style.width = "96%";
      $("progressMsg").textContent = "Capturing verification frames...";
      const checkFrames = await window.GolfTracker.captureVerificationFrames(videoElement, analysis, null);

      const title = (f.name || "Recorded Swing").replace(/\.[^.]+$/, "");
      recordSessionSummary(title, analysis);
      loadDashboard({ title, videoUrl, videoEl: videoElement, demoRenderer: null, analysis, checkFrames });
    } catch (err) {
      alert("Analysis error: " + (err.message || err));
      showView("upload");
    }
  });

  // 3-Swing In-Browser Demo
  $("demoBtn").addEventListener("click", async () => {
    showView("progress");
    $("progressTitle").textContent = "Loading 3-Swing Range Demo...";
    $("progressMsg").textContent = "Analyzing 3 swings & building your training routine...";
    $("progressBar").style.width = "45%";

    await new Promise((r) => setTimeout(r, 60));
    const { tracking, drawDemoFrame } = window.GolfTracker.createDemoSession();
    const analysis = window.GolfEngine.analyzeSession(tracking, {
      heightInches: getHeightInches(),
      handedness: state.handedness,
      cameraView: "dtl",
      gender: state.gender,
    });
    const checkFrames = await window.GolfTracker.captureVerificationFrames(null, analysis, drawDemoFrame);
    recordSessionSummary("3-Swing Range Demo", analysis);
    loadDashboard({ title: "3-Swing Range Demo", videoUrl: null, videoEl: null, demoRenderer: drawDemoFrame, analysis, checkFrames });
  });

  // --- Dashboard ---
  function loadDashboard({ title, videoUrl, videoEl, demoRenderer, analysis, checkFrames }) {
    state.title = title;
    state.videoUrl = videoUrl;
    state.videoEl = videoEl;
    state.demoRenderer = demoRenderer;
    state.demoPlaying = false;
    state.demoSpeed = 0.5;
    state.analysis = analysis;
    state.checkFrames = checkFrames || [];
    state.activeSwingIdx = 0;

    showView("dashboard");
    $("sessionTitle").textContent = title;
    const meta = analysis.meta;
    const vid = analysis.video;
    $("metaChips").innerHTML = [
      meta.gender === "female" ? "Female • LPGA" : "Male • PGA",
      `${Math.round(meta.height_inches)}" tall`,
      meta.handedness === "right" ? "Right-handed" : "Left-handed",
      meta.camera_view === "dtl" ? "Down-the-Line" : "Face-On",
      `${vid.fps} fps`,
      `${analysis.swings.length} swing${analysis.swings.length > 1 ? "s" : ""}`,
    ].map((t) => `<span class="chip">${t}</span>`).join("");

    const video = $("swingVideo");
    const demoCanvas = $("demoStageCanvas");
    if (demoRenderer) {
      video.pause();
      video.removeAttribute("src");
      video.style.display = "none";
      demoCanvas.style.display = "block";
    } else {
      demoCanvas.style.display = "none";
      video.style.display = "block";
      video.src = videoUrl;
      video.playbackRate = 0.5;
    }

    $("playPauseBtn").textContent = "Play";
    $("frameScrubber").max = Math.max(0, analysis.frames.length - 1);
    $("frameScrubber").value = 0;
    $("speedGroup").querySelectorAll(".pill").forEach((p) => p.classList.toggle("active", p.dataset.speed === "0.5"));

    $("exportProgressWrap").style.display = "none";
    $("exportResultWrap").style.display = "none";
    $("exportMp4Btn").disabled = false;
    $("exportMp4Btn").textContent = "Export Coach Video";

    renderSwingSelector();
    renderSessionTab();
    renderCheckFramesTab();
    selectSwing(0, false);

    if (demoRenderer) {
      syncCanvasSize();
      seekToFrame(analysis.swings[0].frames.address);
    } else {
      video.onloadedmetadata = () => {
        syncCanvasSize();
        seekToFrame(analysis.swings[0].frames.address);
      };
      video.onloadeddata = () => { syncCanvasSize(); updateFrameUI(state.currentFrameIdx); };
      video.onplaying = () => syncCanvasSize();
    }
    startLoop();
  }

  function renderSwingSelector() {
    const swings = state.analysis.swings;
    const wrap = $("swingSelector");
    if (swings.length <= 1) { wrap.style.display = "none"; return; }
    wrap.style.display = "flex";
    wrap.innerHTML = swings.map((sw, idx) => `
      <button class="swing-pill ${idx === state.activeSwingIdx ? "active" : ""}" data-idx="${idx}">
        Swing #${sw.number} <span class="status-pill ${sw.evaluation.grade.toLowerCase()}">${sw.evaluation.grade}</span>
      </button>
    `).join("");
    wrap.querySelectorAll(".swing-pill").forEach((b) => b.addEventListener("click", () => selectSwing(Number(b.dataset.idx), true)));
  }

  function selectSwing(idx, shouldSeek) {
    state.activeSwingIdx = idx;
    $("swingSelector").querySelectorAll(".swing-pill").forEach((b, i) => b.classList.toggle("active", i === idx));
    const sw = state.analysis.swings[idx];
    renderSwingStaticHud(sw);
    renderCoachTab(sw);
    renderTrainingTab(sw);
    if (shouldSeek) seekToFrame(sw.frames.address);
  }

  function renderSwingStaticHud(sw) {
    const pos = sw.positions;
    const rows = [
      ["Spine bend", "spine_bend_deg", (v) => `${Math.round(v)}°`],
      ["Lead knee", "lead_knee_deg", (v) => `${Math.round(v)}°`],
      ["Trail knee", "trail_knee_deg", (v) => `${Math.round(v)}°`],
      ["Head rise %", "head_rise_pct", (v) => `${v >= 0 ? "+" : ""}${v.toFixed(1)}%`],
      ["Pelvis to ball", "pelvis_toward_ball_pct", (v) => `${v >= 0 ? "+" : ""}${v.toFixed(1)}%`],
    ];
    $("positionsTable").innerHTML = rows.map(([label, key, fmt]) => `
      <div class="pos-row">
        <span>${label}</span>
        <div class="pos-vals">
          <span>${fmt(pos.address[key])}</span>
          <span>${fmt(pos.top[key])}</span>
          <span>${fmt(pos.impact[key])}</span>
        </div>
      </div>
    `).join("");

    $("mTempo").textContent = `${sw.tempo.label} (${sw.tempo.backswing_ms}/${sw.tempo.downswing_ms} ms)`;
    $("checksList").innerHTML = sw.evaluation.checks.map((c) => `
      <div class="check-item">
        <div class="check-left">
          <span class="chk-dot ${c.passed ? "pass" : "fail"}"></span>
          <span>${escapeHtml(c.label)}</span>
        </div>
        <strong style="color:${c.passed ? "var(--green)" : "var(--red)"}">${escapeHtml(c.detail)}</strong>
      </div>
    `).join("");
  }

  function renderCoachTab(sw) {
    const ev = sw.evaluation;
    $("coachScoreNum").textContent = ev.score;
    $("coachGrade").textContent = ev.grade;
    const ringCol = ev.grade === "Good" ? "var(--green)" : ev.grade === "Okay" ? "var(--amber)" : "var(--red)";
    $("scoreRing").style.borderColor = ringCol;
    $("coachGrade").style.color = ringCol;
    $("proMatchName").textContent = ev.pro_match.tour ? `${ev.pro_match.name} (${ev.pro_match.tour})` : ev.pro_match.name;
    $("proMatchWhy").textContent = ev.pro_match.explanation;
    $("strongPointsList").innerHTML = ev.strong_points.map((s) => `<li>${escapeHtml(s)}</li>`).join("");
    $("topFixText").textContent = ev.top_fix;

    if ($("thAmateur")) $("thAmateur").textContent = ev.amateur_label || "Avg Amateur";
    if ($("thPro")) $("thPro").textContent = ev.tour_label || "Tour Pro";
    if ($("benchTableTitle")) $("benchTableTitle").textContent = `You vs ${ev.amateur_label || "Amateur"} vs ${ev.tour_label || "Tour Pro"}`;

    $("benchTableBody").innerHTML = ev.table.map((r) => `
      <tr>
        <td>${escapeHtml(r.metric)}</td>
        <td><strong>${escapeHtml(r.yours)}</strong></td>
        <td class="muted">${escapeHtml(r.amateur)}</td>
        <td class="muted">${escapeHtml(r.pro)}</td>
        <td><span class="status-pill ${r.status}">${r.status}</span></td>
      </tr>
    `).join("");
    $("sourcesNote").textContent = "Benchmarks sourced from: " + ev.sources.map((s) => s.name).join(" • ") + ". No medical advice.";
  }

  function renderTrainingTab(sw) {
    const plan = sw.evaluation.improvement_plan;
    if (!plan) return;
    const routine = plan.routine;
    $("routineTitle").textContent = `${routine.duration_min}-Min Range Routine: ${routine.focus_title}`;
    $("routineSubtitle").textContent = `Built from Swing #${sw.number} (${sw.evaluation.score}/100) — tick off each prompt at the range.`;

    $("routineBlocks").innerHTML = routine.blocks.map((blk, bIdx) => `
      <div class="routine-block">
        <div class="routine-phase">${escapeHtml(blk.phase)}</div>
        <div class="routine-goal">${escapeHtml(blk.goal)}</div>
        <div class="prompt-list">
          ${blk.prompts.map((p, pIdx) => `
            <label class="prompt-item" data-key="${bIdx}-${pIdx}">
              <input type="checkbox" />
              <span>${escapeHtml(p)}</span>
            </label>
          `).join("")}
        </div>
      </div>
    `).join("");
    $("routineBlocks").querySelectorAll(".prompt-item input").forEach((cb) => {
      cb.addEventListener("change", () => cb.closest(".prompt-item").classList.toggle("checked", cb.checked));
    });

    $("improvementCards").innerHTML = plan.actions.map((act) => {
      const pillCls = act.priority === "High" ? "red" : act.priority === "Medium" ? "yellow" : "green";
      return `
        <div class="imp-card">
          <div class="imp-head">
            <h4>${escapeHtml(act.title)}</h4>
            <span class="status-pill ${pillCls}">${escapeHtml(act.priority)} Priority</span>
          </div>
          <p class="imp-what"><strong>Measured:</strong> ${escapeHtml(act.what_happens)}</p>
          <p class="imp-why"><strong>Why it matters:</strong> ${escapeHtml(act.ball_flight_impact)}</p>
          <ol class="imp-steps">${act.how_to_fix.map((s) => `<li>${escapeHtml(s)}</li>`).join("")}</ol>
          <div class="imp-drill-box">
            <div class="imp-drill-name">⛳ Drill: ${escapeHtml(act.drill_name)} • ${escapeHtml(act.reps)}</div>
            <div class="imp-cue">${escapeHtml(act.cue)}</div>
            <div class="imp-target">Next Clip Target: ${escapeHtml(act.target_metric)}</div>
          </div>
        </div>
      `;
    }).join("");

    $("copyRoutineBtn").onclick = async () => {
      const lines = [
        `GOLF TRAINER — ${routine.duration_min}-MIN RANGE ROUTINE`,
        `Focus: ${routine.focus_title}`, "",
        ...routine.blocks.flatMap((b) => [b.phase, `Goal: ${b.goal}`, ...b.prompts.map((p) => `- [ ] ${p}`), ""]),
        "KEY DRILLS:",
        ...plan.actions.map((a) => `• ${a.title} -> ${a.drill_name} (${a.reps}) | ${a.cue}`),
      ];
      try {
        await navigator.clipboard.writeText(lines.join("\n"));
        $("copyRoutineBtn").textContent = "Copied ✓";
        setTimeout(() => { $("copyRoutineBtn").textContent = "Copy Prompts"; }, 1800);
      } catch { alert(lines.join("\n")); }
    };
  }

  function renderSessionTab() {
    const sess = state.analysis.session;
    const swings = state.analysis.swings;
    $("sessionStatGrid").innerHTML = `
      <div class="stat-box"><span>Total Swings</span><strong class="cyan">${sess.total_swings}</strong></div>
      <div class="stat-box"><span>Good</span><strong class="green-txt">${sess.counts.Good}</strong></div>
      <div class="stat-box"><span>Okay</span><strong class="amber-txt">${sess.counts.Okay}</strong></div>
      <div class="stat-box"><span>Poor</span><strong style="color:var(--red)">${sess.counts.Poor}</strong></div>
      <div class="stat-box"><span>Best Streak</span><strong class="lime">${sess.best_streak}</strong></div>
    `;
    $("bestWorstText").textContent = sess.best_vs_worst;
    if (sess.drift) {
      const d = sess.drift;
      $("driftCard").style.display = "block";
      $("driftTitle").textContent = `FATIGUE CHECK (FIRST ${d.window_size} VS LAST ${d.window_size})`;
      $("driftVerdict").textContent = d.verdict;
      $("driftMetrics").innerHTML = `
        <span>Avg Score: <strong>${d.first_avg_score} → ${d.last_avg_score}</strong></span>
        <span>Tempo: <strong>${d.first_avg_tempo}:1 → ${d.last_avg_tempo}:1</strong></span>
        <span>Spine Shift: <strong>${d.first_avg_spine_delta}° → ${d.last_avg_spine_delta}°</strong></span>
      `;
    } else {
      $("driftCard").style.display = "none";
    }
    $("sessionTableBody").innerHTML = swings.map((sw, idx) => {
      const g = sw.evaluation.grade.toLowerCase();
      const tag = sw.number === sess.best_swing_number && swings.length > 1 ? " ★" : sw.number === sess.worst_swing_number && swings.length > 1 ? " ▼" : "";
      return `
        <tr class="clickable" data-idx="${idx}">
          <td><strong>#${sw.number}${tag}</strong></td>
          <td><span class="status-pill ${g}">${sw.evaluation.grade}</span></td>
          <td>${sw.evaluation.score}</td>
          <td>${sw.summary.spine_delta_impact_deg}°</td>
          <td>+${sw.summary.pelvis_max_toward_pct}%</td>
          <td>${sw.summary.head_vertical_range_in}"</td>
          <td>${sw.tempo.label}</td>
        </tr>
      `;
    }).join("");
    $("sessionTableBody").querySelectorAll("tr").forEach((tr) => {
      tr.addEventListener("click", () => { selectSwing(Number(tr.dataset.idx), true); switchTab("telemetry"); });
    });
  }

  function renderCheckFramesTab() {
    const labels = ["Address", "Top of Backswing", "Impact"];
    $("checkFramesGrid").innerHTML = state.checkFrames.map((u, i) => `
      <div class="frame-card">
        <img src="${u}" alt="${labels[i] || "Frame"}" />
        <div>${labels[i] || `Frame ${i + 1}`}</div>
      </div>
    `).join("");
  }

  function switchTab(tabName) {
    $("dashTabs").querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t.dataset.tab === tabName));
    document.querySelectorAll(".tab-pane").forEach((p) => p.classList.toggle("active", p.id === `tab-${tabName}`));
    if (tabName === "telemetry") setTimeout(() => { syncCanvasSize(); updateFrameUI(state.currentFrameIdx); }, 40);
  }
  $("dashTabs").addEventListener("click", (e) => { const t = e.target.closest(".tab"); if (t) switchTab(t.dataset.tab); });

  // --- Video / Demo Canvas Playback & Overlays ---
  function syncCanvasSize() {
    const stageEl = state.demoRenderer ? $("demoStageCanvas") : $("swingVideo");
    const canvas = $("overlayCanvas");
    const rect = stageEl.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      canvas.width = Math.round(rect.width * window.devicePixelRatio);
      canvas.height = Math.round(rect.height * window.devicePixelRatio);
    }
  }
  window.addEventListener("resize", () => { syncCanvasSize(); updateFrameUI(state.currentFrameIdx); });

  function seekToFrame(frameIdx) {
    if (!state.analysis) return;
    const clamped = Math.max(0, Math.min(frameIdx, state.analysis.frames.length - 1));
    state.currentFrameIdx = clamped;
    if (!state.demoRenderer) {
      $("swingVideo").currentTime = clamped / (state.analysis.video.fps || 30);
    }
    updateFrameUI(clamped);
  }

  $("playPauseBtn").addEventListener("click", () => {
    if (state.demoRenderer) {
      state.demoPlaying = !state.demoPlaying;
      state.demoLastTs = performance.now();
      $("playPauseBtn").textContent = state.demoPlaying ? "Pause" : "Play";
    } else {
      const v = $("swingVideo");
      if (v.paused) { v.play(); $("playPauseBtn").textContent = "Pause"; }
      else { v.pause(); $("playPauseBtn").textContent = "Play"; }
    }
  });
  $("swingVideo").addEventListener("ended", () => { $("playPauseBtn").textContent = "Play"; });

  $("frameScrubber").addEventListener("input", (e) => {
    state.demoPlaying = false;
    $("swingVideo").pause();
    $("playPauseBtn").textContent = "Play";
    seekToFrame(Number(e.target.value));
  });
  $("prevFrameBtn").addEventListener("click", () => { state.demoPlaying = false; $("swingVideo").pause(); $("playPauseBtn").textContent = "Play"; seekToFrame(state.currentFrameIdx - 1); });
  $("nextFrameBtn").addEventListener("click", () => { state.demoPlaying = false; $("swingVideo").pause(); $("playPauseBtn").textContent = "Play"; seekToFrame(state.currentFrameIdx + 1); });

  $("speedGroup").addEventListener("click", (e) => {
    const p = e.target.closest(".pill");
    if (!p) return;
    $("speedGroup").querySelectorAll(".pill").forEach((b) => b.classList.remove("active"));
    p.classList.add("active");
    state.demoSpeed = Number(p.dataset.speed);
    $("swingVideo").playbackRate = state.demoSpeed;
  });

  $("jumpGroup").addEventListener("click", (e) => {
    const p = e.target.closest(".pill");
    if (!p || !state.analysis) return;
    state.demoPlaying = false;
    $("swingVideo").pause();
    $("playPauseBtn").textContent = "Play";
    seekToFrame(state.analysis.swings[state.activeSwingIdx].frames[p.dataset.jump]);
  });

  ["togSkeleton", "togPath", "togRef"].forEach((id) => $(id).addEventListener("change", () => updateFrameUI(state.currentFrameIdx)));

  function startLoop() {
    stopLoop();
    const tick = (now) => {
      if (state.analysis) {
        const fps = state.analysis.video.fps || 30;
        if (state.demoRenderer && state.demoPlaying) {
          const dt = (now - state.demoLastTs) / 1000;
          if (dt >= (1 / (fps * state.demoSpeed))) {
            state.demoLastTs = now;
            const next = state.currentFrameIdx + 1;
            if (next >= state.analysis.frames.length) {
              state.currentFrameIdx = 0;
            } else {
              state.currentFrameIdx = next;
            }
            updateFrameUI(state.currentFrameIdx);
          }
        } else if (!state.demoRenderer && !$("swingVideo").paused) {
          const idx = Math.min(state.analysis.frames.length - 1, Math.max(0, Math.round($("swingVideo").currentTime * fps)));
          if (idx !== state.currentFrameIdx) {
            state.currentFrameIdx = idx;
            updateFrameUI(idx);
          }
        }
      }
      state.rafId = requestAnimationFrame(tick);
    };
    state.rafId = requestAnimationFrame(tick);
  }
  function stopLoop() { if (state.rafId) cancelAnimationFrame(state.rafId); state.rafId = null; }

  function updateFrameUI(frameIdx) {
    if (!state.analysis) return;
    const frames = state.analysis.frames;
    const m = state.analysis.frame_metrics[frameIdx];
    if (!m) return;
    if (m.swing_index !== state.activeSwingIdx) selectSwing(m.swing_index, false);
    const sw = state.analysis.swings[m.swing_index];

    $("frameScrubber").value = frameIdx;
    $("frameCounter").textContent = `${frameIdx + 1} / ${frames.length}`;
    $("phaseFloat").textContent = m.phase.toUpperCase();
    $("phasePills").querySelectorAll("span").forEach((sp) => sp.classList.toggle("active", sp.dataset.phase === m.phase));

    $("mSpine").textContent = `${Math.round(m.spine_bend_deg)}°`;
    $("mLeadKnee").textContent = `${Math.round(m.lead_knee_deg)}°`;
    $("mTrailKnee").textContent = `${Math.round(m.trail_knee_deg)}°`;
    $("mHeadRise").textContent = `${m.head_rise_pct >= 0 ? "+" : ""}${m.head_rise_pct.toFixed(1)}% (${m.head_rise_in >= 0 ? "+" : ""}${m.head_rise_in.toFixed(1)}")`;
    $("mPelvis").textContent = `${m.pelvis_toward_ball_pct >= 0 ? "+" : ""}${m.pelvis_toward_ball_pct.toFixed(1)}% (${m.pelvis_toward_ball_in >= 0 ? "+" : ""}${m.pelvis_toward_ball_in.toFixed(1)}")`;
    $("mHands").textContent = `${Math.round(m.hands_above_hips_pct)}%`;
    $("sparkPelvisVal").textContent = `${m.pelvis_toward_ball_pct >= 0 ? "+" : ""}${m.pelvis_toward_ball_pct.toFixed(1)}%`;
    $("sparkHeadVal").textContent = `${m.head_rise_pct >= 0 ? "+" : ""}${m.head_rise_pct.toFixed(1)}%`;

    if (state.demoRenderer) {
      const dc = $("demoStageCanvas");
      state.demoRenderer(dc.getContext("2d"), frameIdx, dc.width, dc.height);
    }

    const canvas = $("overlayCanvas");
    const ctx = canvas.getContext("2d");
    const cw = canvas.width, ch = canvas.height;
    ctx.clearRect(0, 0, cw, ch);
    if (cw && ch) {
      const srcW = state.demoRenderer ? 540 : ($("swingVideo").videoWidth || 720);
      const srcH = state.demoRenderer ? 960 : ($("swingVideo").videoHeight || 1280);
      const va = srcW / srcH, ba = cw / ch;
      let drawW, drawH, offX, offY;
      if (va > ba) { drawW = cw; drawH = cw / va; offX = 0; offY = (ch - drawH) / 2; }
      else { drawH = ch; drawW = ch * va; offX = (cw - drawW) / 2; offY = 0; }
      window.GolfTracker.drawColouredOverlays(ctx, state.analysis, frameIdx, { offX, offY, drawW, drawH, dpr: window.devicePixelRatio || 1 }, {
        skeleton: $("togSkeleton").checked,
        path: $("togPath").checked,
        ref: $("togRef").checked,
      });
    }

    const seg = state.analysis.frame_metrics.slice(sw.frames.start, sw.frames.end + 1);
    const rel = Math.max(0, Math.min(frameIdx - sw.frames.start, seg.length - 1));
    drawOneSpark($("pelvisChart"), seg.map((x) => x.pelvis_toward_ball_pct), rel, "#3fd4ff", -8, 10);
    drawOneSpark($("headChart"), seg.map((x) => x.head_rise_pct), rel, "#b8ff42", -10, 10);
  }

  function drawOneSpark(canvas, vals, relIdx, color, yMin, yMax) {
    const ctx = canvas.getContext("2d");
    const w = canvas.width, h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    if (vals.length < 2) return;
    const zy = h - ((0 - yMin) / (yMax - yMin)) * h;
    ctx.strokeStyle = "rgba(147, 176, 162, 0.25)"; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, zy); ctx.lineTo(w, zy); ctx.stroke();

    const toXY = (i, v) => [6 + (i / (vals.length - 1)) * (w - 12), h - 6 - ((Math.max(yMin, Math.min(yMax, v)) - yMin) / (yMax - yMin)) * (h - 12)];
    ctx.strokeStyle = "rgba(147, 176, 162, 0.25)"; ctx.lineWidth = 1.5;
    ctx.beginPath();
    vals.forEach((v, i) => { const [x, y] = toXY(i, v); if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); });
    ctx.stroke();

    ctx.strokeStyle = color; ctx.lineWidth = 2.5;
    ctx.beginPath();
    for (let i = 0; i <= relIdx; i++) { const [x, y] = toXY(i, vals[i]); if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
    ctx.stroke();

    const [cx, cy] = toXY(relIdx, vals[relIdx]);
    ctx.strokeStyle = "rgba(255, 98, 116, 0.7)"; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(cx, 2); ctx.lineTo(cx, h - 2); ctx.stroke();
    ctx.fillStyle = color; ctx.beginPath(); ctx.arc(cx, cy, 4, 0, Math.PI * 2); ctx.fill();
  }

  // --- Export 1080x1350 Coach Video ---
  $("exportMp4Btn").addEventListener("click", async () => {
    if (!state.analysis) return;
    $("exportMp4Btn").disabled = true;
    $("exportMp4Btn").textContent = "Rendering...";
    $("exportProgressWrap").style.display = "block";
    $("exportProgressBar").style.width = "4%";
    try {
      const { url, ext } = await window.GolfTracker.exportCoachVideo(
        state.videoEl,
        state.analysis,
        state.demoRenderer,
        (p, msg) => {
          $("exportProgressBar").style.width = `${Math.max(4, Math.round(p * 100))}%`;
          $("exportProgressMsg").textContent = msg;
        }
      );
      $("exportProgressWrap").style.display = "none";
      $("exportResultWrap").style.display = "block";
      $("exportMp4Btn").disabled = false;
      $("exportMp4Btn").textContent = "Video Ready ✓";
      $("coachMp4Preview").src = url;
      $("downloadMp4Link").href = url;
      $("downloadMp4Link").download = `golf_coach_1080x1350.${ext}`;
    } catch (err) {
      alert("Export error: " + (err.message || err));
      $("exportProgressWrap").style.display = "none";
      $("exportMp4Btn").disabled = false;
      $("exportMp4Btn").textContent = "Export Coach Video";
    }
  });

  // --- Auth & Profile Modals ---
  function openAuthModal(mode = "login") {
    state.authMode = mode;
    $("authModal").style.display = "flex";
    $("authError").style.display = "none";
    updateAuthModeUI();
    $("authUsername").focus();
  }
  function updateAuthModeUI() {
    const isReg = state.authMode === "register";
    $("authModeSeg").querySelectorAll(".seg").forEach((b) => b.classList.toggle("active", b.dataset.mode === state.authMode));
    $("authModalTitle").textContent = isReg ? "Create Golfer Profile" : "Golfer Sign In";
    $("authDisplayNameWrap").style.display = isReg ? "block" : "none";
    $("authRegisterExtras").style.display = isReg ? "block" : "none";
    $("authSubmitBtn").textContent = isReg ? "Create Profile" : "Sign In";
  }

  $("authOpenBtn").addEventListener("click", () => openAuthModal("login"));
  $("bannerLoginBtn").addEventListener("click", () => openAuthModal("login"));
  $("bannerSignupBtn").addEventListener("click", () => openAuthModal("register"));
  $("authCloseBtn").addEventListener("click", () => { $("authModal").style.display = "none"; });
  $("authModal").addEventListener("click", (e) => { if (e.target === $("authModal")) $("authModal").style.display = "none"; });

  $("authModeSeg").addEventListener("click", (e) => {
    const b = e.target.closest(".seg");
    if (!b) return;
    state.authMode = b.dataset.mode;
    $("authError").style.display = "none";
    updateAuthModeUI();
  });
  $("regGenderSeg").addEventListener("click", (e) => {
    const b = e.target.closest(".seg");
    if (!b) return;
    $("regGenderSeg").querySelectorAll(".seg").forEach((x) => x.classList.remove("active"));
    b.classList.add("active");
    state.regGender = b.dataset.val;
    $("regFt").value = 5;
    $("regIn").value = state.regGender === "female" ? 5 : 10;
  });
  $("regHandSeg").addEventListener("click", (e) => {
    const b = e.target.closest(".seg");
    if (!b) return;
    $("regHandSeg").querySelectorAll(".seg").forEach((x) => x.classList.remove("active"));
    b.classList.add("active");
    state.regHand = b.dataset.val;
  });

  $("authForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    $("authError").style.display = "none";
    const uname = $("authUsername").value.trim().toLowerCase();
    const pw = $("authPassword").value;
    const users = loadUsers();

    if (state.authMode === "register") {
      if (uname.length < 2) { $("authError").textContent = "Username must be at least 2 characters."; $("authError").style.display = "block"; return; }
      if (pw.length < 4) { $("authError").textContent = "Password must be at least 4 characters."; $("authError").style.display = "block"; return; }
      if (users.find((u) => u.username === uname)) { $("authError").textContent = "That username already exists on this device."; $("authError").style.display = "block"; return; }
      const salt = Math.random().toString(36).slice(2);
      const pwHash = await hashPassword(pw, salt);
      const newUser = {
        username: uname,
        display_name: $("authDisplayName").value.trim() || $("authUsername").value.trim(),
        salt, pwHash,
        height_inches: (parseFloat($("regFt").value) || 5) * 12 + (parseFloat($("regIn").value) || 10),
        handedness: state.regHand,
        camera_view: "auto",
        gender: state.regGender,
        handicap: $("regHandicap").value.trim(),
        avatar_color: AVATAR_COLORS[users.length % AVATAR_COLORS.length],
      };
      users.push(newUser);
      saveUsers(users);
      localStorage.setItem(STORE_CURR, uname);
      state.user = newUser;
    } else {
      const found = users.find((u) => u.username === uname);
      if (!found || (await hashPassword(pw, found.salt)) !== found.pwHash) {
        $("authError").textContent = "Invalid username or password.";
        $("authError").style.display = "block";
        return;
      }
      localStorage.setItem(STORE_CURR, uname);
      state.user = found;
    }

    $("authPassword").value = "";
    $("authModal").style.display = "none";
    renderAuthUI();
    renderRecentSessions();
  });

  function openProfileModal() {
    const u = state.user;
    if (!u) return openAuthModal("login");
    $("profDisplayName").value = u.display_name || u.username;
    const [ft, inch] = inchesToFtIn(u.height_inches);
    $("profFt").value = ft;
    $("profIn").value = inch;
    $("profHandicap").value = u.handicap || "";
    state.profHand = u.handedness || "right";
    state.profCam = u.camera_view || "auto";
    state.profGender = u.gender === "female" ? "female" : "male";
    $("profHandSeg").querySelectorAll(".seg").forEach((b) => b.classList.toggle("active", b.dataset.val === state.profHand));
    $("profCamSeg").querySelectorAll(".seg").forEach((b) => b.classList.toggle("active", b.dataset.val === state.profCam));
    $("profGenderSeg").querySelectorAll(".seg").forEach((b) => b.classList.toggle("active", b.dataset.val === state.profGender));
    $("profileMsg").style.display = "none";
    $("profileModal").style.display = "flex";
  }

  $("profileChipBtn").addEventListener("click", openProfileModal);
  $("editProfileBtn").addEventListener("click", openProfileModal);
  $("profileCloseBtn").addEventListener("click", () => { $("profileModal").style.display = "none"; });
  $("profileModal").addEventListener("click", (e) => { if (e.target === $("profileModal")) $("profileModal").style.display = "none"; });

  $("profGenderSeg").addEventListener("click", (e) => {
    const b = e.target.closest(".seg"); if (!b) return;
    $("profGenderSeg").querySelectorAll(".seg").forEach((x) => x.classList.remove("active"));
    b.classList.add("active"); state.profGender = b.dataset.val;
  });
  $("profHandSeg").addEventListener("click", (e) => {
    const b = e.target.closest(".seg"); if (!b) return;
    $("profHandSeg").querySelectorAll(".seg").forEach((x) => x.classList.remove("active"));
    b.classList.add("active"); state.profHand = b.dataset.val;
  });
  $("profCamSeg").addEventListener("click", (e) => {
    const b = e.target.closest(".seg"); if (!b) return;
    $("profCamSeg").querySelectorAll(".seg").forEach((x) => x.classList.remove("active"));
    b.classList.add("active"); state.profCam = b.dataset.val;
  });

  $("profileForm").addEventListener("submit", (e) => {
    e.preventDefault();
    if (!state.user) return;
    const users = loadUsers();
    const idx = users.findIndex((u) => u.username === state.user.username);
    if (idx < 0) return;
    users[idx] = {
      ...users[idx],
      display_name: $("profDisplayName").value.trim() || users[idx].username,
      height_inches: (parseFloat($("profFt").value) || 5) * 12 + (parseFloat($("profIn").value) || 10),
      handedness: state.profHand,
      camera_view: state.profCam,
      gender: state.profGender,
      handicap: $("profHandicap").value.trim(),
    };
    saveUsers(users);
    state.user = users[idx];
    renderAuthUI();
    $("profileMsg").textContent = "Profile saved!";
    $("profileMsg").style.display = "block";
    setTimeout(() => { $("profileModal").style.display = "none"; }, 600);
  });

  $("logoutBtn").addEventListener("click", () => {
    localStorage.removeItem(STORE_CURR);
    state.user = null;
    $("profileModal").style.display = "none";
    renderAuthUI();
    showView("upload");
    renderRecentSessions();
  });

  // PWA Service Worker & Install Prompt
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(() => {}));
  }
  let deferredInstall = null;
  const installBtn = $("installAppBtn");
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredInstall = e;
    if (installBtn) installBtn.style.display = "inline-flex";
  });
  if (installBtn) {
    installBtn.addEventListener("click", async () => {
      if (!deferredInstall) return;
      deferredInstall.prompt();
      await deferredInstall.userChoice;
      deferredInstall = null;
      installBtn.style.display = "none";
    });
  }

  loadCurrentUser();
  renderRecentSessions();
})();
