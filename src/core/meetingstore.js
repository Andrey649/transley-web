// Память телефона для записи встречи (IndexedDB этого сайта). Хранится одна, последняя запись:
// стенограмма целиком и звук кусков, которые ещё не расшифрованы. Новая запись стирает прошлую.
// Ошибки не глотаем: каждая функция бросает, решает и пишет в журнал вызывающий (core/meetingflow.js).

const DB = "transley";
const VERSION = 1;
const MEETING = "meeting"; // одна строка с ключом "last"
const CHUNKS = "chunks"; // звук: ключ — номер куска
const LAST = "last";

let opening = null;

function done(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function open() {
  opening ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, VERSION);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(MEETING);
      req.result.createObjectStore(CHUNKS);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error("память телефона занята другой вкладкой"));
  }).catch((err) => {
    opening = null; // следующая попытка откроет заново
    throw err;
  });
  return opening;
}

async function run(stores, mode, fn) {
  const db = await open();
  const tx = db.transaction(stores, mode);
  const result = fn(tx);
  await new Promise((resolve, reject) => {
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error("запись в память телефона прервана"));
  });
  return result;
}

/** @returns {Promise<{record: object, chunks: {seq: number, blob: Blob}[]} | null>} */
export async function load() {
  const db = await open();
  const tx = db.transaction([MEETING, CHUNKS], "readonly");
  const [record, keys, blobs] = await Promise.all([
    done(tx.objectStore(MEETING).get(LAST)),
    done(tx.objectStore(CHUNKS).getAllKeys()),
    done(tx.objectStore(CHUNKS).getAll()),
  ]);
  if (!record) return null;
  return { record, chunks: keys.map((seq, i) => ({ seq, blob: blobs[i] })) };
}

export function saveMeeting(record) {
  return run([MEETING], "readwrite", (tx) => tx.objectStore(MEETING).put(record, LAST));
}

export function putChunk(seq, blob) {
  return run([CHUNKS], "readwrite", (tx) => tx.objectStore(CHUNKS).put(blob, seq));
}

export function dropChunk(seq) {
  return run([CHUNKS], "readwrite", (tx) => tx.objectStore(CHUNKS).delete(seq));
}

export function reset() {
  return run([MEETING, CHUNKS], "readwrite", (tx) => {
    tx.objectStore(MEETING).clear();
    tx.objectStore(CHUNKS).clear();
  });
}
