// Раскладка: две стороны, у каждой свой язык и своё ухо наушников.
// Человек на стороне говорит на её языке и слышит перевод в её ухе.
// Хранится в этом браузере; сбой хранилища пишется в журнал, раскладка берётся по умолчанию.

import { failure } from "./report.js";
import { isLang } from "./languages.js";

const NAME = "transley.layout";
export const SIDES = ["L", "R"];
export const DEFAULT = Object.freeze({
  L: Object.freeze({ lang: "ru", ear: "left" }),
  R: Object.freeze({ lang: "it", ear: "right" }),
});

export function other(side) {
  return side === "L" ? "R" : "L";
}

/** Проверка прочитанного: всё, что не похоже на раскладку, заменяется значением по умолчанию. */
export function normalize(raw) {
  const ok = raw && SIDES.every((s) => raw[s] && isLang(raw[s].lang) && ["left", "right"].includes(raw[s].ear));
  if (!ok || raw.L.ear === raw.R.ear) return structuredClone(DEFAULT);
  return { L: { lang: raw.L.lang, ear: raw.L.ear }, R: { lang: raw.R.lang, ear: raw.R.ear } };
}

export function load() {
  try {
    const text = localStorage.getItem(NAME);
    return normalize(text ? JSON.parse(text) : null);
  } catch (err) {
    failure("раскладка: чтение", err);
    return structuredClone(DEFAULT);
  }
}

export function save(layout) {
  try {
    localStorage.setItem(NAME, JSON.stringify(layout));
  } catch (err) {
    failure("раскладка: запись", err);
  }
}

export function withLang(layout, side, lang) {
  return { ...layout, [side]: { ...layout[side], lang } };
}

/** Поменять уши местами: левое становится правым у обеих сторон. */
export function swapEars(layout) {
  return { L: { ...layout.L, ear: layout.R.ear }, R: { ...layout.R, ear: layout.L.ear } };
}
