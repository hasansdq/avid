import { test } from "node:test";
import assert from "node:assert/strict";
import { attemptTiming, hasEffectiveAnswer } from "../src/lib/exam-deadline";

const start = new Date("2026-12-30T10:00:00Z");
const at = (ms: number) => start.getTime() + ms;

test("the mandatory cutoff is strict, even with no personal duration", () => {
  for (const minutes of [0, 1, 10]) {
    const t = attemptTiming(start, minutes, at(60_000));
    assert.equal(t.deadlineMs, at(60_000));
    assert.equal(t.expired(at(59_999)), false);
    assert.equal(t.expired(at(60_000)), true);
    assert.equal(t.expired(at(60_000), 3000), true);
  }
});
test("the earlier personal deadline wins, but the grace period can never exceed the cutoff", () => {
  const t = attemptTiming(start, 1, at(70_000));
  assert.equal(t.deadlineMs, at(60_000));
  assert.equal(t.expired(at(63_001), 3000), true);
  assert.equal(t.expired(at(69_999)), false);
  assert.equal(t.expired(at(70_000)), true);
});
test("ordinary sheets keep their personal duration and existing grace period", () => {
  const t = attemptTiming(start, 1, null);
  assert.equal(t.expired(at(90_000)), false);
  assert.equal(t.expired(at(90_001)), true);
  assert.equal(attemptTiming(start, 0, null).deadlineMs, null);
  assert.equal(attemptTiming(start, 0, null).expired(at(900_000)), false);
});
test("an attachment and a choice with index zero count; empty placeholders do not", () => {
  assert.equal(hasEffectiveAnswer({}, 1), true);
  assert.equal(hasEffectiveAnswer({ q: 0 }, 0), true);
  assert.equal(hasEffectiveAnswer({ q: ["", " "] }, 0), false);
  assert.equal(hasEffectiveAnswer({ q: [-1, -1] }, 0), false);
  assert.equal(hasEffectiveAnswer({ q: { "0,0": " " } }, 0), false);
  assert.equal(hasEffectiveAnswer({ q: { "0,0": "x" } }, 0), true);
});
