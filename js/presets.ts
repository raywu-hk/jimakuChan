/*
 * 設定スキーマ・プリセット・保存/読込・旧形式からの移行
 *
 * localStorage
 *   jimakuChan_v2_presets  : { presets:{ [id]: {name, settings, builtin, lastModified} }, current:id }
 *   jimakuChan_v2_ui       : { lang:'ja'|'en', tab, previewBg, obsPassword? }
 *   jimakuChan_v2_overlayConfig : 直近の表示設定（overlay.html 単独起動時の復元用）
 * 旧形式
 *   jimakuChan_presets     : { [id]: {name, settings:{...config_values}} }  → 自動移行
 */
(function (global) {
  "use strict";

  const VERSION = "2026.12.30 13:37"; // 更新時に日付＋時刻（JST）を書き換える
  const KEY = "jimakuChan_v2_presets";
  const KEY_UI = "jimakuChan_v2_ui";

  function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
  }
  const line = (o: Partial<CaptionLineSettings> = {}): CaptionLineSettings =>
    Object.assign(
      {
        font: "M PLUS Rounded 1c",
        size: 25,
        weight: 900,
        color: "#ffffff",
        strokeColor: "#000000",
        strokeWidth: 6,
        nowrap: false,
      },
      o,
    ); // nowrap: 1 行ティッカー（折り返さず，最新を右端に・過去は左へ）
  function isCaptionLine(value: unknown): value is CaptionLineSettings {
    return (
      isRecord(value) &&
      typeof value.font === "string" &&
      typeof value.size === "number" &&
      typeof value.weight === "number" &&
      typeof value.color === "string" &&
      typeof value.strokeColor === "string" &&
      typeof value.strokeWidth === "number" &&
      (!("nowrap" in value) || typeof value.nowrap === "boolean")
    );
  }
  function isPartialCaptionLine(value: unknown): value is Partial<CaptionLineSettings> {
    return (
      isRecord(value) &&
      (!("font" in value) || typeof value.font === "string") &&
      (!("size" in value) || typeof value.size === "number") &&
      (!("weight" in value) || typeof value.weight === "number") &&
      (!("color" in value) || typeof value.color === "string") &&
      (!("strokeColor" in value) || typeof value.strokeColor === "string") &&
      (!("strokeWidth" in value) || typeof value.strokeWidth === "number") &&
      (!("nowrap" in value) || typeof value.nowrap === "boolean")
    );
  }
  function isAppSettings(value: unknown): value is Partial<AppSettings> {
    if (!isRecord(value)) return false;
    return (
      (!("recog" in value) || typeof value.recog === "string") &&
      (!("recogModel" in value) || typeof value.recogModel === "string") &&
      (!("recogMode" in value) || typeof value.recogMode === "string") &&
      (!("shortPause" in value) || typeof value.shortPause === "number") &&
      (!("timer" in value) || typeof value.timer === "number") &&
      (!("bouyomi" in value) || typeof value.bouyomi === "boolean") &&
      (!("autoStart" in value) || typeof value.autoStart === "boolean") &&
      (!("wordBoost" in value) || typeof value.wordBoost === "string") &&
      (!("wordBoostStrength" in value) || typeof value.wordBoostStrength === "number") &&
      (!("trans" in value) ||
        (Array.isArray(value.trans) && value.trans.every((item) => typeof item === "string"))) &&
      (!("translationMethod" in value) || value.translationMethod === "tinytranslate") &&
      (!("theme" in value) || typeof value.theme === "string") &&
      (!("anim" in value) || typeof value.anim === "string") &&
      (!("boxColor" in value) || typeof value.boxColor === "string") &&
      (!("boxRadius" in value) || typeof value.boxRadius === "number") &&
      (!("strokeMode" in value) || typeof value.strokeMode === "string") &&
      (!("lines" in value) || (Array.isArray(value.lines) && value.lines.every(isCaptionLine))) &&
      (!("bgcolor" in value) || typeof value.bgcolor === "string") &&
      (!("bgTransparent" in value) || typeof value.bgTransparent === "boolean") &&
      (!("textAlign" in value) || typeof value.textAlign === "string") &&
      (!("vAlign" in value) || typeof value.vAlign === "string") &&
      (!("whiteSpace" in value) || typeof value.whiteSpace === "string") &&
      (!("lineSpacing" in value) ||
        (Array.isArray(value.lineSpacing) &&
          value.lineSpacing.every((item) => typeof item === "number"))) &&
      (!("loudReact" in value) || typeof value.loudReact === "boolean") &&
      (!("loudStrength" in value) || typeof value.loudStrength === "string") &&
      (!("filterOn" in value) || typeof value.filterOn === "boolean") &&
      (!("extraBad" in value) || typeof value.extraBad === "string") &&
      (!("extraGood" in value) || typeof value.extraGood === "string") &&
      (!("wordReplace" in value) || typeof value.wordReplace === "string") &&
      (!("obs" in value) ||
        (isRecord(value.obs) &&
          typeof value.obs.url === "string" &&
          typeof value.obs.password === "string" &&
          typeof value.obs.auto === "boolean" &&
          Array.isArray(value.obs.textSources) &&
          value.obs.textSources.every((item) => typeof item === "string")))
    );
  }
  function parseAppSettings(value: unknown): Partial<AppSettings> | null {
    if (!isRecord(value)) return null;
    const normalized: Record<string, unknown> = { ...value };
    if ("translationMethod" in value) {
      if (typeof value.translationMethod !== "string") return null;
      normalized.translationMethod = "tinytranslate";
    }
    delete normalized.gasKey;
    if ("lines" in value) {
      if (!Array.isArray(value.lines)) return null;
      const lines: CaptionLineSettings[] = [];
      for (const item of value.lines) {
        if (!isPartialCaptionLine(item)) return null;
        lines.push(line(item));
      }
      normalized.lines = lines;
    }
    return isAppSettings(normalized) ? normalized : null;
  }
  function parsePresetData(value: unknown): PresetData | null {
    if (!isRecord(value) || !isRecord(value.presets) || typeof value.current !== "string")
      return null;
    const presets: PresetData["presets"] = {};
    for (const [id, raw] of Object.entries(value.presets)) {
      if (!isRecord(raw) || typeof raw.name !== "string") return null;
      const settings = raw.settings === undefined ? {} : parseAppSettings(raw.settings);
      if (!settings) return null;
      presets[id] = {
        ...raw,
        name: raw.name,
        settings,
        builtin: typeof raw.builtin === "boolean" ? raw.builtin : undefined,
        lastModified: typeof raw.lastModified === "string" ? raw.lastModified : null,
      };
    }
    return {
      ...value,
      presets,
      current: value.current,
      defaultsRev: typeof value.defaultsRev === "number" ? value.defaultsRev : 0,
    };
  }
  const DEFAULTS: AppSettings = {
    // 認識
    recog: "yue-Hant-HK",
    recogModel: "local",
    recogMode: "restart",
    shortPause: 750,
    timer: 7000,
    bouyomi: false,
    autoStart: false,
    wordBoost: "",
    wordBoostStrength: 5,
    // 翻訳
    trans: ["en", "none", "none"],
    translationMethod: "tinytranslate",
    // 見た目
    theme: "outline",
    anim: "none",
    boxColor: "rgba(0,0,0,0.55)",
    boxRadius: 12,
    strokeMode: "round",
    lines: [line({ font: "Noto Sans HK" }), line(), line(), line()],
    bgcolor: "#00ff00",
    bgTransparent: true,
    textAlign: "center",
    vAlign: "bottom",
    whiteSpace: "normal",
    lineSpacing: [4, 0, 0],
    loudReact: false,
    loudStrength: "mid", // 声の大きさで字幕が反応（既定オフ）
    // フィルタ・辞書
    filterOn: true,
    extraBad: "",
    extraGood: "",
    wordReplace: "",
    // OBS
    obs: { url: "ws://localhost:4455", password: "", auto: false, textSources: ["", "", "", ""] },
  };

  // 組み込みプリセット（既存 8 種を現行スキーマで再定義し，新しいプリセットを追加）
  const BUILTIN: Record<string, { name: string; settings: Partial<AppSettings> }> = {
    default: { name: "📋 標準", settings: {} },
    gaming: {
      name: "🎮 ゲーム配信用",
      settings: {
        theme: "outline",
        anim: "pop",
        timer: 5000,
        shortPause: 1000,
        lines: [
          line({ size: 28, strokeColor: "#ff6b9d" }),
          line({ size: 24, color: "#ffeb3b", strokeColor: "#7b1fa2", strokeWidth: 4 }),
          line(),
          line(),
        ],
      },
    },
    meeting: {
      name: "💼 会議・打ち合わせ用",
      settings: {
        theme: "box",
        anim: "fade",
        textAlign: "left",
        vAlign: "top",
        timer: 10000,
        boxColor: "rgba(255,255,255,0.88)",
        boxRadius: 8,
        lines: [
          line({
            font: "Noto Sans JP",
            size: 22,
            weight: 500,
            color: "#2e3440",
            strokeColor: "#eceff4",
            strokeWidth: 0,
          }),
          line({
            font: "Noto Sans JP",
            size: 20,
            weight: 500,
            color: "#5e81ac",
            strokeColor: "#eceff4",
            strokeWidth: 0,
          }),
          line(),
          line(),
        ],
      },
    },
    language_learning: {
      name: "📚 語学学習用",
      settings: {
        theme: "outline",
        anim: "fade",
        vAlign: "middle",
        timer: 15000,
        shortPause: 500,
        trans: ["en", "none", "none"],
        lines: [
          line({ size: 26, weight: 600, color: "#2d3748", strokeColor: "#bee3f8", strokeWidth: 4 }),
          line({ size: 22, weight: 600, color: "#d53f8c", strokeColor: "#fed7e2", strokeWidth: 3 }),
          line({ size: 22, weight: 600, color: "#3182ce", strokeColor: "#bee3f8", strokeWidth: 3 }),
          line(),
        ],
      },
    },
    accessibility: {
      name: "♿ アクセシビリティ重視",
      settings: {
        theme: "box",
        anim: "none",
        shortPause: 1500,
        boxColor: "rgba(0,0,0,0.85)",
        boxRadius: 6,
        lines: [
          line({ font: "Noto Sans JP", size: 32, strokeWidth: 2 }),
          line({ font: "Noto Sans JP", size: 25, strokeWidth: 2 }),
          line(),
          line(),
        ],
      },
    },
    cute_streaming: {
      name: "🌸 かわいい配信用",
      settings: {
        theme: "glow",
        anim: "pop",
        timer: 6000,
        shortPause: 800,
        lines: [
          line({
            font: "Hachi Maru Pop",
            size: 30,
            weight: 700,
            strokeColor: "#ff69b4",
            strokeWidth: 5,
          }),
          line({
            font: "Hachi Maru Pop",
            size: 26,
            weight: 700,
            color: "#ff1493",
            strokeColor: "#ffb6c1",
            strokeWidth: 4,
          }),
          line(),
          line(),
        ],
      },
    },
    dark_theme: {
      name: "🌙 ダークテーマ",
      settings: {
        theme: "shadow",
        anim: "rise",
        shortPause: 900,
        lines: [
          line({
            font: "Zen Kaku Gothic New",
            size: 27,
            weight: 700,
            color: "#e2e8f0",
            strokeColor: "#1a202c",
            strokeWidth: 3,
          }),
          line({
            font: "Zen Kaku Gothic New",
            size: 23,
            weight: 700,
            color: "#81e6d9",
            strokeColor: "#1a202c",
            strokeWidth: 3,
          }),
          line(),
          line(),
        ],
      },
    },
    rainbow: {
      name: "🌈 レインボー",
      settings: {
        theme: "glow",
        anim: "pop",
        timer: 5500,
        lines: [
          line({ font: "Dela Gothic One", size: 29, weight: 800, strokeColor: "#ff0080" }),
          line({
            font: "Dela Gothic One",
            size: 25,
            weight: 800,
            color: "#00ff80",
            strokeColor: "#ff8000",
            strokeWidth: 5,
          }),
          line({ size: 25, weight: 800, color: "#8080ff", strokeColor: "#ff0080", strokeWidth: 5 }),
          line(),
        ],
      },
    },
    twitch_stream: {
      name: "🎥 Twitch配信用",
      settings: {
        shortPause: 1000,
        timer: 5000,
        theme: "box",
        anim: "fade",
        textAlign: "center",
        vAlign: "bottom",
        boxColor: "rgba(39, 24, 52, 0.88)",
        boxRadius: 12,
        lines: [
          line({
            font: "Noto Sans HK",
            size: 28,
            weight: 700,
            color: "#ffffff",
            strokeColor: "#271834",
            strokeWidth: 0,
          }),
          line({
            font: "M PLUS Rounded 1c",
            size: 23,
            weight: 600,
            color: "#d8b4fe",
            strokeColor: "#271834",
            strokeWidth: 0,
          }),
          line(),
          line(),
        ],
      },
    },
    custom1: { name: "🔧 カスタム１", settings: {} },
    custom2: { name: "🔧 カスタム２", settings: {} },
    custom3: { name: "🔧 カスタム３", settings: {} },
  };
  const BUILTIN_EN: Record<string, string> = {
    default: "📋 Standard",
    gaming: "🎮 Gaming",
    meeting: "💼 Meeting",
    language_learning: "📚 Language learning",
    accessibility: "♿ Accessibility",
    cute_streaming: "🌸 Cute stream",
    dark_theme: "🌙 Dark",
    rainbow: "🌈 Rainbow",
    twitch_stream: "🎥 Twitch stream",
    custom1: "🔧 Custom 1",
    custom2: "🔧 Custom 2",
    custom3: "🔧 Custom 3",
  };

  const clone = <T>(value: T): T => structuredClone(value);
  function mergeValue(base: unknown, over: unknown): unknown {
    if (Array.isArray(over)) {
      const current = Array.isArray(base) ? base : [];
      const merged = current.map((item, index) =>
        index < over.length && over[index] !== undefined ? mergeValue(item, over[index]) : item,
      );
      if (over.length > current.length) merged.push(...over.slice(current.length).map(clone));
      return merged;
    }
    if (isRecord(over)) {
      const merged: Record<string, unknown> = isRecord(base) ? { ...base } : {};
      for (const [key, value] of Object.entries(over))
        if (value !== undefined) merged[key] = mergeValue(merged[key], value);
      return merged;
    }
    return clone(over);
  }
  function deepMerge(base: AppSettings, over: Partial<AppSettings> = {}): AppSettings {
    const out = clone(base);
    for (const key of Object.keys(over))
      if (over[key] !== undefined) out[key] = mergeValue(out[key], over[key]);
    return out;
  }

  // ---- 旧形式の設定変換 ----------------------------------------------------
  const FONT_MAP: Record<string, string> = {
    "M PLUS\\\\ 1p": "M PLUS 1p",
    "M PLUS\\ 1p": "M PLUS 1p",
    "M PLUS Rounded\\\\ 1c": "M PLUS Rounded 1c",
    "M PLUS Rounded\\ 1c": "M PLUS Rounded 1c",
  };
  function legacyFont(selection: unknown, systemFont: unknown, directFont: unknown): string {
    const sel = typeof selection === "string" ? selection : "";
    const sys = typeof systemFont === "string" ? systemFont : "";
    const direct = typeof directFont === "string" ? directFont : "";
    if (sel && sel !== "direct") return FONT_MAP[sel] || sel.replace(/\\+ /g, " ");
    return direct.trim() || (sys && sys !== "direct" ? sys : "") || "M PLUS Rounded 1c";
  }
  function fromLegacy(s: Record<string, unknown>): Partial<AppSettings> {
    const text = (value: unknown, fallback: string) =>
      typeof value === "string" ? value : fallback;
    const num = (value: unknown, fallback: number) => {
      const n =
        typeof value === "number"
          ? value
          : typeof value === "string"
            ? Number.parseFloat(value)
            : Number.NaN;
      return Number.isNaN(n) ? fallback : n;
    };
    const lines: CaptionLineSettings[] = [
      {
        font: legacyFont(
          s.speech_text_font_selector,
          s.speech_text_system_font,
          s.speech_text_direct_font,
        ),
        size: num(s.size1, 25),
        weight: num(s.weight1, 900),
        color: text(s.color1, "#ffffff"),
        strokeColor: text(s.st_color1, "#000000"),
        strokeWidth: num(s.st_width1, 6),
      },
      {
        font: legacyFont(
          s.trans_text_font_selector,
          s.trans_text_system_font,
          s.trans_text_direct_font,
        ),
        size: num(s.size2, 25),
        weight: num(s.weight2, 900),
        color: text(s.color2, "#ffffff"),
        strokeColor: text(s.st_color2, "#000000"),
        strokeWidth: num(s.st_width2, 6),
      },
      {
        font: legacyFont(
          s.trans_text2_font_selector,
          s.trans_text2_system_font,
          s.trans_text2_direct_font,
        ),
        size: num(s.size3, 25),
        weight: num(s.weight3, 900),
        color: text(s.color3, "#ffffff"),
        strokeColor: text(s.st_color3, "#000000"),
        strokeWidth: num(s.st_width3, 6),
      },
      {
        font: legacyFont(
          s.trans_text3_font_selector,
          s.trans_text3_system_font,
          s.trans_text3_direct_font,
        ),
        size: num(s.size4, 25),
        weight: num(s.weight4, 900),
        color: text(s.color4, "#ffffff"),
        strokeColor: text(s.st_color4, "#000000"),
        strokeWidth: num(s.st_width4, 6),
      },
    ];
    const out: Partial<AppSettings> = {
      recog: text(s.recog, "ja") === "zh-HK" ? "yue-Hant-HK" : text(s.recog, "ja"),
      recogModel: text(s.recog_model, "cloud"),
      autoStart: s.autoStart === undefined ? true : s.autoStart === true || s.autoStart === "true",
      shortPause: num(s.short_pause, 750),
      timer: s.timer === "" || s.timer === undefined ? 0 : num(s.timer, 7000),
      bouyomi: s.bouyomi === true || s.bouyomi === "true",
      wordBoost: text(s.word_boost_phrases, ""),
      wordBoostStrength: Math.min(10, num(s.word_boost_strength, 5)),
      trans: [text(s.trans, "none"), text(s.trans2, "none"), text(s.trans3, "none")],
      translationMethod: "tinytranslate",
      lines,
      bgcolor: text(s.bgcolor, "#00ff00"),
      textAlign: text(s.textAlign, "center"),
      vAlign: s.v_align === "top" ? "top" : s.v_align === "center" ? "middle" : "bottom",
      whiteSpace: s.whiteSpace === "nowrap" ? "nowrap" : "normal",
      lineSpacing: [num(s.line_spacing_1, 0), num(s.line_spacing_2, 0), num(s.line_spacing_3, 0)],
      filterOn: !(s.anti_sexual === true || s.anti_sexual === "true"), // 旧形式: チェックON=やめる
      wordReplace: text(s.word_replace_rules, ""),
    };
    // エスケープ済み Google フォント名の残りを掃除／全体の折り返し設定を行ごとへ
    out.lines?.forEach((l) => {
      l.font = String(l.font).replace(/\\+ /g, " ");
      l.nowrap = out.whiteSpace === "nowrap";
    });
    return out;
  }
  function migrateRecogLocale(settings: Partial<AppSettings> | undefined) {
    if (settings && settings.recog === "zh-HK") settings.recog = "yue-Hant-HK";
  }
  function migrateRecogInData(d: PresetData) {
    if (!d || !d.presets) return;
    for (const p of Object.values(d.presets)) migrateRecogLocale(p && p.settings);
  }
  // rev4: 새 프로필은 TinyASR를 기본으로 쓰고, 기존 프로필의 암묵적 인식 기본값은 유지한다.
  function migrateRecognitionDefaults(d: PresetData, presetIds: string[]) {
    if (d.defaultsRev >= 4) return;
    for (const id of presetIds) {
      const preset = d.presets[id];
      if (!preset || typeof preset !== "object") continue;
      if (!preset.settings || typeof preset.settings !== "object" || Array.isArray(preset.settings))
        preset.settings = {};
      if (preset.settings.recog === undefined) preset.settings.recog = "ja";
      if (preset.settings.recogModel === undefined) preset.settings.recogModel = "cloud";
      if (preset.settings.autoStart === undefined) preset.settings.autoStart = true;
    }
    d.defaultsRev = 4;
  }
  function migrateRecognitionFontDefault(d: PresetData, presetIds: string[]) {
    if (d.defaultsRev >= 5) return;
    for (const id of presetIds) {
      const preset = d.presets[id];
      if (!preset || typeof preset !== "object") continue;
      if (!preset.settings || typeof preset.settings !== "object" || Array.isArray(preset.settings))
        preset.settings = {};
      if (!Array.isArray(preset.settings.lines)) preset.settings.lines = [];
      if (!preset.settings.lines[0]) preset.settings.lines[0] = line();
      if (preset.settings.lines[0].font === undefined)
        preset.settings.lines[0].font = "M PLUS Rounded 1c";
    }
    d.defaultsRev = 5;
  }
  function migrateConfirmedCaptionSettings(d: PresetData) {
    const removed = [
      "transLive",
      "transLiveGas",
      "transLiveInterval",
      "interimLeft",
      "interimRight",
      "interimOpacity",
    ];
    for (const preset of Object.values(d.presets)) {
      const settings = preset && preset.settings;
      if (!settings || typeof settings !== "object" || Array.isArray(settings)) continue;
      removed.forEach((key) => {
        delete settings[key];
      });
    }
    d.defaultsRev = Math.max(Number(d.defaultsRev) || 0, 6);
  }
  function migrateCaptionSpacingDefault(d: PresetData, presetIds: string[]) {
    if (d.defaultsRev >= 7) return;
    for (const id of presetIds) {
      const spacing = d.presets[id]?.settings?.lineSpacing;
      if (Array.isArray(spacing) && spacing[0] === 0) spacing[0] = 4;
    }
    d.defaultsRev = 7;
  }
  function migrateTranslationMethod(d: PresetData) {
    if (d.defaultsRev >= 9) return;
    for (const preset of Object.values(d.presets)) {
      if (!preset.settings || typeof preset.settings !== "object" || Array.isArray(preset.settings))
        preset.settings = {};
      preset.settings.translationMethod = "tinytranslate";
    }
    d.defaultsRev = 9;
  }

  // ---- ストア -----------------------------------------------------------
  type LegacyPresetData = {
    presets: Record<string, { name: string; settings: Record<string, unknown> }>;
    current: string;
  };
  class PresetStore {
    data: PresetData;

    constructor() {
      this.data = { presets: {}, current: "default", defaultsRev: 0 };
      this.load();
    }
    load(): void {
      let d: PresetData | null = null;
      try {
        const stored: unknown = JSON.parse(localStorage.getItem(KEY) || "null");
        d = parsePresetData(stored);
      } catch {}
      if (!d) {
        d = { presets: {}, current: "twitch_stream", defaultsRev: 0 };
        // 旧版からの移行
        const legacy = this.readLegacy();
        if (legacy) {
          for (const [id, p] of Object.entries(legacy.presets)) {
            d.presets[id] = {
              name: (BUILTIN[id] && BUILTIN[id].name) || p.name || id,
              settings: fromLegacy(p.settings),
              builtin: !!BUILTIN[id],
              lastModified: new Date().toISOString(),
              migratedFrom: "v1",
            };
          }
          if (legacy.current && d.presets[legacy.current]) d.current = legacy.current;
          d.migratedFromV1 = true;
        }
      }
      const presetIds = Object.keys(d.presets);
      // 組み込みプリセットの欠けを補う
      for (const [id, b] of Object.entries(BUILTIN)) {
        if (!d.presets[id])
          d.presets[id] = {
            name: b.name,
            settings: clone(b.settings),
            builtin: true,
            lastModified: null,
          };
      }
      if (!d.presets[d.current]) d.current = "default";
      // 既定値の改訂（rev2, 2026-08-17）：β初期の保存値に残る旧既定を新既定へ寄せる．
      // 連続認識は文末確定が遅く重く見える→「文ごとに再起動」へ／標準・カスタム系の「せり上がり」（旧既定）→「なし」
      // （組み込みプリセット独自のアニメ指定はそのまま）
      if (!(d.defaultsRev >= 2)) {
        for (const [id, p] of Object.entries(d.presets)) {
          const s = p && p.settings;
          if (!s) continue;
          if (s.recogMode === "continuous") s.recogMode = "restart";
          const bAnim = BUILTIN[id] && BUILTIN[id].settings.anim;
          if (!bAnim && s.anim === "rise") s.anim = "none";
        }
        d.defaultsRev = 2;
      }
      migrateRecognitionDefaults(d, presetIds);
      migrateRecognitionFontDefault(d, presetIds);
      migrateConfirmedCaptionSettings(d);
      migrateCaptionSpacingDefault(d, presetIds);
      migrateTranslationMethod(d);
      migrateRecogInData(d);
      this.data = d;
      this.save();
    }
    readLegacy(): LegacyPresetData | null {
      try {
        const value: unknown = JSON.parse(localStorage.getItem("jimakuChan_presets") || "null");
        if (!isRecord(value)) return null;
        const presets: LegacyPresetData["presets"] = {};
        for (const [id, raw] of Object.entries(value)) {
          if (!isRecord(raw)) continue;
          presets[id] = {
            name: typeof raw.name === "string" ? raw.name : id,
            settings: isRecord(raw.settings) ? raw.settings : {},
          };
        }
        return { presets, current: localStorage.getItem("selectedPreset") || "default" };
      } catch {
        return null;
      }
    }
    hasLegacy(): boolean {
      return !!localStorage.getItem("jimakuChan_presets");
    }
    save(): void {
      try {
        localStorage.setItem(KEY, JSON.stringify(this.data));
      } catch (e) {
        console.warn("save failed", e);
      }
    }

    get currentId(): string {
      return this.data.current;
    }
    list(lang: string) {
      return Object.entries(this.data.presets).map(([id, p]) => ({
        id,
        name: lang === "en" && BUILTIN_EN[id] ? BUILTIN_EN[id] : p.name,
        builtin: !!p.builtin,
      }));
    }
    /** 完全な設定オブジェクトを返す（DEFAULTS + builtin + 保存値） */
    get(id: string): AppSettings {
      const p = this.data.presets[id] || this.data.presets.default;
      const base = deepMerge(DEFAULTS, (BUILTIN[id] && BUILTIN[id].settings) || {});
      const out = deepMerge(base, p.settings || {});
      // 互換：行ごとの nowrap が無い古い保存値は，全体設定 whiteSpace=nowrap を各行へ引き継ぐ
      const ls = (p.settings && p.settings.lines) || [];
      if (
        p.settings &&
        p.settings.whiteSpace === "nowrap" &&
        !ls.some((l) => l && typeof l.nowrap === "boolean")
      )
        out.lines.forEach((l) => {
          l.nowrap = true;
        });
      return out;
    }
    select(id: string): AppSettings {
      if (this.data.presets[id]) {
        this.data.current = id;
        this.save();
      }
      return this.get(this.data.current);
    }
    /** 現在のプリセットに設定を保存 */
    update(settings: AppSettings, id = this.data.current): void {
      const p = this.data.presets[id];
      if (!p) return;
      p.settings = clone(settings);
      p.lastModified = new Date().toISOString();
      this.save();
    }
    reset(id = this.data.current): AppSettings {
      const p = this.data.presets[id];
      if (!p) return this.get(id);
      p.settings = {};
      p.lastModified = new Date().toISOString();
      this.save();
      return this.get(id);
    }
    exportJSON(): string {
      return JSON.stringify(
        {
          app: "jimakuChan",
          version: VERSION,
          exportDate: new Date().toISOString(),
          data: this.data,
        },
        null,
        2,
      );
    }
    /** ファイルから読込．現行形式と旧 preset 形式のどちらも受け付ける */
    importJSON(text: string): AppSettings {
      const input: unknown = JSON.parse(text);
      if (!isRecord(input)) throw new Error("unknown format");
      const importedData = parsePresetData(input.data);
      if (input.app === "jimakuChan" && importedData) {
        this.data = importedData;
      } else if (isRecord(input.presets) && input.version) {
        // 旧 preset export
        const d: PresetData = { presets: {}, current: "default", defaultsRev: 0 };
        for (const [id, raw] of Object.entries(input.presets)) {
          if (!isRecord(raw)) continue;
          d.presets[id] = {
            name:
              (BUILTIN[id] && BUILTIN[id].name) || (typeof raw.name === "string" ? raw.name : id),
            settings: fromLegacy(isRecord(raw.settings) ? raw.settings : {}),
            builtin: !!BUILTIN[id],
            lastModified: new Date().toISOString(),
            migratedFrom: "v1-file",
          };
        }
        this.data = d;
      } else if (
        typeof input.recog === "string" ||
        typeof input.size1 === "string" ||
        typeof input.size1 === "number"
      ) {
        // 旧形式の単一設定
        this.data.presets.default.settings = fromLegacy(input);
        this.data.current = "default";
      } else {
        throw new Error("unknown format");
      }
      const importedPresetIds = Object.keys(this.data.presets);
      for (const [id, b] of Object.entries(BUILTIN))
        if (!this.data.presets[id])
          this.data.presets[id] = {
            name: b.name,
            settings: clone(b.settings),
            builtin: true,
            lastModified: null,
          };
      if (!this.data.presets[this.data.current]) this.data.current = "default";
      migrateRecognitionDefaults(this.data, importedPresetIds);
      migrateRecognitionFontDefault(this.data, importedPresetIds);
      migrateConfirmedCaptionSettings(this.data);
      migrateCaptionSpacingDefault(this.data, importedPresetIds);
      migrateTranslationMethod(this.data);
      migrateRecogInData(this.data);
      this.save();
      return this.get(this.data.current);
    }
  }

  // UI 状態（言語など）
  function isUiState(value: unknown): value is UiState {
    return (
      isRecord(value) &&
      Object.values(value).every(
        (item) => typeof item === "string" || typeof item === "boolean" || typeof item === "number",
      )
    );
  }
  const ui = {
    load(): UiState {
      try {
        const value: unknown = JSON.parse(localStorage.getItem(KEY_UI) || "{}");
        return isUiState(value) ? value : {};
      } catch {
        return {};
      }
    },
    save(o: Partial<UiState>): void {
      try {
        localStorage.setItem(KEY_UI, JSON.stringify(Object.assign(ui.load(), o)));
      } catch {}
    },
  };

  global.JimakuPresets = {
    VERSION,
    DEFAULTS,
    BUILTIN,
    PresetStore,
    deepMerge,
    clone,
    fromLegacy,
    ui,
  };
})(window);
