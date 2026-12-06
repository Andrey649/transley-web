// Правило: ключ живёт только в хранилище этого браузера; сбой хранилища не теряется, а пишется в журнал.
import { test } from "node:test";
import assert from "node:assert/strict";

const store = new Map();
const fake = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, v),
  removeItem: (k) => store.delete(k),
};
Object.defineProperty(globalThis, "localStorage", { value: fake, configurable: true });
const keys = await import("../src/core/keystore.js");
const report = await import("../src/core/report.js");

test("ключ сохраняется без пробелов, читается и удаляется", () => {
  assert.equal(keys.save("  sk-abcdefghijklmnopqrstuvwxyz  "), true);
  assert.equal(keys.read(), "sk-abcdefghijklmnopqrstuvwxyz");
  keys.forget();
  assert.equal(keys.read(), "");
});

test("похожесть на ключ: только sk- и не короче 20 знаков", () => {
  assert.equal(keys.looksValid("sk-abcdefghijklmnopqrstuvwxyz"), true);
  assert.equal(keys.looksValid("sk-short"), false);
  assert.equal(keys.looksValid("ek-abcdefghijklmnopqrstuvwxyz"), false);
});

test("закрытое хранилище: запись не удалась и это записано в журнал", () => {
  const saved = fake.setItem;
  fake.setItem = () => { throw new Error("QuotaExceededError"); };
  assert.equal(keys.save("sk-abcdefghijklmnopqrstuvwxyz"), false);
  fake.setItem = saved;
  assert.match(report.text(), /СБОЙ ключ: запись/);
});
