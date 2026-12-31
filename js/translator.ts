/*
 * 翻訳（TinyTranslate）
 *
 * translateAll(text, sourceLang, targets[]) → Promise<[{lang, text, ok, via, error}]>
 */
(function (global) {
  "use strict";

  function baseLanguage(code: string) {
    return code ? code.split("-")[0].toLowerCase() : code;
  }
  function errorMessage(error: unknown) {
    return error instanceof Error
      ? error.message
      : typeof error === "string"
        ? error
        : "translation-failed";
  }

  class Translator {
    count: number;
    onStatus: (text: string, level: string) => void;
    _tinyTranslate: TinyTranslateApi | null;

    constructor() {
      this.count = 0;
      this.onStatus = () => {};
      this._tinyTranslate = global.tinyTranslate || null;
    }

    async translateOne(text: string, src: string, dst: string): Promise<TranslationResult> {
      const result = await this.translateText(text, src, dst);
      if (result.ok && result.via === "tinytranslate") this.count++;
      return result;
    }

    private async translateText(
      text: string,
      src: string,
      dst: string,
    ): Promise<TranslationResult> {
      if (!text) return { lang: dst, text: "", ok: true, via: "none" };
      if (baseLanguage(src) === baseLanguage(dst))
        return { lang: dst, text, ok: true, via: "same" };
      if (!this._tinyTranslate?.isSupported())
        return { lang: dst, text: "", ok: false, via: "none", error: "no-method" };
      try {
        const translated = await this._tinyTranslate.translate(text, src, dst);
        return { lang: dst, text: translated, ok: true, via: "tinytranslate" };
      } catch (error) {
        const message = errorMessage(error);
        console.warn("[trans] TinyTranslate 翻訳失敗:", message);
        return { lang: dst, text: "", ok: false, via: "none", error: message };
      }
    }

    async translateLive(
      text: string,
      src: string,
      targets: string[],
    ): Promise<TranslationResult[]> {
      if (!text.trim() || !this._tinyTranslate?.isSupported()) return [];
      const active = targets
        .map((lang, slot) => ({ lang, slot }))
        .filter((x) => x.lang && x.lang !== "none");
      return Promise.all(
        active.map(async ({ lang, slot }) => ({
          ...(await this.translateText(text, src, lang)),
          slot,
        })),
      );
    }

    /** 複数言語へ並列翻訳 */
    async translateAll(text: string, src: string, targets: string[]): Promise<TranslationResult[]> {
      const active = targets
        .map((lang, slot) => ({ lang, slot }))
        .filter((x) => x.lang && x.lang !== "none");
      if (!active.length) return [];
      this.onStatus("翻訳中", "busy");
      const results = await Promise.all(
        active.map(async ({ lang, slot }) => ({
          ...(await this.translateOne(text, src, lang)),
          slot,
        })),
      );
      const bad = results.find((result) => !result.ok);
      this.onStatus(
        bad ? "翻訳エラー: " + (bad.error || "") : "TinyTranslate 翻訳 完了",
        bad ? "err" : "ok",
      );
      return results;
    }
  }

  global.JimakuTranslator = Translator;
})(window);
