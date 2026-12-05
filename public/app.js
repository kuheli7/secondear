// SecondEar front end. Plain JS, no build step.
const $ = id => document.getElementById(id);

const SAMPLES = {
  arrest: "Caller: Hello, I am Inspector Sharma from CBI Mumbai. A FedEx parcel in your name with 5 passports and MDMA drugs was seized by customs. An FIR has been registered and your Aadhaar is linked to money laundering. You are under digital arrest. Stay on the video call and do not tell your family, this is a confidential investigation.",
  kyc: "Dear Customer, your SBI account KYC has expired and your account will be BLOCKED today. Update immediately at bit.ly/sbi-kyc-upd and share the OTP with our executive to avoid suspension.",
  family: "Caller (sounds exactly like my son): Papa, I had an accident and the police are here. Please don't tell Mummy. Send 50,000 by UPI to this number right now, my phone is broken, this is my friend's number.",
  job: "Hi! We are hiring for part time work from home. Just like YouTube videos and rate hotels, earn Rs 3000 per day. To start, pay a registration fee of Rs 999 and join our Telegram group t.me/earn-daily-task.",
  safe: "Hi Ma, this is Riya. My class got over early, I will reach home by 6. Can you keep some tea ready?"
};

const WORD = { STOP: "STOP", CAREFUL: "CAREFUL", LOOKS_SAFE: "LOOKS OK" };
const state = { image: null, requestId: 0, lastAnswer: null, listening: false, speaking: false, demo: false, warned: false, gotDeep: false };

// ---------- Checking: instant offline answer, then Gemini ----------
async function postJSON(url, body) {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "That did not work. Please try again.");
  return data;
}

async function check({ mode = "message", silent = false } = {}) {
  const text = $("msg").value.trim();
  if (!text && !state.image) return showError("Paste the message or add a photo first.");
  hideError();
  const id = ++state.requestId;
  const btn = $("check-btn");
  btn.disabled = true;
  btn.textContent = "Checking…";
  $("result").setAttribute("aria-busy", "true");

  state.gotDeep = false;
  if (text) {
    postJSON("/api/quick", { text, mode })
      .then(a => { if (id === state.requestId && !state.gotDeep) render(a, { thinking: true, silent }); })
      .catch(() => {});
  }

  try {
    const answer = await postJSON("/api/analyze", { text, mode, image: state.image });
    if (id !== state.requestId) return;
    state.gotDeep = true;
    render(answer, { thinking: false, silent });
  } catch (err) {
    if (id === state.requestId) {
      showError(err.message);
      $("verdict").classList.remove("thinking");
      $("source").textContent = "Offline check";
    }
  } finally {
    if (id === state.requestId) {
      btn.disabled = false;
      btn.textContent = "Check";
      $("result").setAttribute("aria-busy", "false");
    }
  }
}

// ---------- Rendering ----------
function render(a, { thinking, silent }) {
  const firstShow = $("result").hidden;
  state.lastAnswer = a;
  $("result").hidden = false;

  $("verdict").className = `verdict ${a.verdict}${thinking ? " thinking" : ""}`;
  $("verdict-word").textContent = WORD[a.verdict] || a.verdict;
  $("headline").textContent = a.headline;
  $("scam-type").textContent = a.verdict === "LOOKS_SAFE" ? "" : a.scam_type;
  $("source").textContent = thinking ? "Quick check. Gemini is reading…" : a.source === "gemini" ? "Checked by Gemini" : "Offline check";

  // A normal message needs no "hang up" advice.
  $("advice").hidden = a.verdict === "LOOKS_SAFE";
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
  $("steps").replaceChildren(...a.do_now.map(t => { const li = document.createElement("li"); li.textContent = t; return li; }));
  $("never").textContent = a.never_do;

  if (firstShow) $("result").scrollIntoView({ behavior: "smooth", block: "start" });
  if (!silent && !thinking) speak(a);
}

// ---------- Read aloud ----------
function speak(a) {
  if (!("speechSynthesis" in window) || !a) return;
  speechSynthesis.cancel();
  const parts = [WORD[a.verdict] + ".", a.headline];
  if (a.verdict !== "LOOKS_SAFE") parts.push("Next, they will ask: " + a.next_move, "Say this: " + a.say_this);
  const u = new SpeechSynthesisUtterance(parts.join(" "));
  const voice = speechSynthesis.getVoices().find(v => v.lang === "en-IN");
  if (voice) u.voice = voice;
  u.lang = "en-IN";
  u.rate = 0.92;
  // While SecondEar talks, live listening ignores the mic so it does not transcribe itself.
  u.onstart = () => { state.speaking = true; };
  u.onend = u.onerror = () => { setTimeout(() => { state.speaking = false; }, 400); };
  speechSynthesis.speak(u);
}

// ---------- Photo ----------
$("shot-input").addEventListener("change", e => {
  const file = e.target.files?.[0];
  if (!file) return;
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) return showError("Use a PNG, JPG or WEBP photo.");
  if (file.size > 4 * 1024 * 1024) return showError("That photo is too big. Use one under 4 MB.");
  const reader = new FileReader();
  reader.onload = () => {
    state.image = { data: String(reader.result).split(",")[1], mime_type: file.type };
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

// ---------- Live call listening (browser speech service) ----------
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let recognizer = null;
let heard = "";
let lastCheckedLen = 0;
let checkTimer = null;

function setLive(on, text) {
  $("live").hidden = !on;
  if (text) $("live-status").textContent = text;
}

function startListening() {
  if (!SR) return showError("Listening works in Chrome or Edge. You can type what they say instead.");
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
    if (ev.error === "not-allowed") { showError("Allow the microphone so SecondEar can listen."); stopListening(); }
  };
  // Chrome stops after silence: restart while still listening.
  recognizer.onend = () => { if (state.listening) { try { recognizer.start(); } catch { /* already running */ } } };

  recognizer.start();
  state.listening = true;
  state.warned = false;
  $("listen-btn").setAttribute("aria-pressed", "true");
  $("listen-label").textContent = "Stop listening";
  setLive(true, "Listening. Keep the call on speaker.");

  checkTimer = setInterval(() => {
    const newWords = heard.slice(lastCheckedLen).trim().split(/\s+/).filter(Boolean).length;
    if (newWords < 8) return;
    lastCheckedLen = heard.length;
    check({ mode: "call", silent: true }).then(() => {
      const a = state.lastAnswer;
      if (a?.verdict === "STOP" && !state.warned) { state.warned = true; speak(a); }
    });
  }, 8000);
}

function stopListening() {
  state.listening = false;
  clearInterval(checkTimer);
  try { recognizer?.stop(); } catch { /* ignore */ }
  $("listen-btn").setAttribute("aria-pressed", "false");
  $("listen-label").textContent = "Listen to call";
  setLive(false);
  if ($("msg").value.trim()) check({ mode: "call" });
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
  $("demo-btn").setAttribute("aria-pressed", "false");
  $("demo-label").textContent = "Watch it catch a fake police call";
  setLive(false);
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
  setLive(true, "Demo call. A fake officer is talking…");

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
          setLive(true, "Caught it. This is a scam.");
          speak(a);
        }
      });
    }
    demoTimer = i < DEMO_CALL.length ? setTimeout(next, 2600) : setTimeout(stopDemo, 2000);
  };
  next();
}
$("demo-btn").addEventListener("click", runDemo);

// ---------- Family number ----------
function getFamily() {
  try { return JSON.parse(localStorage.getItem("secondear.trusted") || "null"); } catch { return null; }
}
function showFamily() {
  const f = getFamily();
  $("family-label").textContent = f?.phone ? `Call ${f.name || "family"}` : "Add family number";
}
$("family-btn").addEventListener("click", () => {
  const f = getFamily();
  if (f?.phone) { window.location.href = `tel:${f.phone}`; return; }
  $("family-error").hidden = true;
  $("family-dialog").showModal();
  $("family-name").focus();
});
$("family-cancel").addEventListener("click", () => $("family-dialog").close());
$("family-form").addEventListener("submit", e => {
  const name = $("family-name").value.trim().slice(0, 40);
  const phone = $("family-phone").value.replace(/[^\d+]/g, "").slice(0, 15);
  if (phone.length < 8) {
    e.preventDefault();
    $("family-error").textContent = "Enter the full phone number.";
    $("family-error").hidden = false;
    return;
  }
  localStorage.setItem("secondear.trusted", JSON.stringify({ name, phone }));
  showFamily();
});

// ---------- Wiring ----------
function showError(msg) { const e = $("error"); e.textContent = msg; e.hidden = false; }
function hideError() { $("error").hidden = true; }

$("check-btn").addEventListener("click", () => check());
$("msg").addEventListener("keydown", e => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) check(); });
$("speak-btn").addEventListener("click", () => speak(state.lastAnswer));
document.querySelectorAll("[data-sample]").forEach(b => b.addEventListener("click", () => {
  if (state.demo) stopDemo();
  $("msg").value = SAMPLES[b.dataset.sample];
  check();
}));
showFamily();
