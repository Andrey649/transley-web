// Правило запроса расшифровки — как в Duo: модель gpt-transcribe, языки списком languages[], одиночного language нет.
import { test } from "node:test";
import assert from "node:assert/strict";
import { transcriptionForm } from "../src/translate/transcribe.js";

test("запрос несёт модель, json и языки встречи без повторов", () => {
  const form = transcriptionForm(new Blob(["x"], { type: "audio/mp4" }), "kusok-0.m4a", ["ru", "de", "ru"]);
  assert.equal(form.get("model"), "gpt-transcribe");
  assert.equal(form.get("response_format"), "json");
  assert.deepEqual(form.getAll("languages[]"), ["ru", "de"]);
  assert.equal(form.has("language"), false);
  assert.equal(form.has("languages"), false);
  assert.equal(form.get("file").name, "kusok-0.m4a");
});
