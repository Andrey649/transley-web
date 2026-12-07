// Правило резки записи — как в Duo: не короче минуты, после минуты — на паузе 0,8 с, дольше 90 с — силой.
import { test } from "node:test";
import assert from "node:assert/strict";
import { decide, isSilent } from "../src/core/chunking.js";

test("до минуты не режем даже на длинной паузе", () => {
  assert.equal(decide(59_999, 5_000), "keep");
});

test("после минуты режем на паузе от 0,8 с", () => {
  assert.equal(decide(60_000, 800), "silence");
  assert.equal(decide(70_000, 799), "keep");
});

test("на 90 с режем без паузы, а пауза в этот момент важнее", () => {
  assert.equal(decide(90_000, 0), "forced");
  assert.equal(decide(90_000, 900), "silence");
});

test("порог тишины — тот же, что у Duo (RMS 100 из 32768)", () => {
  assert.equal(isSilent(99 / 32768), true);
  assert.equal(isSilent(100 / 32768), false);
});
