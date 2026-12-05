import { test, before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import express from "express";
import { createSpeechHandler } from "../lib/speech.js";

const wav = Buffer.from("UklGRjQAAABXQVZFZm10IBAAAAABAAEAwF0AAIC7AAACABAAZGF0YRAAAAAAAAAAAAAAAAAAAAAAAAAA", "base64");
const audioResponse = bytes => ({ output_audio: { data: bytes.toString("base64") } });
let server;
let base;
let handler;
let options;
let calls;
let logs;
let create;

before(async () => {
  const app = express();
  app.set("trust proxy", 1);
  app.use(express.json());
  app.post("/api/speak", (req, res) => handler(req, res));
  server = app.listen(0, "127.0.0.1");
  await new Promise(resolve => server.once("listening", resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

beforeEach(({ mock }) => {
  calls = [];
  logs = [];
  create = async () => audioResponse(wav);
  options = {
    getClient: () => ({ interactions: { create: params => {
      calls.push(params);
      return create(params);
    } } }),
    env: {},
    now: () => 0
  };
  handler = createSpeechHandler(options);
  for (const method of ["log", "warn", "error"]) mock.method(console, method, line => logs.push(line));
});

const post = (body, headers = {}) => fetch(base + "/api/speak", {
  method: "POST",
  headers: { "Content-Type": "application/json", ...headers },
  body: JSON.stringify(body)
});

test("speech serves the decoded WAV and sends the default Gemini audio configuration", async () => {
  const response = await post({ text: "You are safe.", lang: "en", tone: "calm" });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "audio/wav");
  assert.equal(response.headers.get("cache-control"), "private, max-age=3600");
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), wav);
  assert.deepEqual(calls, [{
    model: "gemini-3.8-flash-lite-tts",
    input: [{ type: "user_input", content: [{
      type: "text",
      text: "You are safe.",
      annotations: [{ type: "speech_metadata", style: "warm, calm and reassuring, like a caring grandchild talking to an elderly parent; speaking slowly and clearly" }]
    }] }],
    response_format: { type: "audio" },
    generation_config: { speech_config: [{ voice: "Sulafat" }] },
    store: false
  }]);
});

test("urgent speech uses its own style and the configured model and voice", async () => {
  options.env.GEMINI_TTS_MODEL = "alternate-model";
  options.env.GEMINI_TTS_VOICE = "alternate-voice";
  assert.equal((await post({ text: "Hang up now.", lang: "en", tone: "urgent" })).status, 200);
  const [params] = calls;
  assert.equal(params.model, "alternate-model");
  assert.deepEqual(params.generation_config.speech_config, [{ voice: "alternate-voice" }]);
  assert.deepEqual(params.input[0].content[0].annotations, [{
    type: "speech_metadata", style: "calm but firm and serious, speaking slowly and clearly, never panicked"
  }]);
});

test("speech strips incoming angle brackets and inserts pauses at sentence boundaries", async () => {
  assert.equal((await post({ text: "  रुकिए। अभी सुनिए! <short pause> ठीक है? हाँ. बस  ", lang: "hi" })).status, 200);
  assert.equal(calls[0].input[0].content[0].text, "रुकिए। <short pause> अभी सुनिए! <short pause> short pause ठीक है? <short pause> हाँ. <short pause> बस");
});

test("speech rejects empty, non-string and overlong text", async () => {
  for (const text of ["", "   ", "<>", null, 123, "a".repeat(701)]) {
    assert.equal((await post({ text })).status, 400);
  }
  assert.deepEqual(calls, []);
  assert.equal((await post({ text: ` ${"a".repeat(700)} ` })).status, 200);
});

test("speech normalizes unknown language and tone", async () => {
  assert.equal((await post({ text: "Take your time.", lang: "unknown", tone: "unknown" })).status, 200);
  assert.deepEqual(JSON.parse(logs[0]), { severity: "INFO", event: "voice_served", lang: "en", tone: "calm", cached: false });
});

test("a second identical speech request uses cached audio", async () => {
  const body = { text: "Take your time.", lang: "en", tone: "calm" };
  assert.equal((await post(body)).status, 200);
  const response = await post(body);
  assert.equal(response.status, 200);
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), wav);
  assert.equal(calls.length, 1);
  assert.equal(JSON.parse(logs[1]).cached, true);
});

test("speech keeps at most 40 responses and evicts the least recently used one", async () => {
  let now = 0;
  handler = createSpeechHandler({ ...options, now: () => (now += 60_000) });
  for (let i = 0; i < 40; i++) assert.equal((await post({ text: `Line ${i}` })).status, 200);
  await post({ text: "Line 0" });
  await post({ text: "Line 40" });
  await post({ text: "Line 0" });
  assert.equal(calls.length, 41);
  await post({ text: "Line 1" });
  assert.equal(calls.length, 42);
});

test("speech serves large WAVs without caching them", async () => {
  const large = Buffer.concat([wav, Buffer.alloc(600 * 1024 - wav.length)]);
  create = async () => audioResponse(large);
  for (let i = 0; i < 2; i++) {
    const response = await post({ text: "Please wait." });
    assert.equal(response.status, 200);
    assert.equal((await response.arrayBuffer()).byteLength, large.length);
  }
  assert.equal(calls.length, 2);
});

test("a Gemini error gives 503 and never logs the transcript or error detail", async () => {
  const text = "Private example transcript";
  create = async () => { throw new Error(text); };
  const response = await post({ text, lang: "bn", tone: "urgent" });
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "voice_unavailable" });
  assert.equal(logs.some(line => line.includes(text)), false);
  assert.deepEqual(logs.map(line => JSON.parse(line)), [
    { severity: "WARNING", event: "voice_unavailable", lang: "bn", tone: "urgent", cached: false }
  ]);
});

test("a missing client gives 503 for both cached and uncached text", async () => {
  let client = options.getClient();
  handler = createSpeechHandler({ ...options, getClient: () => client });
  assert.equal((await post({ text: "Hang up now." })).status, 200);
  client = null;
  for (const text of ["Hang up now.", "Take your time."]) {
    const response = await post({ text });
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: "voice_unavailable" });
  }
});

test("speech rejects the 13th request per minute from a device, even on a cache hit", async () => {
  const headers = { "X-Device-Id": randomUUID() };
  for (let i = 0; i < 12; i++) assert.equal((await post({ text: "Stop." }, headers)).status, 200);
  const response = await post({ text: "Stop." }, headers);
  assert.equal(response.status, 429);
  assert.equal(typeof (await response.json()).error, "string");
  assert.equal(calls.length, 1);
});

test("speech limits requests without a valid device id to 20 per minute per IP", async () => {
  for (let i = 0; i < 20; i++) assert.equal((await post({ text: "Stop." })).status, 200);
  const response = await post({ text: "Stop." }, { "X-Device-Id": "invalid" });
  assert.equal(response.status, 429);
});

test("speech checks the device IP's ceiling before counting the device's request", async () => {
  for (let i = 0; i < 120; i++) {
    const response = await post({ text: "Stop." }, { "X-Device-Id": randomUUID(), "X-Forwarded-For": "192.0.2.1" });
    assert.equal(response.status, 200);
  }
  const id = randomUUID();
  const limited = await post({ text: "Stop." }, { "X-Device-Id": id, "X-Forwarded-For": "192.0.2.1" });
  assert.equal(limited.status, 429);
  for (let i = 0; i < 12; i++) {
    const response = await post({ text: "Stop." }, { "X-Device-Id": id, "X-Forwarded-For": "192.0.2.2" });
    assert.equal(response.status, 200);
  }
});
