// SecondEar front end. Plain JS, no build step.
const $ = id => document.getElementById(id);

const SAMPLES = {
  arrest: "Caller: Hello, I am Inspector Sharma from CBI Mumbai. A FedEx parcel in your name with 5 passports and MDMA drugs was seized by customs. An FIR has been registered and your Aadhaar is linked to money laundering. You are under digital arrest. Stay on the video call and do not tell your family, this is a confidential investigation.",
  kyc: "Dear Customer, your SBI account KYC has expired and your account will be BLOCKED today. Update immediately at bit.ly/sbi-kyc-upd and share the OTP with our executive to avoid suspension.",
  family: "Caller (sounds exactly like my son): Papa, I had an accident and the police are here. Please don't tell Mummy. Send 50,000 by UPI to this number right now, my phone is broken, this is my friend's number.",
  job: "Hi! We are hiring for part time work from home. Just like YouTube videos and rate hotels, earn Rs 3000 per day. To start, pay a registration fee of Rs 999 and join our Telegram group t.me/earn-daily-task.",
  // Examples for the "Scams it catches" cards on the home page.
  courier: "Automated call: Your FedEx parcel has been held by customs because it contains drugs and fake passports. Your Aadhaar is linked to this parcel. Press 1 to speak to the customs officer now.",
  bill: "Dear Consumer, your electricity power will be disconnected tonight at 9:30 PM because your previous month bill was not updated. Call our electricity officer on this number immediately.",
  remote: "Caller: I am from your bank's technical team. There is a problem in your account. Please install AnyDesk from the Play Store and tell me the 9 digit code so I can fix it for you.",
  prize: "Congratulations! You have won a Tata car in the KBC lucky draw. To claim your prize, pay Rs 12,500 tax today and send the receipt to our manager on WhatsApp.",
  safe: "Hi Ma, this is Riya. My class got over early, I will reach home by 6. Can you keep some tea ready?"
};

const WORD = { STOP: "Do not reply.", CAREFUL: "Be careful.", LOOKS_SAFE: "Looks OK." };
const RISK = { STOP: "High risk", CAREFUL: "Use caution", LOOKS_SAFE: "Low risk" };

// Optional modules. The page keeps working without them.
const stagesMod = await import("./stages.js?v=29").catch(() => null);
const circleMod = await import("./circle.js?v=29").catch(() => null);
const guidedMod = await import("./guided.js?v=29").catch(() => null);
const rulesMod = await import("./rules.js?v=29").catch(() => null);
const i18nMod = await import("./i18n.js?v=29").catch(() => null);
const panicMod = await import("./panic.js?v=29").catch(() => null);
const STAGE_ORDER = ["CONTACT", "FEAR", "ISOLATION", "PAYMENT"];
const stageIndex = k => (stagesMod?.stageIndex ? stagesMod.stageIndex(k) : STAGE_ORDER.indexOf(k));
const higherStage = (a, b) => (stagesMod?.higherStage ? stagesMod.higherStage(a, b) : (stageIndex(b) > stageIndex(a) ? b : a));
let currentLang = (() => { try { return localStorage.getItem("secondear.lang") || "en"; } catch { return "en"; } })();
const tr = (key, fallback = "") => (i18nMod ? i18nMod.t(currentLang, key) : (fallback || key));
const speechLocale = () => (i18nMod ? i18nMod.getLangMeta(currentLang).speechLang : "en-IN");
const state = { image: null, audio: null, requestId: 0, lastAnswer: null, listening: false, speaking: false, demo: false, alarmSession: null, gotDeep: false, stage: null };
let showResult = false;

// ---------- Checking: instant offline answer, then Gemini ----------
let deviceId;
// Older phones (Chrome before 92) have no crypto.randomUUID, so fall back to random bytes.
function newDeviceId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
}
function getDeviceId() {
  if (deviceId) return deviceId;
  try {
    deviceId = localStorage.getItem("secondear.device");
    if (!deviceId) {
      deviceId = newDeviceId();
      localStorage.setItem("secondear.device", deviceId);
    }
  } catch {
    deviceId ||= newDeviceId();
  }
  return deviceId;
}

async function postJSON(url, body) {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", "X-Device-Id": getDeviceId() }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "That did not work. Please try again.");
  return data;
}

async function check({
  mode = "message",
  silent = false,
  alarmSession = mode === "call" || state.listening ? state.alarmSession : null
} = {}) {
  const text = $("msg").value.trim();
  if (!text && !state.image && !state.audio) return showError("Paste the message, add a photo or add an audio clip first.");
  hideError();
  showResult = true;
  // Keep the call wording even if listening stops before the answer arrives.
  const fromCall = mode === "call" || state.listening;
  if (!silent && !$("result").hidden) reveal($("result"));
  if (!silent && mode === "message") state.stage = null;
  const id = ++state.requestId;
  const btn = $("check-btn");
  btn.disabled = true;
  btn.textContent = tr("checking", "Checking…");
  $("result").setAttribute("aria-busy", "true");

  state.gotDeep = false;
  // The instant check reads text only, so skip it when a screenshot or audio clip is attached.
  if (text && !state.image && !state.audio) {
    postJSON("/api/quick", { text, mode, lang: currentLang })
      .catch(() => (rulesMod ? { ...rulesMod.offlineAnswer(text, currentLang), source: "offline", model: null } : null))
      .then(a => { if (a && id === state.requestId && !state.gotDeep) render(a, { thinking: true, silent, fromCall, alarmSession }); });
  }

  try {
    const answer = await postJSON("/api/analyze", { text, mode, lang: currentLang, image: state.image, audio: state.audio });
    if (id !== state.requestId) return;
    state.gotDeep = true;
    render(answer, { thinking: false, silent, fromCall, alarmSession });
  } catch (err) {
    if (id === state.requestId) {
      if (text && rulesMod && (!navigator.onLine || /failed to fetch|networkerror|load failed/i.test(String(err?.message)))) {
        state.gotDeep = true;
        render({ ...rulesMod.offlineAnswer(text, currentLang), source: "offline", model: null }, { thinking: false, silent, fromCall, alarmSession });
      } else {
        showError(err.message);
        $("verdict").classList.remove("thinking");
        $("source").textContent = tr("src_offline", "Offline check");
      }
    }
  } finally {
    if (id === state.requestId) {
      btn.disabled = false;
      btn.textContent = tr("check_btn", "Check");
      $("result").setAttribute("aria-busy", "false");
    }
  }
}

// ---------- Rendering ----------
function verdictLabel(verdict, { fromCall, source }) {
  if (verdict === "STOP") {
    if (fromCall) return tr("word_stop_call", "End the call.");
    if (source === "answers") return tr("word_stop_ans", "Stop now.");
    return tr("word_stop_msg", "Do not reply.");
  }
  if (verdict === "CAREFUL") return tr("word_careful", "Be careful.");
  if (verdict === "LOOKS_SAFE") return tr("word_safe", "Looks OK.");
  return WORD[verdict] || verdict;
}

function riskText(verdict) {
  if (verdict === "STOP") return tr("risk_stop", "High risk");
  if (verdict === "CAREFUL") return tr("risk_careful", "Use caution");
  if (verdict === "LOOKS_SAFE") return tr("risk_safe", "Low risk");
  return RISK[verdict] || "";
}

function renderClarifier(a, ctx) {
  const box = $("clarifier");
  if (!box) return;
  const c = a.verdict === "CAREFUL" ? a.clarifier : null;
  box.hidden = !c;
  if (!c) return;
  $("clarifier-q").textContent = c.question;
  $("clarifier-note").hidden = true;
  $("clarifier-yes").setAttribute("aria-pressed", "false");
  $("clarifier-no").setAttribute("aria-pressed", "false");
  const applyChoice = (which) => {
    const nextVerdict = which === "yes" ? c.yes_verdict : c.no_verdict;
    const note = which === "yes" ? c.yes_note : c.no_note;
    $("clarifier-yes").setAttribute("aria-pressed", String(which === "yes"));
    $("clarifier-no").setAttribute("aria-pressed", String(which === "no"));
    $("clarifier-note").textContent = note;
    $("clarifier-note").hidden = false;
    const updated = { ...a, verdict: nextVerdict, headline: note, clarifier: c };
    state.lastAnswer = updated;
    $("verdict").className = `verdict ${nextVerdict}`;
    const word = verdictLabel(nextVerdict, ctx);
    $("verdict-word").textContent = word;
    $("stop-step").textContent = word;
    $("risk-label").textContent = riskText(nextVerdict);
    $("headline").textContent = note;
    $("advice").hidden = nextVerdict === "LOOKS_SAFE";
    $("paid").hidden = nextVerdict === "LOOKS_SAFE";
    if (nextVerdict === "STOP") $("todo").open = true;
    renderStages(updated);
    renderCircle(updated);
    if ($("copy-report-btn")) $("copy-report-btn").hidden = nextVerdict === "LOOKS_SAFE" || !circleMod?.buildReportSummary;
  };
  $("clarifier-yes").onclick = () => applyChoice("yes");
  $("clarifier-no").onclick = () => applyChoice("no");
}

function render(a, { thinking, silent, fromCall, alarmSession }) {
  const firstShow = $("result").hidden;
  state.lastAnswer = a;
  $("result").hidden = !showResult;

  $("verdict").className = `verdict ${a.verdict}${thinking ? " thinking" : ""}`;
  // Guided answers may be about a call or a message, so STOP gets a word that fits both.
  const word = verdictLabel(a.verdict, { fromCall, source: a.source });
  $("verdict-word").textContent = word;
  $("stop-step").textContent = word;
  $("risk-label").textContent = riskText(a.verdict);
  $("headline").textContent = a.headline;
  $("scam-type").textContent = a.verdict === "LOOKS_SAFE" ? "" : a.scam_type;
  $("source").textContent = thinking
    ? tr("src_quick", "Quick check. Gemini is reading…")
    : a.source === "gemini"
      ? tr("src_gemini", "Checked by Gemini")
      : a.source === "answers"
        ? tr("src_answers", "From your 3 answers")
        : tr("src_offline", "Offline check");

  renderStages(a);
  renderCircle(a);
  renderClarifier(a, { fromCall, source: a.source });

  // A normal message needs no "hang up" advice.
  $("advice").hidden = a.verdict === "LOOKS_SAFE";
  // Safe results have no advice panel, but their verdict can still be read aloud.
  const hearPanel = $("advice").hidden ? $("verdict") : $("say-this").parentElement;
  if ($("speak-btn").parentElement !== hearPanel) hearPanel.append($("speak-btn"));
  $("next-move").textContent = a.next_move;
  $("say-this").textContent = a.say_this;

  const flags = $("flags");
  flags.replaceChildren();
  if (!a.red_flags.length) {
    const li = document.createElement("li");
    li.textContent = tr("no_flags", "No warning words found.");
    flags.append(li);
  }
  for (const f of a.red_flags) {
    const li = document.createElement("li");
    if (f.quote) {
      const m = document.createElement("mark");
      m.textContent = `“${f.quote}”`;
      li.append(m);
    }
    const s = document.createElement("span");
    s.textContent = f.meaning;
    li.append(s);
    flags.append(li);
  }
  $("steps").replaceChildren(...a.do_now.map(t => { const li = document.createElement("li"); li.textContent = t; return li; }));
  $("never").textContent = a.never_do;
  // On STOP, show the 1930 and report steps without an extra tap.
  if (a.verdict === "STOP") $("todo").open = true;
  $("paid").hidden = a.verdict === "LOOKS_SAFE";
  if ($("copy-report-btn")) {
    $("copy-report-btn").hidden = a.verdict === "LOOKS_SAFE" || !circleMod?.buildReportSummary;
    $("copy-report-btn").textContent = tr("copy_report", "Copy 1930 report summary");
  }

  if (a.verdict === "STOP") maybeOpenPanic(a, { thinking, alarmSession });
  if (!panic.hidden && a.verdict !== "STOP") closePanic();
  else if (firstShow && showResult && panic.hidden) reveal($("result"));
  if (alarmSession && alarmSession === state.alarmSession && a.verdict === "STOP") {
    if (!alarmSession.warned) {
      alarmSession.warned = true;
      raiseAlarm(state.demo ? "Caught it. STOP. Hang up now." : "STOP. Hang up now.");
      speak(a);
    }
  } else if (!silent && !thinking) speak(a);
}

// ---------- Full-screen STOP ----------
const panic = $("panic");
let panicShownFor = null;
let panicPreviousFocus = null;
let panicBackground = [];

function maybeOpenPanic(answer, { thinking, alarmSession }) {
  const requestId = state.requestId;
  if (alarmSession?.panicShown || !panicMod?.shouldPanic(answer, { thinking, requestId, shownFor: panicShownFor })) return;
  panicShownFor = requestId;
  if (alarmSession) alarmSession.panicShown = true;
  if (!panic.hidden) return;

  panicPreviousFocus = document.activeElement;
  $("family-dialog").close();
  panicBackground = [...document.body.children].filter(el => el !== panic && !el.inert);
  panicBackground.forEach(el => { el.inert = true; });
  panic.hidden = false;
  document.body.classList.add("panic-open");
  $("panic-call").focus();
}

function closePanic() {
  if (panic.hidden) return;
  panic.hidden = true;
  document.body.classList.remove("panic-open");
  panicBackground.forEach(el => { el.inert = false; });
  panicBackground = [];
  showResult = true;
  $("result").hidden = false;
  reveal($("verdict") || panicPreviousFocus);
  panicPreviousFocus = null;
}

$("panic-why").addEventListener("click", closePanic);
panic.addEventListener("keydown", event => {
  if (event.key === "Escape") {
    event.preventDefault();
    closePanic();
  } else if (event.key === "Tab") {
    const call = $("panic-call");
    const why = $("panic-why");
    const [last, next] = event.shiftKey ? [call, why] : [why, call];
    if (document.activeElement === last) {
      event.preventDefault();
      next.focus();
    }
  }
});

// Stage bar: never moves backwards during one check, live call or demo.
function renderStages(a) {
  const bar = $("stages");
  if (a.verdict === "LOOKS_SAFE" || !a.stage || stageIndex(a.stage) < 0) {
    if (a.verdict === "LOOKS_SAFE") state.stage = null;
    bar.hidden = !state.stage;
    if (!state.stage) return;
  } else {
    state.stage = higherStage(state.stage, a.stage);
  }
  bar.hidden = false;
  const now = stageIndex(state.stage);
  bar.querySelectorAll("li").forEach((li, i) => {
    li.classList.toggle("on", i <= now);
    li.classList.toggle("now", i === now);
    if (i === now) li.setAttribute("aria-current", "step"); else li.removeAttribute("aria-current");
  });
}

// ---------- Read aloud ----------
const speakButton = $("speak-btn");
const voiceAudio = typeof Audio === "function" ? new Audio() : null;
const voiceBlobs = new Map();
let voiceUrl;
let voiceRequest;
let echoTimer;
let voicesReady;

function setVoiceLoading(loading) {
  speakButton.classList.toggle("loading", loading);
  if (loading) speakButton.setAttribute("aria-busy", "true");
  else speakButton.removeAttribute("aria-busy");
}

// Live listening ignores our voice and gives the speaker a moment to go quiet.
function startVoiceEchoGuard() {
  clearTimeout(echoTimer);
  state.speaking = true;
}

function endVoiceEchoGuard() {
  clearTimeout(echoTimer);
  echoTimer = setTimeout(() => { state.speaking = false; }, 400);
}

function stopVoiceAudio() {
  if (!voiceUrl) return;
  URL.revokeObjectURL(voiceUrl);
  voiceUrl = null;
  voiceAudio.pause();
  voiceAudio.removeAttribute("src");
}

if (voiceAudio) {
  voiceAudio.addEventListener("play", () => {
    if (!voiceUrl || voiceAudio.paused) return;
    startVoiceEchoGuard();
    setVoiceLoading(false);
  });
  for (const event of ["ended", "pause", "error"]) {
    voiceAudio.addEventListener(event, () => {
      if (voiceUrl && (voiceAudio.paused || voiceAudio.ended || voiceAudio.error)) endVoiceEchoGuard();
    });
  }

  const unlockVoiceAudio = () => {
    if (voiceUrl) return;
    // Play silence on the tap to unlock the shared player. The CSP allows blob media.
    const wav = atob("UklGRjQAAABXQVZFZm10IBAAAAABAAEAwF0AAIC7AAACABAAZGF0YRAAAAAAAAAAAAAAAAAAAAAAAAAA");
    const silentUrl = URL.createObjectURL(new Blob([Uint8Array.from(wav, c => c.charCodeAt(0))], { type: "audio/wav" }));
    voiceAudio.src = silentUrl;
    const release = () => {
      if (voiceAudio.src === silentUrl) {
        voiceAudio.pause();
        voiceAudio.removeAttribute("src");
      }
      URL.revokeObjectURL(silentUrl);
    };
    voiceAudio.play().then(release, release);
  };
  document.addEventListener("pointerdown", event => {
    if (event.pointerType === "mouse") unlockVoiceAudio();
    // A touch activates the page on release, so unlock on the resulting tap.
    else document.addEventListener("click", unlockVoiceAudio, { capture: true, once: true });
  }, { once: true });
}

async function fetchVoice(body, request) {
  const timer = setTimeout(() => request.abort(), 7000);
  try {
    const res = await fetch("/api/speak", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Device-Id": getDeviceId() },
      body: JSON.stringify(body),
      signal: request.signal
    });
    if (!res.ok) throw new Error("Voice unavailable");
    return await res.blob();
  } finally {
    clearTimeout(timer);
  }
}

async function speakWithBrowser(text, locale, request) {
  const synth = window.speechSynthesis;
  if (!synth || typeof SpeechSynthesisUtterance !== "function") return;
  try {
    let voices = synth.getVoices();
    if (!voices.length) {
      voicesReady ||= new Promise(resolve => {
        const ready = () => {
          clearTimeout(timer);
          synth.removeEventListener("voiceschanged", ready);
          resolve();
        };
        const timer = setTimeout(ready, 500);
        synth.addEventListener("voiceschanged", ready, { once: true });
      });
      await voicesReady;
      voices = synth.getVoices();
    }
    if (voiceRequest !== request) return;

    const lang = locale.toLowerCase();
    const prefix = lang.split("-")[0];
    const matching = voices.filter(v => v.lang.toLowerCase().split("-")[0] === prefix);
    const preferred = matching.filter(v => /natural|neural|google|online|premium/i.test(v.name));
    const candidates = preferred.length ? preferred : matching;
    const voice = candidates.find(v => v.lang.toLowerCase() === lang) || candidates[0];
    const sentences = text.match(/[^.!?।]*[.!?।]+["'”’)]*|[^.!?।]+/gu) || [];
    for (const sentence of sentences) {
      if (!sentence.trim()) continue;
      const utterance = new SpeechSynthesisUtterance(sentence.trim());
      if (voice) utterance.voice = voice;
      utterance.lang = locale;
      utterance.rate = 0.95;
      utterance.pitch = 1;
      utterance.onstart = () => { if (voiceRequest === request) startVoiceEchoGuard(); };
      utterance.onend = utterance.onerror = () => { if (voiceRequest === request) endVoiceEchoGuard(); };
      synth.speak(utterance);
    }
  } catch {
    // Speech synthesis may be unavailable even when its API is present.
  }
}

async function speak(a) {
  if (!a) return;
  voiceRequest?.abort();
  const request = new AbortController();
  voiceRequest = request;
  stopVoiceAudio();
  window.speechSynthesis?.cancel();
  if (state.speaking) endVoiceEchoGuard();
  setVoiceLoading(false);

  const parts = panic.hidden
    ? [$("verdict-word").textContent, a.headline]
    : [$("panic-title").textContent, $("panic-line").textContent];
  if (panic.hidden && a.verdict !== "LOOKS_SAFE") {
    if (a.say_this) parts.push(`${tr("say_hangup_label", "Say this, then hang up")}: ${a.say_this}`);
    if (a.next_move) parts.push(`${tr("next_ask_label", "What they will ask next")}: ${a.next_move}`);
  }
  const rawText = parts.filter(Boolean).join(" ").trim();
  const text = rawText.length > 700 ? rawText.slice(0, 699).replace(/\s+\S*$/, "").trim() || rawText.slice(0, 700) : rawText;
  if (!text) return;
  const lang = currentLang;
  const locale = speechLocale();
  const tone = a.verdict === "STOP" ? "urgent" : "calm";

  if (voiceAudio && navigator.onLine) {
    const key = `${lang}|${tone}|${text}`;
    setVoiceLoading(true);
    try {
      const blob = voiceBlobs.get(key) || await fetchVoice({ text, lang, tone }, request);
      if (voiceRequest !== request) return;
      voiceUrl = URL.createObjectURL(blob);
      voiceAudio.src = voiceUrl;
      await voiceAudio.play();
      if (voiceRequest !== request) return;
      voiceBlobs.delete(key);
      voiceBlobs.set(key, blob);
      if (voiceBlobs.size > 5) voiceBlobs.delete(voiceBlobs.keys().next().value);
      return;
    } catch {
      if (voiceRequest !== request) return;
      stopVoiceAudio();
      if (state.speaking) endVoiceEchoGuard();
    } finally {
      if (voiceRequest === request) setVoiceLoading(false);
    }
  }
  await speakWithBrowser(text, locale, request);
}

// ---------- Photo ----------
const DANGER_WORDS = /\b(otp|pin|cvv|digits|code|anydesk|teamviewer|arrest|transfer|send money|safe account|kyc)\b|ओटीपी|पिन|अरेस्ट|सुरक्षित|पैसे|ट्रांसफर|ওটিপি|পিন|অ্যারেস্ট|টাকা|ஓடிபி|பின்|அரெஸ்ட்|பணம்|ಒಟಿಪಿ|ಪಿನ್|ಅರೆಸ್ಟ್|ಹಣ|ఓటీపీ|పిన్|అరెస్ట్|డబ్బు/iu;
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const MAX_SIDE = 2000;
const mediaBytes = m => (m?.data ? Math.floor(m.data.length * 3 / 4) : 0);
const exceedsMediaCap = (img, aud) => mediaBytes(img) + mediaBytes(aud) > MAX_IMAGE_BYTES;

// Phone screenshots are often over 4 MB. Shrink big ones in the browser instead of refusing them.
async function shrinkImage(file) {
  if (file.size <= 1.5 * 1024 * 1024 || !window.createImageBitmap) return null;
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext("2d").drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close?.();
  return canvas.toDataURL("image/jpeg", 0.85);
}
const fileToDataUrl = file => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result));
  reader.onerror = reject;
  reader.readAsDataURL(file);
});

const MIME_ALIASES = { "image/jpg": "image/jpeg", "audio/x-wav": "audio/wav", "audio/x-m4a": "audio/m4a" };
function resolveFileMime(file, allowedSet, extMap) {
  const raw = String(file.type || "").toLowerCase().split(";")[0].trim();
  const normalized = MIME_ALIASES[raw] || raw;
  if (allowedSet.has(normalized)) return normalized;
  const ext = String(file.name || "").split(".").pop().toLowerCase();
  return extMap[ext] || null;
}

const IMAGE_MIME_ALLOWED = new Set(["image/png", "image/jpeg", "image/webp"]);
const IMAGE_EXT_MIME = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp" };
const AUDIO_MIME_ALLOWED = new Set(["audio/wav", "audio/mp3", "audio/mpeg", "audio/ogg", "audio/webm", "audio/mp4", "audio/m4a", "audio/aac"]);
const AUDIO_EXT_MIME = { mp3: "audio/mp3", wav: "audio/wav", ogg: "audio/ogg", m4a: "audio/m4a", aac: "audio/aac", webm: "audio/webm" };

$("shot-input").addEventListener("change", async e => {
  const file = e.target.files?.[0];
  if (!file) return;
  const mime = resolveFileMime(file, IMAGE_MIME_ALLOWED, IMAGE_EXT_MIME);
  if (!mime) return showError("Use a PNG, JPG or WEBP photo.");
  try {
    const url = (await shrinkImage(file).catch(() => null)) || await fileToDataUrl(file);
    const [head, data] = url.split(",");
    const detected = head.slice(5, head.indexOf(";")).toLowerCase();
    const nextImg = { data, mime_type: IMAGE_MIME_ALLOWED.has(detected) ? detected : mime };
    if (exceedsMediaCap(nextImg, null)) return showError("That photo is too big. Try a smaller screenshot.");
    if (exceedsMediaCap(nextImg, state.audio)) return showError("Please keep attached photo and audio under 4 MB combined.");
    state.image = nextImg;
    $("shot-img").src = url;
    $("shot-preview").hidden = false;
    hideError();
  } catch {
    showError("That photo could not be opened. Try another one.");
  }
});
function clearPhoto() {
  state.image = null;
  $("shot-preview").hidden = true;
  $("shot-input").value = "";
}
$("shot-remove").addEventListener("click", clearPhoto);
// A real button opens the hidden file picker, so keyboard and screen reader users get one clear control.
$("shot-btn").addEventListener("click", () => $("shot-input").click());

// ---------- Audio clip ----------
function clearAudio() {
  state.audio = null;
  if ($("audio-preview")) $("audio-preview").hidden = true;
  if ($("audio-input")) $("audio-input").value = "";
}
$("audio-input")?.addEventListener("change", async e => {
  const file = e.target.files?.[0];
  if (!file) return;
  const mime = resolveFileMime(file, AUDIO_MIME_ALLOWED, AUDIO_EXT_MIME);
  if (!mime) return showError("Use an MP3, WAV, OGG, M4A, AAC or WEBM audio file.");
  if (file.size > MAX_IMAGE_BYTES) return showError("That audio clip is too big. Use one under 4 MB.");
  try {
    const url = await fileToDataUrl(file);
    const data = url.split(",")[1];
    const nextAudio = { data, mime_type: mime };
    if (exceedsMediaCap(state.image, nextAudio)) return showError("Please keep attached photo and audio under 4 MB combined.");
    state.audio = nextAudio;
    $("audio-name").textContent = file.name || "Voice note attached";
    $("audio-preview").hidden = false;
    hideError();
  } catch {
    showError("That audio clip could not be opened. Try another one.");
  }
});
$("audio-remove")?.addEventListener("click", clearAudio);
$("audio-btn")?.addEventListener("click", () => $("audio-input").click());

// ---------- Live call listening (browser speech service) ----------
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let recognizer = null;
let heard = "";
let lastCheckedLen = 0;
let checkTimer = null;

function setLive(on, text, alarm = false) {
  $("live").hidden = !on;
  $("live").classList.toggle("alarm", alarm);
  if (text) $("live-status").textContent = text;
}

// STOP during a call: a red "Hang up now" banner and a vibration on phones that support it.
function raiseAlarm(text = "STOP. Hang up now.") {
  setLive(true, text, true);
  navigator.vibrate?.([300, 150, 300]);
}

function startListening() {
  if (!SR) return showError("Listening works in Chrome or Edge. You can type what they say instead.");
  recognizer = new SR();
  recognizer.lang = speechLocale();
  recognizer.continuous = true;
  recognizer.interimResults = true;
  heard = $("msg").value.trim() ? $("msg").value.trim() + "\n" : "";
  lastCheckedLen = heard.length;

  recognizer.onresult = ev => {
    if (state.speaking) return;
    let interim = "";
    for (let i = ev.resultIndex; i < ev.results.length; i++) {
      const r = ev.results[i];
      if (r.isFinal) heard += r[0].transcript.trim() + ". ";
      else interim += r[0].transcript;
    }
    $("msg").value = heard + interim;
  };
  // Errors that will not fix themselves stop listening with a plain message.
  const FATAL = {
    "not-allowed": "Allow the microphone so SecondEar can listen.",
    "service-not-allowed": "Allow the microphone so SecondEar can listen.",
    "audio-capture": "No microphone found. Put the call on speaker near this device, or type what they say.",
    "network": "Listening needs the internet. You can type what they say instead.",
    "language-not-supported": "Listening is not available here. You can type what they say instead."
  };
  recognizer.onerror = ev => {
    if (FATAL[ev.error]) { showError(FATAL[ev.error]); stopListening(); }
  };
  // Chrome stops after silence: restart while still listening, but never in a tight loop.
  let restarts = [];
  recognizer.onend = () => {
    if (!state.listening) return;
    const now = Date.now();
    restarts = restarts.filter(t => now - t < 10000).concat(now);
    if (restarts.length > 5) { showError("Listening keeps stopping. You can type what they say instead."); return stopListening(); }
    try { recognizer.start(); } catch { /* already running */ }
  };

  try { recognizer.start(); } catch { return showError("Listening could not start. Type what they say instead."); }
  clearPhoto();
  clearAudio();
  hideError();
  state.listening = true;
  state.alarmSession = { warned: false, panicShown: false };
  state.stage = null;
  $("listen-btn").setAttribute("aria-pressed", "true");
  $("listen-label").textContent = tr("stop_listening", "Stop listening");
  setLive(true, "Listening. Keep the call on speaker.");

  checkTimer = setInterval(() => {
    const fresh = heard.slice(lastCheckedLen);
    const newWords = fresh.trim().split(/\s+/).filter(Boolean).length;
    // Check after 8 new words, or at once if a short danger phrase was heard ("share your OTP").
    if (newWords < 8 && !(newWords && DANGER_WORDS.test(fresh))) return;
    lastCheckedLen = heard.length;
    check({ mode: "call", silent: true });
  }, 4000);
}

function stopListening() {
  const alarmSession = state.alarmSession;
  state.listening = false;
  state.alarmSession = null;
  clearInterval(checkTimer);
  try { recognizer?.stop(); } catch { /* ignore */ }
  $("listen-btn").setAttribute("aria-pressed", "false");
  $("listen-label").textContent = tr("listen_btn", "Listen to the call");
  setLive(false);
  if ($("msg").value.trim()) check({ mode: "call", alarmSession });
}

$("listen-btn").addEventListener("click", () => {
  if (state.demo) stopDemo();
  state.listening ? stopListening() : startListening();
});

// ---------- Demo: a scripted fake police call, streamed line by line ----------
const DEMO_CALL = [
  "Hello, am I speaking with Mr. Rao?",
  "This is Inspector Vikram Singh from the Mumbai Cyber Crime branch.",
  "A FedEx parcel booked with your Aadhaar was seized by customs. It had five fake passports and MDMA drugs.",
  "An FIR has been registered against you for money laundering.",
  "You are now under digital arrest. Do not disconnect this video call.",
  "This is a confidential investigation. Do not tell your family or your bank.",
  "To prove you are innocent, transfer your savings to an RBI verification account today."
];
const DEMO_CHECK_AFTER = new Set([2, 3, 5, 7]);
let demoTimer = null;

function stopDemo() {
  clearTimeout(demoTimer);
  state.demo = false;
  state.alarmSession = null;
  $("demo-btn").setAttribute("aria-pressed", "false");
  $("demo-label").textContent = tr("demo_btn", "Watch it catch a fake police call");
  setLive(false);
}

function runDemo() {
  if (state.demo) return stopDemo();
  if (state.listening) stopListening();
  clearPhoto();
  clearAudio();
  hideError();
  state.demo = true;
  state.alarmSession = { warned: false, panicShown: false };
  state.stage = null;
  $("demo-btn").setAttribute("aria-pressed", "true");
  $("demo-label").textContent = tr("stop_demo", "Stop the demo");
  $("msg").value = "";
  $("result").hidden = true;
  setLive(true, "Demo call. A fake officer is talking…");

  let i = 0;
  const next = () => {
    if (!state.demo) return;
    $("msg").value += (i ? "\n" : "") + "Caller: " + DEMO_CALL[i];
    $("msg").scrollTop = $("msg").scrollHeight;
    i += 1;
    if (DEMO_CHECK_AFTER.has(i)) {
      check({ mode: "call", silent: true });
    }
    demoTimer = i < DEMO_CALL.length ? setTimeout(next, 2600) : setTimeout(stopDemo, 2000);
  };
  next();
}
$("demo-btn").addEventListener("click", runDemo);

// ---------- Trusted circle (falls back to one number without circle.js) ----------
const MAX_PEOPLE = circleMod?.MAX_PEOPLE || 1;
const ROWS_SHOWN = circleMod ? (circleMod.RECOMMENDED || 3) : 1;

function loadPeople() {
  if (circleMod) return circleMod.loadCircle(localStorage);
  let f = null;
  try { f = JSON.parse(localStorage.getItem("secondear.trusted") || "null"); } catch { /* ignore */ }
  return { people: f?.phone ? [f] : [], codeWord: "" };
}
const telLink = p => (circleMod ? circleMod.callLink(p) : `tel:${p.phone}`);
const firstName = p => p.name || p.phone;

function renderCircle(a) {
  const { people, codeWord } = loadPeople();
  const risky = a ? a.verdict !== "LOOKS_SAFE" : false;
  const first = people[0];
  const smsLink = first && risky && circleMod ? circleMod.smsAllLink(people, circleMod.alertMessage(a)) : "";
  const panicCall = $("panic-call");
  panicCall.href = first ? telLink(first) : "tel:1930";
  panicCall.textContent = first
    ? tr("panic_call_name", "Call {name}").replace("{name}", () => firstName(first))
    : tr("panic_call_1930", "Call 1930");
  const panicFamily = $("panic-family");
  panicFamily.hidden = !smsLink;
  if (smsLink) panicFamily.href = smsLink;
  else panicFamily.removeAttribute("href");

  $("first-call").hidden = !first;
  $("family-btn").hidden = Boolean(first);
  if (first) {
    $("first-call").href = telLink(first);
    $("first-label").textContent = `Call ${firstName(first)}`;
  }

  const more = $("more-calls");
  more.replaceChildren();
  if (first && risky) {
    // First family action on any risky result: a ready SMS from this phone to the whole circle.
    // Browsers cannot send SMS silently, so this opens the SMS app with the message filled in.
    if (smsLink) {
      const sms = document.createElement("a");
      sms.className = "tool";
      sms.href = smsLink;
      sms.textContent = people.length > 1 ? "Text all family now" : `Text ${firstName(first)} now`;
      more.append(sms);
    }
    for (const p of people.slice(1)) {
      const link = document.createElement("a");
      link.className = "tool";
      link.href = telLink(p);
      link.textContent = `No answer? Call ${firstName(p)}`;
      more.append(link);
    }
    if (circleMod && a.verdict === "STOP") {
      const wa = document.createElement("a");
      wa.className = "tool";
      wa.href = circleMod.whatsappLink(first, circleMod.alertMessage(a));
      wa.target = "_blank";
      wa.rel = "noopener noreferrer";
      wa.textContent = `WhatsApp ${firstName(first)}`;
      more.append(wa);
    }
  }
  if (first) {
    const edit = document.createElement("button");
    edit.type = "button";
    edit.className = "text-btn";
    edit.textContent = "Edit family";
    edit.addEventListener("click", openCircle);
    more.append(edit);
  }
  more.hidden = !more.children.length;
  $("codeword-note").hidden = !(circleMod && a && codeWord && circleMod.needsCodeWord(a));
}

function addRow(person = {}) {
  const rows = $("circle-rows");
  const n = rows.children.length + 1;
  const row = document.createElement("div");
  row.className = "circle-row";
  row.innerHTML = `<span aria-hidden="true">${n}</span><input type="text" maxlength="40" autocomplete="off" placeholder="Name"><input type="tel" inputmode="tel" autocomplete="off" placeholder="Phone number">`;
  const [nameIn, phoneIn] = row.querySelectorAll("input");
  nameIn.setAttribute("aria-label", `Name ${n}`);
  phoneIn.setAttribute("aria-label", `Phone number ${n}`);
  nameIn.value = person.name || "";
  phoneIn.value = person.phone || "";
  rows.append(row);
  $("add-person").hidden = rows.children.length >= MAX_PEOPLE;
}

function openCircle() {
  const { people, codeWord } = loadPeople();
  $("circle-rows").replaceChildren();
  const count = Math.min(MAX_PEOPLE, Math.max(ROWS_SHOWN, people.length));
  for (let i = 0; i < count; i++) addRow(people[i]);
  $("codeword-wrap").hidden = !circleMod;
  $("code-word").value = codeWord || "";
  $("family-error").hidden = true;
  $("family-clear").hidden = !people.length;
  $("family-dialog").showModal();
  $("circle-rows").querySelector("input")?.focus();
}

$("family-btn").addEventListener("click", openCircle);
$("home-family-btn").addEventListener("click", openCircle);
$("add-person").addEventListener("click", () => addRow());
$("family-cancel").addEventListener("click", () => $("family-dialog").close());
function saveFamily(people, codeWord) {
  if (circleMod) circleMod.saveCircle(localStorage, { people, codeWord });
  else localStorage.setItem("secondear.trusted", JSON.stringify(people[0] || null));
  if (!people.length) localStorage.removeItem("secondear.trusted");
  renderCircle(state.lastAnswer);
}
$("family-clear").addEventListener("click", () => {
  saveFamily([], "");
  $("family-dialog").close();
  $("family-btn").focus();
});
$("family-form").addEventListener("submit", e => {
  const people = [...$("circle-rows").children].map(row => {
    const [nameIn, phoneIn] = row.querySelectorAll("input");
    return { name: nameIn.value.trim().slice(0, 40), phone: phoneIn.value.trim() };
  }).filter(p => p.name || p.phone);
  for (const p of people) {
    p.phone = circleMod ? circleMod.normalizePhone(p.phone) : p.phone.replace(/[\s().-]/g, "");
  }
  const bad = people.find(p => !/^\+?\d{8,15}$/.test(p.phone));
  if (bad) {
    e.preventDefault();
    $("family-error").textContent = `Enter the full phone number for ${bad.name || "each person"}.`;
    $("family-error").hidden = false;
    return;
  }
  // Saving with every row empty clears the family list.
  saveFamily(people, people.length ? $("code-word").value.trim() : "");
});

// ---------- Wiring ----------
// Move focus with the view so keyboard users land on the same content they see.
function reveal(element, block = "start") {
  element.focus({ preventScroll: true });
  element.scrollIntoView({ block, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
}
$("to-paste").addEventListener("click", () => reveal($("msg"), "center"));
function returnToMessage(event) {
  event.preventDefault();
  // A pending deep answer can finish without pulling the user out of the editor.
  showResult = false;
  $("result").hidden = true;
  reveal($("msg"), "center");
}
$("back-to-check").addEventListener("click", returnToMessage);
// The skip link only moves to the message box; it leaves any result on screen.
document.querySelector(".skip").addEventListener("click", event => { event.preventDefault(); reveal($("msg"), "center"); });
function showError(msg) { const e = $("error"); e.textContent = msg; e.hidden = false; }
function hideError() { $("error").hidden = true; }

$("check-btn").addEventListener("click", () => check());
$("msg").addEventListener("keydown", e => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) check(); });
speakButton.addEventListener("click", () => speak(state.lastAnswer));
document.querySelectorAll("[data-sample]").forEach(b => b.addEventListener("click", () => {
  if (state.demo) stopDemo();
  clearPhoto();
  clearAudio();
  $("msg").value = SAMPLES[b.dataset.sample];
  check();
}));
renderCircle(null);

$("copy-report-btn")?.addEventListener("click", async () => {
  if (!state.lastAnswer || !circleMod?.buildReportSummary) return;
  const btn = $("copy-report-btn");
  const summary = circleMod.buildReportSummary(state.lastAnswer, $("msg").value);
  try {
    await navigator.clipboard.writeText(summary);
  } catch {
    const ta = document.createElement("textarea");
    ta.value = summary;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.append(ta);
    ta.select();
    document.execCommand("copy");
    ta.remove();
  }
  btn.textContent = tr("copied_report", "Copied summary");
  setTimeout(() => { btn.textContent = tr("copy_report", "Copy 1930 report summary"); }, 2200);
});

function applyLanguage(code) {
  currentLang = i18nMod ? i18nMod.getLangMeta(code).code : "en";
  try { localStorage.setItem("secondear.lang", currentLang); } catch { /* ignore */ }
  document.documentElement.lang = currentLang;
  document.querySelectorAll(".lang-btn").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.lang === currentLang)));
  document.querySelectorAll("[data-i18n]").forEach(el => {
    el.textContent = tr(el.dataset.i18n, el.textContent);
  });
  document.querySelectorAll("[data-i18n-placeholder]").forEach(el => {
    el.placeholder = tr(el.dataset.i18nPlaceholder, el.placeholder);
  });
  if ($("check-btn").disabled) $("check-btn").textContent = tr("checking", "Checking…");
  $("listen-label").textContent = state.listening ? tr("stop_listening", "Stop listening") : tr("listen_btn", "Listen to the call");
  $("demo-label").textContent = state.demo ? tr("stop_demo", "Stop the demo") : tr("demo_btn", "Watch it catch a fake police call");
  if (!$("result").hidden && state.lastAnswer) {
    const word = verdictLabel(state.lastAnswer.verdict, { fromCall: state.listening, source: state.lastAnswer.source });
    $("verdict-word").textContent = word;
    $("stop-step").textContent = word;
    $("risk-label").textContent = riskText(state.lastAnswer.verdict);
    $("source").textContent = state.lastAnswer.source === "gemini"
      ? tr("src_gemini", "Checked by Gemini")
      : state.lastAnswer.source === "answers"
        ? tr("src_answers", "From your 3 answers")
        : tr("src_offline", "Offline check");
  }
  renderCircle(state.lastAnswer);
}
document.querySelectorAll(".lang-btn").forEach(b => b.addEventListener("click", () => applyLanguage(b.dataset.lang)));
applyLanguage(currentLang);

// ---------- Not sure? Answer 3 questions ----------
if (guidedMod) {
  $("guided-btn").addEventListener("click", () => {
    const open = $("guided-form").hidden;
    $("guided-form").hidden = !open;
    $("guided-btn").setAttribute("aria-expanded", String(open));
    if (open) $("guided-form").querySelector("input").focus();
  });
  $("guided-form").addEventListener("submit", event => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const answers = Object.fromEntries(guidedMod.QUESTIONS.map(q => [q.key, form.get(q.key)]));
    if (Object.values(answers).some(v => !v)) {
      $("guided-error").textContent = "Answer all three questions first. Pick Not sure if you do not know.";
      $("guided-error").hidden = false;
      return;
    }
    $("guided-error").hidden = true;
    if (state.demo) stopDemo();
    // A slower check that started earlier must not replace this answer.
    state.requestId++;
    $("check-btn").disabled = false;
    $("check-btn").textContent = tr("check_btn", "Check");
    $("result").setAttribute("aria-busy", "false");
    state.stage = null;
    showResult = true;
    if (!$("result").hidden) reveal($("result"));
    render({ ...guidedMod.guidedAnswer(answers, currentLang), source: "answers" }, { thinking: false, silent: false, fromCall: false, alarmSession: null });
  });
} else {
  $("guided-btn").closest(".guided").hidden = true;
}

// Installed app: a message shared from WhatsApp or SMS arrives as ?text=, and the
// home-screen shortcut arrives as ?call=1930. Clear the address afterwards so a reload does not repeat it.
{
  const params = new URLSearchParams(location.search);
  const shared = [params.get("title"), params.get("text"), params.get("url")].filter(Boolean).join(" ").trim();
  if (params.get("call") === "1930") location.href = "tel:1930";
  else if (shared) { $("msg").value = shared.slice(0, 6000); check(); }
  if (params.size) history.replaceState(null, "", location.pathname);
}

// Service Worker for offline shell fallback and Android PWA share-target support.
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("/sw.js").catch(() => {});
}

// One-tap PWA install prompt when supported (unlocks Android Share → SecondEar).
let installPrompt = null;
window.addEventListener("beforeinstallprompt", event => {
  event.preventDefault();
  installPrompt = event;
  if ($("install-btn")) $("install-btn").hidden = false;
});
$("install-btn")?.addEventListener("click", async () => {
  if (!installPrompt) return;
  installPrompt.prompt();
  await installPrompt.userChoice.catch(() => {});
  installPrompt = null;
  if ($("install-btn")) $("install-btn").hidden = true;
});
window.addEventListener("appinstalled", () => {
  installPrompt = null;
  if ($("install-btn")) $("install-btn").hidden = true;
});
