// Экран: показывает состояние и передаёт нажатия. Решения — в core/turn.js и core/layout.js.

import * as report from "../core/report.js";
import * as keys from "../core/keystore.js";
import * as layouts from "../core/layout.js";
import * as turns from "../core/turn.js";
import { LANGS, nameOf } from "../core/languages.js";
import * as ears from "../audio/ears.js";
import * as session from "../translate/session.js";
import * as meetingView from "./meeting.js";
import { holdScreen } from "./wake.js";

const $ = (id) => document.getElementById(id);

let layout = layouts.load();
let turn = turns.IDLE;
let mode = "translate";
let meetingBusy = false;

function setState(el, text, kind) {
  el.textContent = text;
  el.className = `${el.classList[0] || "state"} ${kind || ""}`.trim();
}

// --- отрисовка ---
function render() {
  for (const side of layouts.SIDES) {
    const btn = $(`press-${side}`);
    const mine = turn.active === side;
    btn.disabled = !turns.enabled(turn, side);
    btn.classList.toggle("stop", mine && turn.phase === "speaking");
    btn.classList.toggle("waiting", mine && turn.phase === "connecting");
    btn.classList.toggle("pulse", mine && turn.phase === "speaking");
    btn.querySelector(".label").textContent = mine ? "" : layout[side].lang.toUpperCase();
    const to = layouts.other(side);
    btn.setAttribute(
      "aria-label",
      mine
        ? `Остановить перевод с ${nameOf(layout[side].lang)}`
        : `${nameOf(layout[side].lang)} говорит, перевод на ${nameOf(layout[to].lang)}`,
    );
    $(`ear-${side}`).textContent = `слышит: ${ears.earName(layout[side].ear)} ухо`;
    const select = $(`lang-${side}`);
    select.value = layout[side].lang;
    select.disabled = turn.active !== null || meetingBusy;
  }
  const busy = turn.active !== null || meetingBusy;
  $("caption").classList.toggle("active", turn.active !== null);
  $("open-settings").disabled = busy;
  for (const m of ["translate", "meeting"]) {
    $(`mode-${m}`).setAttribute("aria-pressed", String(mode === m));
    $(`mode-${m}`).disabled = busy;
    $(`view-${m}`).hidden = mode !== m;
  }
  $("ears-text").textContent =
    `${nameOf(layout.L.lang)} — ${ears.earName(layout.L.ear)} ухо, ${nameOf(layout.R.lang)} — ${ears.earName(layout.R.ear)} ухо.`;
}

function status(text, kind) {
  setState($("status"), text, kind);
}

function showIdleStatus() {
  if (mode === "meeting") meetingView.showStatus();
  else if (keys.read()) status("Готово", "ok");
  else status("Нет ключа — откройте настройки", "bad");
}

// --- языки ---
for (const side of layouts.SIDES) {
  const select = $(`lang-${side}`);
  for (const l of LANGS) select.add(new Option(l.name, l.code));
  select.onchange = () => {
    layout = layouts.withLang(layout, side, select.value);
    layouts.save(layout);
    report.note(`язык стороны ${side}: ${select.value}`);
    render();
  };
}

// --- главные кнопки ---
const ui = {
  phase(p) {
    turn = { ...turn, phase: p };
    status(p === "connecting" ? "Подключаюсь…" : "Говорите", p === "speaking" ? "ok" : "");
    render();
  },
  caption(delta) {
    $("caption-text").textContent += delta;
    $("caption").scrollTop = $("caption").scrollHeight;
  },
  problem(text) {
    session.stop();
    finish();
    status(text, "bad");
  },
};

function finish() {
  turn = turns.IDLE;
  holdScreen(false);
  render();
}

for (const side of layouts.SIDES) {
  $(`press-${side}`).onclick = () => {
    const d = turns.press(turn, layout, side);
    if (d.type === "stop") {
      session.stop();
      finish();
      showIdleStatus();
    } else if (d.type === "same-language") {
      status("У сторон одинаковый язык — выберите разные", "bad");
    } else if (d.type === "start") {
      const key = keys.read();
      if (!key) {
        status("Нет ключа — откройте настройки", "bad");
        $("settings").showModal();
        return;
      }
      turn = { active: side, phase: "connecting" };
      $("caption-text").textContent = "";
      holdScreen(true);
      render();
      session.start({ key, from: d.from, to: d.to, ear: d.ear }, ui);
    }
  };
}

// --- настройки ---
$("open-settings").onclick = () => {
  setState($("key-state"), keys.read() ? "Ключ сохранён на этом телефоне." : "Ключа нет.", keys.read() ? "ok" : "");
  $("settings").showModal();
};
$("settings").addEventListener("close", showIdleStatus);

$("key-save").onclick = () => {
  const k = $("key").value;
  if (!keys.looksValid(k)) {
    setState($("key-state"), "Это не похоже на ключ OpenAI (начинается с sk-).", "bad");
    return;
  }
  const ok = keys.save(k);
  $("key").value = "";
  report.note(ok ? "ключ: сохранён" : "ключ: НЕ сохранился (хранилище браузера закрыто)");
  setState($("key-state"), ok ? "Ключ сохранён на этом телефоне." : "Не сохранился — см. журнал.", ok ? "ok" : "bad");
};
$("key-forget").onclick = () => {
  keys.forget();
  report.note("ключ: удалён");
  setState($("key-state"), "Ключ удалён.", "");
};

$("ears-swap").onclick = () => {
  layout = layouts.swapEars(layout);
  layouts.save(layout);
  report.note("уши поменяны");
  render();
};
$("ears-check").onclick = async () => {
  setState($("ears-state"), "Играет…", "");
  const ok = await ears.check(layout);
  setState(
    $("ears-state"),
    ok ? "Каждый должен услышать фразу на своём языке в своём наушнике." : "Не удалось проиграть — см. журнал.",
    ok ? "" : "bad",
  );
};

report.subscribe(() => { $("report").textContent = report.text(); });
$("report-copy").onclick = async () => {
  try {
    await navigator.clipboard.writeText(report.text());
    $("report-copy").textContent = "Скопировано ✓";
  } catch (err) {
    report.failure("копирование журнала", err);
    $("report-copy").textContent = "Не скопировалось — выделите текст вручную";
  }
};

// --- режимы ---
for (const m of ["translate", "meeting"]) {
  $(`mode-${m}`).onclick = () => {
    mode = m;
    report.note(`режим: ${m}`);
    render();
    showIdleStatus();
  };
}

meetingView.mount({
  langs: () => [layout.L.lang, layout.R.lang],
  status,
  busy(on) {
    meetingBusy = on;
    render();
  },
  openSettings: () => $("open-settings").click(),
  show() {
    mode = "meeting";
    report.note("режим: meeting (восстановлена прошлая запись)");
    render();
    showIdleStatus();
  },
});

render();
showIdleStatus();
