import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { createWhatsAppHandlers, formatReply } from "../lib/whatsapp.js";

const ENV = {
  WHATSAPP_TOKEN: "test-access-token",
  WHATSAPP_PHONE_NUMBER_ID: "test-number-id",
  WHATSAPP_VERIFY_TOKEN: "test-verify-token",
  WHATSAPP_APP_SECRET: "test-app-secret"
};
const SENDER = "919876543210";
const MESSAGE_TEXT = "Send me your OTP right now.";
const GRAPH = "https://graph.facebook.com/v21.0";
const SEND_URL = `${GRAPH}/${ENV.WHATSAPP_PHONE_NUMBER_ID}/messages`;
const FALLBACK = "Could not check right now. If anyone asks for money or a code, hang up and call 1930.";
const HELP = "Forward me any message, screenshot or voice note you are not sure about. I will tell you if it is a scam and what to say. In an emergency, call 1930.";
const STOP = {
  verdict: "STOP",
  headline: "Someone is trying to get your OTP.",
  scam_type: "Bank OTP scam",
  say_this: "I will call my bank myself.",
  next_move: "They will ask you to read out a code."
};
const localFetch = fetch;
const envFile = fileURLToPath(new URL("../.env", import.meta.url));

const textMessage = (id, body = MESSAGE_TEXT, from = SENDER) => ({ id, from, type: "text", text: { body } });
const webhook = (...messages) => ({ entry: [{ changes: [{ value: { messages } }] }] });
const sign = rawBody => `sha256=${createHmac("sha256", ENV.WHATSAPP_APP_SECRET).update(rawBody).digest("hex")}`;
const ok = () => new Response(null, { status: 200 });

function response() {
  return {
    sendStatus(status) { this.status = status; return this; },
    type(contentType) { this.contentType = contentType; return this; },
    send(body) { this.status = 200; this.body = body; return this; }
  };
}

function harness(t, { fetchImpl = ok, analyzeImpl = async () => STOP, now } = {}) {
  const analyze = t.mock.fn(analyzeImpl);
  const fetch = t.mock.fn(fetchImpl);
  const handlers = createWhatsAppHandlers({ env: ENV, fetchImpl: fetch, analyzeImpl: analyze, now });
  const post = (body, signature, res = response()) => {
    const rawBody = Buffer.from(JSON.stringify(body, null, 2));
    return handlers.receive({ body, rawBody, get: () => signature === undefined ? sign(rawBody) : signature }, res);
  };
  const replies = () => fetch.mock.calls
    .filter(({ arguments: [url] }) => url === SEND_URL)
    .map(({ arguments: [, options] }) => JSON.parse(options.body));
  return { handlers, post, analyze, fetch, replies };
}

async function startApp(t, enabled, fetchImpl) {
  const settings = { ...ENV, GEMINI_API_KEY: undefined };
  const previous = Object.fromEntries(Object.keys(settings).map(key => [key, process.env[key]]));
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  const exists = fs.existsSync;
  const envMock = t.mock.method(fs, "existsSync", path => path === envFile ? false : exists(path));
  const fetchMock = t.mock.method(globalThis, "fetch", fetchImpl);
  let app;
  try {
    for (const [key, value] of Object.entries(settings)) {
      if (enabled && value !== undefined) process.env[key] = value;
      else delete process.env[key];
    }
    ({ default: app } = await import(`../server.js?whatsapp=${enabled}`));
  } finally {
    envMock.mock.restore();
    fetchMock.mock.restore();
  }
  const server = app.listen(0, "127.0.0.1");
  t.after(() => new Promise(resolve => server.close(resolve)));
  await new Promise((resolve, reject) => server.once("listening", resolve).once("error", reject));
  return `http://127.0.0.1:${server.address().port}`;
}

test("WhatsApp GET verifies the subscription and rejects the wrong token or mode", t => {
  const { handlers } = harness(t);
  const query = { "hub.mode": "subscribe", "hub.verify_token": ENV.WHATSAPP_VERIFY_TOKEN, "hub.challenge": "01234" };
  assert.equal(handlers.enabled, true);
  const verified = handlers.verify({ query }, response());
  assert.equal(verified.status, 200);
  assert.equal(verified.contentType, "text/plain");
  assert.equal(verified.body, "01234");
  for (const overrides of [{ "hub.verify_token": "wrong" }, { "hub.mode": "wrong" }]) {
    assert.equal(handlers.verify({ query: { ...query, ...overrides } }, response()).status, 403);
  }
  for (const key of Object.keys(ENV)) {
    assert.equal(createWhatsAppHandlers({ env: { ...ENV, [key]: "" } }).enabled, false);
  }
});

test("WhatsApp POST rejects incorrect, short and missing signatures", async t => {
  const { post, analyze, fetch } = harness(t);
  for (const signature of [`sha256=${"0".repeat(64)}`, "sha256=00", null]) {
    assert.equal((await post(webhook(textMessage("bad-signature")), signature)).status, 401);
  }
  assert.equal(analyze.mock.callCount(), 0);
  assert.equal(fetch.mock.callCount(), 0);
});

test("a signed text is checked and the reply is sent before the webhook acknowledges it", async t => {
  const delivery = Promise.withResolvers();
  const sending = Promise.withResolvers();
  const { post, analyze, fetch, replies } = harness(t, {
    fetchImpl: () => { sending.resolve(); return delivery.promise; }
  });
  const res = response();
  const job = post(webhook(textMessage("text-1")), undefined, res);
  await sending.promise;
  assert.equal(res.status, undefined);
  delivery.resolve(ok());
  assert.equal((await job).status, 200);
  assert.deepEqual(analyze.mock.calls[0].arguments, [{ text: MESSAGE_TEXT, image: null, audio: null, mode: "message", lang: "en" }]);
  const [url, options] = fetch.mock.calls[0].arguments;
  assert.equal(url, SEND_URL);
  assert.equal(options.method, "POST");
  assert.equal(options.headers.Authorization, `Bearer ${ENV.WHATSAPP_TOKEN}`);
  assert.deepEqual(replies()[0], {
    messaging_product: "whatsapp", to: SENDER, type: "text", text: { body: formatReply(STOP), preview_url: false }
  });
  assert.match(replies()[0].text.body, /STOP/);
});

test("a message ID is processed only once within ten minutes", async t => {
  let time = 10_000;
  const { post, analyze, replies } = harness(t, { now: () => time });
  const body = webhook(textMessage("duplicate"));
  await post(body);
  time += 599_999;
  await post(body);
  assert.equal(analyze.mock.callCount(), 1);
  assert.equal(replies().length, 1);
  time += 1;
  await post(body);
  assert.equal(analyze.mock.callCount(), 2);
});

test("a voice note is downloaded in two authenticated requests and checked as audio/ogg", async t => {
  const mediaUrl = "https://media.example.test/voice";
  const { post, analyze, fetch } = harness(t, {
    fetchImpl: async url => {
      if (url === `${GRAPH}/voice-1`) return Response.json({ url: mediaUrl, mime_type: "audio/ogg; codecs=opus" });
      if (url === mediaUrl) return new Response("voice data");
      return ok();
    }
  });
  const msg = { id: "message-voice", from: SENDER, type: "audio", audio: { id: "voice-1", mime_type: "audio/ogg; codecs=opus" } };
  assert.equal((await post(webhook(msg))).status, 200);
  assert.deepEqual(fetch.mock.calls.map(({ arguments: [url] }) => url), [`${GRAPH}/voice-1`, mediaUrl, SEND_URL]);
  for (const { arguments: [, options] } of fetch.mock.calls.slice(0, 2)) {
    assert.equal(options.method ?? "GET", "GET");
    assert.equal(options.headers.Authorization, `Bearer ${ENV.WHATSAPP_TOKEN}`);
  }
  assert.deepEqual(analyze.mock.calls[0].arguments, [{
    text: "", image: null, audio: { data: Buffer.from("voice data").toString("base64"), mime_type: "audio/ogg" }, mode: "message", lang: "en"
  }]);
});

test("image captions and scripts select the supported analysis languages", async t => {
  const caption = "यह क्या है?";
  const mediaUrl = "https://media.example.test/image";
  const { post, analyze } = harness(t, {
    fetchImpl: async url => {
      if (url === `${GRAPH}/image-1`) return Response.json({ url: mediaUrl, mime_type: "image/jpeg" });
      if (url === mediaUrl) return new Response("image data");
      return ok();
    }
  });
  await post(webhook({ id: "message-image", from: SENDER, type: "image", image: { id: "image-1", caption } },
    textMessage("bn", "টাকা"), textMessage("ta", "பணம்"), textMessage("kn", "ಹಣ"), textMessage("te", "డబ్బు")));
  const inputs = analyze.mock.calls.map(({ arguments: [input] }) => input);
  assert.deepEqual(inputs.map(input => input.lang), ["bn", "ta", "kn", "te", "hi"]);
  assert.deepEqual(inputs.find(input => input.lang === "hi"), {
    text: caption, image: { data: Buffer.from("image data").toString("base64"), mime_type: "image/jpeg" }, audio: null, mode: "message", lang: "hi"
  });
});

test("Devanagari text selects Hindi for the reply and later messages from the same sender", async t => {
  const voiceUrl = "https://media.example.test/hindi-voice";
  const imageUrl = "https://media.example.test/hindi-image";
  const { post, analyze, replies } = harness(t, {
    fetchImpl: async url => {
      if (url === `${GRAPH}/hindi-voice`) return Response.json({ url: voiceUrl, mime_type: "audio/ogg" });
      if (url === `${GRAPH}/hindi-image`) return Response.json({ url: imageUrl, mime_type: "image/jpeg" });
      if (url === voiceUrl || url === imageUrl) return new Response("media data");
      return ok();
    }
  });
  await post(webhook(textMessage("hindi-text", "क्या यह धोखाधड़ी है?")));
  assert.equal(analyze.mock.calls[0].arguments[0].lang, "hi");
  assert.match(replies()[0].text.body, /\nयह कहें: /);
  assert.doesNotMatch(replies()[0].text.body, /\nSay this: /);

  await post(webhook(textMessage("english-text")));
  await post(webhook({ id: "hindi-voice-message", from: SENDER, type: "audio", audio: { id: "hindi-voice" } }));
  await post(webhook({ id: "hindi-image-message", from: SENDER, type: "image", image: { id: "hindi-image" } }));
  await post(webhook(textMessage("other-sender", MESSAGE_TEXT, "919999999999")));
  await post(webhook(textMessage("hindi-greeting", "hello")));
  assert.deepEqual(analyze.mock.calls.map(({ arguments: [input] }) => input.lang), ["hi", "hi", "hi", "hi", "en"]);
  assert.match(replies().at(-1).text.body, /वॉइस नोट/);
});

test("the Kannada switch word sends Kannada help and sets the language of the next voice note", async t => {
  const mediaUrl = "https://media.example.test/kannada-voice";
  const { post, analyze, replies } = harness(t, {
    fetchImpl: async url => {
      if (url === `${GRAPH}/kannada-voice`) return Response.json({ url: mediaUrl, mime_type: "audio/ogg" });
      if (url === mediaUrl) return new Response("voice data");
      return ok();
    }
  });
  await post(webhook(textMessage("switch-kannada", "  KaNnAdA  ")));
  assert.equal(analyze.mock.callCount(), 0);
  assert.match(replies()[0].text.body, /ಧ್ವನಿ ಸಂದೇಶವನ್ನು.*1930ಕ್ಕೆ ಕರೆ ಮಾಡಿ/);

  await post(webhook({ id: "kannada-voice-message", from: SENDER, type: "audio", audio: { id: "kannada-voice" } }));
  assert.equal(analyze.mock.calls[0].arguments[0].lang, "kn");
  assert.match(replies()[1].text.body, /\nಹೀಗೆ ಹೇಳಿ: /);

  await post(webhook(textMessage("switch-english", "english")));
  assert.equal(replies()[2].text.body, HELP);
  await post(webhook(textMessage("english-after-switch")));
  assert.equal(analyze.mock.calls[1].arguments[0].lang, "en");
});

test("language names switch only when they are the whole text message", async t => {
  const { post, analyze, replies } = harness(t);
  const groups = [
    [/वॉइस नोट/, "hindi", "हिन्दी", "हिंदी"],
    [/ভয়েস নোট/, "bengali", "bangla", "বাংলা"],
    [/குரல் செய்தியை/, "tamil", "தமிழ்"],
    [/ಧ್ವನಿ ಸಂದೇಶವನ್ನು/, "ಕನ್ನಡ"],
    [/వాయిస్ నోట్/, "telugu", "తెలుగు"]
  ];
  for (const [help, ...words] of groups) {
    for (const word of words) {
      await post(webhook(textMessage(word, word, `sender-${word}`)));
      assert.match(replies().at(-1).text.body, help);
    }
  }
  assert.equal(analyze.mock.callCount(), 0);
  await post(webhook(textMessage("language-in-sentence", "The caller asked me to speak Kannada.")));
  assert.equal(analyze.mock.calls[0].arguments[0].lang, "en");
});

test("remembering more than 5000 senders drops the oldest language choice", async t => {
  const { post, replies } = harness(t);
  const oldest = textMessage("oldest", "hindi", "oldest-sender");
  const nextOldest = textMessage("next-oldest", "bengali", "next-oldest-sender");
  const others = Array.from({ length: 4999 }, (_, i) => textMessage(`switch-${i}`, "tamil", `sender-${i}`));
  await post(webhook(oldest, nextOldest, ...others));

  await post(webhook(textMessage("oldest-help", "help", oldest.from), textMessage("next-oldest-help", "help", nextOldest.from)));
  const [first, second] = replies().slice(-2);
  assert.equal(first.text.body, HELP);
  assert.match(second.text.body, /ভয়েস নোট/);
});

test("a media download over 4 MB is refused even without a size header", async t => {
  t.mock.method(console, "warn", () => {});
  const mediaUrl = "https://media.example.test/oversized";
  const { post, analyze, replies } = harness(t, {
    fetchImpl: async url => {
      if (url === `${GRAPH}/oversized-media`) return Response.json({ url: mediaUrl, mime_type: "image/jpeg" });
      if (url === mediaUrl) return new Response(new Uint8Array(4 * 1024 * 1024 + 1));
      return ok();
    }
  });
  const msg = { id: "oversized", from: SENDER, type: "image", image: { id: "oversized-media" } };
  assert.equal((await post(webhook(msg))).status, 200);
  assert.equal(analyze.mock.callCount(), 0);
  assert.equal(replies()[0].text.body, FALLBACK);
});

test("greetings and unsupported message types receive help without analysis", async t => {
  const { post, analyze, replies } = harness(t);
  const messages = [textMessage("greeting", "hi"), { id: "sticker", from: SENDER, type: "sticker" }];
  assert.equal((await post(webhook(...messages))).status, 200);
  assert.equal(analyze.mock.callCount(), 0);
  assert.deepEqual(replies().map(reply => reply.text.body), [HELP, HELP]);
});

test("WhatsApp status updates are acknowledged without sending a reply", async t => {
  const { post, analyze, fetch } = harness(t);
  assert.equal((await post({ entry: [{ changes: [{ value: { statuses: [{ status: "delivered" }] } }] }] })).status, 200);
  assert.equal(analyze.mock.callCount(), 0);
  assert.equal(fetch.mock.callCount(), 0);
});

test("the ninth message per sender gets one wait reply until the minute resets", async t => {
  let time = 10_000;
  const { post, analyze, replies } = harness(t, { now: () => time });
  for (let i = 1; i <= 10; i++) await post(webhook(textMessage(String(i), `Check ${i}`)));
  assert.equal(analyze.mock.callCount(), 8);
  assert.equal(replies().length, 9);
  assert.equal(replies()[8].text.body, "Please wait a minute.");
  await post(webhook(textMessage("other-sender", "Check this", "919999999999")));
  assert.equal(analyze.mock.callCount(), 9);
  time += 60_000;
  await post(webhook(textMessage("reset")));
  assert.equal(analyze.mock.callCount(), 10);
});

test("analysis failure and the rate limit notice use the sender's language", async t => {
  t.mock.method(console, "warn", () => {});
  const { post, replies } = harness(t, { analyzeImpl: async () => { throw new Error("analysis failed"); } });
  await post(webhook(textMessage("switch-hindi", "hindi"), textMessage("failed")));
  assert.match(replies().at(-1).text.body, /^अभी जाँच नहीं हो पाई।.*1930/);
  for (let i = 3; i <= 9; i++) await post(webhook(textMessage(`greeting-${i}`, "hi")));
  assert.equal(replies().at(-1).text.body, "कृपया एक मिनट रुकें।");
});

test("a slow analysis sends the fallback and cannot send a late verdict", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  t.mock.method(console, "warn", () => {});
  const result = Promise.withResolvers();
  const { post, replies } = harness(t, { analyzeImpl: () => result.promise });
  const job = post(webhook(textMessage("slow")));
  t.mock.timers.tick(18_000);
  assert.equal((await job).status, 200);
  assert.deepEqual(replies().map(reply => reply.text.body), [FALLBACK]);
  result.resolve(STOP);
  await new Promise(setImmediate);
  assert.deepEqual(replies().map(reply => reply.text.body), [FALLBACK]);
});

test("a stalled fallback cannot hold the webhook past twenty seconds", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  t.mock.method(console, "warn", () => {});
  const { post, replies } = harness(t, { analyzeImpl: () => new Promise(() => {}), fetchImpl: () => new Promise(() => {}) });
  const job = post(webhook(textMessage("stalled")));
  t.mock.timers.tick(18_000);
  await new Promise(setImmediate);
  assert.deepEqual(replies().map(reply => reply.text.body), [FALLBACK]);
  t.mock.timers.tick(2_000);
  assert.equal((await job).status, 200);
});

test("failure logs include no phone number or message text", async t => {
  const logs = ["log", "warn", "error"].map(method => t.mock.method(console, method, () => {}));
  const { post, replies } = harness(t, { analyzeImpl: async () => { throw new Error(`${SENDER} ${MESSAGE_TEXT}`); } });
  assert.equal((await post(webhook(textMessage("private")))).status, 200);
  assert.equal(replies()[0].text.body, FALLBACK);
  const output = logs.flatMap(log => log.mock.calls.flatMap(call => call.arguments));
  assert.deepEqual(output.map(line => JSON.parse(line)), [{ severity: "WARNING", event: "whatsapp_message_failed", type: "text" }]);
  assert.ok(!output.join("\n").includes(SENDER));
  assert.ok(!output.join("\n").includes(MESSAGE_TEXT));
});

test("formatReply keeps STOP instructions and a shareable family alert under 900 characters", () => {
  const long = "বাংলা ".repeat(500);
  const reply = formatReply({ ...STOP, headline: long, next_move: long, say_this: long });
  assert.ok(reply.length < 900);
  assert.ok(reply.startsWith("🛑 STOP. This is a scam.\n"));
  assert.match(reply, /\nSay this: /);
  assert.match(reply, /\nNext they will ask: /);
  assert.match(reply, /If you already paid or shared a code, call 1930 now\./);
  const link = reply.match(/Warn your family: (https:\/\/wa\.me\/[^\n]+)/)[1];
  assert.match(new URL(link).searchParams.get("text"), /Bank OTP scam/);
  assert.ok(formatReply({ ...STOP, headline: long, next_move: long, say_this: long, scam_type: "স".repeat(100) }).length < 900);
  assert.match(formatReply({ ...STOP, verdict: "CAREFUL" }), /^⚠️ CAREFUL\. Some warning signs\.\n/);
  assert.doesNotMatch(formatReply({ ...STOP, verdict: "LOOKS_SAFE" }), /Next they will ask|Warn your family/);
});

test("formatReply localizes Hindi labels and fits the encoded family warning under 900 characters", () => {
  const long = "धोखाधड़ी ".repeat(100);
  const reply = formatReply({ ...STOP, headline: long, say_this: long, next_move: long, scam_type: long }, "hi");
  assert.ok(reply.length < 900);
  assert.match(reply, /^🛑 रुकें। यह धोखाधड़ी है।\n/);
  assert.match(reply, /\nयह कहें: /);
  assert.doesNotMatch(reply, /\nSay this: /);
  assert.match(reply, /\nवे आगे क्या माँगेंगे: /);
  assert.match(reply, /1930 पर कॉल करें।/);
  const link = reply.match(/परिवार को बताएँ: (https:\/\/wa\.me\/[^\n]+)/)[1];
  assert.match(new URL(link).searchParams.get("text"), /^इस धोखाधड़ी से सावधान रहें: धोखाधड़ी.*।$/);
});

test("formatReply falls back to English for unknown languages", () => {
  for (const lang of ["fr", "constructor"]) assert.equal(formatReply(STOP, lang), formatReply(STOP, "en"));
});

test("long replies in every language keep the scam type in the family link", () => {
  const scamType = "🙂 हिंदी বাংলা தமிழ் ಕನ್ನಡ తెలుగు";
  const long = scamType.repeat(100);
  for (const lang of ["en", "hi", "bn", "ta", "kn", "te"]) {
    const reply = formatReply({ ...STOP, headline: long, say_this: long, next_move: long, scam_type: long }, lang);
    assert.ok(reply.length < 900, lang);
    const link = reply.match(/https:\/\/wa\.me\/[^\n]+/)[0];
    assert.ok(new URL(link).searchParams.get("text").includes("🙂 हिंदी"), lang);
  }
});

test("the real server returns 404 for both WhatsApp routes when unconfigured", async t => {
  const base = await startApp(t, false, () => assert.fail("Graph API called while disabled"));
  const health = await localFetch(`${base}/api/health`);
  assert.equal((await health.json()).whatsapp, false);
  assert.equal((await localFetch(`${base}/api/whatsapp`)).status, 404);
  const posted = await localFetch(`${base}/api/whatsapp`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: "{malformed"
  });
  assert.equal(posted.status, 404);
});

test("the real server validates the signature over the unchanged JSON body", async t => {
  const send = t.mock.fn(ok);
  const base = await startApp(t, true, send);
  const health = await localFetch(`${base}/api/health`);
  assert.equal((await health.json()).whatsapp, true);
  const body = JSON.stringify(webhook(textMessage("real-server", "Transfer your savings to an RBI safe account.")), null, 2);
  const submit = signature => localFetch(`${base}/api/whatsapp`, {
    method: "POST", headers: { "Content-Type": "application/json", "X-Hub-Signature-256": signature }, body
  });
  assert.equal((await submit(sign(JSON.stringify(JSON.parse(body))))).status, 401);
  assert.equal((await submit(sign(body))).status, 200);
  assert.equal(send.mock.callCount(), 1);
  assert.match(JSON.parse(send.mock.calls[0].arguments[1].body).text.body, /STOP/);
});
