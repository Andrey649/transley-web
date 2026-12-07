// Запрос к OpenAI с понятным текстом ошибки. Одно место для всех запросов страницы.

/** POST; при сбое — Error с тем, что именно не вышло. */
export async function post(url, headers, body, what) {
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
