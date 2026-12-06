// Правила хода: говорит сторона — перевод на язык другой стороны и в её ухо;
// пока говорит одна, другая не запускает ничего; повторное нажатие — стоп.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as turns from "../src/core/turn.js";
import { DEFAULT, withLang } from "../src/core/layout.js";

test("нажатие при тишине: перевод с языка стороны на язык другой, звук в ухо другой", () => {
  assert.deepEqual(turns.press(turns.IDLE, DEFAULT, "L"), { type: "start", side: "L", from: "ru", to: "it", ear: "right" });
  assert.deepEqual(turns.press(turns.IDLE, DEFAULT, "R"), { type: "start", side: "R", from: "it", to: "ru", ear: "left" });
});

test("своя кнопка во время своего хода — стоп; чужая — занято", () => {
  const t = { active: "L", phase: "speaking" };
  assert.deepEqual(turns.press(t, DEFAULT, "L"), { type: "stop" });
  assert.deepEqual(turns.press(t, DEFAULT, "R"), { type: "busy", active: "L" });
  assert.equal(turns.enabled(t, "L"), true);
  assert.equal(turns.enabled(t, "R"), false);
});

test("одинаковые языки на сторонах — перевод не начинается", () => {
  assert.deepEqual(turns.press(turns.IDLE, withLang(DEFAULT, "R", "ru"), "L"), { type: "same-language" });
});
