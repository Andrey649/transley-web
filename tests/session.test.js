// Правило: язык перевода в пропуске — язык того, кто слушает.
import { test } from "node:test";
import assert from "node:assert/strict";
import { passRequest } from "../src/translate/session.js";

test("пропуск просит перевод на язык слушающего и модель перевода", () => {
  const body = passRequest("it");
  assert.equal(body.session.audio.output.language, "it");
  assert.equal(body.session.model, "gpt-realtime-translate");
  assert.ok(body.expires_after.seconds <= 600);
});
