// penimbangan.js — PURE SESSION STORAGE + CONNECT SERIAL VIA FLASK
const $ = (id) => document.getElementById(id);

let latestWeightMg = null; // (opsional) kalau nanti pakai Web Serial

document.addEventListener("DOMContentLoaded", () => {
  // ====== CONFIG ======
  const API_BASE = "http://localhost:5000";
  const DEFAULT_PORT = "COM6"; // ← sesuaikan
  const DEFAULT_BAUD = 9600; // ← sesuaikan

  const POLL_MS = 200;
  const STABLE_WINDOW_MS = 1500;
  const EPS_STABLE = 0.1;
  const TOLERANCE = 0.5;
  const AUTO_NEXT_DELAY = 600;
  const MIN_SAMPLES = 6;

  // ====== ELEMENTS ======
  const formulaTitle = $("formula-title");
  const stepsList = $("steps-list");
  const tplStep = $("tpl-step-item");
  const stepIndicator = $("step-indicator");

  const targetLabel = $("target-label");
  const liveWeightEl = $("live-weight");
  const liveStatus = $("live-status");
  const progressBar = $("progress-bar");
  const progressPct = $("progress-pct");
  const liveDiff = $("live-diff");
  const btnReset = $("btn-reset-step");
  const btnSkip = $("btn-skip-step");

  // (opsional di HTML):
  // <button id="btn-connect-scale" class="btn btn-sm btn-outline-primary">Hubungkan Timbangan</button>
  // <small id="scale-status" class="text-muted">Belum terhubung</small>
  const btnConnectScale = $("btn-connect-scale");
  const scaleStatus = $("scale-status");

  // ====== STATE ======
  let plan = null;
  let steps = [];
  let idx = 0;
  let poll = null;
  let windowSamples = [];
  let autoDone = false;
  let results = [];
  let sessionStart = Date.now();

  // ====== BOOT ======
  if (!loadPlanFromSession()) return;

  initFromPlan(plan);
  if (!steps.length) return setError("Rencana tidak memiliki item.");
  renderSteps();
  setActiveStep(0);
  bindButtons();

  // 🔌 CONNECT KE FLASK SERIAL DULU, BARU POLLING
  connectSerialThenStartPolling().catch((e) => {
    console.error(e);
    setScaleStatus("Gagal konek serial (pakai fallback)", true);
    startPolling(); // tetap jalan pakai /scale/read (akan 0 mg kalau belum ada data)
  });

  // ====== SERIAL CONNECT FLOW ======
  async function connectSerialThenStartPolling() {
    setScaleStatus("Mengonfigurasi…");
    await apiPost("/serial/config", {
      port: loadPort() || DEFAULT_PORT,
      baud: loadBaud() || DEFAULT_BAUD,
    });

    setScaleStatus("Menyambungkan…");
    const conn = await apiPost("/serial/connect", {});
    if (!conn.ok || !conn.connected) {
      throw new Error(conn.error || "Serial connect failed");
    }

    const last = conn.last || {};
    const hasData = Boolean(conn.has_data || last.raw);
    setScaleStatus(
      hasData
        ? `Terhubung (${last.port || DEFAULT_PORT} @ ${
            last.baud || DEFAULT_BAUD
          })`
        : `Terhubung, menunggu data…`
    );

    startPolling();
  }

  function setScaleStatus(msg, isError = false) {
    if (!scaleStatus) return;
    scaleStatus.textContent = msg;
    scaleStatus.className = isError ? "text-danger" : "text-muted";
  }

  function loadPort() {
    try {
      return localStorage.getItem("scale_port") || null;
    } catch {
      return null;
    }
  }
  function loadBaud() {
    try {
      const v = localStorage.getItem("scale_baud");
      return v ? Number(v) : null;
    } catch {
      return null;
    }
  }
  function savePortBaud(port, baud) {
    try {
      localStorage.setItem("scale_port", port);
      localStorage.setItem("scale_baud", String(baud));
    } catch {}
  }

  btnConnectScale?.addEventListener("click", async () => {
    try {
      await connectSerialThenStartPolling();
    } catch (e) {
      console.error(e);
      setScaleStatus("Gagal konek serial", true);
      if (!poll) startPolling();
    }
  });

  // ====== API helpers ======
  async function apiPost(path, body) {
    const res = await fetch(API_BASE + path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body || {}),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data?.error || res.statusText);
    if (path === "/serial/config" && body?.port && body?.baud) {
      savePortBaud(body.port, body.baud);
    }
    return data;
  }

  // ====== HANDLERS ======
  function bindButtons() {
    btnReset.addEventListener("click", () => {
      liveStatus.textContent = "Menunggu beban stabil";
      progressBar.style.width = "0%";
      progressPct.textContent = "0%";
      liveDiff.textContent = "–";
      windowSamples = [];
      autoDone = false;
    });

    btnSkip.addEventListener("click", () => {
      if (steps[idx]) {
        steps[idx].status = "Dilewati";
        updateStepStatus(idx);
      }
      goTo(idx + 1);
    });
  }

  // ====== LOAD PLAN ====
  function loadPlanFromSession() {
    try {
      const raw = sessionStorage.getItem("weighPlan");
      if (!raw) throw new Error("no plan");
      plan = JSON.parse(raw);
      if (!plan || !Array.isArray(plan.items) || plan.items.length === 0) {
        throw new Error("bad plan");
      }
      return true;
    } catch {
      setError(
        "Rencana penimbangan tidak ditemukan. Kembali ke halaman sebelumnya."
      );
      setTimeout(() => history.back(), 1200);
      return false;
    }
  }

  function initFromPlan(p) {
    formulaTitle.textContent = p.formula_nama || "-";
    steps = p.items.map((it, i) => ({
      name: it.nama ?? `Tahap ${i + 1}`,
      target: Number(it.mg ?? 0),
      status: "Belum Ditimbang",
    }));
  }

  // ====== RENDERING STEPS ======
  function renderSteps() {
    stepsList.innerHTML = "";
    steps.forEach((s, i) => {
      const node = tplStep.content.firstElementChild.cloneNode(true);
      node.querySelector("[data-step-subtitle]").textContent = `Tahap ${i + 1}`;
      node.querySelector("[data-step-name]").textContent = s.name;
      node.querySelector(
        "[data-step-target]"
      ).textContent = `${s.target.toFixed(3)} mg`;
      node.querySelector("[data-step-status]").textContent = s.status;
      node.addEventListener("click", () => setActiveStep(i));
      stepsList.appendChild(node);
    });
  }

  function setActiveStep(i) {
    idx = i;
    stepIndicator.textContent = `${Math.min(idx + 1, steps.length)}/${
      steps.length
    }`;
    [...stepsList.children].forEach((el, j) => {
      el.classList.toggle("border-primary", j === idx);
      el.classList.toggle("border-2", j === idx);
    });

    const s = steps[idx];
    if (!s) {
      stopPolling();
      liveStatus.textContent = "Semua tahap selesai";
      targetLabel.textContent = "Target: – mg";
      return;
    }

    targetLabel.textContent = `Target: ${s.target.toFixed(3)} mg`;
    liveStatus.textContent = "Menunggu beban stabil";
    liveDiff.textContent = "–";
    progressBar.style.width = "0%";
    progressPct.textContent = "0%";

    windowSamples = [];
    autoDone = false;

    if (idx === 0) {
      results = [];
      sessionStart = Date.now();
    }
  }

  function updateStepStatus(i) {
    const el = stepsList.children[i];
    if (el)
      el.querySelector("[data-step-status]").textContent = steps[i].status;
  }

  function goTo(nextIndex) {
    if (nextIndex >= steps.length) {
      stopPolling();
      stepIndicator.textContent = `${steps.length}/${steps.length}`;
      liveStatus.textContent = "Semua tahap selesai";
      targetLabel.textContent = "Target: – mg";
      saveSessionToHistory();
      setTimeout(() => {
        window.location.href = "../home/index.html";
      }, 600);
      return;
    }
    setActiveStep(nextIndex);
  }

  // ====== POLLING & STABILITAS ======
  function startPolling() {
    stopPolling();
    poll = setInterval(async () => {
      try {
        const w = await readWeight();
        onWeight(w);
      } catch (e) {
        console.error(e);
      }
    }, POLL_MS);
  }

  function stopPolling() {
    if (poll) clearInterval(poll);
    poll = null;
  }

  function onWeight(weightMg) {
    const w = Number(weightMg);
    liveWeightEl.textContent = `${w.toFixed(3)} mg`;

    const s = steps[idx];
    if (!s || s.target <= 0) {
      progressBar.style.width = "0%";
      progressPct.textContent = "0%";
      liveDiff.textContent = "–";
      return;
    }

    const pct = Math.max(0, Math.min(100, (w / s.target) * 100));
    progressBar.style.width = `${pct.toFixed(0)}%`;
    progressPct.textContent = `${Math.round(pct)}%`;

    const diff = s.target - w;
    liveDiff.textContent =
      diff >= 0
        ? `Kurang ${Math.abs(diff).toFixed(3)} mg`
        : `Lebih ${Math.abs(diff).toFixed(3)} mg`;

    const now = Date.now();
    windowSamples.push({ t: now, w });
    while (
      windowSamples.length &&
      now - windowSamples[0].t > STABLE_WINDOW_MS
    ) {
      windowSamples.shift();
    }

    const ws = windowSamples.map((x) => x.w);
    const hasEnough = ws.length >= MIN_SAMPLES;
    const span = hasEnough ? Math.max(...ws) - Math.min(...ws) : Infinity;
    const isStable = hasEnough && span <= EPS_STABLE;
    const within = Math.abs(diff) <= TOLERANCE;

    liveStatus.textContent = isStable
      ? within
        ? "Sesuai ✔️"
        : "Stabil, sesuaikan ke target…"
      : "Menunggu beban stabil";

    if (isStable && within && !autoDone) {
      autoDone = true;
      steps[idx].status = "Sudah Sesuai";
      updateStepStatus(idx);
      results.push({
        step_index: idx + 1,
        ingredient: s.name,
        target_mg: s.target,
        actual_mg: w,
        completed_at: new Date().toISOString(),
      });
      setTimeout(() => goTo(idx + 1), AUTO_NEXT_DELAY);
    }
  }

  // ====== SAVE ke SESSION ======
  function saveSessionToHistory() {
    const historyKey = "weighHistory";
    const entry = {
      session_id: plan.session_id,
      formula_id: plan.formula_id,
      formula_nama: plan.formula_nama,
      started_at: new Date(sessionStart).toISOString(),
      ended_at: new Date().toISOString(),
      plan_items: plan.items,
      results,
    };
    const raw = sessionStorage.getItem(historyKey);
    const arr = raw ? JSON.parse(raw) : [];
    arr.push(entry);
    sessionStorage.setItem(historyKey, JSON.stringify(arr));
  }

  // ====== IO (berat live) ======
  async function readWeight() {
    // pakai Web Serial kalau suatu saat kamu aktifkan
    if (typeof latestWeightMg === "number" && Number.isFinite(latestWeightMg)) {
      return latestWeightMg;
    }
    // default: baca dari Flask
    const res = await fetch(`${API_BASE}/scale/read`).catch(() => null);
    if (!res || !res.ok) return 0;
    const data = await res.json();
    if (
      data?.connected &&
      scaleStatus &&
      !scaleStatus.textContent.startsWith("Terhubung")
    ) {
      setScaleStatus("Terhubung");
    }
    return Number(data?.mg || 0);
  }

  // ====== Error helper ======
  function setError(msg) {
    formulaTitle.textContent = msg || "Error";
    liveStatus.textContent = msg || "Error";
  }
});
