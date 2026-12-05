import { test } from "node:test";
import assert from "node:assert/strict";
import { scanText, offlineAnswer } from "../lib/rules.js";

test("a look-alike bank link is flagged as a fake website", () => {
  const r = scanText("Collect your reward points at hdfc-rewards.in today");
  assert.equal(r.scam_key, "FAKE_SITE");
  assert.notEqual(r.verdict, "LOOKS_SAFE");
  assert.match(offlineAnswer("Collect your reward points at hdfc-rewards.in today").say_this, /official app/);
});

test("real bank and government domains are not flagged", () => {
  const r = scanText("Log in at onlinesbi.sbi, hdfcbank.com or uidai.gov.in");
  assert.equal(r.verdict, "LOOKS_SAFE");
  assert.equal(r.red_flags.length, 0);
});
