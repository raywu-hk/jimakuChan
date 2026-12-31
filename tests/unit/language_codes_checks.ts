import assert from "node:assert/strict";
import { readTypeScript } from "../helpers/read_typescript.ts";
export async function runLanguageCodeChecks(): Promise<void> {
  const root = new URL("../../", import.meta.url);
  const read = (relative) => readTypeScript(new URL(relative, root));

  const appSource = await read("js/app.ts");
  const chromeTranslatorSource = await read("js/chrome_translator.ts");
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
  evaluate(chromeTranslatorSource);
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
    window.chromeTranslator.normalizeLanguageCode("yue-Hant-HK"),
    "yue",
    "Chrome Translator source must use Cantonese",
  );
  assert.equal(
    window.chromeTranslator.normalizeLanguageCode("zh-HK"),
    "zh-Hant",
    "Existing Hong Kong translation mapping must remain stable",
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

  const translator = new window.JimakuTranslator();
  let gasArgs = null;
  translator._chrome = null;
  translator.gasKey = "test-key";
  translator._gas = async (text, source, target) => {
    gasArgs = { text, source, target };
    return "translated";
  };
  const gasResult = await translator.translateOne("廣東話測試", "yue-Hant-HK", "en");

  assert.deepEqual(
    gasArgs,
    {
      text: "廣東話測試",
      source: "yue",
      target: "en",
    },
    "GAS fallback source must use Cantonese",
  );
  assert.equal(gasResult.text, "translated");

  const liveCalls = [];
  const liveTranslator = new window.JimakuTranslator();
  liveTranslator._chrome = {
    isAvailable: true,
    normalizeLanguageCode: (code) => code,
    translate: async (text, source, target) => {
      liveCalls.push({ text, source, target });
      return `[${target}] ${text}`;
    },
  };
  liveTranslator.gasKey = "test-key";
  liveTranslator._gas = async () => {
    throw new Error("interim translation must not use GAS");
  };
  const liveResults = await liveTranslator.translateLive("partial", "ja", ["en", "none"]);
  assert.deepEqual(
    liveResults,
    [{ lang: "en", text: "[en] partial", ok: true, via: "chrome", slot: 0 }],
    "live translation should use Chrome for configured targets",
  );
  assert.deepEqual(
    liveCalls,
    [{ text: "partial", source: "ja", target: "en" }],
    "live translation should not call GAS",
  );
  await window.chromeTranslator.cleanup();
}
