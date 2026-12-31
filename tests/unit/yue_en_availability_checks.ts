/**
 * Test script to check yue ↔ en availability and language normalization
 * Usage: npm run test:fast
 */

import assert from "node:assert/strict";
import { readTypeScript } from "../helpers/read_typescript.ts";
export async function runCantoneseAvailabilityChecks(): Promise<void> {
  console.log("=== Testing yue ↔ en Availability Logic & Normalization ===\n");

  // 1. Test language code normalization in jimakuChan
  const chromeTranslatorSource = await readTypeScript(
    new URL("../../js/chrome_translator.ts", import.meta.url),
  );
  const translatorSource = await readTypeScript(new URL("../../js/translator.ts", import.meta.url));

  globalThis.window = { setInterval, clearInterval };
  globalThis.self = globalThis;
  eval(chromeTranslatorSource);
  eval(translatorSource);

  const translator = new window.JimakuTranslator();

  console.log("1. Checking jimakuChan language normalization:");
  const normalizations = [
    ["yue-Hant-HK", window.chromeTranslator.normalizeLanguageCode("yue-Hant-HK"), "yue"],
    ["zh-HK", window.chromeTranslator.normalizeLanguageCode("zh-HK"), "zh-Hant"],
    ["zh-TW", window.chromeTranslator.normalizeLanguageCode("zh-TW"), "zh-Hant"],
    ["zh-CN", window.chromeTranslator.normalizeLanguageCode("zh-CN"), "zh"],
    ["en", window.chromeTranslator.normalizeLanguageCode("en"), "en"],
    ["ja", window.chromeTranslator.normalizeLanguageCode("ja"), "ja"],
  ];

  for (const [input, actual, expected] of normalizations) {
    assert.equal(
      actual,
      expected,
      `normalizeLanguageCode('${input}') should be '${expected}', got '${actual}'`,
    );
    console.log(`  ✓ ${input.padEnd(12)} -> ${actual} (expected: ${expected})`);
  }

  // 2. Chrome has no yue_en model. Prefer zh-yue_en before falling back to zh-Hant.
  console.log("\n2. Chrome yue_en is unavailable — try zh-yue_en next:");

  const availabilityCalls = [];
  let createdPair = null;
  const mockTranslator = {
    availability: async ({ sourceLanguage, targetLanguage }) => {
      availabilityCalls.push({ sourceLanguage, targetLanguage });
      if (sourceLanguage === "yue") return "unavailable";
      if (sourceLanguage === "zh-yue" && targetLanguage === "en") return "available";
      if (sourceLanguage === "zh-Hant" && targetLanguage === "en") return "available";
      return "downloadable";
    },
    create: async ({ sourceLanguage, targetLanguage }) => {
      createdPair = { sourceLanguage, targetLanguage };
      return {
        translate: async (text) => `${sourceLanguage}:${text}`,
        destroy: async () => {},
      };
    },
  };
  globalThis.Translator = mockTranslator;
  window.Translator = mockTranslator;
  window.chromeTranslator.isAvailable = true;

  const yueEnDirect = await Translator.availability({
    sourceLanguage: "yue",
    targetLanguage: "en",
  });
  assert.equal(yueEnDirect, "unavailable", "Chrome reports key yue_en as unavailable");
  console.log(
    `  ✓ Direct Translator.availability({ sourceLanguage: 'yue', targetLanguage: 'en' }) -> '${yueEnDirect}'`,
  );

  const zhYueDirect = await Translator.availability({
    sourceLanguage: "zh-yue",
    targetLanguage: "en",
  });
  assert.equal(zhYueDirect, "available", "Chrome can expose key zh-yue_en");
  console.log(
    `  ✓ Direct Translator.availability({ sourceLanguage: 'zh-yue', targetLanguage: 'en' }) -> '${zhYueDirect}'`,
  );

  const status = await translator.chromeModelStatus("yue-Hant-HK", "en");
  assert.equal(status, "available", "chromeModelStatus must use zh-yue when yue_en is unavailable");
  assert.ok(
    availabilityCalls.some(
      (call) => call.sourceLanguage === "zh-yue" && call.targetLanguage === "en",
    ),
    "chromeModelStatus must query zh-yue_en after yue_en fails",
  );
  assert.ok(
    !availabilityCalls.some((call) => call.sourceLanguage === "zh-Hant"),
    "zh-Hant must not be used when zh-yue_en is available",
  );
  console.log(
    `  ✓ translator.chromeModelStatus('yue-Hant-HK', 'en') -> '${status}' via zh-yue fallback`,
  );

  const translated = await window.chromeTranslator.translate("廣東話測試", "yue", "en");
  assert.deepEqual(createdPair, { sourceLanguage: "zh-yue", targetLanguage: "en" });
  assert.equal(translated, "zh-yue:廣東話測試");
  console.log("  ✓ Chrome translate uses zh-yue_en when that key exists");

  // 2b. If zh-yue_en is also missing, fall back to zh-Hant.
  console.log("\n2b. Chrome zh-yue_en is also unavailable — fall back to zh-Hant:");
  availabilityCalls.length = 0;
  createdPair = null;
  mockTranslator.availability = async ({ sourceLanguage, targetLanguage }) => {
    availabilityCalls.push({ sourceLanguage, targetLanguage });
    if (sourceLanguage === "yue" || sourceLanguage === "zh-yue") return "unavailable";
    if (sourceLanguage === "zh-Hant" && targetLanguage === "en") return "available";
    return "downloadable";
  };
  window.chromeTranslator.resolvedPairs?.clear?.();
  const hantStatus = await translator.chromeModelStatus("yue-Hant-HK", "en");
  assert.equal(
    hantStatus,
    "available",
    "chromeModelStatus must use zh-Hant when yue and zh-yue are unavailable",
  );
  assert.ok(
    availabilityCalls.some(
      (call) => call.sourceLanguage === "zh-Hant" && call.targetLanguage === "en",
    ),
    "chromeModelStatus must query zh-Hant_en after zh-yue_en fails",
  );
  const hantTranslated = await window.chromeTranslator.translate("廣東話測試", "yue", "en");
  assert.deepEqual(createdPair, { sourceLanguage: "zh-Hant", targetLanguage: "en" });
  assert.equal(hantTranslated, "zh-Hant:廣東話測試");
  console.log(
    "  ✓ Chrome translate falls back to zh-Hant_en when yue_en and zh-yue_en are missing",
  );

  // 3. If Chrome later ships yue_en, keep using yue.
  console.log("\n3. Prefer yue when Chrome actually has the pair:");
  availabilityCalls.length = 0;
  createdPair = null;
  mockTranslator.availability = async ({ sourceLanguage, targetLanguage }) => {
    availabilityCalls.push({ sourceLanguage, targetLanguage });
    if (sourceLanguage === "yue" && targetLanguage === "en") return "available";
    return "downloadable";
  };
  window.chromeTranslator.resolvedPairs?.clear?.();
  const yueStatus = await translator.chromeModelStatus("yue-Hant-HK", "en");
  assert.equal(yueStatus, "available");
  const yueOut = await window.chromeTranslator.translate("廣東話測試", "yue", "en");
  assert.deepEqual(createdPair, { sourceLanguage: "yue", targetLanguage: "en" });
  assert.equal(yueOut, "yue:廣東話測試");
  console.log("  ✓ yue_en is used when Chrome reports it available");

  console.log("\n=== All yue ↔ en availability checks passed successfully! ===");
  await window.chromeTranslator.cleanup();
}
