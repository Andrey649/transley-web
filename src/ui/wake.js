// Экран не гаснет, пока идёт перевод или запись. Одно место для всех режимов.
// iPhone снимает удержание, когда страница уходит с экрана, — при возврате берём снова.

import { failure } from "../core/report.js";

let wanted = false;
let wake = null;

async function apply() {
  try {
    if (wanted && !wake && "wakeLock" in navigator) {
      wake = await navigator.wakeLock.request("screen");
      wake.addEventListener("release", () => {
        wake = null;
      });
    }
    if (!wanted && wake) await wake.release();
  } catch (err) {
    failure("экран: удержание", err);
  }
}

export function holdScreen(on) {
  wanted = on;
  apply();
}

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") apply();
});
