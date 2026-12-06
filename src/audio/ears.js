// Звук по ушам. Web Audio разводит через ChannelMerger: вход 0 — левый канал, вход 1 — правый.
// Здесь только звук: что и куда играть, решают выше.

import { note, failure } from "../core/report.js";

const CHANNEL = { left: 0, right: 1 };
const EAR_NAME = { left: "левое", right: "правое" };

let ctx = null;
const buffers = new Map();

/** Один AudioContext на страницу; iPhone разрешает его только после нажатия. */
export function audioContext() {
  if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
  return ctx;
}

export function earName(ear) {
  return EAR_NAME[ear];
}

/** Звук только в одно ухо: второй вход смесителя пуст и даёт тишину. */
function toOneEar(node, ear) {
  const ac = audioContext();
  const merger = ac.createChannelMerger(2);
  node.connect(merger, 0, CHANNEL[ear]);
  merger.connect(ac.destination);
  return merger;
}

async function sample(lang) {
  const url = new URL(`./sound/${lang}.m4a`, import.meta.url);
  if (buffers.has(lang)) return buffers.get(lang);
  const data = await (await fetch(url)).arrayBuffer();
  const buf = await audioContext().decodeAudioData(data);
  buffers.set(lang, buf);
  return buf;
}

/**
 * Проверка: каждая сторона по очереди слышит фразу на своём языке в своём ухе.
 * @returns {Promise<boolean>} true — проиграно.
 */
export async function check(layout) {
  try {
    const ac = audioContext();
    await ac.resume();
    let t = ac.currentTime + 0.15;
    for (const side of ["L", "R"]) {
      const { lang, ear } = layout[side];
      const src = ac.createBufferSource();
      src.buffer = await sample(lang);
      toOneEar(src, ear);
      src.start(t);
      t += src.buffer.duration + 0.4;
    }
    note(`проверка звука: ${layout.L.lang} → ${EAR_NAME[layout.L.ear]}, ${layout.R.lang} → ${EAR_NAME[layout.R.ear]}, выход ${ac.destination.channelCount} кан.`);
    return true;
  } catch (err) {
    failure("проверка звука", err);
    return false;
  }
}

/**
 * Удалённую дорожку перевода — в одно ухо. Немой audio-элемент держим живым:
 * без него Safari иногда не запускает поток удалённой дорожки.
 * @returns {{stop: () => void}}
 */
export function route(stream, ear) {
  const holder = new Audio();
  holder.autoplay = true;
  holder.playsInline = true;
  holder.muted = true;
  holder.srcObject = stream;
  holder.play().catch((err) => failure("перевод: немой плеер", err));
  const merger = toOneEar(audioContext().createMediaStreamSource(stream), ear);
  return {
    stop() {
      merger.disconnect();
      holder.pause();
      holder.srcObject = null;
    },
  };
}
