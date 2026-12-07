// Расшифровка одного куска записи. Запрос — как у Duo (transcribe/TranscriptionRequest.kt):
// модель gpt-transcribe, языки списком languages[]; одиночное language не посылаем никогда
// (у gpt-transcribe оно заменено списком, вместе их слать нельзя).

import { post } from "./http.js";
import { failure } from "../core/report.js";

const ENDPOINT = "https://api.openai.com/v1/audio/transcriptions";
const MODEL = "gpt-transcribe";
/** Паузы перед повторами, если сеть или OpenAI подвели. */
const RETRY_DELAYS_MS = [3_000, 10_000, 30_000];

export function transcriptionForm(audio, fileName, langs) {
  const form = new FormData();
  form.append("file", audio, fileName);
  form.append("model", MODEL);
  form.append("response_format", "json");
  for (const l of new Set(langs)) form.append("languages[]", l);
  return form;
}

async function once(key, audio, fileName, langs) {
  const res = await post(
    ENDPOINT,
    { Authorization: `Bearer ${key}` },
    transcriptionForm(audio, fileName, langs),
    "расшифровка",
  );
  const body = await res.json();
  if (typeof body.text !== "string") throw new Error("расшифровка: в ответе нет text");
  return body.text;
}

/** Расшифровать с повторами; после последней неудачи — бросает ошибку. */
export async function transcribe(key, audio, fileName, langs) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await once(key, audio, fileName, langs);
    } catch (err) {
      if (attempt >= RETRY_DELAYS_MS.length) throw err;
      failure(`${fileName}, повтор ${attempt + 1} через ${RETRY_DELAYS_MS[attempt] / 1000} с`, err);
      await new Promise((r) => {
        setTimeout(r, RETRY_DELAYS_MS[attempt]);
      });
    }
  }
}
