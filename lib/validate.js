// Input validation and a tiny in-memory rate limiter.

export const MAX_TEXT = 6000;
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

  if (!text && !img.value && !aud.value) {
    return { ok: false, error: "Please paste the message, type what the caller said, add a screenshot, or add an audio clip." };
  }
  return { ok: true, value: { text, image: img.value, audio: aud.value, mode, lang } };
}

export function deviceIdFrom(req) {
  const id = req.headers?.["x-device-id"];
  return typeof id === "string" && /^[A-Za-z0-9-]{16,64}$/.test(id) ? id : null;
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
