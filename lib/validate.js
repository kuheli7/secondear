// Input validation and a tiny in-memory rate limiter.

export const MAX_TEXT = 6000;
export const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"];

/**
 * @param {unknown} body
 * @returns {{ok: true, value: {text: string, image: {data: string, mime_type: string}|null, mode: "message"|"call"}} | {ok: false, error: string}}
 */
export function validateRequest(body) {
  if (!body || typeof body !== "object") return { ok: false, error: "Please send a message to check." };
  const text = typeof body.text === "string" ? body.text.trim() : "";
  const mode = body.mode === "call" ? "call" : "message";
  if (text.length > MAX_TEXT) return { ok: false, error: `Message is too long. Please keep it under ${MAX_TEXT} characters.` };

  let image = null;
  if (body.image != null) {
    const { data, mime_type } = body.image || {};
    if (typeof data !== "string" || !IMAGE_TYPES.includes(mime_type)) {
      return { ok: false, error: "Screenshot must be a PNG, JPG or WEBP image." };
    }
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(data)) return { ok: false, error: "Screenshot could not be read." };
    if (Math.floor(data.length * 3 / 4) > MAX_IMAGE_BYTES) return { ok: false, error: "Screenshot is too big. Please use one under 4 MB." };
    image = { data, mime_type };
  }

  if (!text && !image) return { ok: false, error: "Please paste the message, type what the caller said, or add a screenshot." };
  return { ok: true, value: { text, image, mode } };
}

/** Fixed-window limiter keyed by IP. Returns true if the request is allowed. */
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
