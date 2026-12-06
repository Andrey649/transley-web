// Журнал. Единственное место, куда пишутся события страницы.
// Ключ и звук сюда не попадают никогда: пишем только что делали и чем кончилось.

const lines = [];
const started = Date.now();
let onChange = () => {};

function stamp() {
  const s = ((Date.now() - started) / 1000).toFixed(1).padStart(6, " ");
  return `+${s}s`;
}

/** Записать событие. Сбой — это тоже событие, его нельзя терять. */
export function note(text) {
  lines.push(`${stamp()}  ${text}`);
  onChange();
}

/** Ошибка: имя и текст, но без ключа (на всякий случай вычищаем всё похожее). */
export function failure(what, err) {
  const name = err && err.name ? err.name : "Error";
  const msg = String(err && err.message ? err.message : err).replace(/(sk|ek)-[A-Za-z0-9_\-]+/g, "$1-…");
  note(`СБОЙ ${what}: ${name}: ${msg}`);
}

export function subscribe(fn) {
  onChange = fn;
  fn();
}

export function text() {
  const head = [
    "Transley Duo (веб) — журнал",
    `время: ${new Date(started).toISOString()}`,
    `браузер: ${navigator.userAgent}`,
    `на экране «Домой»: ${navigator.standalone === true ? "да" : "нет"}`,
    "",
  ];
  return head.concat(lines).join("\n");
}
