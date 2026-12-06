// Правила раскладки: у сторон разные уши; испорченная запись не ломает экран.
import { test } from "node:test";
import assert from "node:assert/strict";

const store = new Map();
const fake = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
Object.defineProperty(globalThis, "localStorage", { value: fake, configurable: true });
const layouts = await import("../src/core/layout.js");
const report = await import("../src/core/report.js");

test("поменять уши: стороны обмениваются ушами, языки остаются", () => {
  const s = layouts.swapEars(layouts.DEFAULT);
  assert.deepEqual(s, { L: { lang: "ru", ear: "right" }, R: { lang: "it", ear: "left" } });
});

test("сохранённая раскладка читается обратно", () => {
  const l = layouts.withLang(layouts.DEFAULT, "R", "de");
  layouts.save(l);
  assert.deepEqual(layouts.load(), l);
});

test("неизвестный язык или одно ухо на двоих — раскладка по умолчанию", () => {
  assert.deepEqual(layouts.normalize({ L: { lang: "xx", ear: "left" }, R: { lang: "it", ear: "right" } }), layouts.DEFAULT);
  assert.deepEqual(layouts.normalize({ L: { lang: "ru", ear: "left" }, R: { lang: "it", ear: "left" } }), layouts.DEFAULT);
});

test("испорченная запись в хранилище: раскладка по умолчанию и запись в журнале", () => {
  store.set("transley.layout", "{не json");
  assert.deepEqual(layouts.load(), layouts.DEFAULT);
  assert.match(report.text(), /СБОЙ раскладка: чтение/);
});
