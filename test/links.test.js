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

test("brand names in other parts of a web address are caught", () => {
  for (const text of ["Update KYC at https://sbi.login-verify.com now", "Visit my-sbi.xyz to claim reward", "Log in at hdfcbank.com.verify-login.xyz"]) {
    const r = scanText(text);
    assert.equal(r.scam_key, "FAKE_SITE", text);
    assert.notEqual(r.verdict, "LOOKS_SAFE", text);
  }
});

test("official subdomains and ordinary sentences are not flagged as fake links", () => {
  for (const text of ["Use https://netbanking.hdfcbank.com/login", "Book at https://www.irctc.co.in", "Open www.onlinesbi.sbi", "Dear SBI customer, your statement is ready."]) {
    assert.equal(scanText(text).red_flags.length, 0, text);
  }
});
