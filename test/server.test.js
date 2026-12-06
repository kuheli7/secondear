import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import app from "../server.js";
import { deviceIdFrom } from "../lib/validate.js";

let server;
let base;
before(async () => {
  server = app.listen(0);
  await new Promise(r => server.once("listening", r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

const post = (path, body, raw = false, headers = {}) => fetch(base + path, {
  method: "POST",
  headers: { "Content-Type": "application/json", ...headers },
  body: raw ? body : JSON.stringify(body)
});

const postWithDevice = (deviceId, ip) => post("/api/analyze", {}, false, {
  "X-Device-Id": deviceId,
  "X-Forwarded-For": ip
});

test("GET /api/health answers with ok", async () => {
  const r = await fetch(base + "/api/health");
  assert.equal(r.status, 200);
  assert.equal((await r.json()).ok, true);
});

test("a share posted before the service worker is running opens the app instead of a 404", async () => {
  const form = new FormData();
  form.append("text", "Your KYC is pending");
  const r = await fetch(base + "/share", { method: "POST", body: form, redirect: "manual" });
  assert.equal(r.status, 303);
  assert.equal(r.headers.get("location"), "/");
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

test("deviceIdFrom accepts a UUID and rejects missing or invalid IDs", () => {
  const id = randomUUID();
  assert.equal(deviceIdFrom({ headers: { "x-device-id": id } }), id);
  assert.equal(deviceIdFrom({ headers: {} }), null);
  for (const invalid of ["short", "a".repeat(65), "bad id!", "invalid-device-id!"]) {
    assert.equal(deviceIdFrom({ headers: { "x-device-id": invalid } }), null);
  }
});

test("/api/analyze rejects the 21st request from one device", async () => {
  const id = randomUUID();
  for (let i = 0; i < 20; i++) {
    assert.equal((await postWithDevice(id, "192.0.2.1")).status, 400);
  }
  const response = await postWithDevice(id, "192.0.2.1");
  assert.equal(response.status, 429);
  assert.deepEqual(await response.json(), { error: "Too many checks. Please wait a minute and try again." });
});

test("/api/analyze allows two devices on one IP to make 20 requests each", async () => {
  const firstId = randomUUID();
  const secondId = randomUUID();
  for (let i = 0; i < 20; i++) {
    assert.equal((await postWithDevice(firstId, "192.0.2.2")).status, 400);
    assert.equal((await postWithDevice(secondId, "192.0.2.2")).status, 400);
  }
});

test("/api/analyze enforces the IP ceiling before counting requests per device", async () => {
  for (let i = 0; i < 300; i++) {
    assert.equal((await postWithDevice(randomUUID(), "192.0.2.3")).status, 400);
  }
  const id = randomUUID();
  assert.equal((await postWithDevice(id, "192.0.2.3")).status, 429);
  for (let i = 0; i < 20; i++) {
    assert.equal((await postWithDevice(id, "192.0.2.4")).status, 400);
  }
});
