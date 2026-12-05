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

// Optional modules (stage order, trusted circle). The page keeps working without them.
const stagesMod = await import("./stages.js?v=22").catch(() => null);
const circleMod = await import("./circle.js?v=22").catch(() => null);
const guidedMod = await import("./guided.js?v=22").catch(() => null);
const STAGE_ORDER = ["CONTACT", "FEAR", "ISOLATION", "PAYMENT"];
const stageIndex = k => (stagesMod?.stageIndex ? stagesMod.stageIndex(k) : STAGE_ORDER.indexOf(k));
const higherStage = (a, b) => (stagesMod?.higherStage ? stagesMod.higherStage(a, b) : (stageIndex(b) > stageIndex(a) ? b : a));
const state = { image: null, requestId: 0, lastAnswer: null, listening: false, speaking: false, demo: false, alarmSession: null, gotDeep: false, stage: null };
let showResult = false;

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
  showResult = true;
  // Keep the call wording even if listening stops before the answer arrives.
  const fromCall = mode === "call" || state.listening;
  const alarmSession = fromCall ? state.alarmSession : null;
  if (!silent && !$("result").hidden) reveal($("result"));
  if (!silent && mode === "message") state.stage = null;
  const id = ++state.requestId;
  const btn = $("check-btn");
  btn.disabled = true;
  btn.textContent = "Checking…";
  $("result").setAttribute("aria-busy", "true");

  state.gotDeep = false;
  // The instant check reads text only, so skip it when a screenshot is attached.
  if (text && !state.image) {
    postJSON("/api/quick", { text, mode })
      .then(a => { if (id === state.requestId && !state.gotDeep) render(a, { thinking: true, silent, fromCall, alarmSession }); })
      .catch(() => {});
  }

  try {
    const answer = await postJSON("/api/analyze", { text, mode, image: state.image });
    if (id !== state.requestId) return;
    state.gotDeep = true;
    render(answer, { thinking: false, silent, fromCall, alarmSession });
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
function render(a, { thinking, silent, fromCall, alarmSession }) {
  const firstShow = $("result").hidden;
  state.lastAnswer = a;
  $("result").hidden = !showResult;

  $("verdict").className = `verdict ${a.verdict}${thinking ? " thinking" : ""}`;
  // Guided answers may be about a call or a message, so STOP gets a word that fits both.
  const word = a.verdict === "STOP" && fromCall ? "End the call." : a.verdict === "STOP" && a.source === "answers" ? "Stop now." : WORD[a.verdict] || a.verdict;
  $("verdict-word").textContent = word;
  $("stop-step").textContent = word;
  $("risk-label").textContent = RISK[a.verdict] || "";
  $("headline").textContent = a.headline;
  $("scam-type").textContent = a.verdict === "LOOKS_SAFE" ? "" : a.scam_type;
  $("source").textContent = thinking ? "Quick check. Gemini is reading…" : a.source === "gemini" ? "Checked by Gemini" : a.source === "answers" ? "From your 3 answers" : "Offline check";

  renderStages(a);
  renderCircle(a);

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
  // On STOP, show the 1930 and report steps without an extra tap.
  if (a.verdict === "STOP") $("todo").open = true;
  $("paid").hidden = a.verdict === "LOOKS_SAFE";

  if (firstShow && showResult) reveal($("result"));
  if (alarmSession && alarmSession === state.alarmSession && a.verdict === "STOP") {
    if (!alarmSession.warned) {
      alarmSession.warned = true;
      raiseAlarm(state.demo ? "Caught it. STOP. Hang up now." : "STOP. Hang up now.");
      speak(a);
    }
  } else if (!silent && !thinking) speak(a);
}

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
function speak(a) {
  if (!("speechSynthesis" in window) || !a) return;
  speechSynthesis.cancel();
  const parts = [$("verdict-word").textContent, a.headline];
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
const DANGER_WORDS = /\b(otp|pin|cvv|digits|code|anydesk|teamviewer|arrest|transfer|send money|safe account|kyc)\b/i;
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const MAX_SIDE = 2000;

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

$("shot-input").addEventListener("change", async e => {
  const file = e.target.files?.[0];
  if (!file) return;
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) return showError("Use a PNG, JPG or WEBP photo.");
  try {
    const url = (await shrinkImage(file).catch(() => null)) || await fileToDataUrl(file);
    const [head, data] = url.split(",");
    if (data.length * 0.75 > MAX_IMAGE_BYTES) return showError("That photo is too big. Try a smaller screenshot.");
    state.image = { data, mime_type: head.slice(5, head.indexOf(";")) };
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

  recognizer.start();
  state.listening = true;
  state.alarmSession = { warned: false };
  state.stage = null;
  $("listen-btn").setAttribute("aria-pressed", "true");
  $("listen-label").textContent = "Stop listening";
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
  state.listening = false;
  state.alarmSession = null;
  clearInterval(checkTimer);
  try { recognizer?.stop(); } catch { /* ignore */ }
  $("listen-btn").setAttribute("aria-pressed", "false");
  $("listen-label").textContent = "Listen to the call";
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
  state.alarmSession = null;
  $("demo-btn").setAttribute("aria-pressed", "false");
  $("demo-label").textContent = "Watch it catch a fake police call";
  setLive(false);
}

function runDemo() {
  if (state.demo) return stopDemo();
  if (state.listening) stopListening();
  state.demo = true;
  state.alarmSession = { warned: false };
  state.stage = null;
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
    if (circleMod) {
      const sms = document.createElement("a");
      sms.className = "tool";
      sms.href = circleMod.smsAllLink(people, circleMod.alertMessage(a));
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
$("speak-btn").addEventListener("click", () => speak(state.lastAnswer));
document.querySelectorAll("[data-sample]").forEach(b => b.addEventListener("click", () => {
  if (state.demo) stopDemo();
  clearPhoto();
  $("msg").value = SAMPLES[b.dataset.sample];
  check();
}));
renderCircle(null);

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
    $("check-btn").textContent = "Check";
    $("result").setAttribute("aria-busy", "false");
    state.stage = null;
    showResult = true;
    if (!$("result").hidden) reveal($("result"));
    render({ ...guidedMod.guidedAnswer(answers), source: "answers" }, { thinking: false, silent: false, fromCall: false, alarmSession: null });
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
