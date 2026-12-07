// Стенограмма встречи. Текст модели не правим и куски не «склеиваем»: показываем границы
// (как Duo, record/MeetingDocument.kt). Кусок после резки без паузы — «продолжение».

import { nameOf } from "./languages.js";

const pad = (n) => String(n).padStart(2, "0");

export function create(startedAt, langs) {
  return { startedAt, langs: [...new Set(langs)], pieces: [] };
}

/** @param {{seq: number, startMs: number, endMs: number, cut: string}} p */
export function add(m, { seq, startMs, endMs, cut }) {
  m.pieces.push({ seq, startMs, endMs, cut, status: "pending", text: "" });
}

function find(m, seq) {
  const p = m.pieces.find((x) => x.seq === seq);
  if (!p) throw new Error(`стенограмма: кусок ${seq} не найден`);
  return p;
}

export function done(m, seq, text) {
  const p = find(m, seq);
  p.status = "done";
  p.text = text;
}

/** Кусок снова отдан на расшифровку. */
export function retrying(m, seq) {
  find(m, seq).status = "pending";
}

export function failed(m, seq) {
  find(m, seq).status = "failed";
}

export function counts(m) {
  const by = (s) => m.pieces.filter((p) => p.status === s).length;
  return { total: m.pieces.length, done: by("done"), failed: by("failed"), pending: by("pending") };
}

/** Куски по порядку записи; continues — предыдущий кусок отрезан без паузы. */
export function ordered(m) {
  const list = [...m.pieces].sort((a, b) => a.seq - b.seq);
  return list.map((p, i) => ({ ...p, continues: i > 0 && list[i - 1].cut === "forced" }));
}

export function clock(ms) {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const mmss = `${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
  return h ? `${h}:${mmss}` : mmss;
}

function stamp(d, sep) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}${sep}${pad(d.getHours())}${sep === " " ? ":" : ""}${pad(d.getMinutes())}`;
}

export function toText(m) {
  const c = counts(m);
  const head = [
    `# Запись встречи — ${stamp(m.startedAt, " ")}`,
    `Языки: ${m.langs.map(nameOf).join(", ")}`,
    `Кусков: ${c.total}, расшифровано: ${c.done}${c.failed ? `, не расшифровано: ${c.failed}` : ""}`,
    "",
  ];
  const body = ordered(m).map((p) => {
    const when = `[${clock(p.startMs)}–${clock(p.endMs)}]`;
    if (p.status === "done") return `${when}${p.continues ? " (продолжение)" : ""}\n${p.text}\n`;
    if (p.status === "failed") return `${when} НЕ РАСШИФРОВАНО\n`;
    return `${when} ещё расшифровывается\n`;
  });
  return [...head, ...body].join("\n");
}

export function fileName(m) {
  return `transley-zapis-${stamp(m.startedAt, "-")}.md`;
}
