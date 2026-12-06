// Input validation, subnet normalization, HMAC session tokens, and shared-capable rate limiters.
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const MAX_TEXT = 6000;
export const MAX_HISTORY = 3;
export const MAX_HISTORY_ITEM = 400;
export const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
export const MAX_AUDIO_BYTES = 4 * 1024 * 1024;
const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"];
const AUDIO_TYPES = ["audio/wav", "audio/mp3", "audio/mpeg", "audio/ogg", "audio/webm", "audio/mp4", "audio/m4a", "audio/aac"];
export const SUPPORTED_LANGS = ["en", "hi", "bn", "ta", "kn", "te"];

function validateMedia(raw, allowedTypes, maxBytes, badTypeMsg, badDataMsg, tooBigMsg) {
  if (raw == null) return { ok: true, value: null };
  const { data, mime_type } = raw || {};
  const cleanMime = typeof mime_type === "string" ? mime_type.toLowerCase().split(";")[0].trim() : "";
  if (typeof data !== "string" || !allowedTypes.includes(cleanMime)) return { ok: false, error: badTypeMsg };
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(data)) return { ok: false, error: badDataMsg };
  if (Math.floor(data.length * 3 / 4) > maxBytes) return { ok: false, error: tooBigMsg };
  return { ok: true, value: { data, mime_type: cleanMime } };
}

/**
 * @param {unknown} body
 * @returns {{ok: true, value: {text: string, image: {data: string, mime_type: string}|null, audio: {data: string, mime_type: string}|null, mode: "message"|"call", lang: "en"|"hi"|"bn"|"ta"|"kn"|"te"}} | {ok: false, error: string}}
 */
export function validateRequest(body) {
  if (!body || typeof body !== "object") return { ok: false, error: "Please send a message to check." };
  const text = typeof body.text === "string" ? body.text.trim() : "";
  const mode = body.mode === "call" ? "call" : "message";
  const lang = SUPPORTED_LANGS.includes(body.lang) ? body.lang : "en";
  if (text.length > MAX_TEXT) return { ok: false, error: `Message is too long. Please keep it under ${MAX_TEXT} characters.` };

  const img = validateMedia(
    body.image,
    IMAGE_TYPES,
    MAX_IMAGE_BYTES,
    "Screenshot must be a PNG, JPG or WEBP image.",
    "Screenshot could not be read.",
    "Screenshot is too big. Please use one under 4 MB."
  );
  if (!img.ok) return img;

  const aud = validateMedia(
    body.audio,
    AUDIO_TYPES,
    MAX_AUDIO_BYTES,
    "Audio must be MP3, WAV, OGG, M4A, AAC or WEBM.",
    "Audio recording could not be read.",
    "Audio clip is too big. Please use one under 4 MB."
  );
  if (!aud.ok) return aud;

  if (img.value && aud.value && Math.floor((img.value.data.length + aud.value.data.length) * 3 / 4) > MAX_IMAGE_BYTES) {
    return { ok: false, error: "Please keep attached photo and audio under 4 MB combined." };
  }

  const history = Array.isArray(body.history)
    ? body.history.filter(h => typeof h === "string").map(h => h.trim().slice(0, MAX_HISTORY_ITEM)).filter(Boolean).slice(-MAX_HISTORY)
    : [];

  if (!text && !img.value && !aud.value) {
    return { ok: false, error: "Please paste the message, type what the caller said, add a screenshot, or add an audio clip." };
  }
  return { ok: true, value: { text, image: img.value, audio: aud.value, mode, lang, history } };
}

export function deviceIdFrom(req) {
  const id = req.headers?.["x-device-id"];
  return typeof id === "string" && /^[A-Za-z0-9-]{16,64}$/.test(id) ? id : null;
}

/** Normalize client IP to /24 (IPv4) or /48 (IPv6) for subnet-level abuse rate limits. */
export function subnetKey(ip) {
  let clean = String(ip || "").trim().replace(/^::ffff:/i, "");
  if (!clean) return "unknown";
  const v4 = clean.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.\d{1,3}$/);
  if (v4) return `${v4[1]}.${v4[2]}.${v4[3]}.0/24`;
  if (clean.includes(":")) {
    const parts = clean.split(":").filter((_, i) => i < 3).map(p => p || "0");
    return `${parts.join(":")}::/48`;
  }
  return clean;
}

/** Server-issued HMAC session tokens bound to caller subnet to resist UUID rotation. */
export function createSessionSigner({ secret = process.env.SESSION_SECRET || randomBytes(32), ttlMs = 2 * 60 * 60_000 } = {}) {
  const key = Buffer.isBuffer(secret) ? secret : Buffer.from(String(secret), "utf8");
  const sign = payload => createHmac("sha256", key).update(payload).digest("base64url").slice(0, 22);

  return {
    issue(ip, now = Date.now()) {
      const sid = randomBytes(12).toString("base64url");
      const exp = now + ttlMs;
      const body = `${sid}.${exp}`;
      return `${body}.${sign(`${body}.${subnetKey(ip)}`)}`;
    },
    verify(token, ip, now = Date.now()) {
      if (typeof token !== "string") return null;
      const parts = token.split(".");
      if (parts.length !== 3) return null;
      const [sid, expStr, suppliedSig] = parts;
      const exp = Number(expStr);
      if (!sid || !Number.isFinite(exp) || exp <= now || !suppliedSig) return null;
      const expected = sign(`${sid}.${expStr}.${subnetKey(ip)}`);
      if (suppliedSig.length !== expected.length) return null;
      const ok = timingSafeEqual(Buffer.from(suppliedSig, "utf8"), Buffer.from(expected, "utf8"));
      return ok ? sid : null;
    }
  };
}

/** Fixed-window limiter. Returns true if the request is allowed. */
export function createRateLimiter({ windowMs, max }) {
  const hits = new Map();
  return function allow(key, now = Date.now()) {
    const entry = hits.get(key);
    if (!entry || now - entry.start >= windowMs) {
      hits.set(key, { start: now, count: 1 });
      if (hits.size > 5000) for (const [k, v] of hits) if (now - v.start >= windowMs) hits.delete(k);
      return true;
    }
    entry.count += 1;
    return entry.count <= max;
  };
}

/**
 * Shared-capable fixed-window limiter: uses the external store when configured
 * (so multiple Cloud Run containers share rate limits) and falls back locally.
 */
export function createSharedRateLimiter({ windowMs, max, store = null, prefix = "rl" }) {
  const local = createRateLimiter({ windowMs, max });
  return function allow(key, now = Date.now()) {
    if (!store?.shared) return local(key, now);
    return Promise.resolve(store.incrementWindow(`${prefix}:${key}`, windowMs, now))
      .then(count => (typeof count === "number" ? count <= max : local(key, now)));
  };
}
