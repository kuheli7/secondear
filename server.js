import express from "express";
import { fileURLToPath } from "node:url";
import path from "node:path";
import fs from "node:fs";
import { GoogleGenAI } from "@google/genai";
import { analyze } from "./lib/analyze.js";
import { createSpeechHandler } from "./lib/speech.js";
import { offlineAnswer } from "./lib/rules.js";
import { validateRequest, createRateLimiter, deviceIdFrom } from "./lib/validate.js";
import { createWhatsAppHandlers } from "./lib/whatsapp.js";

// Load .env for local runs (Cloud Run injects env vars directly).
const envFile = path.join(path.dirname(fileURLToPath(import.meta.url)), ".env");
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

const app = express();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
app.disable("x-powered-by");
app.set("trust proxy", 1);

// Security headers (no extra dependency).
app.use((req, res, next) => {
  res.set({
    "Content-Security-Policy": "default-src 'self'; img-src 'self' data: blob:; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; script-src 'self'; worker-src 'self'; connect-src 'self'; media-src 'self' blob:; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Permissions-Policy": "camera=(), geolocation=(), microphone=(self)",
    "X-Frame-Options": "DENY"
  });
  next();
});

const whatsapp = createWhatsAppHandlers();
app.get("/api/whatsapp", whatsapp.verify);
if (!whatsapp.enabled) app.post("/api/whatsapp", whatsapp.receive);

app.use(express.json({
  limit: "6mb",
  verify: (req, _res, buf) => {
    if (req.originalUrl.startsWith("/api/whatsapp")) req.rawBody = buf;
  }
}));
if (whatsapp.enabled) app.post("/api/whatsapp", whatsapp.receive);

let speechClient;
app.post("/api/speak", createSpeechHandler({
  getClient: () => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) return null;
    speechClient ||= new GoogleGenAI({ apiKey, apiVersion: "v1beta" });
    return speechClient;
  }
}));

app.use(express.static(path.join(__dirname, "public"), {
  extensions: ["html"],
  // HTML always revalidates so new deploys show up at once; assets cache briefly.
  setHeaders: (res, filePath) => res.set("Cache-Control", filePath.endsWith(".html") ? "no-cache" : "public, max-age=300")
}));

app.get("/api/health", (req, res) => res.json({ ok: true, gemini: Boolean(process.env.GEMINI_API_KEY), whatsapp: whatsapp.enabled, voice: Boolean(process.env.GEMINI_API_KEY) }));

const legacyIpLimiter = createRateLimiter({ windowMs: 60_000, max: 60 });
const deviceIpLimiter = createRateLimiter({ windowMs: 60_000, max: 300 });
const deviceLimiter = createRateLimiter({ windowMs: 60_000, max: 20 });

// Instant answer from the offline red-flag engine (< 5 ms), shown while Gemini thinks.
app.post("/api/quick", (req, res) => {
  const parsed = validateRequest(req.body);
  if (!parsed.ok) return res.status(400).json({ error: parsed.error });
  res.json({ ...offlineAnswer(parsed.value.text, parsed.value.lang), source: "offline", model: null });
});

app.post("/api/analyze", async (req, res) => {
  const deviceId = deviceIdFrom(req);
  const allowed = deviceId === null
    ? legacyIpLimiter(req.ip)
    : deviceIpLimiter(req.ip) && deviceLimiter("d:" + deviceId);
  if (!allowed) return res.status(429).json({ error: "Too many checks. Please wait a minute and try again." });
  const parsed = validateRequest(req.body);
  if (!parsed.ok) return res.status(400).json({ error: parsed.error });
  try {
    const result = await analyze(parsed.value);
    res.json(result);
  } catch (err) {
    console.error(JSON.stringify({ severity: "ERROR", event: "analyze_failed", msg: String(err?.message || err).slice(0, 200) }));
    res.status(500).json({ error: "Something went wrong. If you feel unsafe, hang up and call 1930." });
  }
});

// Malformed JSON or oversized body.
app.use((err, req, res, next) => {
  const status = err.type === "entity.too.large" ? 413 : 400;
  res.status(status).json({ error: status === 413 ? "That file is too big. Please use a smaller screenshot." : "Could not read that request." });
});

const port = Number(process.env.PORT) || 8080;
// Listen only when run directly (npm start), never when imported by tests.
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain && process.env.NODE_ENV !== "test") {
  app.listen(port, () => console.log(`SecondEar listening on :${port} (gemini=${Boolean(process.env.GEMINI_API_KEY)})`));
}
export default app;
