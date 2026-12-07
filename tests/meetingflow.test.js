// Запись встречи не теряется: каждый кусок и стенограмма лежат в памяти телефона,
// после повторного открытия страница дорасшифровывает то, что осталось.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as meeting from "../src/core/meeting.js";
import { createFlow } from "../src/core/meetingflow.js";

function fakeStore(initial = null) {
  const s = { record: initial?.record ?? null, chunks: new Map(initial?.chunks ?? []), fail: false };
  const guard = () => {
    if (s.fail) throw new Error("хранилище недоступно");
  };
  s.api = {
    async load() {
      guard();
      return s.record ? { record: s.record, chunks: [...s.chunks].map(([seq, blob]) => ({ seq, blob })) } : null;
    },
    async saveMeeting(r) {
      guard();
      s.record = structuredClone(r);
    },
    async putChunk(seq, blob) {
      guard();
      s.chunks.set(seq, blob);
    },
    async dropChunk(seq) {
      guard();
      s.chunks.delete(seq);
    },
    async reset() {
      guard();
      s.record = null;
      s.chunks.clear();
    },
  };
  return s;
}

function fakeRecorder() {
  const r = {};
  r.api = {
    async start({ onChunk }) {
      r.emit = onChunk;
      return { elapsedMs: () => 0, stop: async () => {} };
    },
    extension: () => "m4a",
  };
  return r;
}

const settle = async () => {
  for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r));
};

function make(store, { transcribe = async () => "текст", key = "sk-test" } = {}) {
  const rec = fakeRecorder();
  const calls = [];
  const flow = createFlow({
    store: store.api,
    recorder: rec.api,
    transcribe: async (k, blob, name, langs) => {
      calls.push(name);
      return transcribe(k, blob, name, langs);
    },
    readKey: () => key,
    onChange: () => {},
  });
  return { flow, rec, calls };
}

const chunk = (seq) => ({ seq, startMs: seq * 60_000, endMs: (seq + 1) * 60_000, cut: "silence", blob: new Blob([`a${seq}`]) });

test("кусок сразу ложится в память телефона, после расшифровки звук из памяти убирается", async () => {
  const store = fakeStore();
  let release;
  const { flow, rec } = make(store, { transcribe: () => new Promise((r) => (release = r)) });
  await flow.begin(["ru", "it"]);
  rec.emit(chunk(0));
  await settle();
  assert.equal(store.chunks.has(0), true);
  assert.equal(store.record.pieces[0].status, "pending");
  assert.equal(store.record.recording, true);
  release("Привет");
  await settle();
  assert.equal(store.chunks.has(0), false);
  assert.equal(store.record.pieces[0].text, "Привет");
  await flow.stop();
  await settle();
  assert.equal(store.record.recording, false);
});

test("после закрытия страницы посреди записи — дорасшифровка оставшегося, пометка об обрыве", async () => {
  const m = meeting.create(new Date(2026, 11, 7, 10, 0), ["ru", "it"]);
  for (const s of [0, 1, 2]) meeting.add(m, chunk(s));
  meeting.done(m, 0, "Первый");
  meeting.failed(m, 2);
  const store = fakeStore({ record: meeting.toRecord(m), chunks: [[1, new Blob(["a1"])], [2, new Blob(["a2"])]] });
  const { flow, calls } = make(store);
  assert.equal(await flow.restore(), true);
  await settle();
  assert.deepEqual(calls, ["kusok-1.m4a"]); // ждущий — сам; не вышедший — по кнопке «Повторить»
  assert.equal(flow.current().interrupted, true);
  assert.equal(store.record.pieces[1].text, "текст");
  assert.equal(flow.canRetry(), true);
  flow.retryFailed();
  await settle();
  assert.deepEqual(meeting.counts(flow.current()), { total: 3, done: 3, failed: 0, pending: 0 });
  assert.equal(store.chunks.size, 0);
});

test("ждущий кусок без звука в памяти — честно «не расшифровано», без повтора", async () => {
  const m = meeting.create(new Date(), ["ru"]);
  meeting.add(m, chunk(0));
  const store = fakeStore({ record: meeting.toRecord(m), chunks: [] });
  const { flow, calls } = make(store);
  await flow.restore();
  await settle();
  assert.deepEqual(calls, []);
  assert.equal(flow.current().pieces[0].status, "failed");
  assert.equal(flow.canRetry(), false);
});

test("без ключа после открытия ничего не теряется: куски ждут повтора", async () => {
  const m = meeting.create(new Date(), ["ru"]);
  meeting.add(m, chunk(0));
  const store = fakeStore({ record: meeting.toRecord(m), chunks: [[0, new Blob(["a0"])]] });
  const { flow, calls } = make(store, { key: "" });
  await flow.restore();
  await settle();
  assert.deepEqual(calls, []);
  assert.equal(flow.current().pieces[0].status, "failed");
  assert.equal(flow.canRetry(), true);
  assert.equal(store.chunks.has(0), true);
});

test("сохранённая и остановленная запись после открытия не навязывается", async () => {
  const m = meeting.create(new Date(), ["ru"]);
  meeting.add(m, chunk(0));
  meeting.done(m, 0, "x");
  meeting.stopped(m);
  meeting.markSaved(m);
  const store = fakeStore({ record: meeting.toRecord(m), chunks: [] });
  const { flow } = make(store);
  assert.equal(await flow.restore(), false);
});

test("новая запись стирает прошлую из памяти телефона", async () => {
  const m = meeting.create(new Date(), ["ru"]);
  meeting.add(m, chunk(0));
  const store = fakeStore({ record: meeting.toRecord(m), chunks: [[0, new Blob(["a0"])]] });
  const { flow } = make(store, { transcribe: () => new Promise(() => {}) });
  await flow.begin(["it"]);
  await settle();
  assert.deepEqual(store.record.langs, ["it"]);
  assert.equal(store.chunks.size, 0);
});

test("память телефона недоступна — запись идёт, сбой виден", async () => {
  const store = fakeStore();
  store.fail = true;
  const { flow, rec } = make(store);
  await flow.begin(["ru"]);
  rec.emit(chunk(0));
  await settle();
  assert.match(flow.warning(), /не сохраняется/);
  assert.equal(flow.current().pieces[0].text, "текст");
});
