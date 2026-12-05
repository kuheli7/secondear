import { createHash } from "node:crypto";
import { createRateLimiter, deviceIdFrom, SUPPORTED_LANGS } from "./validate.js";

const STYLES = {
  calm: "warm, calm and reassuring, like a caring grandchild talking to an elderly parent; speaking slowly and clearly",
  urgent: "calm but firm and serious, speaking slowly and clearly, never panicked"
};
const CACHE_LIMIT = 40;
const MAX_CACHE_BYTES = 600 * 1024;

export function createSpeechHandler({ getClient, env = process.env, now = Date.now }) {
  const legacyIpLimiter = createRateLimiter({ windowMs: 60_000, max: 20 });
  const deviceIpLimiter = createRateLimiter({ windowMs: 60_000, max: 120 });
  const deviceLimiter = createRateLimiter({ windowMs: 60_000, max: 12 });
  const cache = new Map();

  return async (req, res) => {
    const deviceId = deviceIdFrom(req);
    const time = now();
    const allowed = deviceId === null
      ? legacyIpLimiter(req.ip, time)
      : deviceIpLimiter(req.ip, time) && deviceLimiter(deviceId, time);
    if (!allowed) return res.status(429).json({ error: "Too many voice requests. Please wait a minute and try again." });

    const body = req.body;
    const raw = typeof body?.text === "string" ? body.text.trim() : "";
    const clean = raw.length <= 700 ? raw.replace(/[<>]/g, "").trim() : "";
    if (!clean) return res.status(400).json({ error: "Please send up to 700 characters to read aloud." });

    const lang = SUPPORTED_LANGS.includes(body.lang) ? body.lang : "en";
    const tone = body.tone === "urgent" ? "urgent" : "calm";
    const text = clean.match(/[^.!?।]*[.!?।]+["'”’)]*|[^.!?।]+/gu)
      .map(sentence => sentence.trim()).filter(Boolean).join(" <short pause> ");
    const model = env.GEMINI_TTS_MODEL || "gemini-3.8-flash-lite-tts";
    const voice = env.GEMINI_TTS_VOICE || "Sulafat";
    const key = createHash("sha256").update(`${voice}|${model}|${lang}|${tone}|${text}`).digest("hex");
    let audio;
    let cached = false;
    let timer;

    try {
      const client = getClient();
      if (!client) throw new Error("Voice unavailable");
      audio = cache.get(key);
      cached = Boolean(audio);
      if (!cached) {
        const controller = new AbortController();
        const interaction = await Promise.race([
          client.interactions.create({
            model,
            input: [{ type: "user_input", content: [{ type: "text", text, annotations: [{ type: "speech_metadata", style: STYLES[tone] }] }] }],
            response_format: { type: "audio" },
            generation_config: { speech_config: [{ voice }] },
            store: false
          }, { signal: controller.signal }),
          new Promise((_, reject) => {
            timer = setTimeout(() => {
              controller.abort();
              reject(new Error("Voice timed out"));
            }, 15_000);
          })
        ]);
        const b64 = interaction?.output_audio?.data;
        if (typeof b64 !== "string") throw new Error("Missing voice audio");
        audio = Buffer.from(b64, "base64");
        if (audio.toString("latin1", 0, 4) !== "RIFF") throw new Error("Invalid voice audio");
      }
      if (audio.length < MAX_CACHE_BYTES) {
        cache.delete(key);
        cache.set(key, audio);
        if (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value);
      }
    } catch {
      console.warn(JSON.stringify({ severity: "WARNING", event: "voice_unavailable", lang, tone, cached }));
      return res.status(503).json({ error: "voice_unavailable" });
    } finally {
      clearTimeout(timer);
    }

    console.log(JSON.stringify({ severity: "INFO", event: "voice_served", lang, tone, cached }));
    return res.type("audio/wav").set("Cache-Control", "private, max-age=3600").send(audio);
  };
}
