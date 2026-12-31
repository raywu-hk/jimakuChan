import assert from "node:assert/strict";
import { normalizeTinyTranslatePair } from "../../js/tinytranslate_languages.ts";

export function runCantoneseAvailabilityChecks(): void {
  assert.deepEqual(normalizeTinyTranslatePair("yue-Hant-HK", "en"), {
    sourceLanguage: "yue",
    targetLanguage: "en",
  });
  assert.deepEqual(normalizeTinyTranslatePair("zh-HK", "en"), {
    sourceLanguage: "zh",
    targetLanguage: "en",
  });
  assert.deepEqual(normalizeTinyTranslatePair("zh-TW", "en"), {
    sourceLanguage: "zh",
    targetLanguage: "en",
  });
  assert.deepEqual(normalizeTinyTranslatePair("zh-CN", "en"), {
    sourceLanguage: "zh",
    targetLanguage: "en",
  });
  assert.equal(normalizeTinyTranslatePair("unsupported", "en"), null);
}
