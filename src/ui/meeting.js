// Экран записи встречи: кнопка записи, текст по кускам, сохранение файла.
// Решения — в core/meeting.js и core/chunking.js; здесь только показ и нажатия.

import * as report from "../core/report.js";
import * as keys from "../core/keystore.js";
import * as meeting from "../core/meeting.js";
import * as recorder from "../audio/recorder.js";
import { transcribe } from "../translate/transcribe.js";
import { holdScreen } from "./wake.js";

const $ = (id) => document.getElementById(id);

let hooks = null;
let current = null; // стенограмма последней записи
let saved = true;
let rec = null; // идущая запись
let stopping = false;
let ticker = null;
const blobs = new Map(); // звук кусков, которые не расшифровались, — для повтора

/** @param {{langs: () => string[], status: (t: string, k?: string) => void, busy: (on: boolean) => void, openSettings: () => void}} h */
export function mount(h) {
  hooks = h;
  $("rec").onclick = () => (rec ? stop() : begin());
  $("meeting-save").onclick = save;
  $("meeting-retry").onclick = retryFailed;
  window.addEventListener("beforeunload", (e) => {
    if (rec || (current && !saved)) e.preventDefault();
  });
  render();
}

export function showStatus() {
  if (rec) {
    const c = meeting.counts(current);
    hooks.status(`Идёт запись · расшифровано ${c.done} из ${c.total}`, "ok");
  } else if (current) {
    const c = meeting.counts(current);
    const tail = c.pending ? `, ещё ${c.pending} в работе` : c.failed ? `, не вышло: ${c.failed}` : "";
    hooks.status(`Расшифровано ${c.done} из ${c.total}${tail}`, c.failed ? "bad" : "ok");
  } else if (keys.read()) hooks.status("Готово к записи", "ok");
  else hooks.status("Нет ключа — откройте настройки", "bad");
}

async function begin() {
  const key = keys.read();
  if (!key) {
    hooks.status("Нет ключа — откройте настройки", "bad");
    hooks.openSettings();
    return;
  }
  if (current && !saved && !confirm("Прошлая запись не сохранена. Начать новую? Старый текст пропадёт.")) return;
  const m = meeting.create(new Date(), hooks.langs());
  current = m;
  saved = false;
  blobs.clear();
  $("rec").disabled = true;
  hooks.busy(true);
  try {
    rec = await recorder.start({
      onChunk: (c) => piece(key, m, c),
      onProblem: (text) => stop().then(() => hooks.status(text, "bad")),
    });
  } catch (err) {
    report.failure("запись: старт", err);
    current = null;
    hooks.busy(false);
    render();
    hooks.status(`Запись не началась: ${err.message}`, "bad");
    return;
  }
  holdScreen(true);
  ticker = setInterval(renderTime, 1000);
  render();
}

async function stop() {
  if (!rec || stopping) return;
  stopping = true;
  clearInterval(ticker);
  try {
    await rec.stop();
  } catch (err) {
    report.failure("запись: остановка", err);
  }
  rec = null;
  stopping = false;
  holdScreen(false);
  hooks.busy(false);
  render();
}

function fileOf(c) {
  return `kusok-${c.seq}.${recorder.extension(c.blob.type)}`;
}

async function piece(key, m, c) {
  meeting.add(m, c);
  render();
  await decode(key, m, c);
}

async function decode(key, m, c) {
  try {
    meeting.done(m, c.seq, await transcribe(key, c.blob, fileOf(c), m.langs));
    blobs.delete(c.seq);
  } catch (err) {
    report.failure(`расшифровка куска ${c.seq}`, err);
    meeting.failed(m, c.seq);
    blobs.set(c.seq, c);
  }
  if (m === current) render();
}

function retryFailed() {
  const key = keys.read();
  if (!key) return hooks.openSettings();
  const m = current;
  for (const c of blobs.values()) {
    meeting.retrying(m, c.seq);
    decode(key, m, c);
  }
  render();
}

async function save() {
  const name = meeting.fileName(current);
  const file = new File([meeting.toText(current)], name, { type: "text/plain" });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: name });
    } else {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(file);
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
    }
    saved = true;
    report.note(`стенограмма: сохранена ${name}`);
    hooks.status("Сохранено", "ok");
  } catch (err) {
    if (err.name === "AbortError") {
      report.note("стенограмма: сохранение отменено");
      return;
    }
    report.failure("стенограмма: сохранение", err);
    hooks.status("Не сохранилось — см. журнал", "bad");
  }
}

function renderTime() {
  $("rec-time").textContent = rec
    ? `идёт запись ${meeting.clock(rec.elapsedMs())}`
    : current && current.pieces.length
      ? `записано ${meeting.clock(Math.max(...current.pieces.map((p) => p.endMs)))}`
      : "нажмите и положите телефон";
}

function renderText() {
  const box = $("meeting-text");
  box.replaceChildren();
  if (!current || !current.pieces.length) {
    const hint = document.createElement("p");
    hint.className = "caption-hint";
    hint.textContent = rec
      ? "Текст появляется кусками, примерно раз в минуту."
      : "Здесь появится текст встречи.";
    box.append(hint);
    return;
  }
  for (const p of meeting.ordered(current)) {
    const row = document.createElement("p");
    row.className = `piece ${p.status}`;
    const when = document.createElement("span");
    when.className = "when";
    when.textContent = `${meeting.clock(p.startMs)}${p.continues ? " · продолжение" : ""}`;
    const body = document.createElement("span");
    body.textContent =
      p.status === "done" ? p.text : p.status === "failed" ? "не расшифровано" : "расшифровывается…";
    row.append(when, body);
    box.append(row);
  }
  if (rec) box.scrollTop = box.scrollHeight;
}

function render() {
  const btn = $("rec");
  btn.disabled = stopping;
  btn.classList.toggle("stop", rec !== null);
  btn.classList.toggle("pulse", rec !== null);
  btn.querySelector(".label").textContent = rec ? "" : "REC";
  btn.setAttribute("aria-label", rec ? "Остановить запись" : "Начать запись встречи");
  const has = current !== null && current.pieces.length > 0;
  $("meeting-save").disabled = rec !== null || !has;
  $("meeting-retry").hidden = rec !== null || blobs.size === 0;
  renderTime();
  renderText();
  showStatus();
}
