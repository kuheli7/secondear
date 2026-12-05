import { test } from "node:test";
import assert from "node:assert/strict";
import { STAGES, stageIndex, higherStage } from "../public/stages.js";
import { scanText, offlineAnswer } from "../lib/rules.js";
import { normalizeAnswer } from "../lib/schema.js";
import { analyze, withStage } from "../lib/analyze.js";

const base = { verdict: "STOP", risk_score: 90, scam_type: "x", headline: "h", red_flags: [], next_move: "n", say_this: "s", do_now: ["d"], never_do: "v" };
const fakeClient = answer => ({ interactions: { create: async () => ({ output_text: JSON.stringify(answer) }) } });

test("stages are in hook order and higherStage is null-safe", () => {
  assert.deepEqual(STAGES.map(s => s.key), ["CONTACT", "FEAR", "ISOLATION", "PAYMENT"]);
  assert.equal(stageIndex("PAYMENT"), 3);
  assert.equal(stageIndex("NONE"), -1);
  assert.equal(higherStage("FEAR", "CONTACT"), "FEAR");
  assert.equal(higherStage(null, "ISOLATION"), "ISOLATION");
  assert.equal(higherStage(undefined, null), null);
});

test("the demo call moves through all four stages", () => {
  assert.equal(scanText("This is Inspector Vikram Singh from the Mumbai Cyber Crime branch.").stage, "CONTACT");
  assert.equal(scanText("An FIR has been registered against you for money laundering.").stage, "FEAR");
  assert.equal(scanText("Do not disconnect this video call. Do not tell your family or your bank.").stage, "ISOLATION");
  assert.equal(scanText("Transfer your savings to an RBI verification account today.").stage, "PAYMENT");
});

test("offline answers carry stage and scam_key, and safe messages have no stage", () => {
  const scam = offlineAnswer("Papa, I had an accident. Send 50,000 by UPI right now, my phone is broken.");
  assert.equal(scam.scam_key, "FAMILY");
  assert.equal(scam.stage, "PAYMENT");
  const safe = offlineAnswer("Hi Ma, class got over early, I will reach home by 6.");
  assert.equal(safe.scam_key, "NONE");
  assert.equal(safe.stage, null);
  assert.equal(offlineAnswer("I will pay 500 for dinner").verdict, "LOOKS_SAFE");
});

test("normalizeAnswer turns bad or NONE stage and scam_key into null", () => {
  const a = normalizeAnswer({ ...base, stage: "NONE", scam_key: "MADE_UP" });
  assert.equal(a.stage, null);
  assert.equal(a.scam_key, null);
  const b = normalizeAnswer({ ...base, stage: "FEAR", scam_key: "COURIER" });
  assert.equal(b.stage, "FEAR");
  assert.equal(b.scam_key, "COURIER");
});

test("the stage never goes behind the instant check", () => {
  const scan = scanText("Do not disconnect this video call. You are under digital arrest.");
  const out = withStage({ ...base, stage: "CONTACT", scam_key: null }, scan);
  assert.equal(out.stage, "ISOLATION");
  assert.equal(out.scam_key, "DIGITAL_ARREST");
});

test("a bank OTP SMS that looked safe offline does not light the stage bar", () => {
  const scan = scanText("OTP 482913 for your HDFC txn of Rs 2,500. Valid 10 min. Do not share with anyone.");
  assert.equal(scan.verdict, "LOOKS_SAFE");
  const out = withStage({ ...base, verdict: "CAREFUL", stage: null, scam_key: "KYC_BANK" }, scan);
  assert.equal(out.stage, null);
});

test("analyze returns stage and scam_key from Gemini, and none for a safe verdict", async () => {
  const r = await analyze({ text: "Transfer your savings to an RBI verification account" }, { client: fakeClient({ ...base, stage: "PAYMENT", scam_key: "DIGITAL_ARREST" }) });
  assert.equal(r.source, "gemini");
  assert.equal(r.stage, "PAYMENT");
  assert.equal(r.scam_key, "DIGITAL_ARREST");
  const safe = await analyze({ text: "See you at 6" }, { client: fakeClient({ ...base, verdict: "LOOKS_SAFE", stage: "NONE", scam_key: "NONE" }) });
  assert.equal(safe.stage, null);
  assert.equal(safe.scam_key, "NONE");
});

test("screenshots get the safety floor from the text Gemini read", async () => {
  const img = { data: "aGVsbG8=", mime_type: "image/png" };
  const r = await analyze({ text: "", image: img }, { client: fakeClient({ ...base, verdict: "LOOKS_SAFE", risk_score: 5, stage: "NONE", scam_key: "NONE", extracted_text: "Your KYC expired. Share the OTP with our executive." }) });
  assert.equal(r.verdict, "STOP");
  assert.equal(r.stage, "PAYMENT");
  assert.ok(!("extracted_text" in r));
  const plain = await analyze({ text: "See you at 6" }, { client: fakeClient({ ...base, verdict: "LOOKS_SAFE", stage: "NONE", scam_key: "NONE", extracted_text: "Share the OTP" }) });
  assert.equal(plain.verdict, "LOOKS_SAFE");
  assert.ok(!("extracted_text" in plain));
});
