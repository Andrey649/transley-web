// Языки, которые можно выбрать на сторонах. Одно место: и выбор на экране,
// и язык перевода для OpenAI, и фраза для проверки звука берутся отсюда.

export const LANGS = [
  { code: "ru", name: "Русский" },
  { code: "it", name: "Italiano" },
  { code: "de", name: "Deutsch" },
  { code: "en", name: "English" },
];

export function isLang(code) {
  return LANGS.some((l) => l.code === code);
}

export function nameOf(code) {
  const l = LANGS.find((x) => x.code === code);
  return l ? l.name : code;
}
