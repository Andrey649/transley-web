// Ход: кто сейчас говорит. Решает, что значит нажатие на кнопку стороны.
// Только решение — без звука, сети и экрана.
//
// Нажали свою кнопку, когда никто не говорит — начать перевод с языка этой стороны
// на язык другой; звук идёт в ухо другой стороны (её человек слушает).
// Нажали ту же кнопку ещё раз — остановить. Пока говорит одна сторона, кнопка
// другой не запускает ничего: сначала остановить текущий перевод.

import { other } from "./layout.js";

export const IDLE = Object.freeze({ active: null, phase: "idle" });

/** phase: idle — никто; connecting — подключаемся; speaking — идёт перевод. */
export function press(turn, layout, side) {
  if (turn.active === null) {
    const to = other(side);
    if (layout[side].lang === layout[to].lang) return { type: "same-language" };
    return { type: "start", side, from: layout[side].lang, to: layout[to].lang, ear: layout[to].ear };
  }
  if (turn.active === side) return { type: "stop" };
  return { type: "busy", active: turn.active };
}

export function enabled(turn, side) {
  return turn.active === null || turn.active === side;
}
