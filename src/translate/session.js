// Один ход перевода: страница сама, ключом владельца телефона, берёт у OpenAI одноразовый
// пропуск и подключается к gpt-realtime-translate через WebRTC. Своего сервера нет.
//
// Порядок: пропуск (client_secrets) → микрофон → WebRTC-предложение → ответ OpenAI.
// Перевод приходит звуковой дорожкой, его текст — по каналу oai-events.

import { note, failure } from "../core/report.js";
import { audioContext, route, earName } from "../audio/ears.js";

const API = "https://api.openai.com/v1/realtime/translations";
const MODEL = "gpt-realtime-translate";
const PASS_SECONDS = 600;

let pc = null;
let mic = null;
let sound = null;
let generation = 0;

/** Тело запроса пропуска. Отдельно — чтобы правило «язык перевода — язык слушающего» проверял тест. */
export function passRequest(to) {
  return {
    expires_after: { anchor: "created_at", seconds: PASS_SECONDS },
    session: {
      model: MODEL,
      audio: {
        input: { noise_reduction: { type: "near_field" } },
        output: { language: to },
      },
    },
  };
}

async function post(url, headers, body, what) {
  let res;
  try {
    res = await fetch(url, { method: "POST", headers, body });
  } catch (err) {
    // fetch падает без ответа: нет сети или браузер не пустил запрос.
    throw new Error(`${what}: запрос не дошёл (${err.name}: ${err.message})`);
  }
  if (!res.ok) throw new Error(`${what}: OpenAI ответил ${res.status} ${await safeText(res)}`);
  return res;
}

async function safeText(res) {
  try {
    return (await res.text()).slice(0, 300);
  } catch (err) {
    return `(тело ответа не прочитано: ${err.name})`;
  }
}

/**
 * @param {{key: string, from: string, to: string, ear: string}} p
 * @param {{phase: (p: string) => void, caption: (d: string) => void, problem: (t: string) => void}} ui
 */
export async function start({ key, from, to, ear }, ui) {
  const my = ++generation;
  // Нажали «стоп», пока шло подключение: ход уже не наш — бросаем его тихо.
  const cancelled = () => my !== generation;
  try {
    await audioContext().resume();
    ui.phase("connecting");
    const passRes = await post(
      `${API}/client_secrets`,
      { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      JSON.stringify(passRequest(to)),
      "пропуск",
    );
    const pass = (await passRes.json()).value;
    if (!pass) throw new Error("пропуск: в ответе нет поля value");
    if (cancelled()) return;

    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    if (cancelled()) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    mic = stream;

    const conn = new RTCPeerConnection();
    pc = conn;
    conn.ontrack = (e) => {
      if (cancelled()) return;
      sound = route(e.streams[0] || new MediaStream([e.track]), ear);
      note(`перевод: звук пошёл в ${earName(ear)} ухо`);
    };
    conn.onconnectionstatechange = () => {
      if (cancelled()) return;
      note(`перевод: соединение ${conn.connectionState}`);
      if (conn.connectionState === "failed" || conn.connectionState === "disconnected") {
        ui.problem("Связь с OpenAI прервалась");
      }
    };
    stream.getTracks().forEach((t) => conn.addTrack(t, stream));

    const events = conn.createDataChannel("oai-events");
    events.onmessage = (e) => {
      if (!cancelled()) onEvent(e.data, ui);
    };

    const offer = await conn.createOffer();
    await conn.setLocalDescription(offer);
    const answer = await post(
      `${API}/calls`,
      { Authorization: `Bearer ${pass}`, "Content-Type": "application/sdp" },
      offer.sdp,
      "соединение",
    );
    const sdp = await answer.text();
    if (cancelled()) return;
    await conn.setRemoteDescription({ type: "answer", sdp });
    note(`перевод: ${from} → ${to}, подключено`);
    ui.phase("speaking");
  } catch (err) {
    if (cancelled()) {
      note(`перевод: подключение прервано остановкой (${err.name})`);
      return;
    }
    failure("перевод", err);
    ui.problem(`Не получилось: ${err.message}`);
  }
}

function onEvent(raw, ui) {
  let ev;
  try {
    ev = JSON.parse(raw);
  } catch (err) {
    failure("перевод: событие не читается", err);
    return;
  }
  if (ev.type === "session.output_transcript.delta") ui.caption(ev.delta || "");
  else if (ev.type === "error") {
    note(`перевод: ошибка OpenAI ${JSON.stringify(ev.error || ev).slice(0, 300)}`);
    ui.problem("OpenAI сообщил об ошибке — подробности в журнале");
  } else if (ev.type === "session.created" || ev.type === "session.closed") note(`перевод: ${ev.type}`);
}

export function stop() {
  generation++;
  if (sound) sound.stop();
  if (mic) mic.getTracks().forEach((t) => t.stop());
  if (pc) pc.close();
  if (pc || mic) note("перевод: остановлено");
  pc = mic = sound = null;
}
