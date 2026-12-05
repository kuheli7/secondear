import { test } from "node:test";
import assert from "node:assert/strict";
import { QUESTIONS, guidedAnswer } from "../public/guided.js";
import { normalizeAnswer } from "../lib/schema.js";

const ALL = ["yes", "no", "unsure"];
const every = [];
for (const fear of ALL) for (const secret of ALL) for (const money of ALL) every.push({ fear, secret, money });

test("a request for money, a code or an app is always STOP", () => {
  for (const a of every.filter(a => a.money === "yes")) {
    assert.equal(guidedAnswer(a).verdict, "STOP", JSON.stringify(a));
  }
  assert.equal(guidedAnswer({ fear: "no", secret: "no", money: "yes" }).stage, "PAYMENT");
});

test("fear plus secrecy is STOP; one warning sign alone is CAREFUL", () => {
  const both = guidedAnswer({ fear: "yes", secret: "yes", money: "no" });
  assert.equal(both.verdict, "STOP");
  assert.equal(both.stage, "ISOLATION");
  const fear = guidedAnswer({ fear: "yes", secret: "no", money: "no" });
  assert.equal(fear.verdict, "CAREFUL");
  assert.equal(fear.stage, "FEAR");
  assert.equal(guidedAnswer({ fear: "no", secret: "yes", money: "no" }).verdict, "CAREFUL");
});

test("three answers are never enough to call something safe", () => {
  for (const a of every) assert.notEqual(guidedAnswer(a).verdict, "LOOKS_SAFE", JSON.stringify(a));
  const none = guidedAnswer({ fear: "no", secret: "no", money: "no" });
  assert.equal(none.verdict, "CAREFUL");
  assert.equal(none.stage, null);
  // Missing or odd answers count as "not sure", not as "no".
  assert.equal(guidedAnswer({}).verdict, "CAREFUL");
  assert.equal(guidedAnswer({ fear: "maybe", secret: "no", money: "no" }).red_flags.length, 1);
});

test("every guided answer has the shape the result panel expects", () => {
  assert.deepEqual(QUESTIONS.map(q => q.key), ["fear", "secret", "money"]);
  for (const a of every) {
    const answer = guidedAnswer(a);
    const clean = normalizeAnswer(answer);
    for (const key of ["verdict", "risk_score", "scam_type", "headline", "next_move", "say_this", "never_do", "stage"]) {
      assert.equal(clean[key], answer[key], `${key} for ${JSON.stringify(a)}`);
    }
    assert.deepEqual(clean.do_now, answer.do_now);
    assert.ok(answer.red_flags.length >= 1 && answer.red_flags.length <= 4);
  }
});
