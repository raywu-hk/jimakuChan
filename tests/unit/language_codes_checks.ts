import assert from "node:assert/strict";
import { readTypeScript } from "../helpers/read_typescript.ts";
export async function runLanguageCodeChecks(): Promise<void> {
  const root = new URL("../../", import.meta.url);
  const read = (relative) => readTypeScript(new URL(relative, root));

  const appSource = await read("js/app.ts");
  const translatorSource = await read("js/translator.ts");
  const presetsSource = await read("js/presets.ts");
  const filterSource = await read("js/filter.ts");

  const recognitionBlock = appSource.match(/const RECOG_LANGS = \[([\s\S]*?)\];/)?.[1];
  assert.ok(recognitionBlock, "recognition language declaration is missing");
  assert.match(
    recognitionBlock,
    /["']yue-Hant-HK["'],\s*["']zh-HK["']/,
    "Cantonese recognition locale is missing",
  );
  assert.doesNotMatch(
    recognitionBlock,
    /["']zh-HK["'],\s*["']zh-HK["']/,
    "old Hong Kong recognition locale is still active",
  );

  assert.match(
    appSource,
    /["']zh-HK["'],\s*["']中文\(香港\)["']/,
    "translation language list must keep zh-HK",
  );
  assert.doesNotMatch(
    appSource,
    /["']yue-Hant-HK["'],\s*["']中文\(香港\)["']/,
    "translation language list must not use the speech locale",
  );
  assert.match(
    appSource,
    /\^\(ja\|zh\|th\|yue\)/,
    "Cantonese recognition must still strip CJK spaces",
  );
  assert.doesNotMatch(
    appSource,
    /\^\(ja\|zh\|th\|ko\|yue\)/,
    "Korean spaces should not be removed by the CJK cleanup",
  );

  const store = Object.create(null);
  globalThis.localStorage = {
    getItem: (key) => (Object.hasOwn(store, key) ? store[key] : null),
    setItem: (key, value) => {
      store[key] = String(value);
    },
    removeItem: (key) => {
      delete store[key];
    },
  };
  globalThis.window = { setInterval, clearInterval };
  globalThis.self = globalThis;
  const evaluate = (source) => globalThis.eval(source);
  evaluate(translatorSource);
  evaluate(presetsSource);
  evaluate(filterSource);

  assert.equal(
    window.JimakuPresets.DEFAULTS.recog,
    "yue-Hant-HK",
    "Cantonese should be the default recognition language",
  );
  assert.equal(
    window.JimakuPresets.DEFAULTS.recogModel,
    "local",
    "TinyASR should be the default recognition model",
  );
  assert.equal(
    window.JimakuPresets.DEFAULTS.autoStart,
    false,
    "recognition should wait for the manual TinyASR model download",
  );
  assert.equal(
    window.JimakuPresets.DEFAULTS.translationMethod,
    "tinytranslate",
    "TinyTranslate should be the default translation method",
  );
  assert.equal(
    window.JimakuPresets.fromLegacy({}).translationMethod,
    "tinytranslate",
    "legacy settings without a translation method should use TinyTranslate",
  );
  assert.equal(
    window.JimakuPresets.fromLegacy({ translation_method: "chrome" }).translationMethod,
    "tinytranslate",
    "legacy settings that select Chrome should migrate to TinyTranslate",
  );
  assert.equal(
    window.JimakuPresets.fromLegacy({ recog: "zh-HK" }).recog,
    "yue-Hant-HK",
    "saved Hong Kong recognition must migrate to Cantonese locale",
  );
  assert.equal(
    window.JimakuPresets.fromLegacy({ recog: "ja" }).recog,
    "ja",
    "Japanese recognition must stay Japanese",
  );
  assert.equal(
    window.JimakuFilter.langToDir("yue-Hant-HK"),
    "zh-HK",
    "Cantonese recognition must reuse the Hong Kong wordlist",
  );
  assert.equal(
    window.JimakuFilter.langToDir("zh-HK"),
    "zh-HK",
    "Hong Kong translation filter path must stay unchanged",
  );

  store.jimakuChan_v2_presets = JSON.stringify({
    presets: { default: { name: "標準", settings: { recog: "zh-HK" }, builtin: true } },
    current: "default",
    defaultsRev: 2,
  });
  const migrated = new window.JimakuPresets.PresetStore();
  assert.equal(
    migrated.get("default").recog,
    "yue-Hant-HK",
    "existing presets must remap zh-HK recognition to yue-Hant-HK",
  );
  store.jimakuChan_v2_presets = JSON.stringify({
    presets: {
      default: {
        name: "標準",
        settings: { translationMethod: "gas", gasKey: "legacy-script-id" },
        builtin: true,
      },
    },
    current: "default",
    defaultsRev: 7,
  });
  const translationMigration = new window.JimakuPresets.PresetStore();
  assert.equal(
    translationMigration.get("default").translationMethod,
    "tinytranslate",
    "saved GAS translation settings should migrate to TinyTranslate",
  );
  assert.equal(
    "gasKey" in translationMigration.get("default"),
    false,
    "saved GAS deployment IDs should be removed",
  );
  store.jimakuChan_v2_presets = JSON.stringify({
    presets: {
      default: { name: "標準", settings: { translationMethod: "chrome" }, builtin: true },
      custom1: { name: "カスタム", settings: { translationMethod: "chrome" }, builtin: false },
    },
    current: "default",
    defaultsRev: 7,
  });
  const defaultTranslationMigration = new window.JimakuPresets.PresetStore();
  assert.equal(
    defaultTranslationMigration.get("default").translationMethod,
    "tinytranslate",
    "saved built-in presets should migrate to the new translation default",
  );
  assert.equal(
    defaultTranslationMigration.get("custom1").translationMethod,
    "tinytranslate",
    "custom presets should migrate to the only translation method",
  );
  assert.equal(
    defaultTranslationMigration.data.defaultsRev,
    9,
    "single-method migration should advance the preset revision",
  );

  const translator = new window.JimakuTranslator();
  let tinyTranslateArgs = null;
  translator._tinyTranslate = {
    isSupported: () => true,
    translate: async (text, source, target) => {
      tinyTranslateArgs = { text, source, target };
      return "translated";
    },
  };
  const tinyTranslateResults = await translator.translateAll("廣東話測試", "yue-Hant-HK", ["en"]);

  assert.deepEqual(
    tinyTranslateArgs,
    {
      text: "廣東話測試",
      source: "yue-Hant-HK",
      target: "en",
    },
    "TinyTranslate should receive the configured source and target languages",
  );
  assert.deepEqual(
    tinyTranslateResults,
    [{ lang: "en", text: "translated", ok: true, via: "tinytranslate", slot: 0 }],
    "confirmed captions should use TinyTranslate",
  );

  const liveCalls = [];
  const liveTranslator = new window.JimakuTranslator();
  liveTranslator._tinyTranslate = {
    isSupported: () => true,
    translate: async (text, source, target) => {
      liveCalls.push({ text, source, target });
      return `[${target}] ${text}`;
    },
  };
  const liveResults = await liveTranslator.translateLive("partial", "ja", ["en", "none"]);
  assert.deepEqual(
    liveResults,
    [{ lang: "en", text: "[en] partial", ok: true, via: "tinytranslate", slot: 0 }],
    "interim translation should use TinyTranslate",
  );
  assert.equal(liveTranslator.count, 0, "interim translations should not change the final count");
  assert.deepEqual(
    liveCalls,
    [{ text: "partial", source: "ja", target: "en" }],
    "interim translation should pass the configured languages to TinyTranslate",
  );
}
