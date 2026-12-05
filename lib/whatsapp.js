import { createHmac, timingSafeEqual } from "node:crypto";
import { analyze } from "./analyze.js";
import { createRateLimiter, MAX_AUDIO_BYTES, MAX_IMAGE_BYTES, SUPPORTED_LANGS } from "./validate.js";

const GRAPH_URL = "https://graph.facebook.com/v21.0";
const HELP = "Forward me any message, screenshot or voice note you are not sure about. I will tell you if it is a scam and what to say. In an emergency, call 1930.";
const FALLBACK = "Could not check right now. If anyone asks for money or a code, hang up and call 1930.";
const GREETINGS = new Set(["hi", "hello", "start", "help", "namaste"]);
const SCRIPTS = [
  ["hi", /\p{Script=Devanagari}/u],
  ["bn", /\p{Script=Bengali}/u],
  ["ta", /\p{Script=Tamil}/u],
  ["kn", /\p{Script=Kannada}/u],
  ["te", /\p{Script=Telugu}/u]
];
const VERDICT_LINES = {
  STOP: "🛑 STOP. This is a scam.",
  CAREFUL: "⚠️ CAREFUL. Some warning signs.",
  LOOKS_SAFE: "✅ Looks OK."
};
const DUPLICATE_TTL = 10 * 60_000;
const MAX_DUPLICATES = 2000;
const WINDOW_MS = 60_000;
const MAX_PER_MINUTE = 8;
const JOB_TIMEOUT = 20_000;
const FALLBACK_BUDGET = 2000;
const MAX_REPLY_LENGTH = 899;

function shortLine(value, limit) {
  const line = (value ?? "").replace(/\s+/g, " ").trim();
  return line.length <= limit ? line.toWellFormed() : `${line.slice(0, limit - 1).toWellFormed()}…`;
}

export function formatReply(answer) {
  const lines = [VERDICT_LINES[answer.verdict], shortLine(answer.headline, 120)];
  const sayThis = shortLine(answer.say_this, 150);
  if (sayThis) lines.push(`Say this: ${sayThis}`);

  const closing = [];
  if (answer.verdict === "STOP") {
    const scamType = shortLine(answer.scam_type, 42) || "Possible scam";
    const warning = `Watch out for this scam: ${scamType}.`;
    closing.push("If you already paid or shared a code, call 1930 now.");
    closing.push(`Warn your family: https://wa.me/?text=${encodeURIComponent(warning)}`);
  }

  if ((answer.verdict === "STOP" || answer.verdict === "CAREFUL") && answer.next_move?.trim()) {
    const prefix = "Next they will ask: ";
    const available = MAX_REPLY_LENGTH - [...lines, prefix, ...closing].join("\n").length;
    lines.push(prefix + shortLine(answer.next_move, Math.min(160, available)));
  }
  return [...lines, ...closing].join("\n");
}

function validSignature(rawBody, header, secret) {
  const signature = /^sha256=([0-9a-fA-F]{64})$/.exec(header ?? "");
  if (!signature || !Buffer.isBuffer(rawBody)) return false;
  const supplied = Buffer.from(signature[1], "hex");
  const expected = createHmac("sha256", secret).update(rawBody).digest();
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

const asArray = value => Array.isArray(value) ? value : [];

function* incomingMessages(body) {
  for (const entry of asArray(body?.entry)) {
    for (const change of asArray(entry?.changes)) {
      yield* asArray(change?.value?.messages);
    }
  }
}

async function withTimeout(ms, run) {
  const controller = new AbortController();
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(controller.signal.reason);
    }, ms);
  });
  try {
    return await Promise.race([run(controller.signal), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

async function readMedia(response, limit) {
  if (Number(response.headers.get("content-length")) > limit) {
    await response.body?.cancel();
    throw new Error("WhatsApp media too large");
  }
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel();
        throw new Error("WhatsApp media too large");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks, size).toString("base64");
}

export function createWhatsAppHandlers({ env = process.env, fetchImpl = fetch, analyzeImpl = analyze, now = Date.now } = {}) {
  const { WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_VERIFY_TOKEN, WHATSAPP_APP_SECRET } = env;
  const enabled = Boolean(WHATSAPP_TOKEN && WHATSAPP_PHONE_NUMBER_ID && WHATSAPP_VERIFY_TOKEN && WHATSAPP_APP_SECRET);
  const authorization = { Authorization: `Bearer ${WHATSAPP_TOKEN}` };
  const seen = new Map();
  const allow = createRateLimiter({ windowMs: WINDOW_MS, max: MAX_PER_MINUTE });
  // Count the same messages in both limiters so only the first excess message gets a reply.
  const allowNotice = createRateLimiter({ windowMs: WINDOW_MS, max: MAX_PER_MINUTE + 1 });

  function verify(req, res) {
    if (!enabled) return res.sendStatus(404);
    const { "hub.mode": mode, "hub.verify_token": token, "hub.challenge": challenge } = req.query;
    if (mode !== "subscribe" || token !== WHATSAPP_VERIFY_TOKEN) return res.sendStatus(403);
    return res.type("text/plain").send(typeof challenge === "string" ? challenge : "");
  }

  async function sendReply(from, body, signal) {
    signal.throwIfAborted();
    const response = await fetchImpl(`${GRAPH_URL}/${WHATSAPP_PHONE_NUMBER_ID}/messages`, {
      method: "POST",
      headers: { ...authorization, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", to: from, type: "text", text: { body, preview_url: false } }),
      signal
    });
    await response.body?.cancel();
    if (!response.ok) throw new Error("WhatsApp reply failed");
  }

  async function downloadMedia(media, limit, signal) {
    const metadata = await fetchImpl(`${GRAPH_URL}/${encodeURIComponent(media.id)}`, { headers: authorization, signal });
    if (!metadata.ok) {
      await metadata.body?.cancel();
      throw new Error("WhatsApp media lookup failed");
    }
    const { url, mime_type, file_size } = await metadata.json();
    if (Number(file_size) > limit) throw new Error("WhatsApp media too large");

    const file = await fetchImpl(url, { headers: authorization, signal });
    if (!file.ok) {
      await file.body?.cancel();
      throw new Error("WhatsApp media download failed");
    }
    const mimeType = mime_type || media.mime_type || file.headers.get("content-type") || "";
    return { data: await readMedia(file, limit), mime_type: mimeType.split(";")[0].trim().toLowerCase() };
  }

  async function replyBody(message, type, signal) {
    if (type === "other") return HELP;
    let text = "";
    if (type === "text") {
      text = message.text?.body ?? "";
      const greeting = text.trim().toLowerCase();
      if (!greeting || GREETINGS.has(greeting)) return HELP;
    }
    if (type === "image") text = message.image?.caption ?? "";

    const image = type === "image" ? await downloadMedia(message.image, MAX_IMAGE_BYTES, signal) : null;
    const audio = type === "audio" ? await downloadMedia(message.audio, MAX_AUDIO_BYTES, signal) : null;
    const lang = SCRIPTS.find(([code, script]) => SUPPORTED_LANGS.includes(code) && script.test(text))?.[0] ?? "en";
    signal.throwIfAborted();
    return formatReply(await analyzeImpl({ text, image, audio, mode: "message", lang }));
  }

  async function processMessage(message, rateLimited, signal) {
    const type = ["text", "image", "audio"].includes(message.type) ? message.type : "other";
    try {
      await withTimeout(JOB_TIMEOUT - FALLBACK_BUDGET, async deadline => {
        const workSignal = AbortSignal.any([signal, deadline]);
        const reply = rateLimited ? "Please wait a minute." : await replyBody(message, type, workSignal);
        await sendReply(message.from, reply, workSignal);
      });
    } catch {
      console.warn(JSON.stringify({ severity: "WARNING", event: "whatsapp_message_failed", type }));
      try {
        await sendReply(message.from, FALLBACK, signal);
      } catch {
        console.warn(JSON.stringify({ severity: "WARNING", event: "whatsapp_fallback_failed", type }));
      }
    }
  }

  async function receive(req, res) {
    if (!enabled) return res.sendStatus(404);
    if (!validSignature(req.rawBody, req.get("X-Hub-Signature-256"), WHATSAPP_APP_SECRET)) return res.sendStatus(401);

    try {
      await withTimeout(JOB_TIMEOUT, async signal => {
        const timestamp = now();
        for (const [id, time] of seen) {
          if (timestamp - time < DUPLICATE_TTL) break;
          seen.delete(id);
        }

        const jobs = [];
        for (const message of incomingMessages(req.body)) {
          const { id, from } = message ?? {};
          if (typeof id !== "string" || !id || typeof from !== "string" || !from || seen.has(id)) continue;
          seen.set(id, timestamp);
          if (seen.size > MAX_DUPLICATES) seen.delete(seen.keys().next().value);

          const allowed = allow(from, timestamp);
          const canNotify = allowNotice(from, timestamp);
          if (allowed || canNotify) jobs.push(processMessage(message, !allowed, signal));
        }
        await Promise.all(jobs);
      });
    } catch {
      console.warn(JSON.stringify({ severity: "WARNING", event: "whatsapp_webhook_failed", type: "webhook" }));
    }
    return res.sendStatus(200);
  }

  return { enabled, verify, receive };
}
