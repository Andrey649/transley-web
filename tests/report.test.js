// Правило: ключ OpenAI и одноразовый пропуск никогда не попадают в журнал.
import { test } from "node:test";
import assert from "node:assert/strict";

const report = await import("../src/core/report.js");

test("сбой с ключом в тексте пишется в журнал без ключа", () => {
  report.failure("пропуск", new Error("bad key sk-proj-ABCDEFGHIJKLMNOPQRSTUV and ek_x ek-123456789"));
  const out = report.text();
  assert.match(out, /СБОЙ пропуск: Error:/);
  assert.doesNotMatch(out, /ABCDEFGHIJKLMNOPQRSTUV/);
  assert.doesNotMatch(out, /ek-123456789/);
});
