// Ход записи встречи: запись → кусок → память телефона → расшифровка → стенограмма.
// Правила стенограммы — в core/meeting.js, хранение — в core/meetingstore.js; здесь только порядок шагов.
// Каждый кусок кладётся в память телефона сразу, поэтому закрытая страница не теряет запись:
// при следующем открытии restore() достаёт стенограмму и дорасшифровывает оставшееся.

import * as report from "./report.js";
import * as meeting from "./meeting.js";

/**
 * @param {{store: {load, saveMeeting, putChunk, dropChunk, reset},
 *          recorder: {start, extension},
 *          transcribe: (key: string, blob: Blob, name: string, langs: string[]) => Promise<string>,
 *          readKey: () => string,
 *          onChange: () => void}} deps
 */
export function createFlow({ store, recorder, transcribe, readKey, onChange }) {
  let current = null;
  let rec = null;
  let stopping = false;
  let warning = "";
  const blobs = new Map(); // звук кусков, ещё не расшифрованных
  let queue = Promise.resolve(); // записи в память телефона — строго по очереди

  function keep(what, fn) {
    queue = queue.then(fn).catch((err) => {
      report.failure(`память телефона: ${what}`, err);
      warning = "Запись не сохраняется в памяти телефона — не закрывайте страницу";
      onChange();
    });
    return queue;
  }

  const saveState = (m) => {
    const record = meeting.toRecord(m);
    return keep("стенограмма", () => (m === current ? store.saveMeeting(record) : undefined));
  };

  const fileOf = (seq, blob) => `kusok-${seq}.${recorder.extension(blob.type)}`;

  async function decode(key, m, seq) {
    const blob = blobs.get(seq);
    try {
      meeting.done(m, seq, await transcribe(key, blob, fileOf(seq, blob), m.langs));
      blobs.delete(seq);
      saveState(m);
      keep(`кусок ${seq}`, () => store.dropChunk(seq));
    } catch (err) {
      report.failure(`расшифровка куска ${seq}`, err);
      meeting.failed(m, seq);
      saveState(m);
    }
    if (m === current) onChange();
  }

  function piece(m, c) {
    meeting.add(m, c);
    blobs.set(c.seq, c.blob);
    keep(`кусок ${c.seq}`, () => store.putChunk(c.seq, c.blob));
    saveState(m);
    onChange();
    decode(readKey(), m, c.seq);
  }

  return {
    current: () => current,
    recording: () => rec !== null,
    stopping: () => stopping,
    elapsedMs: () => (rec ? rec.elapsedMs() : 0),
    warning: () => warning,
    canRetry: () => current !== null && rec === null && current.pieces.some((p) => p.status === "failed" && blobs.has(p.seq)),

    /** Достать запись, оставшуюся с прошлого открытия. @returns есть ли что показать. */
    async restore() {
      let saved;
      try {
        saved = await store.load();
      } catch (err) {
        report.failure("память телефона: чтение", err);
        warning = "Память телефона недоступна — прошлая запись не прочитана";
        return false;
      }
      if (!saved) return false;
      const m = meeting.fromRecord(saved.record);
      for (const { seq, blob } of saved.chunks) blobs.set(seq, blob);
      const unfinished = meeting.unfinished(m);
      if (m.saved && !unfinished.length) return false;
      current = m;
      const key = readKey();
      const waiting = m.pieces.filter((p) => p.status === "pending").map((p) => p.seq);
      report.note(`запись: восстановлена, кусков ${m.pieces.length}, не расшифровано ${unfinished.length}`);
      for (const seq of waiting) {
        if (blobs.has(seq) && key) decode(key, m, seq);
        else meeting.failed(m, seq);
      }
      saveState(m);
      return true;
    },

    /** @param {(text: string) => void} onProblem — микрофон пропал, запись остановлена */
    async begin(langs, onProblem) {
      const m = meeting.create(new Date(), langs);
      current = m;
      warning = "";
      blobs.clear();
      keep("очистка", () => store.reset());
      saveState(m);
      try {
        rec = await recorder.start({
          onChunk: (c) => piece(m, c),
          onProblem: (text) => this.stop().then(() => onProblem(text)),
        });
      } catch (err) {
        current = null;
        keep("очистка", () => store.reset());
        throw err;
      }
      onChange();
    },

    async stop() {
      if (!rec || stopping) return;
      stopping = true;
      onChange();
      try {
        await rec.stop();
      } catch (err) {
        report.failure("запись: остановка", err);
      }
      rec = null;
      stopping = false;
      meeting.stopped(current);
      saveState(current);
      onChange();
    },

    retryFailed() {
      const key = readKey();
      const m = current;
      for (const p of m.pieces) {
        if (p.status !== "failed" || !blobs.has(p.seq)) continue;
        meeting.retrying(m, p.seq);
        decode(key, m, p.seq);
      }
      onChange();
    },

    markSaved() {
      meeting.markSaved(current);
      saveState(current);
    },
  };
}
