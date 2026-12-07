// Где резать запись встречи на куски. Правила те же, что у Duo (record/ChunkBoundary.kt, SilenceMeter.kt):
// кусок не короче минуты; после минуты режем на первой паузе 0,8 с; на 90 с — режем без паузы.

const MIN_MS = 60_000;
const SILENCE_HOLD_MS = 800;
const MAX_MS = 90_000;
/** Порог тишины Duo: RMS 100 для 16-битного звука, здесь — в долях от 1. */
const SILENCE_RMS = 100 / 32768;

export function isSilent(rms) {
  return rms < SILENCE_RMS;
}

/**
 * @param {number} lengthMs длина текущего куска
 * @param {number} silentRunMs сколько уже длится тишина
 * @returns {"keep"|"silence"|"forced"}
 */
export function decide(lengthMs, silentRunMs) {
  if (lengthMs >= MIN_MS && silentRunMs >= SILENCE_HOLD_MS) return "silence";
  if (lengthMs >= MAX_MS) return "forced";
  return "keep";
}
