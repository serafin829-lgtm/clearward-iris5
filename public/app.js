/**
 * ClearWard — Two-Way ASL Clinical Triage Bridge (Sign-Speak IRIS 5)
 * Supports Live Sign-Speak API via /api/sign-speak/* Cloudflare Pages Function
 * and instant Clinical Demo Mode for zero-friction evaluation.
 */

export const CLINICAL_SCENARIOS = {
  "chest-pain": {
    title: "Chest tightness & penicillin allergy",
    translationId: "slrtx_cw_chest_01",
    model: "iris.5.glance",
    latencyMs: 1840,
    text: "I started feeling heavy tightness in the center of my chest forty minutes ago. The pain is 8 out of 10 and radiates to my left shoulder. I am allergic to penicillin and I take blood pressure medication every morning.",
    segments: [
      { start: 0.0, end: 4.6, text: "I started feeling heavy tightness in the center of my chest forty minutes ago." },
      { start: 4.6, end: 9.4, text: "The pain is 8 out of 10 and radiates to my left shoulder." },
      { start: 9.4, end: 14.2, text: "I am allergic to penicillin and I take blood pressure medication every morning." }
    ]
  },
  "pediatric-fever": {
    title: "Child high fever & ear pain",
    translationId: "slrtx_cw_peds_02",
    model: "iris.5.glance",
    latencyMs: 1920,
    text: "My six year old daughter has had a fever of 103 degrees since last night. She keeps pulling her right ear and crying. Pain looks like 6 out of 10. No known drug allergies.",
    segments: [
      { start: 0.0, end: 5.8, text: "My six year old daughter has had a fever of 103 degrees since last night." },
      { start: 5.8, end: 11.4, text: "She keeps pulling her right ear and crying. Pain looks like 6 out of 10." },
      { start: 11.4, end: 16.8, text: "No known drug allergies." }
    ]
  },
  "pharmacy-refill": {
    title: "Insulin dosage & dizziness check",
    translationId: "slrtx_cw_pharm_03",
    model: "iris.5.glance",
    latencyMs: 1610,
    text: "I picked up my new insulin pen yesterday and felt dizzy after breakfast today. Pain is 1 out of 10, no chest pain. I am allergic to sulfa drugs. Please confirm my morning dose.",
    segments: [
      { start: 0.0, end: 4.9, text: "I picked up my new insulin pen yesterday and felt dizzy after breakfast today." },
      { start: 4.9, end: 8.2, text: "Pain is 1 out of 10, no chest pain. I am allergic to sulfa drugs." },
      { start: 8.2, end: 11.5, text: "Please confirm my morning dose." }
    ]
  }
};

/**
 * Deterministic clinical triage parser for translated ASL English text.
 * Extracts ESI acuity, pain scale, allergies, and red-flag symptoms.
 */
export function parseClinicalTriage(text) {
  const lower = (text || "").toLowerCase();

  // Pain scale extraction (e.g. "8 out of 10" or "pain 7/10")
  const painMatch = lower.match(/(\d{1,2})\s*(?:out of|\/)\s*10/);
  const painScore = painMatch ? Math.min(10, Math.max(0, Number(painMatch[1]))) : null;

  // Allergies extraction
  let allergy = "Not stated";
  if (/no known.*allerg|no allerg/i.test(lower)) {
    allergy = "NKDA (None)";
  } else {
    const allergyMatch = text.match(/allergic to\s+([a-zA-Z0-9\s-]{2,30}?)(?:\.|,|\band\b|$)/i);
    if (allergyMatch) allergy = allergyMatch[1].trim();
  }

  // Red flags
  const redFlags = [];
  if (/(chest.{0,24}(pain|tightness|pressure)|(pain|tightness|pressure).{0,32}chest)/i.test(lower) && !/no chest pain/i.test(lower)) {
    redFlags.push("Possible ACS / Chest Tightness");
  }
  if (/left shoulder|left arm|jaw/i.test(lower)) {
    redFlags.push("Radiating Pain");
  }
  if (/short(ness)? of breath|can'?t breathe|difficulty breathing/i.test(lower)) {
    redFlags.push("Respiratory Distress");
  }
  if (/103|104|105|seizure|unconscious/i.test(lower)) {
    redFlags.push("High Fever / Acute Pediatric Alert");
  }
  if (/dizzy|faint|insulin/i.test(lower)) {
    redFlags.push("Possible Hypoglycemia / Medication Review");
  }

  // Emergency Severity Index (ESI 1-5)
  let esi = "ESI-4 · Standard";
  let isUrgent = false;
  if (redFlags.some((f) => f.includes("Chest") || f.includes("Respiratory")) || (painScore !== null && painScore >= 8)) {
    esi = "ESI-2 · Emergent";
    isUrgent = true;
  } else if (redFlags.some((f) => f.includes("Fever")) || (painScore !== null && painScore >= 5)) {
    esi = "ESI-3 · Urgent";
  } else if (redFlags.length > 0) {
    esi = "ESI-3 · Priority";
  }

  return { esi, isUrgent, painScore, allergy, redFlags };
}

/**
 * Formats timed segments into valid SubRip (.srt) caption text.
 */
export function buildSrt(segments) {
  const fmt = (sec) => {
    const hrs = Math.floor(sec / 3600);
    const mins = Math.floor((sec % 3600) / 60);
    const s = Math.floor(sec % 60);
    const ms = Math.round((sec - Math.floor(sec)) * 1000);
    const pad = (n, len = 2) => String(n).padStart(len, "0");
    return `${pad(hrs)}:${pad(mins)}:${pad(s)},${pad(ms, 3)}`;
  };
  return segments
    .map((seg, idx) => `${idx + 1}\n${fmt(seg.start)} --> ${fmt(seg.end)}\n${seg.text}\n`)
    .join("\n");
}

/**
 * Builds Sign-Speak compliant multipart FormData with `purpose` strictly BEFORE `file`.
 * Per Sign-Speak Quickstart: "A file sent first is refused before any bytes are stored."
 */
export function buildSignSpeakUploadForm(blob, filename = "asl-intake.webm") {
  const form = new FormData();
  form.append("purpose", "input");
  form.append("file", blob, filename);
  return form;
}

/**
 * Converts English clinical reply into approximate ASL gloss preview for demo fallback.
 */
export function toAslGlossPreview(english) {
  const stop = new Set(["the", "a", "an", "is", "are", "am", "to", "of", "that", "will", "be", "has", "been"]);
  return english
    .replace(/[^a-zA-Z0-9\s-]/g, "")
    .split(/\s+/)
    .filter((w) => w && !stop.has(w.toLowerCase()))
    .map((w) => w.toUpperCase())
    .join(" · ");
}

/**
 * Sign-Speak API Client (via /api/sign-speak/* proxy)
 */
export class SignSpeakClient {
  constructor(getSessionKey) {
    this.base = "/api/sign-speak";
    this.getSessionKey = getSessionKey;
  }

  headers(extra = {}) {
    const h = { ...extra };
    const key = this.getSessionKey?.();
    if (key) h["X-Judge-Api-Key"] = key;
    return h;
  }

  async health() {
    const res = await fetch(`${this.base}/health`);
    return res.json();
  }

  async uploadFile(blob, filename) {
    const form = buildSignSpeakUploadForm(blob, filename);
    const res = await fetch(`${this.base}/files`, {
      method: "POST",
      headers: this.headers(),
      body: form
    });
    if (!res.ok) throw new Error(`Upload failed (${res.status}): ${await res.text()}`);
    const fileObj = await res.json();

    // Poll until ready
    for (let i = 0; i < 30; i++) {
      if (fileObj.status === "ready") return fileObj;
      await new Promise((r) => setTimeout(r, 1000));
      const poll = await fetch(`${this.base}/files/${fileObj.id}`, { headers: this.headers() });
      const data = await poll.json();
      if (data.status === "ready") return data;
      if (data.status === "rejected" || data.status === "failed") {
        throw new Error(`File rejected by Sign-Speak: ${data.reason || data.status}`);
      }
    }
    throw new Error("Timed out waiting for Sign-Speak file processing.");
  }

  async translateSign(fileId, model = "iris.5.glance") {
    const idemKey = crypto.randomUUID();
    const res = await fetch(`${this.base}/sign/translations`, {
      method: "POST",
      headers: this.headers({
        "Content-Type": "application/json",
        "Idempotency-Key": idemKey
      }),
      body: JSON.stringify({
        model,
        input: { file_id: fileId },
        response_format: "srt"
      })
    });
    if (!res.ok) throw new Error(`Translation request failed (${res.status}): ${await res.text()}`);
    const job = await res.json();

    for (let i = 0; i < 60; i++) {
      if (job.status === "completed") return job;
      await new Promise((r) => setTimeout(r, 1500));
      const poll = await fetch(`${this.base}/sign/translations/${job.id}`, { headers: this.headers() });
      const data = await poll.json();
      if (data.status === "completed") return data;
      if (data.status === "failed") throw new Error(`IRIS 5 translation failed: ${data.error?.message || "unknown"}`);
    }
    throw new Error("Timed out waiting for IRIS 5 translation.");
  }

  async generateSignAvatar(text) {
    const res = await fetch(`${this.base}/sign/generations`, {
      method: "POST",
      headers: this.headers({
        "Content-Type": "application/json",
        "Idempotency-Key": crypto.randomUUID()
      }),
      body: JSON.stringify({ model: "slg.3.md", input: { text } })
    });
    if (!res.ok) throw new Error(`ASL generation failed (${res.status}): ${await res.text()}`);
    const job = await res.json();
    for (let i = 0; i < 60; i++) {
      if (job.status === "completed") return job;
      await new Promise((r) => setTimeout(r, 1500));
      const poll = await fetch(`${this.base}/sign/generations/${job.id}`, { headers: this.headers() });
      const data = await poll.json();
      if (data.status === "completed") return data;
      if (data.status === "failed") throw new Error("ASL avatar generation failed.");
    }
    throw new Error("Timed out waiting for ASL avatar video.");
  }

  async synthesizeSpeech(text) {
    const res = await fetch(`${this.base}/audio/speech`, {
      method: "POST",
      headers: this.headers({ "Content-Type": "application/json" }),
      body: JSON.stringify({ input: text, voice: "default-female" })
    });
    if (!res.ok) throw new Error(`Speech synthesis failed (${res.status})`);
    return res.blob();
  }
}

/* ======================== UI CONTROLLER ======================== */
if (typeof document !== "undefined") {
  const state = {
    mode: "demo", // "demo" | "live"
    sessionKey: "",
    model: "iris.5.glance",
    recording: false,
    mediaRecorder: null,
    stream: null,
    recInterval: null,
    recSeconds: 0,
    lastTranslation: null,
    turns: [],
    serverKey: null // true when /api/sign-speak/health reports a server-side Sign-Speak key
  };

  const client = new SignSpeakClient(() => state.sessionKey);

  const $ = (id) => document.getElementById(id);

  function setAlert(message, urgent = false) {
    const bar = $("visual-alert-bar");
    $("visual-alert-text").textContent = message;
    bar.classList.toggle("alert-urgent", urgent);
  }

  function setModePill(busy = false) {
    const pill = $("mode-pill");
    const label = $("mode-label");
    pill.classList.toggle("is-live", state.mode === "live");
    pill.classList.toggle("is-busy", busy);
    label.textContent = busy
      ? "Processing with IRIS 5…"
      : state.mode === "live"
      ? "Live Sign-Speak API"
      : "Clinical Demo Mode";
  }

  function setStep(stepName, status, meta) {
    const el = document.querySelector(`.step[data-step="${stepName}"]`);
    if (!el) return;
    el.classList.remove("is-active", "is-done");
    if (status === "active") el.classList.add("is-active");
    if (status === "done") el.classList.add("is-done");
    const metaEl = $(`step-${stepName}-meta`);
    if (metaEl && meta) metaEl.textContent = meta;
  }

  function resetSteps() {
    setStep("upload", "", "Idle");
    setStep("queue", "", "202 Async");
    setStep("translate", "", "SRT + Text");
    setStep("triage", "", "ESI Level");
  }

  function appendLog(role, text) {
    state.turns.push({ role, text, time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) });
    const list = $("encounter-log");
    list.innerHTML = "";
    for (const t of state.turns) {
      const li = document.createElement("li");
      li.className = "log-item";
      li.innerHTML = `<span class="log-role ${t.role === "CLINICIAN" ? "role-clinician" : ""}">${t.role} · ${t.time}</span><span>${escapeHtml(t.text)}</span>`;
      list.appendChild(li);
    }
    $("log-count").textContent = `${state.turns.length} ${state.turns.length === 1 ? "turn" : "turns"}`;
  }

  function escapeHtml(str) {
    return str.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  function renderTranslation(result) {
    state.lastTranslation = result;
    const triage = parseClinicalTriage(result.text);

    $("translation-id").textContent = `id: ${result.translationId} · ${result.model}`;
    $("transcript-text").textContent = result.text;

    $("metric-esi").textContent = triage.esi;
    $("metric-pain").textContent = triage.painScore !== null ? `${triage.painScore} / 10` : "Not stated";
    $("metric-allergy").textContent = triage.allergy;
    const isSample = result.source === "demo";
    $("metric-latency-label").textContent = isSample ? "DEMO LATENCY (sample)" : "IRIS 5 LATENCY (measured)";
    $("metric-latency").textContent = isSample
      ? "Sample value"
      : `${(result.latencyMs / 1000).toFixed(2)} s`;
    $("transcript-eyebrow").textContent = isSample
      ? "DEMO TRANSCRIPT · PREPARED EXAMPLE, NOT A LIVE IRIS 5 RESULT"
      : (typeof result.confidence === "number" ? "LIVE IRIS 5 RESULT · TRANSLATED FROM YOUR VIDEO · CONFIDENCE " + result.confidence.toFixed(3) : "LIVE IRIS 5 RESULT · TRANSLATED FROM YOUR VIDEO");

    const redBox = $("red-flag-box");
    if (triage.redFlags.length > 0) {
      redBox.hidden = false;
      $("red-flag-text").textContent = triage.redFlags.join(" · ");
    } else {
      redBox.hidden = true;
    }

    const segList = $("segments-list");
    segList.innerHTML = "";
    for (const seg of result.segments || []) {
      const row = document.createElement("div");
      row.className = "segment-row";
      row.innerHTML = `<span class="segment-time">${seg.start.toFixed(1)}s → ${seg.end.toFixed(1)}s</span><span>${escapeHtml(seg.text)}</span>`;
      segList.appendChild(row);
    }

    $("btn-speak").disabled = false;
    $("btn-download-srt").disabled = false;
    $("btn-handoff").disabled = false;

    appendLog("PATIENT", result.text);
    setAlert(
      triage.isUrgent
        ? `URGENT TRIAGE (${triage.esi}): ${triage.redFlags[0] || "High acuity"} — immediate nurse review required.`
        : `IRIS 5 translation complete (${triage.esi}). Ready for clinician ASL response.`,
      triage.isUrgent
    );
  }

  async function runDemoScenario(key) {
    const sc = CLINICAL_SCENARIOS[key];
    if (!sc) return;
    resetSteps();
    setModePill(true);
    setAlert(`Replaying a prepared demo transcript: ${sc.title}. This is an example, not a live IRIS 5 analysis.`);

    setStep("upload", "active", "purpose=input");
    await new Promise((r) => setTimeout(r, 260));
    setStep("upload", "done", "file_ready");

    setStep("queue", "active", "202 Accepted");
    await new Promise((r) => setTimeout(r, 320));
    setStep("queue", "done", sc.translationId.slice(0, 12));

    setStep("translate", "active", state.model);
    await new Promise((r) => setTimeout(r, 380));
    setStep("translate", "done", `${sc.segments.length} segments`);

    setStep("triage", "done", "Parsed");
    setModePill(false);

    renderTranslation({ ...sc, model: state.model, source: "demo" });
  }

  async function processLiveVideo(blob, filename) {
    resetSteps();
    setModePill(true);
    const t0 = performance.now();
    try {
      setStep("upload", "active", "Uploading…");
      setAlert("Uploading ASL video to POST /v1/files (purpose before file)…");
      const fileObj = await client.uploadFile(blob, filename);
      setStep("upload", "done", fileObj.id.slice(0, 11));

      setStep("queue", "active", "202 Queued");
      setStep("translate", "active", state.model);
      setAlert(`IRIS 5 (${state.model}) translating ASL to English…`);
      const tr = await client.translateSign(fileObj.id, state.model);
      setStep("queue", "done", "202 OK");
      setStep("translate", "done", "Completed");
      setStep("triage", "done", "Parsed");

      renderTranslation({
        translationId: tr.id,
        model: state.model,
        latencyMs: Math.round(performance.now() - t0),
        source: "live",
        confidence: typeof tr.confidence === "number" ? tr.confidence : null,
        text: tr.text || "(No ASL speech detected)",
        segments: tr.segments || []
      });
    } catch (err) {
      setAlert(`Sign-Speak API error: ${err.message}`, true);
    } finally {
      setModePill(false);
    }
  }

  // Own recordings/uploads: use the real IRIS 5 API whenever a key is available
  // (server-side key or a judge session key). Never show a prepared scenario as if it
  // were the analysis of the user's own video.
  function canUseLiveApi() {
    return state.mode === "live" || state.serverKey === true || Boolean(state.sessionKey);
  }

  async function refreshServerKey() {
    try {
      const h = await client.health();
      state.serverKey = Boolean(h && h.hasServerKey);
    } catch {
      state.serverKey = false;
    }
    updateIntakeNote();
  }

  function updateIntakeNote() {
    const note = $("intake-note");
    if (!note) return;
    note.textContent = canUseLiveApi()
      ? "Record or upload your own ASL clip: it is sent to the live Sign-Speak IRIS 5 API and the result below is the real IRIS 5 translation. The scenario cards replay prepared demo transcripts."
      : "The live Sign-Speak API is not available right now, so recording or uploading your own clip will not be translated. The scenario cards replay prepared demo transcripts.";
  }

  async function handleOwnVideo(blob, filename) {
    if (state.serverKey === null && !state.sessionKey && state.mode !== "live") await refreshServerKey();
    if (canUseLiveApi()) {
      await processLiveVideo(blob, filename);
      return;
    }
    resetSteps();
    setAlert("Your video was not translated: Clinical Demo Mode does not analyse your own video and the live Sign-Speak API is unavailable. Pick a demo scenario below (prepared example), or add a Sign-Speak API key in API Settings.", true);
  }

  // Event wiring
  $("model-select").addEventListener("change", (e) => {
    state.model = e.target.value;
    setAlert(`Active IRIS 5 model switched to ${state.model}.`);
  });

  $("btn-theme").addEventListener("click", (e) => {
    const html = document.documentElement;
    const isDark = html.getAttribute("data-theme") === "dark";
    html.setAttribute("data-theme", isDark ? "light" : "dark");
    e.currentTarget.setAttribute("aria-pressed", String(!isDark));
  });

  $("btn-contrast").addEventListener("click", (e) => {
    const html = document.documentElement;
    const isAaa = html.getAttribute("data-contrast") === "aaa";
    html.setAttribute("data-contrast", isAaa ? "standard" : "aaa");
    e.currentTarget.setAttribute("aria-pressed", String(!isAaa));
  });

  document.querySelectorAll(".scenario-card").forEach((btn) => {
    btn.addEventListener("click", () => runDemoScenario(btn.dataset.scenario));
  });

  document.querySelectorAll(".chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      $("clinician-reply").value = chip.dataset.phrase;
      $("clinician-reply").focus();
    });
  });

  $("btn-record").addEventListener("click", async () => {
    if (state.recording) {
      state.mediaRecorder?.stop();
      clearInterval(state.recInterval);
      state.recording = false;
      $("btn-record").classList.remove("is-recording");
      $("btn-record").innerHTML = '<span class="btn-dot" aria-hidden="true"></span>Start ASL Recording';
      $("camera-stage").classList.remove("is-recording");
      $("rec-banner").hidden = true;
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" }, audio: false });
      state.stream = stream;
      const video = $("patient-video");
      video.srcObject = stream;
      await video.play();
      $("camera-overlay").hidden = true;

      const chunks = [];
      const mr = new MediaRecorder(stream);
      state.mediaRecorder = mr;
      mr.ondataavailable = (ev) => { if (ev.data.size > 0) chunks.push(ev.data); };
      mr.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks, { type: mr.mimeType || "video/webm" });
        await handleOwnVideo(blob, "clearward-asl.webm");
      };

      mr.start();
      state.recording = true;
      state.recSeconds = 0;
      $("rec-timer").textContent = "00:00";
      $("rec-banner").hidden = false;
      $("camera-stage").classList.add("is-recording");
      $("btn-record").classList.add("is-recording");
      $("btn-record").textContent = "Stop & Translate ASL";
      setAlert("Recording ASL video (visual timer active). Click Stop & Translate when finished.");

      state.recInterval = setInterval(() => {
        state.recSeconds += 1;
        const m = String(Math.floor(state.recSeconds / 60)).padStart(2, "0");
        const s = String(state.recSeconds % 60).padStart(2, "0");
        $("rec-timer").textContent = `${m}:${s}`;
      }, 1000);
    } catch {
      setAlert("Camera permission unavailable in this browser. Upload an ASL video or click a clinical scenario below.");
    }
  });

  $("file-upload").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const video = $("patient-video");
    video.srcObject = null;
    video.src = URL.createObjectURL(file);
    $("camera-overlay").hidden = true;
    await handleOwnVideo(file, file.name);
  });

  $("btn-generate-asl").addEventListener("click", async () => {
    const text = $("clinician-reply").value.trim();
    if (!text) return;
    const out = $("avatar-output");
    out.hidden = false;
    appendLog("CLINICIAN", text);

    if (state.mode === "live") {
      setModePill(true);
      setAlert("Generating ASL signing avatar video via POST /v1/sign/generations…");
      try {
        const gen = await client.generateSignAvatar(text);
        const av = $("avatar-video");
        if (gen.video_url || gen.output?.url) {
          av.src = gen.video_url || gen.output.url;
          av.hidden = false;
          $("avatar-sim").hidden = true;
          av.play().catch(() => {});
        }
        setAlert("ASL avatar reply generated and ready for patient.");
      } catch (err) {
        setAlert(`ASL generation error: ${err.message}`, true);
      } finally {
        setModePill(false);
      }
    } else {
      $("avatar-video").hidden = true;
      $("avatar-sim").hidden = false;
      $("avatar-gloss").textContent = `ASL GLOSS: ${toAslGlossPreview(text)}`;
      $("avatar-english").textContent = `"${text}" — (Switch to Live Sign-Speak API to stream rendered avatar MP4 from POST /v1/sign/generations)`;
      const fill = $("avatar-progress-fill");
      fill.style.width = "12%";
      requestAnimationFrame(() => { fill.style.width = "100%"; });
      setAlert("Demo preview: text gloss only, not a signed avatar video. Switch to Live Sign-Speak API in API Settings to render the real ASL avatar via POST /v1/sign/generations.");
    }
  });

  $("btn-speak").addEventListener("click", async () => {
    if (!state.lastTranslation) return;
    if (state.mode === "live") {
      try {
        setAlert("Synthesizing spoken English via POST /v1/audio/speech…");
        const mp3 = await client.synthesizeSpeech(state.lastTranslation.text);
        const audio = new Audio(URL.createObjectURL(mp3));
        audio.play();
        setAlert("Playing Sign-Speak audio synthesis.");
      } catch (err) {
        setAlert(`TTS error: ${err.message}`, true);
      }
    } else if ("speechSynthesis" in window) {
      const utter = new SpeechSynthesisUtterance(state.lastTranslation.text);
      utter.lang = "en-US";
      window.speechSynthesis.speak(utter);
      setAlert("Speaking translated ASL intake aloud for triage nurse.");
    }
  });

  $("btn-download-srt").addEventListener("click", () => {
    if (!state.lastTranslation) return;
    const srt = buildSrt(state.lastTranslation.segments);
    const blob = new Blob([srt], { type: "text/plain;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `clearward-${state.lastTranslation.translationId}.srt`;
    a.click();
    setAlert("Exported timed .SRT clinical transcript.");
  });

  $("btn-handoff").addEventListener("click", async () => {
    if (!state.lastTranslation) return;
    const triage = parseClinicalTriage(state.lastTranslation.text);
    const summary = [
      "CLEARWARD ASL CLINICAL HANDOFF",
      `Case: ${$("session-id").textContent}`,
      `Acuity: ${triage.esi}`,
      `Pain Scale: ${triage.painScore ?? "Not stated"}/10`,
      `Allergies: ${triage.allergy}`,
      `Red Flags: ${triage.redFlags.join(", ") || "None"}`,
      `IRIS 5 Transcript (${state.lastTranslation.model}): ${state.lastTranslation.text}`
    ].join("\n");
    try {
      await navigator.clipboard.writeText(summary);
      setAlert("Structured clinical handoff copied to clipboard for EHR paste.");
    } catch {
      setAlert("Clinical handoff ready.");
    }
  });

  // Modal controls
  $("btn-api-modal").addEventListener("click", () => { $("api-modal").hidden = false; });
  $("btn-close-modal").addEventListener("click", () => { $("api-modal").hidden = true; });
  $("btn-save-settings").addEventListener("click", () => {
    state.mode = $("api-mode-select").value;
    state.sessionKey = $("judge-api-key").value.trim();
    setModePill(false);
    $("api-modal").hidden = true;
    updateIntakeNote();
    setAlert(state.mode === "live" ? "Live Sign-Speak IRIS 5 API enabled via /api/sign-speak proxy." : "Clinical Demo Mode active. Scenario cards replay prepared transcripts; your own recordings and uploads still go to the live IRIS 5 API when a key is available.");
  });
  $("btn-test-health").addEventListener("click", async () => {
    const out = $("health-out");
    out.hidden = false;
    out.textContent = "Checking /api/sign-speak/health…";
    try {
      const h = await client.health();
      out.textContent = JSON.stringify(h, null, 2);
    } catch (err) {
      out.textContent = `Proxy check unavailable on static file server (works on Cloudflare Pages / wrangler pages dev).\nError: ${err.message}`;
    }
  });

  refreshServerKey();

  // Auto-load first scenario for instant visual clarity if ?demo=1
  if (new URLSearchParams(window.location.search).get("demo") === "1") {
    runDemoScenario("chest-pain");
  }
}
