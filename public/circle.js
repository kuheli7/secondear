// Trusted circle: an ordered list of people to call when something feels wrong,
// plus a family code word against cloned voices. Pure functions: storage is
// passed in (localStorage in the browser), so Node tests can use a fake.

export const RECOMMENDED = 3;
export const MAX_PEOPLE = 8;
const KEY = "secondear.circle";
const OLD_KEY = "secondear.trusted";
const MIN_DIGITS = 8;

function read(storage, key) {
  try { return JSON.parse(storage?.getItem(key) || "null"); } catch { return null; }
}

/** Keep digits and one leading "+", max 15 characters. */
export function normalizePhone(value) {
  const raw = String(value ?? "").trim();
  const digits = raw.replace(/\D/g, "");
  return ((raw.startsWith("+") ? "+" : "") + digits).slice(0, 15);
}

/** Trim, normalise, drop empty or short numbers, remove duplicates, keep order, cap the list. */
export function cleanCircle({ people = [], codeWord = "" } = {}) {
  const seen = new Set();
  const out = [];
  for (const p of Array.isArray(people) ? people : []) {
    if (!p || typeof p !== "object") continue;
    const phone = normalizePhone(p.phone);
    const key = phone.replace(/\D/g, "").slice(-10);
    if (phone.replace(/\D/g, "").length < MIN_DIGITS || seen.has(key)) continue;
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
  let digits = normalizePhone(person?.phone).replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  if (digits.length === 10) digits = "91" + digits;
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
