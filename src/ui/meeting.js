// Экран записи встречи: кнопка записи, текст по кускам, сохранение файла.
// Решения — в core/meeting.js и core/chunking.js; здесь только показ и нажатия.

import * as report from "../core/report.js";
import * as keys from "../core/keystore.js";
import * as meeting from "../core/meeting.js";
import * as recorder from "../audio/recorder.js";
import * as store from "../core/meetingstore.js";
import { transcribe } from "../translate/transcribe.js";
import { createFlow } from "../core/meetingflow.js";
import { holdScreen } from "./wake.js";

const $ = (id) => document.getElementById(id);

let hooks = null;
let ticker = null;
const flow = createFlow({ store, recorder, transcribe, readKey: keys.read, onChange: () => render() });

/** @param {{langs: () => string[], status: (t: string, k?: string) => void, busy: (on: boolean) => void,
 *           openSettings: () => void, show: () => void}} h */
export async function mount(h) {
  hooks = h;
  $("rec").onclick = () => (flow.recording() ? stop() : begin());
  $("meeting-save").onclick = save;
  $("meeting-retry").onclick = retryFailed;
  window.addEventListener("beforeunload", (e) => {
    const m = flow.current();
    if (flow.recording() || (m && !m.saved)) e.preventDefault();
  });
  render();
  if (await flow.restore()) hooks.show();
  render();
}

export function showStatus() {
  const m = flow.current();
  if (flow.warning()) hooks.status(flow.warning(), "bad");
  else if (flow.recording()) {
    const c = meeting.counts(m);
    hooks.status(`Идёт запись · расшифровано ${c.done} из ${c.total}`, "ok");
  } else if (m) {
    const c = meeting.counts(m);
    const tail = c.pending ? `, ещё ${c.pending} в работе` : c.failed ? `, не вышло: ${c.failed}` : "";
    hooks.status(`Расшифровано ${c.done} из ${c.total}${tail}`, c.failed ? "bad" : "ok");
  } else if (keys.read()) hooks.status("Готово к записи", "ok");
  else hooks.status("Нет ключа — откройте настройки", "bad");
}

async function begin() {
  if (!keys.read()) {
    hooks.status("Нет ключа — откройте настройки", "bad");
    hooks.openSettings();
    return;
  }
  const m = flow.current();
  if (m && !m.saved && !confirm("Прошлая запись не сохранена. Начать новую? Старый текст пропадёт.")) return;
  $("rec").disabled = true;
  hooks.busy(true);
  try {
    await flow.begin(hooks.langs(), (text) => {
      finish();
      hooks.status(text, "bad");
    });
  } catch (err) {
    report.failure("запись: старт", err);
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
  await flow.stop();
  finish();
}

/** Запись кончилась — по кнопке или потому что пропал микрофон. */
function finish() {
  clearInterval(ticker);
  holdScreen(false);
  hooks.busy(false);
}

function retryFailed() {
  if (!keys.read()) return hooks.openSettings();
  flow.retryFailed();
}

async function save() {
  const m = flow.current();
  const name = meeting.fileName(m);
  const file = new File([meeting.toText(m)], name, { type: "text/plain" });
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
    flow.markSaved();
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
  const m = flow.current();
  $("rec-time").textContent = flow.recording()
    ? `идёт запись ${meeting.clock(flow.elapsedMs())}`
    : m && m.pieces.length
      ? `записано ${meeting.clock(Math.max(...m.pieces.map((p) => p.endMs)))}`
      : "нажмите и положите телефон";
}

function line(className, text) {
  const p = document.createElement("p");
  p.className = className;
  p.textContent = text;
  return p;
}

function renderText() {
  const box = $("meeting-text");
  const m = flow.current();
  box.replaceChildren();
  if (!m || !m.pieces.length) {
    box.append(
      line(
        "caption-hint",
        flow.recording() ? "Текст появляется кусками, примерно раз в минуту." : "Здесь появится текст встречи.",
      ),
    );
    return;
  }
  if (m.interrupted) {
    box.append(line("caption-hint", "Запись оборвалась: страница закрылась. Сохранённое — ниже, конец (до 1,5 мин) потерян."));
  }
  for (const p of meeting.ordered(m)) {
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
  if (flow.recording()) box.scrollTop = box.scrollHeight;
}

function render() {
  if (!hooks) return;
  const on = flow.recording();
  const btn = $("rec");
  btn.disabled = flow.stopping();
  btn.classList.toggle("stop", on);
  btn.classList.toggle("pulse", on);
  btn.querySelector(".label").textContent = on ? "" : "REC";
  btn.setAttribute("aria-label", on ? "Остановить запись" : "Начать запись встречи");
  const m = flow.current();
  $("meeting-save").disabled = on || !m || !m.pieces.length;
  $("meeting-retry").hidden = !flow.canRetry();
  renderTime();
  renderText();
  showStatus();
}
