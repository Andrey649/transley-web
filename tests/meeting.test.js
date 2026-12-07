// Правила стенограммы: куски по порядку, текст модели как есть, границы и пропуски видны.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as meeting from "../src/core/meeting.js";

function sample() {
  const m = meeting.create(new Date(2026, 11, 7, 14, 5), ["ru", "de", "ru"]);
  meeting.add(m, { seq: 0, startMs: 0, endMs: 90_000, cut: "forced" });
  meeting.add(m, { seq: 1, startMs: 90_000, endMs: 152_000, cut: "silence" });
  meeting.add(m, { seq: 2, startMs: 152_000, endMs: 160_000, cut: "end" });
  return m;
}

test("куски идут по порядку записи, даже если расшифровка пришла не по порядку", () => {
  const m = sample();
  meeting.done(m, 1, "второй…");
  meeting.done(m, 0, "Первый");
  meeting.failed(m, 2);
  const text = meeting.toText(m);
  assert.ok(text.indexOf("Первый") < text.indexOf("второй…"));
  assert.match(text, /второй…/); // текст модели не правим
});

test("кусок после резки без паузы помечен как продолжение, нерасшифрованный — виден", () => {
  const m = sample();
  meeting.done(m, 0, "a");
  meeting.done(m, 1, "b");
  meeting.failed(m, 2);
  const text = meeting.toText(m);
  assert.match(text, /\[01:30–02:32\] \(продолжение\)\nb/);
  assert.match(text, /\[02:32–02:40\] НЕ РАСШИФРОВАНО/);
  assert.deepEqual(meeting.counts(m), { total: 3, done: 2, failed: 1, pending: 0 });
});

test("в шапке дата, языки без повторов; имя файла по времени начала", () => {
  const m = sample();
  const text = meeting.toText(m);
  assert.match(text, /^# Запись встречи — 2026-12-07 14:05\nЯзыки: Русский, Deutsch\n/);
  assert.equal(meeting.fileName(m), "transley-zapis-2026-12-07-1405.md");
});

test("неизвестный кусок — ошибка, а не тихий пропуск", () => {
  assert.throws(() => meeting.done(sample(), 9, "x"), /кусок 9/);
});

test("стенограмма переживает сохранение и чтение обратно; оборванная запись помечена", () => {
  const m = sample();
  meeting.done(m, 0, "Первый");
  const back = meeting.fromRecord(JSON.parse(JSON.stringify(meeting.toRecord(m))));
  assert.equal(back.startedAt.getTime(), m.startedAt.getTime());
  assert.deepEqual(back.langs, ["ru", "de"]);
  assert.equal(back.interrupted, true); // сохранили посреди записи — значит, страница закрылась
  assert.equal(back.recording, false);
  assert.match(meeting.toText(back), /Запись оборвалась/);
  assert.deepEqual(meeting.unfinished(back), [1, 2]);
});

test("остановленная запись при чтении обратно не считается оборванной", () => {
  const m = sample();
  meeting.stopped(m);
  const back = meeting.fromRecord(meeting.toRecord(m));
  assert.equal(back.interrupted, false);
  assert.doesNotMatch(meeting.toText(back), /оборвалась/);
});
