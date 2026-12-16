(() => {
  const $ = (id) => document.getElementById(id);

  const state = {
    user: null,
    authMode: "login",
    regHand: "right",
    regGender: "male",
    profHand: "right",
    profCam: "auto",
    profGender: "male",
    jobId: null,
    job: null,
    analysis: null,
    activeSwingIdx: 0,
    currentFrameIdx: 0,
    handedness: "right",
    cameraView: "auto",
    gender: "male",
    useMetric: false,
    rafId: null,
    pollTimer: null,
    exportTimer: null,
  };

  const SKELETON_EDGES = [
    ["left_shoulder", "right_shoulder"],
    ["left_shoulder", "left_elbow"],
    ["left_elbow", "left_wrist"],
    ["right_shoulder", "right_elbow"],
    ["right_elbow", "right_wrist"],
    ["left_shoulder", "left_hip"],
    ["right_shoulder", "right_hip"],
    ["left_hip", "right_hip"],
    ["left_hip", "left_knee"],
    ["left_knee", "left_ankle"],
    ["right_hip", "right_knee"],
    ["right_knee", "right_ankle"],
  ];

  const JOINT_KEYS = [
    "left_shoulder", "right_shoulder", "left_elbow", "right_elbow",
    "left_wrist", "right_wrist", "left_hip", "right_hip",
    "left_knee", "right_knee", "left_ankle", "right_ankle",
  ];

  function showView(name) {
    $("uploadView").style.display = name === "upload" ? "block" : "none";
    $("progressView").style.display = name === "progress" ? "block" : "none";
    $("dashboardView").style.display = name === "dashboard" ? "block" : "none";
    $("newUploadBtn").style.display = name === "dashboard" ? "inline-flex" : "none";
  }

  function getHeightInches() {
    if (state.useMetric) {
      const cm = parseFloat($("heightCm").value) || 178;
      return cm / 2.54;
    }
    const ft = parseFloat($("heightFt").value) || 5;
    const inch = parseFloat($("heightIn").value) || 10;
    return ft * 12 + inch;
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

  videoInput.addEventListener("change", () => {
    setSelectedFile(videoInput.files[0]);
  });

  if (recordInput) {
    recordInput.addEventListener("change", () => {
      if (recordInput.files[0]) {
        setSelectedFile(recordInput.files[0]);
        // Auto-submit recorded swing right away for instant playback with coloured overlays!
        $("uploadForm").requestSubmit();
      }
    });
  }

  dropzone.addEventListener("dragover", (e) => { e.preventDefault(); dropzone.classList.add("dragover"); });
  dropzone.addEventListener("dragleave", () => dropzone.classList.remove("dragover"));
  dropzone.addEventListener("drop", (e) => {
    e.preventDefault();
    dropzone.classList.remove("dragover");
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      setSelectedFile(e.dataTransfer.files[0]);
    }
  });

  $("unitToggle").addEventListener("click", () => {
    state.useMetric = !state.useMetric;
    $("heightImperial").style.display = state.useMetric ? "none" : "flex";
    $("heightMetric").style.display = state.useMetric ? "flex" : "none";
    $("unitToggle").textContent = state.useMetric ? "ft/in" : "cm";
  });

  $("genderSeg").addEventListener("click", (e) => {
    const btn = e.target.closest(".seg");
    if (!btn) return;
    $("genderSeg").querySelectorAll(".seg").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    state.gender = btn.dataset.val;
    if (!state.user) {
      const defFt = state.gender === "female" ? 5 : 5;
      const defIn = state.gender === "female" ? 5 : 10;
      $("heightFt").value = defFt;
      $("heightIn").value = defIn;
      $("heightCm").value = state.gender === "female" ? 165 : 178;
    }
  });

  $("handednessSeg").addEventListener("click", (e) => {
    const btn = e.target.closest(".seg");
    if (!btn) return;
    $("handednessSeg").querySelectorAll(".seg").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    state.handedness = btn.dataset.val;
  });

  $("cameraSeg").addEventListener("click", (e) => {
    const btn = e.target.closest(".seg");
    if (!btn) return;
    $("cameraSeg").querySelectorAll(".seg").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    state.cameraView = btn.dataset.val;
  });

  $("brandBtn").addEventListener("click", () => {
    stopLoop();
    showView("upload");
    loadCurrentUser().then(() => loadRecentSessions());
  });
  $("newUploadBtn").addEventListener("click", () => {
    stopLoop();
    showView("upload");
    loadCurrentUser().then(() => loadRecentSessions());
  });

  $("uploadForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = selectedVideoFile || videoInput.files[0];
    if (!f) return;

    const fd = new FormData();
    fd.append("file", f);
    fd.append("height_inches", String(getHeightInches()));
    fd.append("handedness", state.handedness);
    fd.append("camera_view", state.cameraView);
    fd.append("gender", state.gender);

    showView("progress");
    $("progressTitle").textContent = "Uploading & analyzing...";
    $("progressMsg").textContent = "Sending video to Mac...";
    $("progressBar").style.width = "6%";

    try {
      const res = await fetch("/api/analyze", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Upload failed");
      pollJob(data.job_id);
    } catch (err) {
      alert("Error: " + err.message);
      showView("upload");
    }
  });

  $("demoBtn").addEventListener("click", async () => {
    showView("progress");
    $("progressTitle").textContent = "Building 3-Swing Range Demo...";
    $("progressMsg").textContent = "Generating video, tracking pose, and scoring swings...";
    $("progressBar").style.width = "35%";

    const fd = new FormData();
    fd.append("height_inches", String(getHeightInches()));
    fd.append("handedness", state.handedness);
    fd.append("gender", state.gender);

    try {
      const res = await fetch("/api/demo", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Demo failed");
      await openJob(data.job_id);
    } catch (err) {
      alert("Demo error: " + err.message);
      showView("upload");
    }
  });

  function pollJob(jobId) {
    clearInterval(state.pollTimer);
    state.pollTimer = setInterval(async () => {
      try {
        const res = await fetch(`/api/jobs/${jobId}`);
        const job = await res.json();
        const pct = Math.max(5, Math.round((job.progress || 0) * 100));
        $("progressBar").style.width = `${pct}%`;
        $("progressMsg").textContent = job.message || "Processing...";

        if (job.status === "done") {
          clearInterval(state.pollTimer);
          loadDashboard(job);
        } else if (job.status === "error") {
          clearInterval(state.pollTimer);
          alert("Analysis error: " + job.message);
          showView("upload");
        }
      } catch (err) {
        clearInterval(state.pollTimer);
        alert("Connection lost: " + err.message);
        showView("upload");
      }
    }, 650);
  }

  async function openJob(jobId) {
    const res = await fetch(`/api/jobs/${jobId}`);
    if (!res.ok) return;
    const job = await res.json();
    if (job.status === "done") {
      loadDashboard(job);
    } else {
      showView("progress");
      pollJob(jobId);
    }
  }

  async function loadRecentSessions() {
    try {
      const res = await fetch("/api/sessions");
      const items = await res.json();
      if (!items.length) {
        $("recentSection").style.display = "none";
        return;
      }
      $("recentSection").style.display = "block";
      $("recentList").innerHTML = items.map((s) => `
        <div class="recent-item" data-id="${s.job_id}">
          <div>
            <div class="recent-title">${escapeHtml(s.title)}</div>
            <div class="recent-meta">${s.total_swings} swing${s.total_swings > 1 ? "s" : ""} • Good ${s.counts?.Good || 0} / Okay ${s.counts?.Okay || 0} / Poor ${s.counts?.Poor || 0}</div>
          </div>
          <span class="status-pill ${s.good_pct >= 60 ? "good" : "okay"}">Open →</span>
        </div>
      `).join("");
      $("recentList").querySelectorAll(".recent-item").forEach((el) => {
        el.addEventListener("click", () => openJob(el.dataset.id));
      });
    } catch (_) {}
  }

  // --- Dashboard Rendering ---
  function loadDashboard(job) {
    state.jobId = job.job_id;
    state.job = job;
    state.analysis = job.analysis;
    state.activeSwingIdx = 0;

    showView("dashboard");
    $("sessionTitle").textContent = job.title || "Golf Session";
    const meta = state.analysis.meta;
    const vid = state.analysis.video;
    $("metaChips").innerHTML = [
      meta.gender === "female" ? "Female • LPGA" : "Male • PGA",
      `${Math.round(meta.height_inches)}" tall`,
      meta.handedness === "right" ? "Right-handed" : "Left-handed",
      meta.camera_view === "dtl" ? "Down-the-Line" : "Face-On",
      `${vid.fps} fps`,
      `${state.analysis.swings.length} swing${state.analysis.swings.length > 1 ? "s" : ""}`,
    ].map((t) => `<span class="chip">${t}</span>`).join("");

    // Video setup
    const video = $("swingVideo");
    video.src = job.video_url;
    video.playbackRate = 0.5;
    $("frameScrubber").max = Math.max(0, state.analysis.frames.length - 1);
    $("frameScrubber").value = 0;

    // Reset speed pills
    $("speedGroup").querySelectorAll(".pill").forEach((p) => {
      p.classList.toggle("active", p.dataset.speed === "0.5");
    });

    // Multi-swing selector
    renderSwingSelector();
    renderSessionTab();
    renderCheckFramesTab();
    selectSwing(0, false);

    // Export MP4 state
    $("exportProgressWrap").style.display = "none";
    if (job.coach_mp4_url) {
      showExportedMp4(job.coach_mp4_url);
    } else {
      $("exportResultWrap").style.display = "none";
      $("exportMp4Btn").disabled = false;
      $("exportMp4Btn").textContent = "Export Coach MP4";
    }

    video.onloadedmetadata = () => {
      syncCanvasSize();
      updateFrameUI(state.analysis.swings[0].frames.address);
      seekToFrame(state.analysis.swings[0].frames.address);
    };
    video.onloadeddata = () => {
      syncCanvasSize();
      updateFrameUI(state.currentFrameIdx);
    };
    video.onplaying = () => {
      syncCanvasSize();
    };

    startLoop();
  }

  function renderSwingSelector() {
    const swings = state.analysis.swings;
    const wrap = $("swingSelector");
    if (swings.length <= 1) {
      wrap.style.display = "none";
      return;
    }
    wrap.style.display = "flex";
    wrap.innerHTML = swings.map((sw, idx) => {
      const g = sw.evaluation.grade.toLowerCase();
      return `<button class="swing-pill ${idx === state.activeSwingIdx ? "active" : ""}" data-idx="${idx}">
        Swing #${sw.number} <span class="status-pill ${g}">${sw.evaluation.grade}</span>
      </button>`;
    }).join("");
    wrap.querySelectorAll(".swing-pill").forEach((btn) => {
      btn.addEventListener("click", () => selectSwing(Number(btn.dataset.idx), true));
    });
  }

  function selectSwing(idx, shouldSeek) {
    state.activeSwingIdx = idx;
    $("swingSelector").querySelectorAll(".swing-pill").forEach((b, i) => {
      b.classList.toggle("active", i === idx);
    });
    const sw = state.analysis.swings[idx];
    renderSwingStaticHud(sw);
    renderCoachTab(sw);
    renderTrainingTab(sw);
    if (shouldSeek) {
      seekToFrame(sw.frames.address);
    }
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
    const ringColor = ev.grade === "Good" ? "var(--green)" : ev.grade === "Okay" ? "var(--amber)" : "var(--red)";
    $("scoreRing").style.borderColor = ringColor;
    $("coachGrade").style.color = ringColor;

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
    if (!plan) {
      $("routineTitle").textContent = "Re-analyze clip to unlock guided training routines";
      $("routineBlocks").innerHTML = "";
      $("improvementCards").innerHTML = "";
      return;
    }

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
      cb.addEventListener("change", () => {
        cb.closest(".prompt-item").classList.toggle("checked", cb.checked);
      });
    });

    $("improvementCards").innerHTML = plan.actions.map((act) => {
      const pillCls = act.priority === "High" ? "red" : (act.priority === "Medium" ? "yellow" : "green");
      return `
        <div class="imp-card">
          <div class="imp-head">
            <h4>${escapeHtml(act.title)}</h4>
            <span class="status-pill ${pillCls}">${escapeHtml(act.priority)} Priority</span>
          </div>
          <p class="imp-what"><strong>Measured:</strong> ${escapeHtml(act.what_happens)}</p>
          <p class="imp-why"><strong>Why it matters:</strong> ${escapeHtml(act.ball_flight_impact)}</p>
          <ol class="imp-steps">
            ${act.how_to_fix.map((step) => `<li>${escapeHtml(step)}</li>`).join("")}
          </ol>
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
        `Focus: ${routine.focus_title}`,
        "",
        ...routine.blocks.flatMap((b) => [b.phase, `Goal: ${b.goal}`, ...b.prompts.map((p) => `- [ ] ${p}`), ""]),
        "KEY DRILLS:",
        ...plan.actions.map((a) => `• ${a.title} -> ${a.drill_name} (${a.reps}) | ${a.cue}`),
      ];
      try {
        await navigator.clipboard.writeText(lines.join("\n"));
        $("copyRoutineBtn").textContent = "Copied ✓";
        setTimeout(() => { $("copyRoutineBtn").textContent = "Copy Prompts"; }, 1800);
      } catch (_) {
        alert(lines.join("\n"));
      }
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
      const tag = sw.number === sess.best_swing_number && swings.length > 1 ? " ★" : (sw.number === sess.worst_swing_number && swings.length > 1 ? " ▼" : "");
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
      tr.addEventListener("click", () => {
        selectSwing(Number(tr.dataset.idx), true);
        switchTab("telemetry");
      });
    });
  }

  function renderCheckFramesTab() {
    const urls = state.job.check_frames || [];
    const labels = ["Address", "Top of Backswing", "Impact"];
    $("checkFramesGrid").innerHTML = urls.map((u, i) => `
      <div class="frame-card">
        <img src="${u}" alt="${labels[i] || "Frame"}" loading="lazy" />
        <div>${labels[i] || `Frame ${i + 1}`}</div>
      </div>
    `).join("");
  }

  // --- Tabs ---
  function switchTab(tabName) {
    $("dashTabs").querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t.dataset.tab === tabName));
    document.querySelectorAll(".tab-pane").forEach((p) => p.classList.toggle("active", p.id === `tab-${tabName}`));
  }
  $("dashTabs").addEventListener("click", (e) => {
    const t = e.target.closest(".tab");
    if (t) switchTab(t.dataset.tab);
  });

  // --- Video + Live Canvas Overlay ---
  function syncCanvasSize() {
    const video = $("swingVideo");
    const canvas = $("overlayCanvas");
    const rect = video.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      canvas.width = Math.round(rect.width * window.devicePixelRatio);
      canvas.height = Math.round(rect.height * window.devicePixelRatio);
    }
  }
  window.addEventListener("resize", syncCanvasSize);

  function seekToFrame(frameIdx) {
    const video = $("swingVideo");
    if (!state.analysis) return;
    const clamped = Math.max(0, Math.min(frameIdx, state.analysis.frames.length - 1));
    const fps = state.analysis.video.fps || 30;
    video.currentTime = clamped / fps;
    state.currentFrameIdx = clamped;
    updateFrameUI(clamped);
  }

  $("playPauseBtn").addEventListener("click", () => {
    const v = $("swingVideo");
    if (v.paused) {
      v.play();
      $("playPauseBtn").textContent = "Pause";
    } else {
      v.pause();
      $("playPauseBtn").textContent = "Play";
    }
  });

  $("swingVideo").addEventListener("ended", () => {
    $("playPauseBtn").textContent = "Play";
  });

  $("frameScrubber").addEventListener("input", (e) => {
    $("swingVideo").pause();
    $("playPauseBtn").textContent = "Play";
    seekToFrame(Number(e.target.value));
  });

  $("prevFrameBtn").addEventListener("click", () => {
    $("swingVideo").pause();
    $("playPauseBtn").textContent = "Play";
    seekToFrame(state.currentFrameIdx - 1);
  });
  $("nextFrameBtn").addEventListener("click", () => {
    $("swingVideo").pause();
    $("playPauseBtn").textContent = "Play";
    seekToFrame(state.currentFrameIdx + 1);
  });

  $("speedGroup").addEventListener("click", (e) => {
    const p = e.target.closest(".pill");
    if (!p) return;
    $("speedGroup").querySelectorAll(".pill").forEach((b) => b.classList.remove("active"));
    p.classList.add("active");
    $("swingVideo").playbackRate = Number(p.dataset.speed);
  });

  $("jumpGroup").addEventListener("click", (e) => {
    const p = e.target.closest(".pill");
    if (!p || !state.analysis) return;
    $("swingVideo").pause();
    $("playPauseBtn").textContent = "Play";
    const sw = state.analysis.swings[state.activeSwingIdx];
    seekToFrame(sw.frames[p.dataset.jump]);
  });

  ["togSkeleton", "togPath", "togRef"].forEach((id) => {
    $(id).addEventListener("change", () => updateFrameUI(state.currentFrameIdx));
  });

  function startLoop() {
    stopLoop();
    const tick = () => {
      if (state.analysis) {
        const video = $("swingVideo");
        const fps = state.analysis.video.fps || 30;
        if (!video.paused) {
          const idx = Math.min(state.analysis.frames.length - 1, Math.max(0, Math.round(video.currentTime * fps)));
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

  function stopLoop() {
    if (state.rafId) cancelAnimationFrame(state.rafId);
    state.rafId = null;
  }

  function updateFrameUI(frameIdx) {
    if (!state.analysis) return;
    const frames = state.analysis.frames;
    const metrics = state.analysis.frame_metrics;
    const f = frames[frameIdx];
    const m = metrics[frameIdx];
    if (!f || !m) return;

    if (m.swing_index !== state.activeSwingIdx) {
      selectSwing(m.swing_index, false);
    }
    const sw = state.analysis.swings[m.swing_index];

    $("frameScrubber").value = frameIdx;
    $("frameCounter").textContent = `${frameIdx + 1} / ${frames.length}`;
    $("phaseFloat").textContent = m.phase.toUpperCase();

    $("phasePills").querySelectorAll("span").forEach((sp) => {
      sp.classList.toggle("active", sp.dataset.phase === m.phase);
    });

    $("mSpine").textContent = `${Math.round(m.spine_bend_deg)}°`;
    $("mLeadKnee").textContent = `${Math.round(m.lead_knee_deg)}°`;
    $("mTrailKnee").textContent = `${Math.round(m.trail_knee_deg)}°`;
    $("mHeadRise").textContent = `${m.head_rise_pct >= 0 ? "+" : ""}${m.head_rise_pct.toFixed(1)}% (${m.head_rise_in >= 0 ? "+" : ""}${m.head_rise_in.toFixed(1)}")`;
    $("mPelvis").textContent = `${m.pelvis_toward_ball_pct >= 0 ? "+" : ""}${m.pelvis_toward_ball_pct.toFixed(1)}% (${m.pelvis_toward_ball_in >= 0 ? "+" : ""}${m.pelvis_toward_ball_in.toFixed(1)}")`;
    $("mHands").textContent = `${Math.round(m.hands_above_hips_pct)}%`;

    $("sparkPelvisVal").textContent = `${m.pelvis_toward_ball_pct >= 0 ? "+" : ""}${m.pelvis_toward_ball_pct.toFixed(1)}%`;
    $("sparkHeadVal").textContent = `${m.head_rise_pct >= 0 ? "+" : ""}${m.head_rise_pct.toFixed(1)}%`;

    drawOverlay(frameIdx, sw);
    drawSparklines(frameIdx, sw);
  }

  function drawOverlay(frameIdx, sw) {
    const video = $("swingVideo");
    const canvas = $("overlayCanvas");
    const ctx = canvas.getContext("2d");
    const cw = canvas.width;
    const ch = canvas.height;
    ctx.clearRect(0, 0, cw, ch);
    if (!cw || !ch || !video.videoWidth || !video.videoHeight) return;

    // Compute letterboxed video rect inside canvas
    const vidAspect = video.videoWidth / video.videoHeight;
    const boxAspect = cw / ch;
    let drawW, drawH, offX, offY;
    if (vidAspect > boxAspect) {
      drawW = cw;
      drawH = cw / vidAspect;
      offX = 0;
      offY = (ch - drawH) / 2;
    } else {
      drawH = ch;
      drawW = ch * vidAspect;
      offX = (cw - drawW) / 2;
      offY = 0;
    }

    const pt = (arr) => [offX + arr[0] * drawW, offY + arr[1] * drawH];
    const dpr = window.devicePixelRatio || 1;
    const f = state.analysis.frames[frameIdx];
    const lm = f.landmarks;

    // 1. Address reference guides: Gold Pelvis Wall + Gold Head Level + Pink Address Spine & Torsion Plane
    if ($("togRef").checked) {
      const alm = state.analysis.frames[sw.frames.address].landmarks;
      const aHip = pt([(alm.left_hip[0] + alm.right_hip[0]) / 2, (alm.left_hip[1] + alm.right_hip[1]) / 2]);
      const aSh = pt([(alm.left_shoulder[0] + alm.right_shoulder[0]) / 2, (alm.left_shoulder[1] + alm.right_shoulder[1]) / 2]);
      const aHead = pt(alm.nose);
      const aAnkleY = Math.max(pt(alm.left_ankle)[1], pt(alm.right_ankle)[1]);

      // Gold vertical pelvis wall line
      ctx.strokeStyle = "rgba(244, 196, 48, 0.78)";
      ctx.lineWidth = 2 * dpr;
      ctx.setLineDash([7 * dpr, 5 * dpr]);
      ctx.beginPath();
      ctx.moveTo(aHip[0], Math.max(offY + 12 * dpr, aSh[1] - 24 * dpr));
      ctx.lineTo(aHip[0], Math.min(offY + drawH - 8 * dpr, aAnkleY + 6 * dpr));
      ctx.stroke();

      // Gold horizontal head-level reference line
      ctx.beginPath();
      ctx.moveTo(aHead[0] - 34 * dpr, aHead[1] - 14 * dpr);
      ctx.lineTo(aHead[0] + 34 * dpr, aHead[1] - 14 * dpr);
      ctx.stroke();
      ctx.setLineDash([]);

      // Magenta/Pink address spine line (compare vs live cyan spine)
      ctx.strokeStyle = "rgba(255, 94, 168, 0.88)";
      ctx.lineWidth = 2.6 * dpr;
      ctx.beginPath();
      ctx.moveTo(aHip[0], aHip[1]);
      ctx.lineTo(aSh[0], aSh[1]);
      ctx.stroke();

      // Magenta/Pink diagonal shoulder-to-opposite-hip torsion lines (Slide 1 style)
      const ls = pt(lm.left_shoulder);
      const rs = pt(lm.right_shoulder);
      const lh = pt(lm.left_hip);
      const rh = pt(lm.right_hip);
      ctx.strokeStyle = "rgba(255, 94, 168, 0.72)";
      ctx.lineWidth = 1.8 * dpr;
      ctx.beginPath();
      ctx.moveTo(ls[0], ls[1]);
      ctx.lineTo(rh[0], rh[1]);
      ctx.moveTo(rs[0], rs[1]);
      ctx.lineTo(lh[0], lh[1]);
      ctx.stroke();
    }

    // 2. Clubhead & hand path glowing curve
    if ($("togPath").checked) {
      const startTrail = Math.max(sw.frames.backswing_start, frameIdx - 45);
      if (frameIdx > startTrail) {
        // Pink hand path
        ctx.strokeStyle = "rgba(255, 94, 168, 0.65)";
        ctx.lineWidth = 2 * dpr;
        ctx.beginPath();
        for (let k = startTrail; k <= frameIdx; k++) {
          const hp = pt(state.analysis.frames[k].hands);
          if (k === startTrail) ctx.moveTo(hp[0], hp[1]);
          else ctx.lineTo(hp[0], hp[1]);
        }
        ctx.stroke();

        // Cyan-to-Gold glowing clubhead path
        for (let k = startTrail + 1; k <= frameIdx; k++) {
          const p0 = pt(state.analysis.frames[k - 1].clubhead);
          const p1 = pt(state.analysis.frames[k].clubhead);
          const alpha = (k - startTrail) / Math.max(frameIdx - startTrail, 1);
          ctx.strokeStyle = `rgba(63, 212, 255, ${0.28 + 0.72 * alpha})`;
          ctx.lineWidth = (2.2 + 3.2 * alpha) * dpr;
          ctx.beginPath();
          ctx.moveTo(p0[0], p0[1]);
          ctx.lineTo(p1[0], p1[1]);
          ctx.stroke();
        }
        const hPt = pt(f.hands);
        const cPt = pt(f.clubhead);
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

    // 3. Skeleton + joints + numbered badges
    if ($("togSkeleton").checked) {
      ctx.strokeStyle = "#c8ff3d";
      ctx.lineWidth = 2.8 * dpr;
      ctx.lineCap = "round";
      for (const [a, b] of SKELETON_EDGES) {
        const pa = pt(lm[a]);
        const pb = pt(lm[b]);
        ctx.beginPath();
        ctx.moveTo(pa[0], pa[1]);
        ctx.lineTo(pb[0], pb[1]);
        ctx.stroke();
      }

      // Spine midline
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

      const rh = state.analysis.meta.handedness === "right";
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
        ctx.fillStyle = "#c8ff3d";
        ctx.beginPath();
        ctx.arc(bx, by, 9.5 * dpr, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#081014";
        ctx.fillText(num, bx, by + 0.5 * dpr);
      }
    }

    // 4. Ball ring
    if (state.analysis.ball) {
      const bp = pt(state.analysis.ball);
      ctx.strokeStyle = "#ffbe3d";
      ctx.lineWidth = 2 * dpr;
      ctx.beginPath();
      ctx.arc(bp[0], bp[1], 9 * dpr, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  function drawSparklines(frameIdx, sw) {
    const seg = state.analysis.frame_metrics.slice(sw.frames.start, sw.frames.end + 1);
    const rel = Math.max(0, Math.min(frameIdx - sw.frames.start, seg.length - 1));
    drawOneSpark($("pelvisChart"), seg.map((x) => x.pelvis_toward_ball_pct), rel, "#3fd4ff", -8, 10);
    drawOneSpark($("headChart"), seg.map((x) => x.head_rise_pct), rel, "#c8ff3d", -10, 10);
  }

  function drawOneSpark(canvas, vals, relIdx, color, yMin, yMax) {
    const ctx = canvas.getContext("2d");
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    if (vals.length < 2) return;

    // Zero line
    const zy = h - ((0 - yMin) / (yMax - yMin)) * h;
    ctx.strokeStyle = "rgba(147, 161, 184, 0.25)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, zy);
    ctx.lineTo(w, zy);
    ctx.stroke();

    const toXY = (i, v) => {
      const x = 6 + (i / (vals.length - 1)) * (w - 12);
      const vc = Math.max(yMin, Math.min(yMax, v));
      const y = h - 6 - ((vc - yMin) / (yMax - yMin)) * (h - 12);
      return [x, y];
    };

    // Full faded trace
    ctx.strokeStyle = "rgba(147, 161, 184, 0.25)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    vals.forEach((v, i) => {
      const [x, y] = toXY(i, v);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    // Active trace up to playhead
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    for (let i = 0; i <= relIdx; i++) {
      const [x, y] = toXY(i, vals[i]);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Playhead
    const [cx, cy] = toXY(relIdx, vals[relIdx]);
    ctx.strokeStyle = "rgba(255, 91, 110, 0.7)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(cx, 2);
    ctx.lineTo(cx, h - 2);
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(cx, cy, 4, 0, Math.PI * 2);
    ctx.fill();
  }

  // --- Export 1080x1350 Coach MP4 ---
  $("exportMp4Btn").addEventListener("click", async () => {
    if (!state.jobId) return;
    $("exportMp4Btn").disabled = true;
    $("exportMp4Btn").textContent = "Rendering...";
    $("exportProgressWrap").style.display = "block";
    $("exportProgressBar").style.width = "4%";

    try {
      const res = await fetch(`/api/jobs/${state.jobId}/export-mp4`, { method: "POST" });
      const st = await res.json();
      if (st.status === "done" && st.url) {
        showExportedMp4(st.url);
        return;
      }
      pollExport(state.jobId);
    } catch (err) {
      alert("Export failed: " + err.message);
      $("exportMp4Btn").disabled = false;
      $("exportMp4Btn").textContent = "Export Coach MP4";
    }
  });

  function pollExport(jobId) {
    clearInterval(state.exportTimer);
    state.exportTimer = setInterval(async () => {
      try {
        const res = await fetch(`/api/jobs/${jobId}/export-status`);
        const st = await res.json();
        const pct = Math.max(4, Math.round((st.progress || 0) * 100));
        $("exportProgressBar").style.width = `${pct}%`;
        $("exportProgressMsg").textContent = st.message || "Rendering 1080×1350 MP4...";
        if (st.status === "done" && st.url) {
          clearInterval(state.exportTimer);
          showExportedMp4(st.url);
        } else if (st.status === "error") {
          clearInterval(state.exportTimer);
          alert("Render error: " + st.message);
          $("exportMp4Btn").disabled = false;
          $("exportMp4Btn").textContent = "Export Coach MP4";
        }
      } catch (_) {}
    }, 650);
  }

  function showExportedMp4(url) {
    $("exportProgressWrap").style.display = "none";
    $("exportResultWrap").style.display = "block";
    $("exportMp4Btn").disabled = false;
    $("exportMp4Btn").textContent = "MP4 Ready ✓";
    $("coachMp4Preview").src = url;
    $("downloadMp4Link").href = url;
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  // --- Golfer Auth & Profile UI ---
  function inchesToFtIn(totalIn) {
    const rounded = Math.round(totalIn || 70);
    return [Math.floor(rounded / 12), rounded % 12];
  }

  function applyUserDefaultsToUpload(user) {
    if (!user) return;
    const [ft, inch] = inchesToFtIn(user.height_inches);
    $("heightFt").value = ft;
    $("heightIn").value = inch;
    $("heightCm").value = Math.round((user.height_inches || 70) * 2.54);

    state.handedness = user.handedness || "right";
    $("handednessSeg").querySelectorAll(".seg").forEach((b) => {
      b.classList.toggle("active", b.dataset.val === state.handedness);
    });

    state.cameraView = user.camera_view || "auto";
    $("cameraSeg").querySelectorAll(".seg").forEach((b) => {
      b.classList.toggle("active", b.dataset.val === state.cameraView);
    });

    state.gender = user.gender === "female" ? "female" : "male";
    $("genderSeg").querySelectorAll(".seg").forEach((b) => {
      b.classList.toggle("active", b.dataset.val === state.gender);
    });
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

    const st = u.stats || { sessions: 0, swings: 0, avg_score: 0 };
    $("statSessions").textContent = st.sessions;
    $("statSwings").textContent = st.swings;
    $("statAvg").textContent = st.sessions > 0 ? st.avg_score : "--";

    applyUserDefaultsToUpload(u);
  }

  async function loadCurrentUser() {
    try {
      const res = await fetch("/api/auth/me");
      const data = await res.json();
      state.user = data.user || null;
      renderAuthUI();
    } catch (_) {}
  }

  function openAuthModal(mode = "login") {
    state.authMode = mode;
    $("authModal").style.display = "flex";
    $("authError").style.display = "none";
    updateAuthModeUI();
    $("authUsername").focus();
  }

  function updateAuthModeUI() {
    const isReg = state.authMode === "register";
    $("authModeSeg").querySelectorAll(".seg").forEach((b) => {
      b.classList.toggle("active", b.dataset.mode === state.authMode);
    });
    $("authModalTitle").textContent = isReg ? "Create Golfer Profile" : "Golfer Sign In";
    $("authDisplayNameWrap").style.display = isReg ? "block" : "none";
    $("authRegisterExtras").style.display = isReg ? "block" : "none";
    $("authSubmitBtn").textContent = isReg ? "Create Profile" : "Sign In";
    $("authPassword").autocomplete = isReg ? "new-password" : "current-password";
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
    const username = $("authUsername").value.trim();
    const password = $("authPassword").value;
    const isReg = state.authMode === "register";

    const url = isReg ? "/api/auth/register" : "/api/auth/login";
    const payload = isReg
      ? {
          username,
          password,
          display_name: $("authDisplayName").value.trim(),
          height_inches: (parseFloat($("regFt").value) || 5) * 12 + (parseFloat($("regIn").value) || 10),
          handedness: state.regHand,
          gender: state.regGender,
          handicap: $("regHandicap").value.trim(),
        }
      : { username, password };

    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Authentication failed");
      state.user = data.user;
      $("authPassword").value = "";
      $("authModal").style.display = "none";
      renderAuthUI();
      loadRecentSessions();
    } catch (err) {
      $("authError").textContent = err.message;
      $("authError").style.display = "block";
    }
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
    const b = e.target.closest(".seg");
    if (!b) return;
    $("profGenderSeg").querySelectorAll(".seg").forEach((x) => x.classList.remove("active"));
    b.classList.add("active");
    state.profGender = b.dataset.val;
  });

  $("profHandSeg").addEventListener("click", (e) => {
    const b = e.target.closest(".seg");
    if (!b) return;
    $("profHandSeg").querySelectorAll(".seg").forEach((x) => x.classList.remove("active"));
    b.classList.add("active");
    state.profHand = b.dataset.val;
  });

  $("profCamSeg").addEventListener("click", (e) => {
    const b = e.target.closest(".seg");
    if (!b) return;
    $("profCamSeg").querySelectorAll(".seg").forEach((x) => x.classList.remove("active"));
    b.classList.add("active");
    state.profCam = b.dataset.val;
  });

  $("profileForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const payload = {
      display_name: $("profDisplayName").value.trim(),
      height_inches: (parseFloat($("profFt").value) || 5) * 12 + (parseFloat($("profIn").value) || 10),
      handedness: state.profHand,
      camera_view: state.profCam,
      gender: state.profGender,
      handicap: $("profHandicap").value.trim(),
    };
    try {
      const res = await fetch("/api/auth/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Save failed");
      state.user = data.user;
      renderAuthUI();
      $("profileMsg").textContent = "Profile saved!";
      $("profileMsg").style.display = "block";
      setTimeout(() => { $("profileModal").style.display = "none"; }, 650);
    } catch (err) {
      alert(err.message);
    }
  });

  $("logoutBtn").addEventListener("click", async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    state.user = null;
    $("profileModal").style.display = "none";
    renderAuthUI();
    showView("upload");
    loadRecentSessions();
  });

  // Init & PWA Service Worker / Install Prompt
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    });
  }

  let deferredInstallPrompt = null;
  const installBtn = $("installAppBtn");
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    if (installBtn) installBtn.style.display = "inline-flex";
  });
  if (installBtn) {
    installBtn.addEventListener("click", async () => {
      if (!deferredInstallPrompt) return;
      deferredInstallPrompt.prompt();
      await deferredInstallPrompt.userChoice;
      deferredInstallPrompt = null;
      installBtn.style.display = "none";
    });
  }

  loadCurrentUser().then(() => loadRecentSessions());
})();
