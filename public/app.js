// SecondEar front end. Plain JS, no build step.
const $ = id => document.getElementById(id);

const SAMPLES = {
  arrest: "Caller: Hello, I am Inspector Sharma from CBI Mumbai. A FedEx parcel in your name with 5 passports and MDMA drugs was seized by customs. An FIR has been registered and your Aadhaar is linked to money laundering. You are under digital arrest. Stay on the video call and do not tell your family, this is a confidential investigation.",
  kyc: "Dear Customer, your SBI account KYC has expired and your account will be BLOCKED today. Update immediately at bit.ly/sbi-kyc-upd and share the OTP with our executive to avoid suspension.",
  family: "Caller (sounds exactly like my son): Papa, I had an accident and the police are here. Please don't tell Mummy. Send 50,000 by UPI to this number right now, my phone is broken, this is my friend's number.",
  job: "Hi! We are hiring for part time work from home. Just like YouTube videos and rate hotels, earn Rs 3000 per day. To start, pay a registration fee of Rs 999 and join our Telegram group t.me/earn-daily-task.",
  safe: "Hi Ma, this is Riya. My class got over early, I will reach home by 6. Can you keep some tea ready?"
};

const LABEL = { STOP: "STOP", CAREFUL: "CAREFUL", LOOKS_SAFE: "LOOKS OK" };
const state = { image: null, requestId: 0, lastAnswer: null, listening: false };

// ---------- Checking ----------
async function postJSON(url, body) {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Something went wrong. Please try again.");
  return data;
}

async function check({ mode = "message", silent = false } = {}) {
  const text = $("msg").value.trim();
  if (!text && !state.image) {
    showError("Please paste the message, type what the caller said, or add a screenshot.");
    return;
  }
  hideError();
  const id = ++state.requestId;
  const body = { text, mode, image: state.image };
  const btn = $("check-btn");
  btn.disabled = true;
  btn.textContent = "Checking…";
  $("result").setAttribute("aria-busy", "true");

  // 1) Instant answer from the offline engine (text only).
  state.gotDeep = false;
  if (text) {
    postJSON("/api/quick", { text, mode })
      .then(a => { if (id === state.requestId && !state.gotDeep) render(a, { thinking: true, silent }); })
      .catch(() => {});
  }

  // 2) Deep answer from Gemini (replaces the instant one).
  try {
    const answer = await postJSON("/api/analyze", body);
    if (id !== state.requestId) return;
    state.gotDeep = true;
    render(answer, { thinking: false, silent });
  } catch (err) {
    if (id === state.requestId) {
      showError(err.message);
      const src = $("source");
      src.className = "source";
      src.textContent = "Offline safety check";
    }
  } finally {
    if (id === state.requestId) {
      btn.disabled = false;
      btn.textContent = "Check it";
      $("result").setAttribute("aria-busy", "false");
    }
  }
}

// ---------- Rendering ----------
function render(a, { thinking, silent }) {
  const firstShow = $("result").hidden;
  state.lastAnswer = a;
  $("result").hidden = false;
  const v = $("verdict");
  v.className = `verdict ${a.verdict}`;
  $("verdict-word").textContent = LABEL[a.verdict] || a.verdict;
  $("headline").textContent = a.headline;
  $("scam-type").textContent = a.scam_type;
  $("risk-num").textContent = `Risk ${a.risk_score}/100`;
  $("meter").setAttribute("aria-valuenow", String(a.risk_score));
  $("meter-fill").style.width = `${a.risk_score}%`;

  const src = $("source");
  src.className = thinking ? "source thinking" : "source";
  src.textContent = thinking
    ? "Instant check. Gemini is looking deeper…"
    : a.source === "gemini" ? "Checked by Gemini AI" : "Offline safety check";

  // A normal message does not need "what they will ask next" or "hang up" advice.
  document.querySelector(".grid").hidden = a.verdict === "LOOKS_SAFE";
  $("next-move").textContent = a.next_move;
  $("say-this").textContent = a.say_this;

  const flags = $("flags");
  flags.replaceChildren();
  if (!a.red_flags.length) {
    const li = document.createElement("li");
    li.textContent = "No warning words found.";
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

  const steps = $("steps");
  steps.replaceChildren(...a.do_now.map(t => { const li = document.createElement("li"); li.textContent = t; return li; }));
  $("never").textContent = a.never_do;

  if (firstShow) $("result").scrollIntoView({ behavior: "smooth", block: "start" });
  if (!silent && !thinking) speak(a);
}

// ---------- Read aloud ----------
function speak(a) {
  if (!("speechSynthesis" in window) || !a) return;
  window.speechSynthesis.cancel();
  const parts = [LABEL[a.verdict] + ".", a.headline];
  if (a.verdict !== "LOOKS_SAFE") parts.push("What they will ask next: " + a.next_move, "Say this: " + a.say_this);
  const u = new SpeechSynthesisUtterance(parts.join(" "));
  const voice = speechSynthesis.getVoices().find(v => v.lang === "en-IN") || null;
  if (voice) u.voice = voice;
  u.lang = "en-IN";
  u.rate = 0.92;
  // While SecondEar talks, live listening ignores the mic so it does not transcribe itself.
  u.onstart = () => { state.speaking = true; };
  u.onend = u.onerror = () => { setTimeout(() => { state.speaking = false; }, 400); };
  speechSynthesis.speak(u);
}

// ---------- Screenshot ----------
$("shot-input").addEventListener("change", e => {
  const file = e.target.files?.[0];
  if (!file) return;
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) return showError("Please choose a PNG, JPG or WEBP screenshot.");
  if (file.size > 4 * 1024 * 1024) return showError("That screenshot is too big. Please use one under 4 MB.");
  const reader = new FileReader();
  reader.onload = () => {
    const [, data] = String(reader.result).split(",");
    state.image = { data, mime_type: file.type };
    $("shot-img").src = reader.result;
    $("shot-preview").hidden = false;
    hideError();
  };
  reader.readAsDataURL(file);
});
$("shot-remove").addEventListener("click", () => {
  state.image = null;
  $("shot-preview").hidden = true;
  $("shot-input").value = "";
});

// ---------- Live call listening (Web Speech API, runs in the browser) ----------
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let recognizer = null;
let heard = "";
let lastCheckedLen = 0;
let checkTimer = null;

function startListening() {
  if (!SR) return showError("Listening works in Chrome or Edge. You can still type what the caller says.");
  recognizer = new SR();
  recognizer.lang = "en-IN";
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
  recognizer.onerror = ev => {
    if (ev.error === "not-allowed") { showError("Please allow the microphone to let SecondEar listen."); stopListening(); }
  };
  // Chrome stops after silence: restart while the user still wants to listen.
  recognizer.onend = () => { if (state.listening) { try { recognizer.start(); } catch { /* already started */ } } };

  recognizer.start();
  state.listening = true;
  $("listen-btn").setAttribute("aria-pressed", "true");
  $("listen-btn").textContent = "Stop listening";
  $("live").hidden = false;

  // Re-check every 8 seconds when enough new words have been heard.
  checkTimer = setInterval(() => {
    const newWords = heard.slice(lastCheckedLen).trim().split(/\s+/).filter(Boolean).length;
    if (newWords >= 8) {
      lastCheckedLen = heard.length;
      $("live-status").textContent = "Listening… checking what they said.";
      check({ mode: "call", silent: true }).then(() => {
        $("live-status").textContent = "Listening to the call… keep it on speaker.";
        const a = state.lastAnswer;
        if (a && a.verdict === "STOP" && !state.warned) { state.warned = true; speak(a); }
      });
    }
  }, 8000);
}

function stopListening() {
  state.listening = false;
  clearInterval(checkTimer);
  try { recognizer?.stop(); } catch { /* ignore */ }
  $("listen-btn").setAttribute("aria-pressed", "false");
  $("listen-btn").textContent = "Listen to a call";
  $("live").hidden = true;
  if ($("msg").value.trim()) check({ mode: "call" });
}

$("listen-btn").addEventListener("click", () => {
  state.warned = false;
  if (state.demo) stopDemo();
  state.listening ? stopListening() : startListening();
});

// ---------- Demo: a scripted digital-arrest call, streamed line by line ----------
// Shows the live-call mode without a microphone: the verdict climbs as the script unfolds.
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
  $("demo-btn").setAttribute("aria-pressed", "false");
  $("demo-label").textContent = "Watch it catch a scam call";
  $("live").hidden = true;
}

function runDemo() {
  if (state.demo) return stopDemo();
  if (state.listening) stopListening();
  state.demo = true;
  state.warned = false;
  $("demo-btn").setAttribute("aria-pressed", "true");
  $("demo-label").textContent = "Stop the demo";
  $("msg").value = "";
  $("result").hidden = true;
  $("live").hidden = false;
  $("live-status").textContent = "Demo call. A fake officer is talking…";
  $("check").scrollIntoView({ behavior: "smooth", block: "start" });

  let i = 0;
  const next = () => {
    if (!state.demo) return;
    $("msg").value += (i ? "\n" : "") + "Caller: " + DEMO_CALL[i];
    $("msg").scrollTop = $("msg").scrollHeight;
    i += 1;
    if (DEMO_CHECK_AFTER.has(i)) {
      check({ mode: "call", silent: true }).then(() => {
        const a = state.lastAnswer;
        if (state.demo && a?.verdict === "STOP" && !state.warned) {
          state.warned = true;
          $("live-status").textContent = "SecondEar caught it. This is a scam.";
          speak(a);
        }
      });
    }
    demoTimer = i < DEMO_CALL.length ? setTimeout(next, 2600) : setTimeout(stopDemo, 2000);
  };
  next();
}
$("demo-btn").addEventListener("click", runDemo);

// ---------- Trusted person ----------
function loadTrusted() {
  let t = null;
  try { t = JSON.parse(localStorage.getItem("secondear.trusted") || "null"); } catch { /* ignore */ }
  const link = $("trusted-call");
  if (t?.phone) {
    link.href = `tel:${t.phone}`;
    link.textContent = `Call ${t.name || "my trusted person"}`;
    $("trusted-name").value = t.name || "";
    $("trusted-phone").value = t.phone;
    $("trusted-saved").textContent = `Saved. The red-screen button will call ${t.name || t.phone}.`;
  }
}
$("trusted-form").addEventListener("submit", e => {
  e.preventDefault();
  const name = $("trusted-name").value.trim().slice(0, 40);
  const phone = $("trusted-phone").value.replace(/[^\d+]/g, "").slice(0, 15);
  if (phone.length < 8) { $("trusted-saved").textContent = "Please enter a full phone number."; return; }
  localStorage.setItem("secondear.trusted", JSON.stringify({ name, phone }));
  loadTrusted();
});

// ---------- Misc wiring ----------
function showError(msg) { const e = $("error"); e.textContent = msg; e.hidden = false; }
function hideError() { $("error").hidden = true; }

$("check-btn").addEventListener("click", () => check());
$("msg").addEventListener("keydown", e => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) check(); });
$("speak-btn").addEventListener("click", () => speak(state.lastAnswer));
$("copy-btn").addEventListener("click", async () => {
  try { await navigator.clipboard.writeText($("say-this").textContent); $("copy-btn").textContent = "Copied"; setTimeout(() => ($("copy-btn").textContent = "Copy words"), 1500); } catch { /* ignore */ }
});
document.querySelectorAll("[data-sample]").forEach(b => b.addEventListener("click", () => {
  $("msg").value = SAMPLES[b.dataset.sample];
  check();
}));
if (!SR) $("listen-btn").title = "Works in Chrome or Edge";
loadTrusted();
