import assert from "node:assert/strict";
import test from "node:test";
import { shouldPanic } from "../public/panic.js";

const finalCheck = { thinking: false, requestId: 1, shownFor: null };
const quickCheck = { ...finalCheck, thinking: true };

test("a final STOP opens panic", () => {
  assert.equal(shouldPanic({ verdict: "STOP" }, finalCheck), true);
});

test("a final CAREFUL verdict keeps panic closed", () => {
  assert.equal(shouldPanic({ verdict: "CAREFUL" }, finalCheck), false);
});

test("a final LOOKS_SAFE verdict keeps panic closed", () => {
  assert.equal(shouldPanic({ verdict: "LOOKS_SAFE" }, finalCheck), false);
});

test("a quick STOP requires a hard flag", () => {
  assert.equal(shouldPanic({ verdict: "STOP" }, quickCheck), false);
  assert.equal(shouldPanic({ verdict: "STOP", hard_flag: false }, quickCheck), false);
});

test("a quick STOP with a hard flag opens panic", () => {
  assert.equal(shouldPanic({ verdict: "STOP", hard_flag: true }, quickCheck), true);
});

test("panic opens only once per request", () => {
  assert.equal(shouldPanic({ verdict: "STOP" }, { ...finalCheck, shownFor: 1 }), false);
  assert.equal(shouldPanic({ verdict: "STOP" }, { ...finalCheck, requestId: 2, shownFor: 1 }), true);
});
