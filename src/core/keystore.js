// Ключ OpenAI. Живёт только в памяти этого браузера (localStorage этого сайта).

import { failure } from "./report.js";

const NAME = "transley.openai_key";

export function read() {
  try {
    return localStorage.getItem(NAME) || "";
  } catch (err) {
    failure("ключ: чтение", err);
    return "";
  }
}

/** @returns true, если ключ сохранён и читается обратно. */
export function save(key) {
  try {
    localStorage.setItem(NAME, key.trim());
    return read() === key.trim();
  } catch (err) {
    failure("ключ: запись", err);
    return false;
  }
}

export function forget() {
  try {
    localStorage.removeItem(NAME);
  } catch (err) {
    failure("ключ: удаление", err);
  }
}

/** Похоже ли на ключ OpenAI. Не проверка доступа — только защита от опечатки. */
export function looksValid(key) {
  return /^sk-[A-Za-z0-9_\-]{20,}$/.test(key.trim());
}
