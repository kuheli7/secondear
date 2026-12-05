// Trusted circle: an ordered list of people to call when something feels wrong,
// plus a family code word against cloned voices. Pure functions: storage is
// passed in (localStorage in the browser), so Node tests can use a fake.

export const RECOMMENDED = 3;
export const MAX_PEOPLE = 8;
const KEY = "secondear.circle";
const OLD_KEY = "secondear.trusted";

function read(storage, key) {
  try { return JSON.parse(storage?.getItem(key) || "null"); } catch { return null; }
}

/** Preserve up to 15 digits plus an optional international prefix. */
export function normalizePhone(value) {
  const phone = String(value ?? "").trim().replace(/[\s().-]/g, "");
  return /^\+?\d{8,15}$/.test(phone) ? phone : "";
}

// Unprefixed ten-digit numbers use the app's Indian dialing convention.
function internationalDigits(phone) {
  if (phone.startsWith("+")) return phone.slice(1);
  if (/^0?\d{10}$/.test(phone)) return "91" + phone.slice(-10);
  return phone;
}

/** Trim, normalise, drop empty or short numbers, remove duplicates, keep order, cap the list. */
export function cleanCircle({ people = [], codeWord = "" } = {}) {
  const seen = new Set();
  const out = [];
  for (const p of Array.isArray(people) ? people : []) {
    if (!p || typeof p !== "object") continue;
    const phone = normalizePhone(p.phone);
    if (!phone) continue;
    const key = internationalDigits(phone);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ name: String(p.name ?? "").trim().slice(0, 40), phone });
    if (out.length >= MAX_PEOPLE) break;
  }
  return { people: out, codeWord: String(codeWord ?? "").trim().slice(0, 40) };
}

/** Load the circle. Moves an old single trusted contact into slot 1. Survives bad JSON. */
export function loadCircle(storage) {
  const saved = read(storage, KEY);
  if (saved && typeof saved === "object") return cleanCircle(saved);
  const old = read(storage, OLD_KEY);
  return cleanCircle({ people: old?.phone ? [old] : [], codeWord: "" });
}

/** Clean and save the circle. Returns what was stored. */
export function saveCircle(storage, circle) {
  const clean = cleanCircle(circle);
  try { storage?.setItem(KEY, JSON.stringify(clean)); } catch { /* storage full or blocked */ }
  return clean;
}

export function callLink(person) {
  return `tel:${normalizePhone(person?.phone)}`;
}

/** One SMS to everyone in the circle (Android fills all numbers; iPhone may use the first). */
export function smsAllLink(people, message) {
  const numbers = (people || []).map(p => normalizePhone(p?.phone)).filter(Boolean).join(",");
  return `sms:${numbers}?body=${encodeURIComponent(message || "")}`;
}

/** WhatsApp chat link. 10-digit Indian numbers get the 91 country code. */
export function whatsappLink(person, message) {
  const digits = internationalDigits(normalizePhone(person?.phone));
  return `https://wa.me/${digits}?text=${encodeURIComponent(message || "")}`;
}

const WORD = { STOP: "STOP", CAREFUL: "CAREFUL", LOOKS_SAFE: "LOOKS OK" };

/** Short SMS for the family, under 160 characters. */
export function alertMessage(answer) {
  const type = String(answer?.scam_type || "possible scam").slice(0, 45);
  const word = WORD[answer?.verdict] || "CAREFUL";
  return `SecondEar alert: I got a suspicious call/message (${type}). It says ${word}. Please call me now.`;
}

/** True for family-emergency or cloned-voice scams, where a code word helps. */
export function needsCodeWord(answer) {
  if (!answer || answer.verdict === "LOOKS_SAFE") return false;
  return answer.scam_key === "FAMILY" || /family|relative|voice/i.test(String(answer.scam_type || ""));
}

/** Build a clean, copyable incident summary for 1930 / cybercrime.gov.in reporting. */
export function buildReportSummary(answer, inputText = "") {
  const lines = [
    "SecondEar Cyber Incident Summary",
    `Verdict: ${WORD[answer?.verdict] || answer?.verdict || "CAREFUL"} (${answer?.scam_type || "Possible scam"})`
  ];
  const quotes = (answer?.red_flags || []).map(f => f.quote).filter(Boolean);
  if (quotes.length) lines.push(`Flagged cues: ${quotes.map(q => `"${q}"`).join(", ")}`);
  const text = String(inputText || "").trim();
  const artifacts = [...new Set([
    ...(text.match(/https?:\/\/[^\s<>"')]+|(?:[a-z0-9-]+\.)+[a-z]{2,}\/[^\s<>"')]*/gi) || []),
    ...(text.match(/(?:\+?\d[\d\s-]{8,14}\d)/g) || []).map(s => s.replace(/\s+/g, ""))
  ])].slice(0, 5);
  if (artifacts.length) lines.push(`Links/Numbers: ${artifacts.join(", ")}`);
  if (text) lines.push(`Excerpt: ${text.slice(0, 240).replace(/\s+/g, " ")}`);
  lines.push("Report: Call 1930 | cybercrime.gov.in | sancharsaathi.gov.in/sfc/");
  return lines.join("\n");
}
