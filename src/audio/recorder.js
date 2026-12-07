// Запись встречи с микрофона кусками. Каждый кусок — отдельный полный файл: на границе
// запускаем новый MediaRecorder и сразу останавливаем старый (небольшой нахлёст лучше дыры).
// Где резать — решает core/chunking.js; здесь только звук.

import { note, failure } from "../core/report.js";
import { decide, isSilent } from "../core/chunking.js";
import { audioContext } from "./ears.js";

const TICK_MS = 100;
// iPhone пишет mp4 (AAC), Chrome — webm; OpenAI принимает оба.
const TYPES = ["audio/mp4", "audio/webm;codecs=opus", "audio/webm"];

function pickType() {
  return TYPES.find((t) => MediaRecorder.isTypeSupported(t)) || "";
}

/** Расширение файла по типу записи — чтобы OpenAI понял формат по имени. */
export function extension(type) {
  return type.startsWith("audio/mp4") ? "m4a" : "webm";
}

/**
 * @param {{onChunk: (c: {seq: number, startMs: number, endMs: number, cut: string, blob: Blob}) => void,
 *          onProblem: (text: string) => void}} handlers
 * @returns {Promise<{stop: () => Promise<void>, elapsedMs: () => number}>}
 */
export async function start({ onChunk, onProblem }) {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: true },
  });
  const ac = audioContext();
  await ac.resume();
  const source = ac.createMediaStreamSource(stream);
  const analyser = ac.createAnalyser();
  analyser.fftSize = 2048;
  source.connect(analyser);
  const frame = new Float32Array(analyser.fftSize);
  const type = pickType();
  const t0 = performance.now();
  const now = () => performance.now() - t0;
  let seq = 0;
  let silentSince = null;

  function open() {
    const rec = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
    const parts = [];
    const piece = { rec, parts, seq: seq++, startMs: now() };
    rec.ondataavailable = (e) => {
      if (e.data.size) parts.push(e.data);
    };
    rec.onerror = (e) => failure(`запись: кусок ${piece.seq}`, e.error || e);
    piece.stopped = new Promise((resolve) => {
      rec.onstop = resolve;
    });
    rec.start();
    return piece;
  }

  async function close(piece, cut, endMs) {
    piece.rec.stop();
    await piece.stopped;
    const blob = new Blob(piece.parts, { type: piece.rec.mimeType || type });
    note(`запись: кусок ${piece.seq} закрыт (${cut}, ${Math.round((endMs - piece.startMs) / 1000)} с, ${blob.size} байт)`);
    onChunk({ seq: piece.seq, startMs: piece.startMs, endMs, cut, blob });
  }

  let current = open();
  note(`запись: начата, формат ${current.rec.mimeType || type || "по умолчанию"}`);

  const timer = setInterval(() => {
    analyser.getFloatTimeDomainData(frame);
    let sum = 0;
    for (const v of frame) sum += v * v;
    const t = now();
    if (isSilent(Math.sqrt(sum / frame.length))) silentSince ??= t;
    else silentSince = null;
    const cut = decide(t - current.startMs, silentSince === null ? 0 : t - silentSince);
    if (cut === "keep") return;
    const prev = current;
    current = open();
    silentSince = null;
    close(prev, cut, t).catch((err) => failure(`запись: кусок ${prev.seq}`, err));
  }, TICK_MS);

  for (const track of stream.getAudioTracks()) {
    track.onended = () => {
      note("запись: микрофон отключился");
      onProblem("Микрофон отключился — запись остановлена");
    };
  }

  return {
    elapsedMs: now,
    async stop() {
      clearInterval(timer);
      try {
        await close(current, "end", now());
      } finally {
        source.disconnect();
        stream.getTracks().forEach((tr) => tr.stop());
        note("запись: остановлена");
      }
    },
  };
}
