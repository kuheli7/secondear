import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import app from "../server.js";

let server;
let base;
before(async () => {
  server = app.listen(0);
  await new Promise(r => server.once("listening", r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

const post = (path, body, raw = false) => fetch(base + path, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: raw ? body : JSON.stringify(body)
});

test("GET /api/health answers with ok", async () => {
  const r = await fetch(base + "/api/health");
  assert.equal(r.status, 200);
  assert.equal((await r.json()).ok, true);
});

test("security headers are set on the page", async () => {
  const r = await fetch(base + "/");
  assert.equal(r.status, 200);
  assert.match(r.headers.get("content-security-policy"), /default-src 'self'/);
  assert.equal(r.headers.get("x-frame-options"), "DENY");
  assert.equal(r.headers.get("x-content-type-options"), "nosniff");
  assert.equal(r.headers.get("cache-control"), "no-cache");
});

test("POST /api/quick returns an instant offline verdict with a stage", async () => {
  const r = await post("/api/quick", { text: "This is CBI. You are under digital arrest. Transfer savings to RBI safe account." });
  assert.equal(r.status, 200);
  const a = await r.json();
  assert.equal(a.verdict, "STOP");
  assert.equal(a.source, "offline");
  assert.equal(a.stage, "PAYMENT");
});

test("empty input is a 400 with a plain message", async () => {
  const r = await post("/api/quick", { text: "" });
  assert.equal(r.status, 400);
  assert.match((await r.json()).error, /paste|screenshot/i);
});

test("malformed JSON is a 400", async () => {
  const r = await post("/api/analyze", "{not json", true);
  assert.equal(r.status, 400);
});

test("a body over 6 MB is a 413", async () => {
  const r = await post("/api/analyze", JSON.stringify({ text: "x", pad: "a".repeat(6.5 * 1024 * 1024) }), true);
  assert.equal(r.status, 413);
});

test("/api/analyze is rate limited per IP", async () => {
  let last = 0;
  for (let i = 0; i < 61; i++) last = (await post("/api/analyze", {})).status;
  assert.equal(last, 429);
});
