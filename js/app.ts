/*
 * jimakuChan – 設定画面 & エンジンホスト
 *
 *  index.html が「認識・翻訳・フィルタ・タイマー」をすべて担当し，結果を
 *   - プレビュー iframe（overlay.html?preview=1）           postMessage
 *   - 表示ウィンドウ（overlay.html?popup=1，クロマキー用）  postMessage + BroadcastChannel
 *   - OBS ブラウザソース（overlay.html）                     obs-websocket → obs-browser emit_event
 *  へ配る．welcome の previewText はプレビュー iframe だけで使い，表示ウィンドウと OBS は元の文を表示する．
 */
(function () {
  "use strict";

  const { PresetStore, VERSION, ui } = window.JimakuPresets;
  const $ = (sel: string, root: ParentNode = document): any => root.querySelector(sel);
  const $$ = (sel: string, root: ParentNode = document): any[] =>
    Array.from(root.querySelectorAll(sel));
  const t = (k, ...a) => window.i18n.t(k, ...a);

  // ======================================================================
  // 状態
  // ======================================================================
  const store = new PresetStore();
  let S = store.get(store.currentId); // 現在の設定（完全形）
  let uiState = ui.load();
  const engine = {
    recognizer: null,
    translator: new window.JimakuTranslator(),
    obs: new window.ObsClient(),
    filterRecog: null,
    filterTrans: [null, null, null],
    replaceRules: [],
    running: false,
    lastFinal: "",
    speaking: false,
    welcome: false, // welcome: 起動時のタイトル表示中（喋るまで消さない）
    speechTimer: null,
    transTimer: null,
    speechTimerStart: 0,
    transTimerStart: 0,
    barRAF: null,
    obsHeartbeat: null,
    popup: null,
    bc: null,
    mic: window.JimakuMic ? new window.JimakuMic() : null,
    trackSupported: null,
    micOpenGen: 0, // trackSupported: start(track) 対応可否（null=未判定）
    muted: false,
    loudTimer: null,
    lastLv: 0,
    loudSent: -1,
    loudAt: 0,
    shown: [0, 1, 2, 3].map(() => ({ text: "", previewText: "", interim: false })), // 各行の現在の表示内容（再送・OBS 同期用）
    localFonts: null,
  };
  try {
    engine.bc = new BroadcastChannel("jimakuChan");
  } catch {}

  function isMicEventDetail(value: unknown): value is MicEventDetail {
    if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
    if ("db" in value && typeof value.db !== "number") return false;
    if ("smooth" in value && typeof value.smooth !== "number") return false;
    if ("peak" in value && typeof value.peak !== "number") return false;
    if ("tab" in value && typeof value.tab !== "boolean") return false;
    if ("open" in value && typeof value.open !== "boolean") return false;
    if ("unsupported" in value && typeof value.unsupported !== "boolean") return false;
    if ("ok" in value && typeof value.ok !== "boolean") return false;
    if ("deviceId" in value && typeof value.deviceId !== "string") return false;
    if ("track" in value && value.track !== null && !(value.track instanceof MediaStreamTrack))
      return false;
    return true;
  }
  function isRecognitionEventDetail(value: unknown): value is RecognitionEventDetail {
    if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
    if ("error" in value && typeof value.error !== "string") return false;
    if ("fatal" in value && typeof value.fatal !== "boolean") return false;
    if ("message" in value && typeof value.message !== "string") return false;
    if ("reason" in value && typeof value.reason !== "string") return false;
    if ("count" in value && typeof value.count !== "number") return false;
    if ("text" in value && typeof value.text !== "string") return false;
    if ("replace" in value && typeof value.replace !== "boolean") return false;
    if ("speaking" in value && typeof value.speaking !== "boolean") return false;
    return true;
  }
  function listenMic(type: string, handler: (detail: MicEventDetail) => void) {
    engine.mic?.addEventListener(type, (event) => {
      if (event instanceof CustomEvent && isMicEventDetail(event.detail)) handler(event.detail);
    });
  }
  function listenRecognition(
    recognizer: RecognitionApi,
    type: string,
    handler: (detail: RecognitionEventDetail) => void,
  ) {
    recognizer.addEventListener(type, (event) => {
      if (event instanceof CustomEvent && isRecognitionEventDetail(event.detail))
        handler(event.detail);
    });
  }

  const FONTS = [
    "M PLUS Rounded 1c",
    "M PLUS 1p",
    "Zen Kaku Gothic New",
    "Zen Maru Gothic",
    "Noto Sans JP",
    "Noto Sans HK",
    "Sawarabi Gothic",
    "Kosugi Maru",
    "Mochiy Pop One",
    "Hachi Maru Pop",
    "Yusei Magic",
    "Reggae One",
    "RocknRoll One",
    "Dela Gothic One",
    "Kaisei Decol",
    "Nico Moji",
    // ローカル同梱（font.css）
    "Mamelon",
    "YasashisaB",
    "HuiFont29",
    "MkPOP",
    "bananaslipplus",
    "katyou",
    "TanukiMagic",
    "hakidame",
    "umeboshi",
    "Jiyucho",
    "HitmoR",
    "nishikiteki",
    "Nikumaru",
    "KTEGAKI",
    "JKGL",
    "OhisamaFont",
    "nukamiso",
    "genkai",
    "CP",
  ];
  const FONT_LABEL = {
    "Noto Sans HK": "Noto Sans Hong Kong",
    Mamelon: "マメロン",
    YasashisaB: "やさしさB",
    HuiFont29: "ふい字",
    MkPOP: "851マカポップ",
    bananaslipplus: "バナナスリップplus",
    katyou: "花鳥風月",
    TanukiMagic: "たぬき油性マジック",
    hakidame: "吐き溜",
    umeboshi: "梅干し",
    Jiyucho: "じゆうちょう",
    HitmoR: "Hitmo",
    nishikiteki: "にしき的",
    Nikumaru: "にくまる",
    KTEGAKI: "kawaii手書き",
    JKGL: "JK Gothic L",
    OhisamaFont: "おひさま",
    nukamiso: "ぬかみそ",
    genkai: "源界明朝",
    CP: "チェックポイント",
    "Nico Moji": "ニコモジ",
  };
  // 言語一覧：[コード, 現地表記, 日本語名, 英語名]．UI 言語に応じて「日本語名 (現地表記)」／「English name (現地表記)」で表示する
  const LANG_NAMES = [
    ["ja", "日本語", "日本語", "Japanese"],
    ["en", "English", "英語", "English"],
    ["ko", "한국어", "韓国語", "Korean"],
    ["zh-CN", "中文(简体)", "中国語（簡体字）", "Chinese (Simplified)"],
    ["zh-TW", "中文(繁體)", "中国語（繁体字・台湾）", "Chinese (Traditional, Taiwan)"],
    ["zh-HK", "中文(香港)", "中国語（繁体字・香港）", "Chinese (Traditional, Hong Kong)"],
    ["fr", "Français", "フランス語", "French"],
    ["it", "Italiano", "イタリア語", "Italian"],
    ["de", "Deutsch", "ドイツ語", "German"],
    ["es", "Español", "スペイン語", "Spanish"],
    ["pt", "Português", "ポルトガル語", "Portuguese"],
    ["ru", "Русский", "ロシア語", "Russian"],
    ["uk", "Українська", "ウクライナ語", "Ukrainian"],
    ["pl", "Polski", "ポーランド語", "Polish"],
    ["nl", "Nederlands", "オランダ語", "Dutch"],
    ["sv", "Svenska", "スウェーデン語", "Swedish"],
    ["tr", "Türkçe", "トルコ語", "Turkish"],
    ["id", "Bahasa Indonesia", "インドネシア語", "Indonesian"],
    ["vi", "Tiếng Việt", "ベトナム語", "Vietnamese"],
    ["th", "ไทย", "タイ語", "Thai"],
    ["ar", "العربية", "アラビア語", "Arabic"],
    ["hi", "हिन्दी", "ヒンディー語", "Hindi"],
    ["el", "Ελληνικά", "ギリシャ語", "Greek"],
    ["so", "Soomaali", "ソマリ語", "Somali"],
  ];
  const langLabel = (code, native, ja, en, extra = "") => {
    const name = window.i18n && window.i18n.lang === "en" ? en : ja;
    const ex = extra ? extra.replace(/^\(|\)$/g, "") : ""; // '(US)' → 'US'
    if (name === native) return ex ? name + " (" + ex + ")" : name; // 例: English (US)
    return name + " (" + native + (ex ? ", " + ex : "") + ")"; // 例: 英語 (English, US)
  };
  const TRANS_LANGS = () =>
    [["none", "— なし / none —"]].concat(
      LANG_NAMES.map(([c, n, ja, en]) => [c, langLabel(c, n, ja, en)]),
    );
  // 認識言語（Web Speech API のロケール）：[コード, LANG_NAMES のキー, 補足]
  const RECOG_LANGS = [
    ["ja", "ja"],
    ["en-US", "en", "(US)"],
    ["en-GB", "en", "(UK)"],
    ["ko", "ko"],
    ["zh-CN", "zh-CN"],
    ["zh-TW", "zh-TW"],
    ["yue-Hant-HK", "zh-HK"],
    ["fr-FR", "fr"],
    ["it-IT", "it"],
    ["de-DE", "de"],
    ["es-ES", "es", "(ES)"],
    ["es-MX", "es", "(MX)"],
    ["es-US", "es", "(US)"],
    ["es-AR", "es", "(AR)"],
    ["es-CO", "es", "(CO)"],
    ["pt-BR", "pt", "(BR)"],
    ["pt-PT", "pt", "(PT)"],
    ["ru-RU", "ru"],
    ["uk-UA", "uk"],
    ["pl-PL", "pl"],
    ["nl-NL", "nl"],
    ["sv-SE", "sv"],
    ["tr-TR", "tr"],
    ["id-ID", "id"],
    ["vi-VN", "vi"],
    ["th-TH", "th"],
    ["ar-SA", "ar"],
    ["el-GR", "el"],
    ["hi-IN", "hi"],
  ];
  const recogLangOptions = () =>
    RECOG_LANGS.map(([code, key, extra]) => {
      const l = LANG_NAMES.find((x) => x[0] === key);
      return [code, langLabel(code, l[1], l[2], l[3], extra || "")];
    });

  // ======================================================================
  // ユーティリティ
  // ======================================================================
  const getPath = (obj, path) =>
    path.split(".").reduce((o, k) => (o == null ? undefined : o[k]), obj);
  function setPath(obj, path, val) {
    const ks = path.split(".");
    let o = obj;
    for (let i = 0; i < ks.length - 1; i++) {
      if (o[ks[i]] == null) o[ks[i]] = /^\d+$/.test(ks[i + 1]) ? [] : {};
      o = o[ks[i]];
    }
    o[ks[ks.length - 1]] = val;
  }
  let toastTimer = null;
  function toast(msg, kind = "") {
    const el = $("#toast");
    el.textContent = msg;
    el.className = "toast show " + kind;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 2600);
  }
  const debounce = (fn, ms) => {
    let id;
    return (...a) => {
      clearTimeout(id);
      id = setTimeout(() => fn(...a), ms);
    };
  };
  function b64url(obj) {
    return btoa(unescape(encodeURIComponent(JSON.stringify(obj))))
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");
  }
  function baseUrl() {
    return location.href.replace(/[#?].*$/, "").replace(/index\.html$/, "");
  }
  function overlayUrl(withCfg = true) {
    const u = baseUrl() + "overlay.html";
    return withCfg ? u + "?cfg=" + b64url(displayConfig()) : u;
  }
  /** OBS ブラウザソース用の設定（自己署名 https や file:// でも読めるように） */
  function overlaySourceSpec() {
    const cfg = "?cfg=" + b64url(displayConfig());
    if (location.protocol === "file:") {
      // OBS には file:// を「ローカルファイル」として渡す（クエリは付けられないので設定は接続後に配信）
      const path =
        decodeURIComponent(location.pathname).replace(/index\.html$/, "") + "overlay.html";
      return { local: true, localFile: path, url: "file://" + path, note: "file" };
    }
    if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) && location.protocol === "https:") {
      // 自己署名 https は OBS(CEF) が拒否するので Vite の localhost HTTP ポートを使う
      const base = location.pathname.replace(/[^/]*$/, "");
      return {
        local: false,
        url: "http://" + location.hostname + ":4444" + base + "overlay.html" + cfg,
        note: "localhost-http",
      };
    }
    return { local: false, url: overlayUrl(true), note: "web" };
  }

  // ======================================================================
  // 表示設定（overlay に送る部分）
  // ======================================================================
  function displayConfig() {
    return {
      recog: S.recog,
      trans: S.trans,
      bgcolor: S.bgcolor,
      bgTransparent: S.bgTransparent,
      textAlign: S.textAlign,
      vAlign: S.vAlign,
      whiteSpace: S.whiteSpace,
      theme: S.theme,
      anim: S.anim,
      boxColor: S.boxColor,
      boxRadius: S.boxRadius,
      strokeMode: S.strokeMode || "round",
      lines: S.lines,
      lineSpacing: S.lineSpacing,
      loudReact: !!S.loudReact,
      loudStrength: S.loudStrength || "mid",
      ts: Date.now(), // 新旧判定用（overlay は URL の cfg と保存済み設定のうち新しい方を使う）
    };
  }

  // ---- 配信（sink） -----------------------------------------------------
  function sendLocal(msg) {
    const f = $("#previewFrame");
    try {
      f.contentWindow?.postMessage({ jimakuChan: msg }, "*");
    } catch {}
    try {
      if (engine.popup && !engine.popup.closed) engine.popup.postMessage({ jimakuChan: msg }, "*");
    } catch {}
    try {
      engine.bc?.postMessage(msg);
    } catch {}
  }
  function sendObs(msg) {
    if (!engine.obs.connected) return;
    // obs-websocket の emit_event は libobs の obs_data を経由し，数値・文字列だけの配列（slots / lineSpacing 等）を空配列に落とす．
    // そのため overlay 側で優先的に読む JSON 文字列を同梱する（旧 overlay は json を無視して従来通り動く）
    void engine.obs.emitBrowserEvent(
      "jimakuChan",
      Object.assign({}, msg, { json: JSON.stringify(msg) }),
    );
  }
  // OBS 接続中は表示設定を定期的に送り直す（ブラウザソースの再読み込み・キャッシュ後も最新設定に追従させる）
  function startObsHeartbeat() {
    stopObsHeartbeat();
    engine.obsHeartbeat = setInterval(() => {
      if (engine.obs.connected) {
        sendObs({ type: "config", config: displayConfig() });
        resendState(sendObs, true);
      }
    }, 10000);
  }
  function stopObsHeartbeat() {
    clearInterval(engine.obsHeartbeat);
    engine.obsHeartbeat = null;
  }
  function broadcast(msg) {
    sendLocal(msg);
    sendObs(msg);
  }
  const pushConfig = debounce(() => {
    const cfg = displayConfig();
    broadcast({ type: "config", config: cfg });
    try {
      localStorage.setItem("jimakuChan_v2_overlayConfig", JSON.stringify(cfg));
    } catch {}
    $("#overlayUrl").value = overlayUrl(true);
  }, 120);

  // ---- 行の表示 ---------------------------------------------------------
  function showLine(slot, text, animate = false, replace = false, previewText = "") {
    const msg: {
      type: "text";
      slot: number;
      text: string;
      animate: boolean;
      replace: boolean;
      previewText?: string;
    } = { type: "text", slot, text, animate, replace };
    engine.shown[slot] = { text, previewText, interim: false };
    sendLocal(previewText ? { ...msg, previewText } : msg);
    sendObs(msg);
    // テキストソース（任意）
    const name = S.obs.textSources && S.obs.textSources[slot];
    if (name && engine.obs.connected) engine.obs.setText(name, text).catch(() => {});
  }
  function showInterimLine(slot, text) {
    engine.shown[slot] = { text, previewText: "", interim: true };
    broadcast({ type: "interim", slot, text });
    const name = S.obs.textSources && S.obs.textSources[slot];
    if (name && engine.obs.connected) engine.obs.setText(name, text).catch(() => {});
  }
  function setSpeechActive(speaking) {
    if (engine.speaking === speaking) return;
    engine.speaking = speaking;
    broadcast({ type: "activity", speaking });
  }
  // 起動時のタイトル表示は，喋るまで出しっぱなし
  function welcomeLines() {
    return ["[" + t("appName") + " (Ver:" + VERSION + ")]", "[" + t("devs") + "]"];
  }
  function showWelcome() {
    engine.welcome = true;
    const w = welcomeLines();
    showLine(0, w[0], true, true, t("previewSampleSpeech"));
    showLine(1, w[1], true, true, t("previewSampleTranslation"));
  }
  function endWelcome() {
    if (!engine.welcome) return;
    engine.welcome = false;
    clearLines([0, 1, 2, 3], false); // タイトルを全行から消す
  }
  /** 新しく現れた表示先（プレビュー再読込・表示ウィンドウ・OBS 接続）へ現在の表示内容を送り直す．
   *  all=true なら空の行も送る（OBS 定期同期：取りこぼした消去・確定を修復する．表示側は内容が同じなら再描画しない） */
  function resendState(send, all = false) {
    engine.shown.forEach((c, slot) => {
      if (!all && !c.text) return;
      if (c.interim) {
        send({ type: "interim", slot, text: c.text });
        return;
      }
      const msg: {
        type: "text";
        slot: number;
        text: string;
        animate: boolean;
        replace: boolean;
        previewText?: string;
      } = { type: "text", slot, text: c.text, animate: false, replace: true };
      if (send === sendLocal && c.previewText) msg.previewText = c.previewText;
      send(msg);
    });
    send({ type: "activity", speaking: engine.speaking });
  }
  function clearLines(slots, soft = true) {
    if (slots.includes(0)) setSpeechActive(false);
    slots.forEach((i) => {
      engine.shown[i] = { text: "", previewText: "", interim: false };
    });
    broadcast({ type: "clear", slots, soft });
    if (engine.obs.connected)
      slots.forEach((i) => {
        const n = S.obs.textSources && S.obs.textSources[i];
        if (n) engine.obs.setText(n, "").catch(() => {});
      });
  }

  // ======================================================================
  // タイマー（消去）
  // ======================================================================
  function startSpeechTimer() {
    stopSpeechTimer();
    if (!(S.timer > 0)) return;
    engine.speechTimerStart = Date.now();
    engine.speechTimer = setTimeout(() => {
      engine.speechTimer = null;
      clearLines([0]);
      engine.lastFinal = "";
    }, S.timer);
    tickBars();
  }
  function stopSpeechTimer() {
    clearTimeout(engine.speechTimer);
    engine.speechTimer = null;
    setBar("#barSpeech", "#barSpeechT", 0, "");
  }
  function startTransTimer() {
    clearTimeout(engine.transTimer);
    if (!(S.timer > 0)) return;
    engine.transTimerStart = Date.now();
    engine.transTimer = setTimeout(() => {
      engine.transTimer = null;
      clearLines([1, 2, 3]);
    }, S.timer);
    tickBars();
  }
  function setBar(bar, txt, pct, label) {
    $(bar).style.width = pct + "%";
    $(txt).textContent = label;
  }
  function tickBars() {
    cancelAnimationFrame(engine.barRAF);
    const step = () => {
      let alive = false;
      if (engine.speechTimer) {
        const r = Math.max(0, S.timer - (Date.now() - engine.speechTimerStart));
        setBar("#barSpeech", "#barSpeechT", (r / S.timer) * 100, (r / 1000).toFixed(1) + "s");
        alive = true;
      } else setBar("#barSpeech", "#barSpeechT", 0, "");
      if (engine.transTimer) {
        const r = Math.max(0, S.timer - (Date.now() - engine.transTimerStart));
        setBar("#barTrans", "#barTransT", (r / S.timer) * 100, (r / 1000).toFixed(1) + "s");
        alive = true;
      } else setBar("#barTrans", "#barTransT", 0, "");
      if (alive) engine.barRAF = requestAnimationFrame(step);
    };
    engine.barRAF = requestAnimationFrame(step);
  }

  // ======================================================================
  // フィルタ・置換
  // ======================================================================
  const lines = (s) =>
    String(s || "")
      .split(/\r?\n/)
      .map((x) => x.trim())
      .filter(Boolean);
  let filtersReady = Promise.resolve();
  function rebuildFilters() {
    filtersReady = _rebuildFilters().catch((e) => console.warn("[filter]", e));
    return filtersReady;
  }
  async function _rebuildFilters() {
    const on = S.filterOn;
    const extraBad = lines(S.extraBad),
      extraGood = lines(S.extraGood);
    if (!on) {
      engine.filterRecog = null;
      engine.filterTrans = [null, null, null];
      $("#filterInfo").textContent = "";
      return;
    }
    const F = window.JimakuFilter;
    const [fr, ...ft] = await Promise.all([
      F.createFilter(S.recog, extraBad, extraGood),
      ...S.trans.map((l) =>
        l && l !== "none" ? F.createFilter(l, extraBad, extraGood) : Promise.resolve(null),
      ),
    ]);
    engine.filterRecog = fr;
    engine.filterTrans = ft;
    const n = fr ? fr.bad.length : 0;
    $("#filterInfo").textContent = t("filterLoaded", n);
    updateFilterTest();
  }
  function updateFilterTest() {
    const v = $("#filterTestIn").value;
    const out = $("#filterTestOut");
    if (!v) {
      out.textContent = "";
      return;
    }
    let r = applyReplace(v);
    // 認識言語＋翻訳言語のリストをすべて通した結果を表示
    [engine.filterRecog, ...engine.filterTrans].forEach((f) => {
      if (f) r = f.apply(r);
    });
    out.textContent = "→ " + r;
  }
  function rebuildReplace() {
    engine.replaceRules = lines(S.wordReplace)
      .map((l) => {
        const m = l.split(/→|->|=>/);
        if (m.length < 2 || !m[0].trim()) return null;
        const from = m[0].trim(),
          to = m.slice(1).join("→").trim();
        return { re: new RegExp(from.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), to };
      })
      .filter(Boolean);
  }
  function applyReplace(text) {
    let r = text;
    for (const x of engine.replaceRules) r = r.replace(x.re, x.to);
    return r;
  }
  // 認識結果の整形：日本語・中国語などで形態素ごとに入る半角スペースを除去（韓国語は分かち書きなので対象外）
  const CJK =
    "[\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}\\p{Script=Thai}ー、。，．！？「」（）・〜]";
  const RE_CJK_SPACE = new RegExp(
    "(?<=" +
      CJK +
      ")[ \\u3000]+(?=" +
      CJK +
      "|[A-Za-z0-9])|(?<=[A-Za-z0-9])[ \\u3000]+(?=" +
      CJK +
      ")",
    "gu",
  );
  const RE_CJK_SPACE_EDGE = new RegExp(
    "(?<=" + CJK + ")[ \\u3000]+(?=[!?,.、。，．！？])|(?<=[、。，．！？（「])[ \\u3000]+",
    "gu",
  );
  function tidy(text) {
    let r = String(text || "");
    if (/^(ja|zh|th|yue)/i.test(S.recog))
      r = r.replace(RE_CJK_SPACE, "").replace(RE_CJK_SPACE_EDGE, "");
    return r.replace(/\s{2,}/g, " ").trim();
  }
  const filt = (f, s) => (f ? f.apply(s) : s);

  // ======================================================================
  // エンジン（認識 → 表示 → 翻訳）
  // ======================================================================
  let utteranceSeq = 0;
  const interimTranslation = {
    generation: 0,
    latestText: "",
    pendingText: "",
    inFlight: false,
    lastStartedAt: 0,
    timer: null as number | null,
  };
  const INTERIM_TRANSLATION_INTERVAL = 1000;

  function cancelInterimTranslation() {
    interimTranslation.generation++;
    interimTranslation.latestText = "";
    interimTranslation.pendingText = "";
    clearTimeout(interimTranslation.timer);
    interimTranslation.timer = null;
  }

  function queueInterimTranslation(text: string) {
    if (!text.trim() || text === interimTranslation.latestText) return;
    interimTranslation.latestText = text;
    interimTranslation.pendingText = text;
    void processInterimTranslation();
  }

  async function processInterimTranslation() {
    if (interimTranslation.inFlight || !interimTranslation.pendingText) return;
    const delay = INTERIM_TRANSLATION_INTERVAL - (Date.now() - interimTranslation.lastStartedAt);
    if (delay > 0) {
      if (interimTranslation.timer !== null) return;
      interimTranslation.timer = window.setTimeout(() => {
        interimTranslation.timer = null;
        void processInterimTranslation();
      }, delay);
      return;
    }

    const text = interimTranslation.pendingText;
    const generation = interimTranslation.generation;
    interimTranslation.pendingText = "";
    interimTranslation.inFlight = true;
    interimTranslation.lastStartedAt = Date.now();
    try {
      const results = await engine.translator.translateLive(text, S.recog, S.trans.slice());
      if (generation !== interimTranslation.generation || !engine.running || engine.muted) return;
      results.forEach((result) => {
        if (!result.ok || result.slot == null) return;
        const slot = result.slot + 1;
        showInterimLine(slot, filt(engine.filterTrans[result.slot], result.text));
      });
    } catch (error) {
      console.warn("[trans] interim translation failed", error);
    } finally {
      interimTranslation.inFlight = false;
      if (interimTranslation.pendingText) void processInterimTranslation();
    }
  }

  function clearNoResultUI() {
    const b = $("#btnNoResultHelp");
    if (b.hidden) return;
    b.hidden = true;
    if ($("#engineStatus").textContent === t("msgNoResult")) $("#engineStatus").textContent = "";
  }
  function buildRecognizer() {
    if (engine.recognizer) {
      engine.recognizer.stop();
    }
    const opts = {
      lang: S.recog,
      processLocally: S.recogModel === "local",
      shortPause: Number(S.shortPause) || 0,
      mode: S.recogMode || "restart",
      // start(track) を使わないとき（未対応／「マイク選択を使わない」）は track を渡さない
      audioTrack: !noTrack() && engine.mic ? engine.mic.outTrack : null,
      fallbackTrack: !noTrack() && engine.mic ? engine.mic.rawFallback : null,
      noStallFallback: isTab(),
      phrases:
        S.recogModel === "local"
          ? lines(S.wordBoost).map((p) => ({ phrase: p, boost: Number(S.wordBoostStrength) || 5 }))
          : [],
    };
    const tinyAsr = window.TinyAsrRecognizer.usesTinyAsr(opts);
    if (tinyAsr && engine.mic && engine.mic.track)
      opts.audioTrack = engine.mic.outTrack || engine.mic.track;
    const R = tinyAsr ? new window.TinyAsrRecognizer(opts) : new window.JimakuRecognizer(opts);
    listenRecognition(R, "state", (detail) =>
      setMicPill({ running: !!detail.running, listening: !!detail.listening }),
    );
    listenRecognition(R, "error", (detail) => {
      const code = detail.error;
      if (detail.fatal) {
        const message = tinyAsr
          ? code === "model-not-installed"
            ? t("tinyAsrNeedInstall")
            : code === "unsupported"
              ? t("tinyAsrUnavailable")
              : code === "not-allowed"
                ? t("msgMicDenied")
                : t("tinyAsrFailed")
          : code === "unsupported"
            ? t("msgUnsupported")
            : code === "language-not-supported" || code === "phrases-not-supported"
              ? t("msgLangUnsupported")
              : t("msgMicDenied");
        toast(message, "err");
        setRunning(false);
        $("#engineStatus").textContent = message;
        if (tinyAsr && code === "model-not-installed") {
          void refreshLocalModelUI().then(() => {
            const button = $("#btnInstallLocal");
            const opts = { lang: S.recog, processLocally: S.recogModel === "local" };
            if (!window.TinyAsrRecognizer.usesTinyAsr(opts) || button.hidden || button.disabled)
              return;
            const basicTab = $('#tabs button[data-tab="basic"]');
            if (basicTab && !basicTab.classList.contains("on")) basicTab.click();
            const details = button.closest("details");
            if (details) details.open = true;
            button.scrollIntoView({ behavior: "smooth", block: "center" });
            button.focus();
          });
        }
      } else $("#engineStatus").textContent = detail.message || "";
    });
    R.addEventListener("fallback", () => {
      toast(t("msgFallbackCloud"), "err");
      S.recogModel = "cloud";
      syncSeg("recogModel");
      saveSettings();
    });
    listenRecognition(R, "recovered", (detail) => {
      $("#engineStatus").textContent = t("msgRecovered", detail.count);
    });
    listenRecognition(R, "trackunsupported", (detail) => {
      if (isTab()) {
        if (detail.reason !== "stalled") engine.trackSupported = false;
        stopWithMessage(t("msgTabUnsupported"));
        renderMicSelect();
        updateMicUI();
        return;
      }
      if (detail.reason === "stalled") {
        uiState.micDeviceId = MIC_DIRECT;
        ui.save({ micDeviceId: MIC_DIRECT });
        toast(t("msgTrackStalled"), "err");
      } else engine.trackSupported = false;
      renderMicSelect();
      updateMicUI();
      updateMicProcUI();
      if (engine.mic && engine.running) engine.mic.open(null).catch(() => {});
    });
    R.addEventListener("trackrejected", () => {
      if (engine.mic) engine.mic.procBlocked = true;
      updateMicProcUI();
    });
    R.addEventListener("noresult", () => {
      toast(t("msgNoResult"), "err");
      $("#engineStatus").textContent = t("msgNoResult");
      $("#btnNoResultHelp").hidden = false;
    });
    const handleFinal = (detail: RecognitionEventDetail) => {
      clearNoResultUI();
      if (!engine.muted) void onFinal(detail.text, detail, tinyAsr);
    };
    if (tinyAsr) {
      listenRecognition(R, "activity", (detail) => {
        if (!detail.speaking) return;
        clearNoResultUI();
        if (!engine.muted) onSpeechActivity();
      });
      listenRecognition(R, "interim", (detail) => {
        clearNoResultUI();
        if (!engine.muted) onInterim(detail.text);
      });
      listenRecognition(R, "final", handleFinal);
    } else {
      window.JimakuRecognizer.bindResultEvents(R, {
        onInterim: (detail) => {
          clearNoResultUI();
          if (!engine.muted) onInterim(detail.text);
        },
        onFinal: handleFinal,
      });
    }
    engine.recognizer = R;
    return R;
  }
  function onInterim(text) {
    const raw = String(text || "");
    if (!raw.trim()) {
      if (engine.shown[0].interim) {
        cancelInterimTranslation();
        clearLines([0, 1, 2, 3], false);
      }
      return;
    }
    onSpeechActivity();
    const replaced = applyReplace(tidy(raw));
    const shown = filt(engine.filterRecog, replaced);
    if (!shown.trim()) {
      if (engine.shown[0].interim) {
        cancelInterimTranslation();
        clearLines([0, 1, 2, 3], false);
      }
      return;
    }
    if (!engine.shown[0].interim) {
      utteranceSeq++;
      cancelInterimTranslation();
      clearLines([1, 2, 3], false);
    }
    showInterimLine(0, shown);
    queueInterimTranslation(replaced);
  }
  function onSpeechActivity() {
    endWelcome();
    if (engine.speechTimer) stopSpeechTimer();
    setSpeechActive(true);
  }
  async function onFinal(text, detail: RecognitionEventDetail = {}, tinyAsr = false) {
    const seq = ++utteranceSeq;
    const correction = !!detail.replace;
    let replaced = applyReplace(tidy(text));
    if (tinyAsr) replaced = replaced.replace(/\.$/, "");
    const shown = filt(engine.filterRecog, replaced);
    const activeInterim = engine.shown[0];
    if (
      detail.reason === "eou" &&
      activeInterim.interim &&
      activeInterim.text.replace(/\.$/, "") !== shown
    ) {
      const latestInterimText = interimTranslation.latestText;
      cancelInterimTranslation();
      clearLines([1, 2, 3], false);
      if (latestInterimText) queueInterimTranslation(latestInterimText);
      return;
    }
    cancelInterimTranslation();
    const interimSlots = [1, 2, 3].filter((slot) => engine.shown[slot].interim);
    if (interimSlots.length) clearLines(interimSlots, false);
    endWelcome();
    setSpeechActive(false);
    engine.lastFinal = shown;
    const animate = !(tinyAsr && correction);
    showLine(0, shown, animate, correction);
    startSpeechTimer();
    if (S.bouyomi && window.BouyomiChanClient) {
      try {
        new window.BouyomiChanClient().talk(shown);
      } catch {}
    }
    // 翻訳
    const targets = S.trans.slice();
    if (!targets.some((x) => x && x !== "none")) return;
    setPill("#pillTrans", "busy", t("pillTransBusy"));
    const results = await engine.translator.translateAll(replaced, S.recog, targets);
    if (seq !== utteranceSeq || engine.muted) return; // 新しい発話が来ていたら（ミュートされたら）古い結果は捨てる
    let any = false;
    results.forEach((r) => {
      const slot = r.slot + 1;
      if (r.ok) {
        showLine(slot, filt(engine.filterTrans[r.slot], r.text), animate, correction);
        any = true;
      }
    });
    if (any) startTransTimer();
    const bad = results.filter((r) => !r.ok);
    setPill(
      "#pillTrans",
      bad.length ? "err" : "on",
      bad.length
        ? bad[0].error || "error"
        : results[0].via === "tinytranslate"
          ? "TinyTranslate"
          : t("pillTransIdle"),
    );
    updateTransCount();
  }
  function updateTransCount() {
    const tr = engine.translator;
    $("#transCountLabel").textContent = tr.count ? t("transCount", tr.count) : "";
  }

  function setRunning(on, keepTab = false) {
    engine.running = on;
    $("#btnStart").hidden = on;
    $("#btnStop").hidden = !on;
    if (!on) {
      cancelInterimTranslation();
      setSpeechActive(false);
      if (engine.mic) engine.mic.close(keepTab);
      setMicPill({ running: false, listening: false });
      stopSpeechTimer();
      clearTimeout(engine.transTimer);
      engine.transTimer = null;
    }
    syncLoudTimer();
  }
  async function startEngine() {
    if (engine.running) return;
    setRunning(true);
    engine.lastFinal = "";
    setSpeechActive(false);
    if (!engine.welcome) clearLines([0, 1, 2, 3], false);
    // マイクを先に取り，その track で認識を始める（許可ダイアログが二重に出ない）
    const gen = ++engine.micOpenGen;
    if (isTab() && (!engine.mic || !engine.mic.supported || !engine.mic.tabSupported)) {
      stopWithMessage(t("msgTabUnsupported"));
      return;
    }
    if (engine.mic && engine.mic.supported) {
      engine.mic.configure(micOpts());
      try {
        await engine.mic.open(noTrack() ? null : uiState.micDeviceId || null);
      } catch (e) {
        if (gen !== engine.micOpenGen || !engine.running) return;
        if (isTab()) {
          // タブの音声：取れなければ既定マイクで代わりに認識せず止める（別の音が字幕になるのを防ぐ）
          const n = e && e.name;
          stopWithMessage(
            t(
              n === "InvalidStateError"
                ? "msgTabClick"
                : n === "NoAudioError"
                  ? "msgTabNoAudio"
                  : n === "NotSupportedError"
                    ? "msgTabUnsupported"
                    : "msgTabCancel",
            ),
            n !== "InvalidStateError",
          );
          return;
        }
        if (e && (e.name === "NotAllowedError" || e.name === "SecurityError")) {
          const msg = t("msgMicDenied");
          toast(msg, "err");
          setRunning(false);
          $("#engineStatus").textContent = msg;
          return;
        }
        console.warn("[mic] open 失敗．既定マイクで認識します", e); // 取れなくても認識は既定マイクで続ける
      }
      if (gen !== engine.micOpenGen || !engine.running) {
        engine.mic.close();
        return;
      }
      if (!noTrack() && engine.mic.stream) {
        // 2 つ目の入力（任意）と音声処理の準備ができるまで少し待つ（起動直後に認識を作り直さないため）
        if (uiState.mic2DeviceId)
          await Promise.race([
            engine.mic.setSecond(uiState.mic2DeviceId),
            new Promise((r) => setTimeout(r, 1500)),
          ]);
        if (engine.mic.needsProcessing) await engine.mic.whenReady(500);
        if (gen !== engine.micOpenGen || !engine.running) {
          engine.mic.close();
          return;
        }
      }
      updateMicProcUI();
    }
    const R = buildRecognizer();
    // 伏字リストの読込を待ってから開始（最大 4 秒）
    await Promise.race([filtersReady, new Promise((r) => setTimeout(r, 4000))]);
    await R.start();
    if (engine.muted && noTrack()) void R.stop(); // track を使わないとき：ミュート中は認識そのものを止める
    if (R.running || engine.muted) {
      toast(t("msgStarted"), "ok");
      $("#engineStatus").textContent = "";
    } else setRunning(false);
  }
  function stopEngine(silent = false, keepTab = false) {
    engine.micOpenGen++;
    if (engine.recognizer) engine.recognizer.stop();
    setRunning(false, keepTab);
    if (!silent) toast(t("msgStopped"));
  }
  /** 止めて理由を状態欄にも残す（トーストは消えるため） */
  function stopWithMessage(msg, isErr = true) {
    stopEngine(true);
    toast(msg, isErr ? "err" : undefined);
    $("#engineStatus").textContent = msg;
  }
  // 設定変更での作り直し：タブの共有は続けたまま（タブを選び直させない）
  const restartEngine = debounce(() => {
    if (engine.running) {
      stopEngine(true, true);
      void startEngine();
    }
  }, 400);

  // ======================================================================
  // マイク選択 & 入力レベルメーター
  // ======================================================================
  const METER_MIN = -60,
    SILENT_DB = -55,
    SILENT_MS = 5000;
  const meter = { lastLoud: 0, lastFrame: 0 };
  function micLabel(d, i) {
    return d.label || t("micDevice", i + 1);
  }
  // プルダウンの「マイク選択を使わない」：start(track) を使わず start()（Chrome の既定マイク）で認識する．
  // start(track) で認識が始まらない環境（Issue #14）向け．自動で切り替わることもある（localStorage に保存）
  const MIC_DIRECT = "direct";
  function noTrack() {
    return engine.trackSupported === false || uiState.micDeviceId === MIC_DIRECT;
  }
  // プルダウンの「Chrome のタブの音声」：開始時に Chrome の共有画面でタブを選ぶ（getDisplayMedia）．start(track) が必須
  const MIC_TAB = "tab";
  function isTab() {
    return uiState.micDeviceId === MIC_TAB;
  }
  function renderMicSelect() {
    const sel = $("#micSelect");
    if (!sel || !engine.mic) return;
    const want = uiState.micDeviceId || "";
    const devs = engine.mic.devices;
    const tabOk = engine.mic.tabSupported && engine.trackSupported !== false;
    sel.innerHTML =
      '<option value="">' +
      t("micDefault") +
      "</option>" +
      devs
        .map(
          (d, i) =>
            `<option value="${d.deviceId}">${micLabel(d, i).replace(/</g, "&lt;")}</option>`,
        )
        .join("") +
      (tabOk ? '<option value="' + MIC_TAB + '">' + t("micTab") + "</option>" : "") +
      '<option value="' +
      MIC_DIRECT +
      '">' +
      t("micDirect") +
      "</option>";
    sel.value =
      want === MIC_DIRECT || (want === MIC_TAB && tabOk) || devs.some((d) => d.deviceId === want)
        ? want
        : "";
    const sel2 = $("#mic2Select");
    if (!sel2) return;
    const want2 = uiState.mic2DeviceId || "";
    sel2.innerHTML =
      '<option value="">' +
      t("mic2None") +
      "</option>" +
      devs
        .map(
          (d, i) =>
            `<option value="${d.deviceId}">${micLabel(d, i).replace(/</g, "&lt;")}</option>`,
        )
        .join("");
    sel2.value = devs.some((d) => d.deviceId === want2) ? want2 : "";
  }
  function updateMicUI() {
    const old = engine.trackSupported === false;
    $("#micSelect").disabled = old || !engine.mic || !engine.mic.supported;
    const direct = !old && uiState.micDeviceId === MIC_DIRECT,
      tab = !old && isTab();
    $("#micOld").hidden = !old && !direct && !tab;
    $("#micOld").dataset.i18n = direct ? "micDirectNote" : tab ? "micTabNote" : "micOld"; // 言語切替でも正しい文に戻るよう data-i18n ごと替える
    $("#micOld").textContent = t($("#micOld").dataset.i18n);
    if (old) $("#micSelect").value = "";
  }
  function onMicLevel(detail: MicEventDetail) {
    const { db, smooth, peak } = detail,
      now = performance.now();
    const pct = (v) => Math.max(0, Math.min(100, ((v - METER_MIN) / -METER_MIN) * 100));
    $("#micFill").style.clipPath = `inset(0 ${100 - pct(smooth)}% 0 0)`;
    const pk = $("#micPeak");
    pk.style.left = pct(peak) + "%";
    pk.style.opacity = peak > METER_MIN + 1 ? 1 : 0;
    $("#micMeter").classList.toggle("hot", smooth > -6);
    $("#micMeter").setAttribute("aria-valuenow", Math.round(smooth));
    $("#micVal").textContent =
      db <= -99 && !engine.mic.stream ? "" : smooth <= -99 ? "-∞" : Math.round(smooth) + " dB";
    $("#micBox").classList.toggle("idle", !engine.mic.stream);
    // 認識中に 5 秒以上ほぼ無音なら案内（画面が隠れていて計測が止まっていた間は数えない）
    if (now - meter.lastFrame > 1000 || db >= SILENT_DB || !engine.mic.stream) meter.lastLoud = now;
    meter.lastFrame = now;
    $("#micWarn").hidden = !(
      engine.running &&
      engine.mic.stream &&
      !engine.muted &&
      !(engine.mic.gateOn && engine.mic.gateReady) &&
      now - meter.lastLoud > SILENT_MS
    );
  }

  // ---- 入力の調整（音量・ノイズゲート・2 つ目の入力）・ミュート ----
  const micOpts = () => ({
    gainDb: uiState.micGain || 0,
    gateOn: !!uiState.micGateOn,
    gateDb: uiState.micGateDb == null ? -50 : uiState.micGateDb,
    mix2Vol: (uiState.mic2Vol == null ? 100 : uiState.mic2Vol) / 100,
    muted: engine.muted,
  });
  function renderMicAdv() {
    const o = micOpts();
    $("#micGain").value = o.gainDb;
    $("#micGainVal").textContent = (o.gainDb > 0 ? "+" : "") + o.gainDb + " dB";
    $("#micGateOn").checked = o.gateOn;
    $("#micGate").value = o.gateDb;
    $("#micGateVal").textContent = o.gateDb + " dB";
    $("#mic2Vol").value = Math.round(o.mix2Vol * 100);
    $("#mic2Val").textContent = Math.round(o.mix2Vol * 100) + " %";
    $("#micGate").disabled = !o.gateOn;
  }
  /** 音声処理まわりの案内・無効表示（旧 Chrome／処理後 track の拒否／AudioContext が未開始） */
  function updateMicProcUI() {
    const mic = engine.mic;
    if (!mic) return;
    const blocked = noTrack() || mic.procBlocked;
    ["#micGain", "#micGateOn", "#micGate", "#mic2Select", "#mic2Vol"].forEach((sel) => {
      $(sel).disabled = blocked || !mic.supported;
    });
    if (!blocked) {
      $("#micGate").disabled = !uiState.micGateOn;
      if (!mic.gateSupported) $("#micGateOn").disabled = $("#micGate").disabled = true;
    }
    const note = $("#micProcNote");
    let msg = "";
    if (engine.trackSupported === false) msg = t("micProcOld");
    else if (noTrack()) msg = t("micProcDirect");
    else if (mic.procBlocked) msg = t("micProcRejected");
    else if (engine.running && mic.stream && mic.needsProcessing && mic.ctxState !== "running")
      msg = t("micProcWait");
    note.textContent = msg;
    note.hidden = !msg;
  }
  /** outTrack（処理後 or 生）が変わったら，認識中なら新しい track で認識を作り直す */
  function syncAudioTrack() {
    const R = engine.recognizer,
      mic = engine.mic;
    if (R && mic && engine.running && !noTrack() && mic.stream) {
      const tr = mic.outTrack;
      if (tr && tr !== R.audioTrack) {
        R.fallbackTrack = mic.rawFallback;
        R.configure({ audioTrack: tr });
      }
    }
    updateMicProcUI();
  }
  function updateMuteUI() {
    $("#btnMute").textContent = engine.muted ? t("btnUnmute") : t("btnMute");
    $("#micMuted").hidden = !engine.muted;
    $("#micBox").classList.toggle("muted", engine.muted);
  }
  function setMuted(on) {
    on = !!on;
    if (engine.muted === on) return;
    engine.muted = on;
    if (engine.mic) engine.mic.configure({ muted: on });
    if (on) {
      cancelInterimTranslation();
      setSpeechActive(false);
      engine.lastFinal = "";
      stopSpeechTimer();
      clearTimeout(engine.transTimer);
      engine.transTimer = null;
      clearLines([0, 1, 2, 3], false);
    }
    // start(track) 未対応の Chrome：認識そのものを止める／再開する
    if (engine.running && noTrack() && engine.recognizer) {
      if (on) engine.recognizer.stop();
      else engine.recognizer.start();
    }
    updateMuteUI();
    toast(t(on ? "msgMuted" : "msgUnmuted"), on ? undefined : "ok");
  }

  // ---- 声の大きさ（見た目設定 loudReact：overlay へ {type:'level', v} を約 15Hz で送る．オフのときは送らない） ----
  function syncLoudTimer() {
    const on = !!S.loudReact && engine.running;
    if (on && !engine.loudTimer) {
      engine.loudSent = -1;
      engine.loudTimer = setInterval(sendLoud, 66);
    } else if (!on && engine.loudTimer) {
      clearInterval(engine.loudTimer);
      engine.loudTimer = null;
      engine.lastLv = 0;
    }
  }
  function sendLoud() {
    if (!engine.mic || !engine.mic.stream) return;
    const now = performance.now(),
      dt = Math.min(0.3, (now - (engine.loudAt || now)) / 1000);
    engine.loudAt = now;
    const x = Math.max(0, Math.min(1, (engine.mic.measure() + 40) / 30)); // -40〜-10 dBFS → 0〜1
    let v = x * x; // 普通の声ではあまり動かさず，叫ぶと大きく
    v = v > engine.lastLv ? v : Math.max(v, engine.lastLv - dt * 3); // 立上りは即，下がりは約 0.3 秒
    engine.lastLv = v;
    const out = Math.round(v * 100) / 100;
    if (out === engine.loudSent) return;
    engine.loudSent = out;
    broadcast({ type: "level", v: out }); // スカラーのみ（OBS の emit_event は配列を落とすため）
  }
  function initMic() {
    const mic = engine.mic;
    if (!mic) {
      $("#micBox").hidden = true;
      return;
    }
    listenMic("devices", () => renderMicSelect());
    listenMic("level", onMicLevel);
    mic.addEventListener("fallback", () => toast(t("msgMicFallback"), "err"));
    listenMic("ended", async (detail) => {
      if (!engine.running) return;
      // タブの共有が終わった（「共有を停止」・タブを閉じた）：既定マイクには切り替えず止める
      if (detail.tab) {
        stopWithMessage(t("msgTabEnded"), false);
        return;
      }
      // 使用中のマイクが外れた：既定マイクに戻して認識を続ける
      toast(t("msgMicEnded"), "err");
      try {
        await mic.open(null);
      } catch {
        return;
      }
      if (engine.recognizer)
        engine.recognizer.configure({ audioTrack: mic.outTrack, fallbackTrack: mic.rawFallback });
      if (uiState.mic2DeviceId) void mic.setSecond(uiState.mic2DeviceId);
    });
    mic.addEventListener("route", syncAudioTrack);
    listenMic("gate", (detail) => {
      const closed = !detail.open && mic.gateOn && mic.gateReady;
      $("#micGateTag").hidden = !closed;
      $("#micBox").classList.toggle("gated", closed);
      if (detail.unsupported) updateMicProcUI();
    });
    listenMic("second", (detail) => {
      if (!detail.ok) toast(t("mic2Failed"), "err");
    });
    const apply = () => {
      mic.configure(micOpts());
      renderMicAdv();
      if (!uiState.micGateOn) {
        $("#micGateTag").hidden = true;
        $("#micBox").classList.remove("gated");
      }
      updateMicProcUI();
    };
    $("#micGain").addEventListener("input", (e) => {
      uiState.micGain = Number(e.target.value);
      apply();
    });
    $("#micGateOn").addEventListener("change", (e) => {
      uiState.micGateOn = e.target.checked;
      apply();
    });
    $("#micGate").addEventListener("input", (e) => {
      uiState.micGateDb = Number(e.target.value);
      apply();
    });
    $("#mic2Vol").addEventListener("input", (e) => {
      uiState.mic2Vol = Number(e.target.value);
      apply();
    });
    ["#micGain", "#micGateOn", "#micGate", "#mic2Vol"].forEach((sel) =>
      $(sel).addEventListener("change", () =>
        ui.save({
          micGain: uiState.micGain,
          micGateOn: !!uiState.micGateOn,
          micGateDb: uiState.micGateDb,
          mic2Vol: uiState.mic2Vol,
        }),
      ),
    );
    $("#mic2Select").addEventListener("change", (e) => {
      uiState.mic2DeviceId = e.target.value;
      ui.save({ mic2DeviceId: e.target.value });
      if (engine.running && mic.stream && !noTrack()) void mic.setSecond(e.target.value);
    });
    $("#btnMute").addEventListener("click", () => setMuted(!engine.muted));
    window.addEventListener("keydown", (e) => {
      if (
        e.ctrlKey &&
        e.shiftKey &&
        !e.metaKey &&
        !e.altKey &&
        (e.code === "KeyM" || e.key.toLowerCase() === "m")
      ) {
        e.preventDefault();
        setMuted(!engine.muted);
      }
    });
    mic.configure(micOpts());
    renderMicAdv();
    updateMuteUI();
    $("#micSelect").addEventListener("change", (e) => {
      uiState.micDeviceId = e.target.value;
      ui.save({ micDeviceId: e.target.value });
      updateMicUI();
      updateMicProcUI();
      restartEngine(); // 認識中ならストリームを開き直して認識を再起動
    });
    void mic.refreshDevices();
    updateMicUI();
  }

  function setMicPill(st: { running: boolean; listening: boolean }) {
    const p = $("#pillMic");
    p.className = "pill " + (st.running ? (st.listening ? "on" : "busy") : "");
    p.querySelector("span").textContent = st.running
      ? st.listening
        ? t("pillMicListen")
        : t("pillMicOn")
      : t("pillMicOff");
  }
  function setPill(sel, cls, text) {
    const p = $(sel);
    p.className = "pill " + (cls || "");
    p.querySelector("span").textContent = text;
  }

  // ======================================================================
  // 翻訳モデル
  // ======================================================================
  let modelCheckGen = 0;
  async function refreshTranslatorUI() {
    const gen = ++modelCheckGen;
    const tr = engine.translator;
    const tinyTranslate = tr._tinyTranslate;
    const st = $("#translationStatus");
    const supported = !!tinyTranslate?.isSupported();
    if (supported) {
      st.textContent = t("tinyTranslateReady");
      st.className = "status ok";
      tinyTranslate.onProgress = (progress) => {
        if (gen !== modelCheckGen) return;
        const percent = progress.total
          ? `${Math.min(100, Math.round((progress.loaded / progress.total) * 100))}%`
          : "";
        st.textContent = t("tinyTranslateProgress", progress.label, percent);
        st.className = "status busy";
      };
    } else {
      st.textContent = t("tinyTranslateUnavailable");
      st.className = "status warn";
    }
    let needDl = false;
    await Promise.all(
      S.trans.map(async (l, i) => {
        const b = $("#modelBadge" + i);
        if (!l || l === "none") {
          b.hidden = true;
          return;
        }
        if (!supported || !tinyTranslate) {
          b.hidden = false;
          b.className = "badge err";
          b.textContent = t("modelNo");
          return;
        }
        const ready = tinyTranslate.isPairReady(S.recog, l);
        b.hidden = false;
        b.className = "badge " + (ready ? "ok" : "warn");
        b.textContent = ready ? t("modelReady") : t("tinyModelFirstUse");
        if (!ready) needDl = true;
      }),
    );
    if (gen === modelCheckGen) $("#btnDownloadModels").hidden = !needDl;
  }
  async function downloadModels() {
    const btn = $("#btnDownloadModels");
    btn.disabled = true;
    try {
      const tinyTranslate = engine.translator._tinyTranslate;
      if (tinyTranslate?.isSupported()) {
        for (const language of S.trans) {
          if (language && language !== "none") await tinyTranslate.prepare(S.recog, language);
        }
      }
    } catch (error) {
      console.warn("[trans] TinyTranslate model download failed:", error);
      $("#translationStatus").textContent = t("tinyTranslateDownloadFailed");
      $("#translationStatus").className = "status err";
    } finally {
      btn.disabled = false;
      void refreshTranslatorUI();
    }
  }

  // ======================================================================
  // ローカル認識モデル
  // ======================================================================
  let localModelCheckGen = 0;
  async function refreshLocalModelUI() {
    const gen = ++localModelCheckGen;
    const el = $("#localModelStatus"),
      btn = $("#btnInstallLocal"),
      btnEn = $("#btnInstallEn"),
      enNote = $("#enModelNote"),
      delGuide = $("#delGuide");
    const local = S.recogModel === "local";
    const tinyAsr = window.TinyAsrRecognizer.usesTinyAsr({ lang: S.recog, processLocally: local });
    if (tinyAsr) {
      const a = await window.TinyAsrRecognizer.availability();
      if (gen !== localModelCheckGen) return;
      const map = {
        available: ["ok", t("tinyAsrReady")],
        downloadable: ["warn", t("tinyAsrModelMissing")],
        downloading: ["warn", t("tinyAsrDownloading")],
        unavailable: ["err", t("tinyAsrUnavailable")],
      };
      const [cls, label] = map[a] || ["", a];
      el.className = "status " + cls;
      el.textContent = label;
      btn.textContent = t("tinyAsrInstall");
      btn.hidden = a !== "downloadable";
      btn.disabled = a === "downloading";
      btnEn.hidden = true;
      enNote.hidden = true;
      delGuide.hidden = true;
      delGuide.open = false;
      return;
    }
    const a = await window.JimakuRecognizer.localAvailability(S.recog);
    if (gen !== localModelCheckGen) return;
    const present = a === "available" || a === "downloading";
    const cloudMayUseLocal = a !== "unavailable" && a !== "unknown";
    if (local) {
      const map = {
        available: ["ok", t("localOk")],
        downloadable: ["warn", t("localDl")],
        downloading: ["warn", t("localDling")],
        unavailable: ["err", t("localNo")],
        unknown: ["", t("localUnknown")],
      };
      const [cls, label] = map[a] || ["", a];
      el.className = "status " + cls;
      el.textContent = label;
    } else if (cloudMayUseLocal) {
      el.className = "status warn";
      el.textContent = t("localCloudWarn");
    } else {
      el.className = "status";
      el.textContent = "";
    }
    btn.textContent = t("btnInstallLocal");
    btn.disabled = false;
    btn.hidden = !local || a !== "downloadable";
    delGuide.hidden = local ? !present : !cloudMayUseLocal;
    if (delGuide.hidden) delGuide.open = false;
    let needEn = local && a === "available" && !/^en/i.test(S.recog);
    if (needEn) needEn = (await window.JimakuRecognizer.localAvailability("en-US")) !== "available";
    if (gen !== localModelCheckGen) return;
    enNote.hidden = btnEn.hidden = !needEn;
    enNote.textContent = needEn ? t("enModelNote") : "";
  }

  // ======================================================================
  // OBS
  // ======================================================================
  function setObsUI(state, detail) {
    const connected = state === "connected";
    setPill(
      "#pillObs",
      connected ? "on" : state === "connecting" ? "busy" : state === "error" ? "err" : "",
      connected ? t("pillObsOn") : t("pillObsOff"),
    );
    $("#btnObsConnect").hidden = connected;
    $("#btnObsDisconnect").hidden = !connected;
    $("#btnObsAddSource").disabled = !connected;
    $("#btnObsTest").disabled = !connected;
    const st = $("#obsStatus");
    st.textContent = detail || "";
    st.className =
      "status " +
      (connected ? "ok" : state === "error" || (state === "disconnected" && detail) ? "err" : "");
  }
  async function obsConnect(auto = false) {
    try {
      await engine.obs.connect(S.obs.url || "ws://localhost:4455", S.obs.password || "", {
        autoReconnect: true,
      });
      if (!auto) toast(t("msgObsConnected"), "ok");
      // 表示設定・現在の表示内容の送信は onStatus('connected') 側で行う（自動再接続時も同じ経路）
    } catch {
      if (!auto) toast(t("msgObsFailed"), "err");
    }
  }
  async function obsAddSource() {
    try {
      const spec = overlaySourceSpec();
      const r = await engine.obs.ensureOverlaySource(spec.url, {
        localFile: spec.local ? spec.localFile : null,
      });
      toast(r.created ? t("msgObsAdded") : t("msgObsUpdated"), "ok");
      $("#obsStatus").textContent =
        spec.note === "localhost-http"
          ? t("obsNoteLocalhost")
          : spec.note === "file"
            ? t("obsNoteFile")
            : "";
      // 読み込み直後に設定を数回送る（ページのロード完了を待つ）
      [800, 2000, 4000].forEach((ms) =>
        setTimeout(() => sendObs({ type: "config", config: displayConfig() }), ms),
      );
    } catch (e) {
      toast("OBS: " + (e.message || e), "err");
    }
  }
  async function obsTest() {
    const ok1 = await engine.obs.emitBrowserEvent("jimakuChan", {
      type: "config",
      config: displayConfig(),
    });
    showLine(0, t("msgTest"), true);
    if (S.trans[0] && S.trans[0] !== "none") showLine(1, t("msgTestTrans"), true);
    engine.lastFinal = t("msgTest");
    startSpeechTimer();
    startTransTimer();
    const st = $("#obsStatus");
    if (ok1) {
      st.textContent = t("obsTestSent");
      st.className = "status ok";
    } else {
      st.textContent = t("obsTestFailed");
      st.className = "status err";
    }
  }

  // ======================================================================
  // 表示ウィンドウ（ポップアップ）
  // ======================================================================
  function openPopup() {
    const url = baseUrl() + "overlay.html?popup=1&cfg=" + b64url(displayConfig());
    const w = window.open(
      url,
      "jimakuChanDisplay",
      "popup=yes,width=1280,height=240,left=100,top=100",
    );
    if (!w) {
      toast(t("popupBlocked"), "err");
      return;
    }
    engine.popup = w;
    setTimeout(() => {
      sendLocal({ type: "config", config: displayConfig() });
      resendState(sendLocal);
    }, 700);
  }

  // ======================================================================
  // 表示モード（設定を隠して字幕だけ，同じ URL で運用できる）
  // ======================================================================
  let hintTimer = null;
  const previewBackgroundModes = ["auto", "color", "checker", "black"] as const;
  let previewBgMode: (typeof previewBackgroundModes)[number] = "checker";
  function sendPreviewMode() {
    sendLocal({
      type: "previewMode",
      mode: document.body.classList.contains("display-mode") ? "color" : previewBgMode,
    });
  }
  function setDisplayMode(on, save = true) {
    document.body.classList.toggle("display-mode", on);
    sendPreviewMode(); // 表示モードでは背景色（クロマキー用）．iframe 未読込時は load / hello で再送される
    if (save) ui.save({ displayMode: on });
    if (on) {
      showHint();
    } else {
      document.body.classList.remove("show-hint");
    }
  }
  function showHint() {
    document.body.classList.add("show-hint");
    clearTimeout(hintTimer);
    hintTimer = setTimeout(() => document.body.classList.remove("show-hint"), 2500);
  }
  function toggleDisplayMode() {
    setDisplayMode(!document.body.classList.contains("display-mode"));
  }

  // ======================================================================
  // 設定 ⇄ DOM
  // ======================================================================
  function saveSettings() {
    store.update(S);
  }
  const saveSettingsDebounced = debounce(saveSettings, 250);

  function bindAll() {
    // data-bind
    $$("[data-bind]").forEach((el) => {
      const path = el.dataset.bind;
      const isCheck = el.type === "checkbox";
      const isNum = el.type === "number" || el.type === "range";
      const write = () => {
        const v = isCheck ? el.checked : isNum ? Number(el.value) : el.value;
        setPath(S, path, v);
        onSettingChanged(path, el);
      };
      el.addEventListener(
        isCheck || el.tagName === "SELECT" || el.type === "color" ? "change" : "input",
        write,
      );
      if (el.type === "color" || el.type === "range") el.addEventListener("input", write);
    });
    // segmented
    $$("[data-seg]").forEach((seg) => {
      seg.querySelectorAll("button").forEach((b) =>
        b.addEventListener("click", () => {
          setPath(S, seg.dataset.seg, b.dataset.val);
          syncSeg(seg.dataset.seg);
          onSettingChanged(seg.dataset.seg, seg);
        }),
      );
    });
    // chips
    $$("[data-chips]").forEach((box) => {
      box.querySelectorAll(".chip").forEach((b) =>
        b.addEventListener("click", () => {
          setPath(S, box.dataset.chips, b.dataset.val);
          syncChips(box.dataset.chips);
          onSettingChanged(box.dataset.chips, box);
        }),
      );
    });
  }
  function syncSeg(path) {
    const seg = $(`[data-seg="${path}"]`);
    if (!seg) return;
    const v = String(getPath(S, path));
    seg.querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.val === v));
  }
  function syncChips(path) {
    const box = $(`[data-chips="${path}"]`);
    if (!box) return;
    const v = String(getPath(S, path));
    box.querySelectorAll(".chip").forEach((b) => b.classList.toggle("on", b.dataset.val === v));
    if (path === "theme")
      $("#lBoxColor").parentElement.style.opacity = v === "box" || v === "pill" ? 1 : 0.55;
  }
  function syncNums() {
    $$("[data-num]").forEach((el) => {
      el.textContent = getPath(S, el.dataset.num);
    });
  }

  /** S → DOM 全反映 */
  function renderAll() {
    $$("[data-bind]").forEach((el) => {
      const v = getPath(S, el.dataset.bind);
      if (el.type === "checkbox") el.checked = !!v;
      else if (v !== undefined && v !== null) el.value = v;
    });
    $$("[data-seg]").forEach((seg) => syncSeg(seg.dataset.seg));
    refreshRecogModeUI();
    $$("[data-chips]").forEach((box) => syncChips(box.dataset.chips));
    syncNums();
    renderStyleRows();
    renderPresetSelect();
    $("#overlayUrl").value = overlayUrl(true);
    syncLoudTimer();
  }

  function refreshRecogModeUI() {
    const opts = { lang: S.recog, processLocally: S.recogModel === "local" };
    const tinyAsr = window.TinyAsrRecognizer.usesTinyAsr(opts);
    const seg = $('[data-seg="recogMode"]');
    const status = $("#recogModeStatus");
    const pauseStatus = $("#tinyAsrPauseStatus");
    if (!seg || !status || !pauseStatus) return;
    seg.querySelectorAll("button").forEach((button) => {
      const continuous = button.dataset.val === "continuous";
      const label = continuous
        ? tinyAsr
          ? "modeContTinyAsr"
          : "modeCont"
        : tinyAsr
          ? "modeRestartTinyAsr"
          : "modeRestart";
      button.disabled = tinyAsr && !continuous;
      button.classList.toggle("on", tinyAsr ? continuous : button.dataset.val === S.recogMode);
      button.textContent = t(label);
    });
    seg.removeAttribute("aria-disabled");
    status.hidden = !tinyAsr;
    pauseStatus.hidden = !tinyAsr;
  }

  function onSettingChanged(path, el) {
    syncNums();
    saveSettingsDebounced();
    // 表示に関わるもの → overlay へ
    if (
      /^(theme|anim|boxColor|boxRadius|strokeMode|lines|bgcolor|bgTransparent|textAlign|vAlign|whiteSpace|lineSpacing|loud)/.test(
        path,
      )
    )
      pushConfig();
    if (path === "theme") syncChips("theme");
    if (path === "loudReact") syncLoudTimer();
    if (/^(recog|shortPause|recogModel|recogMode|wordBoost)/.test(path)) {
      if (el && el.dataset && el.dataset.restart) restartEngine();
      else if (path === "recogModel" || path === "recogMode") restartEngine();
    }
    if (path === "recogModel" || path === "recog") {
      void refreshLocalModelUI();
      refreshRecogModeUI();
    }
    if (/^(recog$|trans\.)/.test(path)) void refreshTranslatorUI();
    if (/^(recog$|trans\.|filterOn|extraBad|extraGood)/.test(path)) rebuildFiltersDebounced();
    if (/^trans\.(\d)/.test(path)) {
      const k = Number(RegExp.$1);
      if (!S.trans[k] || S.trans[k] === "none") clearLines([k + 1], false);
    }
    if (path === "wordReplace") {
      rebuildReplace();
      updateFilterTest();
    }
    if (path.startsWith("obs.")) {
      /* 保存のみ */
    }
    if (path === "timer" && !(S.timer > 0)) {
      stopSpeechTimer();
      clearTimeout(engine.transTimer);
      engine.transTimer = null;
    }
  }
  const rebuildFiltersDebounced = debounce(rebuildFilters, 500);

  // ---- 文字スタイル表 ---------------------------------------------------
  const escAttr = (s) =>
    String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  function fontOptionsHtml(current) {
    const local = engine.localFonts || [];
    const known = FONTS.includes(current) || local.includes(current);
    const opt = (f) =>
      `<option value="${escAttr(f)}" style="font-family:'${escAttr(f)}'"${f === current ? " selected" : ""}>${escAttr(FONT_LABEL[f] || f)}</option>`;
    let h = `<optgroup label="${t("fontGroupWeb")}">` + FONTS.map(opt).join("") + "</optgroup>";
    if (local.length)
      h += `<optgroup label="${t("fontGroupLocal")}">` + local.map(opt).join("") + "</optgroup>";
    h += `<option value="__direct__"${known ? "" : " selected"}>${t("fontDirect")}</option>`;
    return h;
  }
  async function loadLocalFonts() {
    if (!("queryLocalFonts" in window)) {
      toast(t("localFontsUnsupported"), "err");
      return;
    }
    try {
      const list = await window.queryLocalFonts();
      const fams = [...new Set(list.map((f) => f.family))].sort((a, b) => a.localeCompare(b, "ja"));
      engine.localFonts = fams;
      try {
        localStorage.setItem("jimakuChan_v2_localFonts", JSON.stringify(fams));
      } catch {}
      renderStyleRows();
      toast(t("localFontsLoaded", fams.length), "ok");
    } catch {
      toast(t("localFontsDenied"), "err");
    }
  }
  function renderStyleRows() {
    const names = ["rowRecog", "rowTrans1", "rowTrans2", "rowTrans3"];
    const tb = $("#styleRows");
    tb.replaceChildren();
    S.lines.forEach((l, i) => {
      const tr = document.createElement("tr");
      const known = FONTS.includes(l.font) || (engine.localFonts || []).includes(l.font);
      tr.innerHTML = `
        <td>${t(names[i])}</td>
        <td><div class="row" style="margin:0;flex-wrap:nowrap"><select data-font="${i}">${fontOptionsHtml(l.font)}</select><input type="text" data-fontdirect="${i}" value="${known ? "" : l.font || ""}" placeholder="${t("fontDirectPh")}" style="width:9em"${known ? " hidden" : ""}></div></td>
        <td><input type="color" data-line="${i}.color" value="${l.color}"></td>
        <td><input type="color" data-line="${i}.strokeColor" value="${l.strokeColor}"></td>
        <td><div class="rangecell"><input type="range" data-line="${i}.size" min="0" max="80" step="0.5" value="${l.size}" title="0 = この行を表示しない"><span class="num">${l.size}</span><span class="unit">pt</span></div></td>
        <td><div class="rangecell"><input type="range" data-line="${i}.weight" min="100" max="900" step="100" value="${l.weight}"><span class="num">${l.weight}</span></div></td>
        <td><div class="rangecell"><input type="range" data-line="${i}.strokeWidth" min="0" max="20" step="0.5" value="${l.strokeWidth}"><span class="num">${l.strokeWidth}</span><span class="unit">pt</span></div></td>
        <td style="text-align:center"><input type="checkbox" data-line="${i}.nowrap"${l.nowrap ? " checked" : ""} title="${t("thNowrapTip")}"></td>`;
      tb.appendChild(tr);
    });
    tb.querySelectorAll("[data-line]").forEach((el) => {
      const [i, k] = el.dataset.line.split(".");
      const h = () => {
        S.lines[i][k] =
          el.type === "range" ? Number(el.value) : el.type === "checkbox" ? el.checked : el.value;
        const n = el.parentElement.querySelector(".num");
        if (n) n.textContent = el.value;
        onSettingChanged("lines", el);
      };
      el.addEventListener("input", h);
      el.addEventListener("change", h);
    });
    tb.querySelectorAll("[data-font]").forEach((sel) => {
      sel.addEventListener("change", () => {
        const i = sel.dataset.font;
        const direct = tb.querySelector(`[data-fontdirect="${i}"]`);
        if (sel.value === "__direct__") {
          direct.hidden = false;
          direct.focus();
          if (direct.value) {
            S.lines[i].font = direct.value;
            onSettingChanged("lines", sel);
          }
        } else {
          direct.hidden = true;
          S.lines[i].font = sel.value;
          onSettingChanged("lines", sel);
        }
      });
    });
    tb.querySelectorAll("[data-fontdirect]").forEach((inp) => {
      inp.addEventListener(
        "input",
        debounce(() => {
          const i = inp.dataset.fontdirect;
          if (inp.value.trim()) {
            S.lines[i].font = inp.value.trim();
            onSettingChanged("lines", inp);
          }
        }, 300),
      );
    });
  }

  // ---- プリセット --------------------------------------------------------
  function renderPresetSelect() {
    const sel = $("#presetSelect");
    sel.innerHTML = store
      .list(window.i18n.lang)
      .map((p) => `<option value="${p.id}">${p.name}</option>`)
      .join("");
    sel.value = store.currentId;
    document.title =
      "jimakuChan: " + t("appName") + " [" + sel.options[sel.selectedIndex].text + "]";
  }
  function selectPreset(id) {
    S = store.select(id);
    renderAll();
    afterSettingsReplaced();
  }
  function afterSettingsReplaced() {
    pushConfig();
    rebuildReplace();
    void rebuildFilters();
    void refreshTranslatorUI();
    void refreshLocalModelUI();
    updateTransCount();
    if (engine.running) restartEngine();
  }

  // ---- 翻訳言語セレクト -------------------------------------------------
  function fillTransSelects() {
    const opt = ([v, l]: string[]) => `<option value="${v}">${l}</option>`;
    $$(".trans-select").forEach((sel, k) => {
      sel.innerHTML = TRANS_LANGS().map(opt).join("");
      if (S && S.trans) sel.value = S.trans[k] || "none";
    });
    const rs = $('select[data-bind="recog"]');
    if (rs) {
      rs.innerHTML = recogLangOptions().map(opt).join("");
      if (S && S.recog) rs.value = S.recog;
    }
  }

  // ---- 保存・読込・起動ファイル -----------------------------------------
  function downloadFile(content, name, type = "application/json") {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([content], { type }));
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  function exportSettings() {
    saveSettings();
    downloadFile(store.exportJSON(), "jimakuChan_settings.json");
    toast(t("msgSaved"), "ok");
  }
  function importSettings() {
    const inp = document.createElement("input");
    inp.type = "file";
    inp.accept = ".json,application/json";
    inp.onchange = () => {
      const f = inp.files[0];
      if (!f) return;
      const r = new FileReader();
      r.onload = () => {
        try {
          if (typeof r.result !== "string")
            throw new Error("Settings file could not be read as text.");
          S = store.importJSON(r.result);
          renderAll();
          afterSettingsReplaced();
          toast(t("msgImported"), "ok");
        } catch {
          toast(t("msgImportErr"), "err");
        }
      };
      r.readAsText(f);
    };
    inp.click();
  }
  function makeLauncher(os) {
    const url = baseUrl() + "index.html";
    const flags =
      "--disable-features=CalculateNativeWinOcclusion,UseEcoQoSForBackgroundProcess --disable-background-timer-throttling --disable-renderer-backgrounding --autoplay-policy=no-user-gesture-required";
    if (os === "win") {
      const c = `@echo off\r\nset "JIMAKU_PROFILE=%LOCALAPPDATA%\\Google\\Chrome\\User Data\\user_jimaku_001"\r\nstart "" chrome.exe ${flags} --user-data-dir="%JIMAKU_PROFILE%" --new-window "${url}"\r\nexit /b\r\n`;
      downloadFile(c, "jimakuChan_nonStop.bat", "text/plain");
    } else {
      const c = `#!/bin/sh\n"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" ${flags} --user-data-dir="$HOME/Library/Application Support/Google/Chrome/user_jimaku_001" --new-window "${url}" &\n`;
      downloadFile(c, "jimakuChan_nonStop.command", "text/plain");
    }
  }

  // ======================================================================
  // 初期化
  // ======================================================================
  function initTabs() {
    $$("#tabs button").forEach((b) =>
      b.addEventListener("click", () => {
        $$("#tabs button").forEach((x) => x.classList.toggle("on", x === b));
        $$(".tabpane").forEach((p) => p.classList.toggle("on", p.dataset.pane === b.dataset.tab));
        ui.save({ tab: b.dataset.tab });
      }),
    );
    if (uiState.tab) {
      const b = $(`#tabs button[data-tab="${uiState.tab}"]`);
      if (b) b.click();
    }
  }
  function initLang() {
    const lang = uiState.lang || "ja";
    const apply = (l) => {
      window.i18n.setLanguage(l);
      if (engine.welcome) showWelcome();
      refreshRecogModeUI();
      $("#langJa").classList.toggle("on", l === "ja");
      $("#langEn").classList.toggle("on", l === "en");
      ui.save({ lang: l });
      renderMicSelect();
      updateMuteUI();
      updateMicProcUI();
      fillTransSelects();
      renderStyleRows();
      renderPresetSelect();
      setMicPill({
        running: engine.running,
        listening: engine.recognizer && engine.recognizer.listening,
      });
      setObsUI(engine.obs.connected ? "connected" : "disconnected", "");
      $$("#tabs button").forEach(() => {});
      void refreshTranslatorUI();
      void refreshLocalModelUI();
      void rebuildFilters();
    };
    $("#langJa").addEventListener("click", () => apply("ja"));
    $("#langEn").addEventListener("click", () => apply("en"));
    apply(lang);
  }
  function initPreview() {
    let idx = previewBackgroundModes.indexOf(previewBgMode);
    const btn = $("#btnPreviewBg");
    const label = () => {
      const m = previewBackgroundModes[idx];
      btn.textContent =
        m === "checker"
          ? t("previewBgChecker")
          : m === "black"
            ? t("previewBgBlack")
            : m === "color"
              ? t("previewBg")
              : t("previewBg") + " (auto)";
    };
    btn.addEventListener("click", () => {
      idx = (idx + 1) % previewBackgroundModes.length;
      previewBgMode = previewBackgroundModes[idx];
      sendPreviewMode();
      label();
    });
    label();
    $("#btnPreviewTall").addEventListener("click", () => {
      const c = $("#previewCard");
      c.classList.toggle("tall");
      $("#btnPreviewTall").textContent = c.classList.contains("tall")
        ? t("previewSmall")
        : t("previewTall");
    });
    $("#previewFrame").addEventListener("load", () => {
      sendLocal({ type: "config", config: displayConfig() });
      sendPreviewMode();
      resendState(sendLocal);
    });
  }

  function init() {
    $("#verBadge").textContent = "v" + VERSION;
    $("#footVer").textContent = "Version " + VERSION;
    fillTransSelects();
    bindAll();
    renderAll();
    initTabs();
    initLang();
    initPreview();
    initMic();
    rebuildReplace();
    void rebuildFilters();
    void refreshTranslatorUI();
    void refreshLocalModelUI();

    // ボタン
    $("#btnStart").addEventListener("click", startEngine);
    $("#btnStop").addEventListener("click", () => stopEngine(false));
    $("#btnPopup").addEventListener("click", openPopup);
    $("#btnPopup2").addEventListener("click", openPopup);
    $("#btnDisplayMode").addEventListener("click", () => setDisplayMode(true));
    $("#btnDisplayMode2").addEventListener("click", () => setDisplayMode(true));
    // 字幕表示領域（プレビュー）のクリックで表示モードを出入りする
    window.addEventListener("message", (e) => {
      if (e.data && e.data.jimakuChanEvent === "click") toggleDisplayMode();
    });
    $("#previewCard")
      .querySelector(".frame")
      .addEventListener("click", (e) => {
        if (!e.target.closest(".hud")) toggleDisplayMode();
      }); // iframe の外側（枠）をクリックした場合
    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && document.body.classList.contains("display-mode"))
        setDisplayMode(false);
    });
    window.addEventListener("mousemove", () => {
      if (document.body.classList.contains("display-mode")) showHint();
    });
    if (uiState.displayMode) setDisplayMode(true, false); // 前回表示モードで終わっていれば同じ URL で表示モードから始まる
    $("#presetSelect").addEventListener("change", (e) => selectPreset(e.target.value));
    $("#btnPresetSave").addEventListener("click", () => {
      saveSettings();
      toast(t("msgSaved"), "ok");
    });
    $("#btnPresetReset").addEventListener("click", () => {
      S = store.reset();
      renderAll();
      afterSettingsReplaced();
      toast(t("msgReset"));
    });
    $("#btnDownloadModels").addEventListener("click", downloadModels);
    $("#btnInstallLocal").addEventListener("click", async () => {
      const btn = $("#btnInstallLocal");
      if (
        window.TinyAsrRecognizer.usesTinyAsr({
          lang: S.recog,
          processLocally: S.recogModel === "local",
        })
      ) {
        btn.disabled = true;
        try {
          await window.TinyAsrRecognizer.install((progress) => {
            const percent = progress.total
              ? Math.min(100, Math.round((progress.received / progress.total) * 100))
              : 0;
            $("#localModelStatus").textContent = t("tinyAsrProgress", percent);
          });
        } catch {
          toast(t("tinyAsrDownloadFailed"), "err");
        } finally {
          btn.disabled = false;
          void refreshLocalModelUI();
        }
        return;
      }
      $("#localModelStatus").textContent = t("localDling");
      await window.JimakuRecognizer.installLocal(S.recog);
      void refreshLocalModelUI();
    });
    $("#btnInstallEn").addEventListener("click", async () => {
      $("#enModelNote").textContent = t("localDling");
      await window.JimakuRecognizer.installLocal("en-US", false);
      void refreshLocalModelUI();
    });
    $("#btnNoResultHelp").addEventListener("click", () => {
      const target = !$("#btnInstallEn").hidden ? $("#btnInstallEn") : $("#localModelStatus");
      const d = target.closest("details");
      if (d) d.open = true;
      target.scrollIntoView({ behavior: "smooth", block: "center" });
      target.focus?.();
    });
    $("#btnCopyChromeUrl").addEventListener("click", () => {
      void navigator.clipboard
        .writeText($("#delUrlText").textContent)
        .then(() => toast(t("msgCopied"), "ok"));
    });
    $("#btnObsConnect").addEventListener("click", () => obsConnect(false));
    $("#btnObsDisconnect").addEventListener("click", () => engine.obs.disconnect());
    $("#btnObsAddSource").addEventListener("click", obsAddSource);
    $("#btnObsTest").addEventListener("click", obsTest);
    $("#btnCopyOverlay").addEventListener("click", () => {
      void navigator.clipboard
        .writeText($("#overlayUrl").value)
        .then(() => toast(t("msgCopied"), "ok"));
    });
    $("#btnExport").addEventListener("click", exportSettings);
    $("#btnImport").addEventListener("click", importSettings);
    $("#btnBatWin").addEventListener("click", () => makeLauncher("win"));
    $("#btnBatMac").addEventListener("click", () => makeLauncher("mac"));
    $("#filterTestIn").addEventListener("input", updateFilterTest);
    $("#btnLocalFonts").addEventListener("click", loadLocalFonts);
    try {
      engine.localFonts = JSON.parse(localStorage.getItem("jimakuChan_v2_localFonts") || "[]");
      if (engine.localFonts.length) renderStyleRows();
    } catch {}
    $("#btnMigrate").hidden = !store.hasLegacy();
    $("#btnMigrate").addEventListener("click", () => {
      localStorage.removeItem("jimakuChan_v2_presets");
      store.load();
      S = store.get(store.currentId);
      renderAll();
      afterSettingsReplaced();
      toast(t("migrated"), "ok");
    });
    if (store.data.migratedFromV1 && !uiState.migrateNoticeShown) {
      toast(t("migrated"), "ok");
      ui.save({ migrateNoticeShown: true });
    }

    // プレビューへ初期設定（iframe の load を取り逃した場合の保険）
    showWelcome();
    setTimeout(() => {
      sendLocal({ type: "config", config: displayConfig() });
      sendPreviewMode();
      resendState(sendLocal);
    }, 900);

    // テーマ（既定ライト）
    const applyTheme = (th) => {
      document.documentElement.dataset.theme = th;
      $("#themeToggle").textContent = th === "dark" ? "☀️" : "🌙";
      ui.save({ theme: th });
    };
    applyTheme(uiState.theme || "light");
    $("#themeToggle").addEventListener("click", () =>
      applyTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark"),
    );

    // 自動開始：設定がオンならページを開いてすぐ認識
    if (S.autoStart !== false) setTimeout(() => startEngine(), 400);

    // OBS
    engine.obs.onStatus = (state, detail) => {
      setObsUI(state, detail);
      if (state === "connected") {
        // 接続（再接続）直後：表示設定と現在の表示内容を送り，以後は定期送信
        sendObs({ type: "config", config: displayConfig() });
        resendState(sendObs);
        startObsHeartbeat();
      } else if (state === "disconnected" || state === "error") stopObsHeartbeat();
    };
    setObsUI("disconnected", "");
    if (S.obs.auto) setTimeout(() => obsConnect(true), 500);

    // BroadcastChannel: 表示側からの hello に設定を返す
    if (engine.bc)
      engine.bc.onmessage = (e) => {
        if (e.data && e.data.type === "hello") {
          sendLocal({ type: "config", config: displayConfig() });
          sendPreviewMode();
          resendState(sendLocal);
        }
      };

    // 翻訳ステータス
    engine.translator.onStatus = (_text, _level) => {
      /* pill 側で表示 */
    };

    // 認識中にタブを閉じようとしたら確認
    window.addEventListener("beforeunload", (e) => {
      if (engine.running) {
        e.preventDefault();
        e.returnValue = "";
      }
    });

    // 秘密のショートカット: Ctrl/Cmd+Shift+D で表示ウィンドウ
    window.addEventListener("keydown", (e) => {
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === "d") {
        e.preventDefault();
        openPopup();
      }
    });

    window.jimakuApp = {
      get S() {
        return S;
      },
      store,
      engine,
      showLine,
      startEngine,
      stopEngine,
      displayConfig,
      overlayUrl,
    };
  }

  document.addEventListener("DOMContentLoaded", init);
})();
