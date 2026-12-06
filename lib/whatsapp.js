import { createHmac, timingSafeEqual } from "node:crypto";
import { analyze } from "./analyze.js";
import { createSharedRateLimiter, MAX_AUDIO_BYTES, MAX_IMAGE_BYTES } from "./validate.js";

const GRAPH_URL = "https://graph.facebook.com/v21.0";
const GREETINGS = new Set(["hi", "hello", "start", "help", "namaste"]);
const LANGUAGE_WORDS = new Map([
  ["english", "en"],
  ["hindi", "hi"], ["हिन्दी", "hi"], ["हिंदी", "hi"],
  ["bengali", "bn"], ["bangla", "bn"], ["বাংলা", "bn"],
  ["tamil", "ta"], ["தமிழ்", "ta"],
  ["kannada", "kn"], ["ಕನ್ನಡ", "kn"],
  ["telugu", "te"], ["తెలుగు", "te"]
]);
const SCRIPTS = [
  ["hi", /\p{Script=Devanagari}/u],
  ["bn", /\p{Script=Bengali}/u],
  ["ta", /\p{Script=Tamil}/u],
  ["kn", /\p{Script=Kannada}/u],
  ["te", /\p{Script=Telugu}/u]
];
const REPLY_TEXT = {
  en: {
    verdict: { STOP: "🛑 STOP. This is a scam.", CAREFUL: "⚠️ CAREFUL. Some warning signs.", LOOKS_SAFE: "✅ Looks OK." },
    say: "Say this:",
    next: "Next they will ask:",
    call1930: "If you already paid or shared a code, call 1930 now.",
    warnFamily: "Warn your family:",
    familyWarning: scamType => `Watch out for this scam: ${scamType}.`,
    possibleScam: "Possible scam",
    help: "Forward me any message, screenshot or voice note you are not sure about. I will tell you if it is a scam and what to say. In an emergency, call 1930.",
    fallback: "Could not check right now. If anyone asks for money or a code, hang up and call 1930.",
    wait: "Please wait a minute."
  },
  hi: {
    verdict: { STOP: "🛑 रुकें। यह धोखाधड़ी है।", CAREFUL: "⚠️ सावधान रहें। धोखाधड़ी के कुछ संकेत हैं।", LOOKS_SAFE: "✅ ठीक लगता है।" },
    say: "यह कहें:",
    next: "वे आगे क्या माँगेंगे:",
    call1930: "अगर आपने पैसे दे दिए हैं या कोई कोड बता दिया है, तो अभी 1930 पर कॉल करें।",
    warnFamily: "परिवार को बताएँ:",
    familyWarning: scamType => `इस धोखाधड़ी से सावधान रहें: ${scamType}।`,
    possibleScam: "धोखाधड़ी का शक",
    help: "जिस संदेश, स्क्रीनशॉट या वॉइस नोट पर शक हो, उसे मुझे भेजें। मैं बताऊँगा कि वह धोखाधड़ी है या नहीं और आपको क्या कहना चाहिए। ज़रूरत पड़ने पर 1930 पर कॉल करें।",
    fallback: "अभी जाँच नहीं हो पाई। अगर कोई पैसे या कोड माँगे, तो कॉल काट दें और 1930 पर कॉल करें।",
    wait: "कृपया एक मिनट रुकें।"
  },
  bn: {
    verdict: { STOP: "🛑 থামুন। এটা প্রতারণা।", CAREFUL: "⚠️ সতর্ক থাকুন। প্রতারণার কিছু লক্ষণ আছে।", LOOKS_SAFE: "✅ ঠিকই মনে হচ্ছে।" },
    say: "এটা বলুন:",
    next: "তারা এরপর কী চাইবে:",
    call1930: "টাকা দিয়ে থাকলে বা কোনো কোড জানিয়ে থাকলে এখনই 1930-এ কল করুন।",
    warnFamily: "পরিবারকে জানান:",
    familyWarning: scamType => `এই প্রতারণা থেকে সাবধান: ${scamType}।`,
    possibleScam: "প্রতারণার সন্দেহ",
    help: "কোনো মেসেজ, স্ক্রিনশট বা ভয়েস নোট নিয়ে সন্দেহ হলে আমাকে পাঠান। সেটা প্রতারণা কি না আর কী বলবেন, আমি জানাব। জরুরি হলে 1930-এ কল করুন।",
    fallback: "এখন যাচাই করা গেল না। কেউ টাকা বা কোড চাইলে কল কেটে 1930-এ কল করুন।",
    wait: "দয়া করে এক মিনিট অপেক্ষা করুন।"
  },
  ta: {
    verdict: { STOP: "🛑 நிறுத்துங்கள். இது மோசடி.", CAREFUL: "⚠️ கவனமாக இருங்கள். மோசடிக்கான சில அறிகுறிகள் உள்ளன.", LOOKS_SAFE: "✅ பாதுகாப்பாகத் தெரிகிறது." },
    say: "இதைச் சொல்லுங்கள்:",
    next: "அவர்கள் அடுத்து என்ன கேட்பார்கள்:",
    call1930: "பணம் கொடுத்திருந்தாலோ குறியீட்டைச் சொல்லியிருந்தாலோ உடனே 1930 எண்ணை அழையுங்கள்.",
    warnFamily: "குடும்பத்தினரிடம் சொல்லுங்கள்:",
    familyWarning: scamType => `மோசடி எச்சரிக்கை: ${scamType}.`,
    possibleScam: "மோசடியாக இருக்கலாம்",
    help: "சந்தேகமாக இருக்கும் செய்தி, ஸ்கிரீன்ஷாட் அல்லது குரல் செய்தியை எனக்கு அனுப்புங்கள். அது மோசடியா, நீங்கள் என்ன சொல்ல வேண்டும் என்று சொல்கிறேன். அவசரமாக இருந்தால் 1930 எண்ணை அழையுங்கள்.",
    fallback: "இப்போது சரிபார்க்க முடியவில்லை. யாராவது பணமோ குறியீடோ கேட்டால், அழைப்பைத் துண்டித்துவிட்டு 1930 எண்ணை அழையுங்கள்.",
    wait: "தயவுசெய்து ஒரு நிமிடம் காத்திருங்கள்."
  },
  kn: {
    verdict: { STOP: "🛑 ನಿಲ್ಲಿಸಿ. ಇದು ವಂಚನೆ.", CAREFUL: "⚠️ ಎಚ್ಚರಿಕೆಯಿಂದಿರಿ. ವಂಚನೆಯ ಕೆಲವು ಲಕ್ಷಣಗಳಿವೆ.", LOOKS_SAFE: "✅ ಸರಿ ಎನಿಸುತ್ತದೆ." },
    say: "ಹೀಗೆ ಹೇಳಿ:",
    next: "ಅವರು ಮುಂದೆ ಏನು ಕೇಳುತ್ತಾರೆ:",
    call1930: "ಈಗಾಗಲೇ ಹಣ ಕೊಟ್ಟಿದ್ದರೆ ಅಥವಾ ಕೋಡ್ ಹೇಳಿದ್ದರೆ, ಈಗಲೇ 1930ಕ್ಕೆ ಕರೆ ಮಾಡಿ.",
    warnFamily: "ಕುಟುಂಬದವರಿಗೆ ತಿಳಿಸಿ:",
    familyWarning: scamType => `ಈ ವಂಚನೆಯ ಬಗ್ಗೆ ಎಚ್ಚರದಿಂದಿರಿ: ${scamType}.`,
    possibleScam: "ವಂಚನೆ ಇರಬಹುದು",
    help: "ಅನುಮಾನವಿರುವ ಸಂದೇಶ, ಸ್ಕ್ರೀನ್‌ಶಾಟ್ ಅಥವಾ ಧ್ವನಿ ಸಂದೇಶವನ್ನು ನನಗೆ ಕಳುಹಿಸಿ. ಅದು ವಂಚನೆಯೇ ಮತ್ತು ನೀವು ಏನು ಹೇಳಬೇಕು ಎಂದು ತಿಳಿಸುತ್ತೇನೆ. ತುರ್ತು ಪರಿಸ್ಥಿತಿಯಲ್ಲಿ 1930ಕ್ಕೆ ಕರೆ ಮಾಡಿ.",
    fallback: "ಈಗ ಪರಿಶೀಲಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ಯಾರಾದರೂ ಹಣ ಅಥವಾ ಕೋಡ್ ಕೇಳಿದರೆ, ಕರೆ ಕತ್ತರಿಸಿ 1930ಕ್ಕೆ ಕರೆ ಮಾಡಿ.",
    wait: "ದಯವಿಟ್ಟು ಒಂದು ನಿಮಿಷ ಕಾಯಿರಿ."
  },
  te: {
    verdict: { STOP: "🛑 ఆపండి. ఇది మోసం.", CAREFUL: "⚠️ జాగ్రత్తగా ఉండండి. మోసానికి కొన్ని సంకేతాలు కనిపిస్తున్నాయి.", LOOKS_SAFE: "✅ బాగానే అనిపిస్తోంది." },
    say: "ఇలా చెప్పండి:",
    next: "వారు తర్వాత ఏమి అడుగుతారు:",
    call1930: "మీరు ఇప్పటికే డబ్బు ఇచ్చినా లేదా కోడ్ చెప్పినా, వెంటనే 1930కి కాల్ చేయండి.",
    warnFamily: "కుటుంబానికి చెప్పండి:",
    familyWarning: scamType => `ఈ మోసం పట్ల జాగ్రత్తగా ఉండండి: ${scamType}.`,
    possibleScam: "మోసం అయి ఉండవచ్చు",
    help: "సందేహంగా ఉన్న సందేశం, స్క్రీన్‌షాట్ లేదా వాయిస్ నోట్ నాకు పంపండి. అది మోసమో కాదో, మీరు ఏం చెప్పాలో తెలియజేస్తాను. అత్యవసరమైతే 1930కి కాల్ చేయండి.",
    fallback: "ప్రస్తుతం తనిఖీ చేయలేకపోయాను. ఎవరైనా డబ్బు లేదా కోడ్ అడిగితే, కాల్ కట్ చేసి 1930కి కాల్ చేయండి.",
    wait: "దయచేసి ఒక నిమిషం ఆగండి."
  }
};
const DUPLICATE_TTL = 10 * 60_000;
const MAX_DUPLICATES = 2000;
const MAX_REMEMBERED_SENDERS = 5000;
const WINDOW_MS = 60_000;
const MAX_PER_MINUTE = 8;
const JOB_TIMEOUT = 20_000;
const FALLBACK_BUDGET = 2000;
const MAX_REPLY_LENGTH = 899;

function shortLine(value, limit) {
  const line = (value ?? "").replace(/\s+/g, " ").trim();
  return line.length <= limit ? line.toWellFormed() : `${line.slice(0, limit - 1).toWellFormed()}…`;
}

export function formatReply(answer, lang = "en") {
  const copy = Object.hasOwn(REPLY_TEXT, lang) ? REPLY_TEXT[lang] : REPLY_TEXT.en;
  const lines = [copy.verdict[answer.verdict], shortLine(answer.headline, 120)];
  const sayThis = shortLine(answer.say_this, 150);
  if (sayThis) lines.push(`${copy.say} ${sayThis}`);

  const nextMove = answer.verdict === "STOP" || answer.verdict === "CAREFUL" ? shortLine(answer.next_move, 160) : "";
  const nextPrefix = `${copy.next} `;

  const closing = [];
  if (answer.verdict === "STOP") {
    const scamType = shortLine(answer.scam_type, 42) || copy.possibleScam;
    const linkPrefix = `${copy.warnFamily} https://wa.me/?text=`;
    // Reserve space for the next step before fitting the URL-encoded scam type.
    const beforeLink = nextMove ? [...lines, nextPrefix + shortLine(nextMove, 40)] : lines;
    const available = MAX_REPLY_LENGTH - [...beforeLink, copy.call1930, linkPrefix].join("\n").length;
    let limit = scamType.length;
    let warning = encodeURIComponent(copy.familyWarning(scamType));
    while (warning.length > available && limit > 1) {
      limit--;
      warning = encodeURIComponent(copy.familyWarning(shortLine(scamType, limit)));
    }
    closing.push(copy.call1930, linkPrefix + warning);
  }

  if (nextMove) {
    const available = MAX_REPLY_LENGTH - [...lines, nextPrefix, ...closing].join("\n").length;
    lines.push(nextPrefix + shortLine(nextMove, available));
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

export function createWhatsAppHandlers({ env = process.env, fetchImpl = fetch, analyzeImpl = analyze, now = Date.now, store = null } = {}) {
  const { WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_VERIFY_TOKEN, WHATSAPP_APP_SECRET } = env;
  const enabled = Boolean(WHATSAPP_TOKEN && WHATSAPP_PHONE_NUMBER_ID && WHATSAPP_VERIFY_TOKEN && WHATSAPP_APP_SECRET);
  const authorization = { Authorization: `Bearer ${WHATSAPP_TOKEN}` };
  const seen = new Map();
  // Store only the language code for each sender, never message text.
  const senderLanguages = new Map();
  const allow = createSharedRateLimiter({ windowMs: WINDOW_MS, max: MAX_PER_MINUTE, store, prefix: "wa" });
  // Count the same messages in both limiters so only the first excess message gets a reply.
  const allowNotice = createSharedRateLimiter({ windowMs: WINDOW_MS, max: MAX_PER_MINUTE + 1, store, prefix: "wan" });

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

  async function analyzeMessage(message, type, text, lang, signal) {
    const image = type === "image" ? await downloadMedia(message.image, MAX_IMAGE_BYTES, signal) : null;
    const audio = type === "audio" ? await downloadMedia(message.audio, MAX_AUDIO_BYTES, signal) : null;
    signal.throwIfAborted();
    return formatReply(await analyzeImpl({ text, image, audio, mode: "message", lang }), lang);
  }

  async function processMessage(message, rateLimited, signal) {
    const type = ["text", "image", "audio"].includes(message.type) ? message.type : "other";
    const { from } = message;
    let lang = senderLanguages.get(from);
    if (!lang && store?.shared) {
      const persisted = await store.get(`wa:lang:${from}`);
      if (persisted && Object.hasOwn(REPLY_TEXT, persisted)) {
        lang = persisted;
        senderLanguages.set(from, lang);
      }
    }
    lang ||= "en";
    try {
      await withTimeout(JOB_TIMEOUT - FALLBACK_BUDGET, async deadline => {
        const workSignal = AbortSignal.any([signal, deadline]);
        if (rateLimited) return sendReply(from, REPLY_TEXT[lang].wait, workSignal);

        let text = "";
        if (type === "text") text = message.text?.body ?? "";
        if (type === "image") text = message.image?.caption ?? "";
        const word = type === "text" ? text.trim().toLowerCase() : "";
        const switchLang = LANGUAGE_WORDS.get(word);
        const detectedLang = switchLang ?? SCRIPTS.find(([, script]) => script.test(text))?.[0];
        if (detectedLang) {
          lang = detectedLang;
          senderLanguages.delete(from);
          senderLanguages.set(from, lang);
          if (senderLanguages.size > MAX_REMEMBERED_SENDERS) senderLanguages.delete(senderLanguages.keys().next().value);
          if (store?.shared) await store.set(`wa:lang:${from}`, lang, { ttlMs: 30 * 24 * 60 * 60_000 });
        }

        const wantsHelp = type === "other" || (type === "text" && (!word || switchLang || GREETINGS.has(word)));
        const reply = wantsHelp ? REPLY_TEXT[lang].help : await analyzeMessage(message, type, text, lang, workSignal);
        await sendReply(from, reply, workSignal);
      });
    } catch {
      console.warn(JSON.stringify({ severity: "WARNING", event: "whatsapp_message_failed", type }));
      try {
        await sendReply(from, REPLY_TEXT[lang].fallback, signal);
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
          if (store?.shared && !(await store.markOnce(`wa:msg:${id}`, DUPLICATE_TTL, timestamp))) continue;
          seen.set(id, timestamp);
          if (seen.size > MAX_DUPLICATES) seen.delete(seen.keys().next().value);

          const allowed = store?.shared ? await allow(from, timestamp) : allow(from, timestamp);
          const canNotify = store?.shared ? await allowNotice(from, timestamp) : allowNotice(from, timestamp);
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
