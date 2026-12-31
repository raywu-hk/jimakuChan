/*
 * jimakuChan オーバーレイ（表示専用）
 *
 * 受信経路（どれでも同じメッセージ形式）：
 *   1. BroadcastChannel('jimakuChan')      … 同じブラウザ内（設定画面の iframe / 別ウィンドウ）
 *   2. window 'jimakuChan' DOM イベント     … OBS ブラウザソース（obs-websocket → obs-browser emit_event）
 *   3. window.postMessage                    … iframe 親からの直接送信
 *
 * メッセージ：
 *   {type:'config', config:{...}}                       表示設定
 *   {type:'interim', slot:0-3, text:''}                          途中結果の字幕更新
 *   {type:'text', slot:0-3, text:'', animate:bool}                確定済み字幕の更新（slot0=認識，1..3=翻訳）
 *   {type:'activity', speaking:bool}                             認識中の声量反応状態
 *   {type:'clear', slots:[0,1,2,3]}                     行を消す
 *   {type:'level', v:0-1}                               声の大きさ（loudReact が有効なときだけ使う．認識中の行を拡大）
 *   {type:'ping'}                                       生存確認 → 'pong' を返す（BroadcastChannel のみ）
 */
(function () {
  "use strict";

  const stage = document.querySelector<HTMLElement>("#stage");
  const lines = [0, 1, 2, 3].map((i) => document.querySelector<HTMLElement>("#line" + i));
  const txts = lines.map((line) => line.querySelector<HTMLElement>(".win > .txt"));
  const params = new URLSearchParams(location.search);
  const isPreview = params.get("preview") === "1";
  const inOBS = !!window.obsstudio;
  const isPopup = params.get("popup") === "1";
  // 透過は OBS ブラウザソース内（または ?transparent=1）でのみ有効．ポップアップ窓は常に背景色（クロマキー用）
  const allowTransparent = (inOBS || params.get("transparent") === "1") && !isPopup;
  let previewMode = isPreview ? "checker" : "auto"; // 'auto' | 'color' | 'checker' | 'black'
  document.body.classList.toggle("preview", isPreview);

  const DEFAULT: OverlayConfig = {
    recog: "ja",
    trans: ["none", "none", "none"],
    bgcolor: "#00ff00",
    bgTransparent: false,
    strokeMode: "round",
    textAlign: "center",
    vAlign: "bottom",
    whiteSpace: "normal",
    theme: "outline",
    anim: "none",
    boxColor: "rgba(0,0,0,0.55)",
    boxRadius: 12,
    lines: [
      {
        font: "M PLUS Rounded 1c",
        size: 25,
        weight: 900,
        color: "#ffffff",
        strokeColor: "#000000",
        strokeWidth: 6,
      },
      {
        font: "M PLUS Rounded 1c",
        size: 25,
        weight: 900,
        color: "#ffffff",
        strokeColor: "#000000",
        strokeWidth: 6,
      },
      {
        font: "M PLUS Rounded 1c",
        size: 25,
        weight: 900,
        color: "#ffffff",
        strokeColor: "#000000",
        strokeWidth: 6,
      },
      {
        font: "M PLUS Rounded 1c",
        size: 25,
        weight: 900,
        color: "#ffffff",
        strokeColor: "#000000",
        strokeWidth: 6,
      },
    ],
    lineSpacing: [0, 0, 0],
    keepHeight: false,
    loudReact: false,
    loudStrength: "mid",
  };
  let cfg: OverlayConfig = structuredClone(DEFAULT);
  let lastCfgKey: string | null = null; // 直前に適用した設定（ts を除く JSON）．同一なら再適用しない（fade-out 中の再描画を避ける）
  const STORE_KEY = "jimakuChan_v2_overlayConfig";
  function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
  }
  function isCaptionLineSettings(value: unknown): value is CaptionLineSettings {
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
  function isOverlayConfig(value: unknown): value is Partial<OverlayConfig> {
    if (!isRecord(value)) return false;
    return (
      (!("recog" in value) || typeof value.recog === "string") &&
      (!("trans" in value) ||
        (Array.isArray(value.trans) && value.trans.every((lang) => typeof lang === "string"))) &&
      (!("bgcolor" in value) || typeof value.bgcolor === "string") &&
      (!("bgTransparent" in value) || typeof value.bgTransparent === "boolean") &&
      (!("strokeMode" in value) || typeof value.strokeMode === "string") &&
      (!("textAlign" in value) || typeof value.textAlign === "string") &&
      (!("vAlign" in value) || typeof value.vAlign === "string") &&
      (!("whiteSpace" in value) || typeof value.whiteSpace === "string") &&
      (!("theme" in value) || typeof value.theme === "string") &&
      (!("anim" in value) || typeof value.anim === "string") &&
      (!("boxColor" in value) || typeof value.boxColor === "string") &&
      (!("boxRadius" in value) || typeof value.boxRadius === "number") &&
      (!("lines" in value) ||
        (Array.isArray(value.lines) && value.lines.every(isCaptionLineSettings))) &&
      (!("lineSpacing" in value) ||
        (Array.isArray(value.lineSpacing) &&
          value.lineSpacing.every((item) => typeof item === "number"))) &&
      (!("keepHeight" in value) || typeof value.keepHeight === "boolean") &&
      (!("loudReact" in value) || typeof value.loudReact === "boolean") &&
      (!("loudStrength" in value) || typeof value.loudStrength === "string") &&
      (!("ts" in value) || typeof value.ts === "number")
    );
  }
  const cfgKey = (value: unknown) => {
    try {
      return JSON.stringify(Object.assign({}, isRecord(value) ? value : {}, { ts: 0 }));
    } catch {
      return String(Math.random());
    }
  };

  // ---- 設定の適用 -------------------------------------------------------
  function applyConfig(
    c: Partial<OverlayConfig> | null,
    { persist = false }: { persist?: boolean } = {},
  ) {
    const key = cfgKey(c);
    if (key === lastCfgKey) return; // 変更なし（ハートビート等）
    lastCfgKey = key;
    if (persist && c && !isPreview) {
      try {
        localStorage.setItem(STORE_KEY, JSON.stringify(c));
      } catch {}
    } // 再読み込み後も最新設定で起動できるように
    cfg = Object.assign({}, DEFAULT, c || {});
    cfg.lines = (c && c.lines ? c.lines : []).map((l, i) =>
      Object.assign({}, DEFAULT.lines[i], l || {}),
    );
    while (cfg.lines.length < 4) cfg.lines.push(Object.assign({}, DEFAULT.lines[cfg.lines.length]));
    lines.forEach((line, i) => {
      const lang = i === 0 ? cfg.recog : cfg.trans?.[i - 1];
      line.lang = lang && lang !== "none" ? lang : "";
    });

    applyBackground();
    stage.dataset.valign = cfg.vAlign;
    stage.dataset.align = cfg.textAlign;
    stage.dataset.theme = cfg.theme;
    stage.dataset.anim = cfg.anim;
    stage.dataset.loud = cfg.loudReact ? cfg.loudStrength || "mid" : "off";
    stage.classList.toggle("keep-height", !!cfg.keepHeight);
    stage.style.setProperty("--box", cfg.boxColor);
    stage.style.setProperty("--radius", cfg.boxRadius + "px");
    cfg.lines.forEach((l, i) => {
      const el = lines[i];
      el.dataset.stroke = cfg.strokeMode === "sharp" ? "sharp" : "round";
      el.dataset.wrap = isTicker(i) ? "nowrap" : "wrap";
      el.classList.toggle("is-hidden", !(Number(l.size) > 0)); // サイズ 0 = その行を表示しない（翻訳だけ出したい等）
      const px = ((Number(l.strokeWidth) || 0) * 4) / 3; // pt → px
      const extra = themeShadows(cfg.theme, px, l.strokeColor);
      if (cfg.strokeMode === "sharp") {
        el.style.setProperty("--extra-shadow", extra || "none");
        el.style.setProperty("--stroke-shadow", "none");
      } else {
        const d = dilateShadows(px, l.strokeColor);
        el.style.setProperty("--stroke-shadow", [d, extra].filter(Boolean).join(",") || "none");
        el.style.setProperty("--extra-shadow", "none");
      }
      el.style.setProperty("--font", quoteFont(l.font));
      el.style.fontSizeAdjust = i === 0 && l.font === "Noto Sans HK" ? "from-font" : "";
      el.style.setProperty("--size", l.size + "pt");
      el.style.setProperty("--weight", String(l.weight));
      el.style.setProperty("--color", l.color);
      el.style.setProperty("--sc", l.strokeColor);
      el.style.setProperty("--sw", l.strokeWidth + "pt");
      el.style.setProperty("--gap", (i < 3 ? cfg.lineSpacing[i] || 0 : 0) + "px");
      el.style.setProperty("--glow", l.strokeColor);
    });
    setLoud(0);
    // 保持している字幕を再描画．フェード消去中の行は消去を中断しない
    state.forEach((s, i) => {
      const fading = lines[i].classList.contains("fade-out");
      render(i, false);
      if (fading) lines[i].classList.add("fade-out");
    });
  }
  function applyBackground() {
    let bg = cfg.bgcolor,
      checker = false;
    if (isPreview) {
      const mode = previewMode === "auto" ? (cfg.bgTransparent ? "checker" : "color") : previewMode;
      if (mode === "checker") {
        bg = "transparent";
        checker = true;
      } else if (mode === "black") bg = "#000";
    } else if (allowTransparent && cfg.bgTransparent) {
      bg = "transparent";
    }
    document.documentElement.style.setProperty("--bg", bg);
    document.body.classList.toggle("checker", checker);
  }
  // 縁取り：半径 r(px) の円周上に影を並べて文字を膨張させる（角が丸くなめらか）
  const shadowCache = new Map();
  function dilateShadows(r, color) {
    if (!(r > 0.3)) return "";
    const key = r.toFixed(2) + "|" + color;
    if (shadowCache.has(key)) return shadowCache.get(key);
    const out = [];
    const step = Math.max(1.4, r / 6); // リング間隔（最大 6 リング）
    for (let rr = r; rr > 0.4; rr -= step) {
      const n = Math.min(36, Math.max(8, Math.round((2 * Math.PI * rr) / 1.5))); // 隣接影の間隔 ≒1.5px
      for (let i = 0; i < n; i++) {
        const a = (2 * Math.PI * i) / n + (rr === r ? 0 : 0.2);
        out.push(
          (rr * Math.cos(a)).toFixed(2) + "px " + (rr * Math.sin(a)).toFixed(2) + "px 0 " + color,
        );
      }
    }
    const v = out.join(",");
    shadowCache.set(key, v);
    return v;
  }
  function themeShadows(theme, r, color) {
    if (theme === "glow")
      return `0 0 ${(r * 2 + 6).toFixed(1)}px ${color}, 0 0 ${(r * 4 + 14).toFixed(1)}px ${color}`;
    if (theme === "shadow")
      return `0 ${(r * 0.8 + 3).toFixed(1)}px ${(r * 1.5 + 8).toFixed(1)}px rgba(0,0,0,.6)`;
    return "";
  }
  function quoteFont(f) {
    if (!f) return "'M PLUS Rounded 1c'";
    return f
      .split(",")
      .map((s) => {
        s = s.trim().replace(/^['"]|['"]$/g, "");
        return "'" + s.replace(/'/g, "\\'") + "'";
      })
      .join(", ");
  }

  // ---- テキスト描画 -----------------------------------------------------
  const state: { text: string; speaking: boolean; interim: boolean }[] = [0, 1, 2, 3].map(() => ({
    text: "",
    speaking: false,
    interim: false,
  }));
  const clearTimers: Array<ReturnType<typeof setTimeout> | null> = [null, null, null, null];
  function cancelClearTimer(i: number) {
    const timer = clearTimers[i];
    if (timer !== null) clearTimeout(timer);
    clearTimers[i] = null;
  }
  const isTicker = (i: number) => {
    const nowrap = cfg.lines[i]?.nowrap;
    return typeof nowrap === "boolean" ? nowrap : cfg.whiteSpace === "nowrap";
  };
  function paint(i) {
    const s = state[i],
      txt = txts[i];
    txt.dataset.text = s.text || "";
    txt.textContent = s.text || "";
  }
  function plainOf(i) {
    return state[i].text || "";
  }

  // ---- 声の大きさ（認識中の行だけ．確定済みの行は動かさない） ----
  let loudTimer = null,
    lastLv = 0;
  function setLoud(v) {
    lastLv = Number(v) || 0;
    const line = lines[0],
      live = !!cfg.loudReact && state[0].speaking && !line.classList.contains("is-empty");
    line.classList.toggle("loud-live", live);
    line.style.setProperty(
      "--lv",
      live ? Math.max(0, Math.min(1, Number(v) || 0)).toFixed(3) : "0",
    );
    if (live) {
      // 拡大しても画面からはみ出さないよう，文字幅から拡大率の上限を決める（offsetWidth は transform の影響を受けない）
      const max = parseFloat(getComputedStyle(stage).getPropertyValue("--lvmax")) || 0.35;
      const w = Math.max(1, (txts[0] || line).offsetWidth);
      line.style.setProperty(
        "--lvfit",
        Math.max(0, Math.min(max, (stage.clientWidth * 0.98) / w - 1)).toFixed(3),
      );
    }
    clearTimeout(loudTimer);
    if (live && v > 0) loudTimer = setTimeout(() => setLoud(0), 700); // level が途絶えたら元の大きさへ
  }

  function render(i, animate) {
    const line = lines[i],
      txt = txts[i];
    const plain = plainOf(i);
    line.classList.toggle("is-interim", state[i].interim);
    // 内容が同じなら DOM を触らない（OBS 定期同期の再送で再描画・アニメが起きないように）．
    // フェード中の行は消去を中断して再表示する
    if (
      !animate &&
      plain === (txt.dataset.full || "") &&
      line.classList.contains("is-empty") === !plain &&
      !line.classList.contains("fade-out")
    )
      return;
    line.classList.remove("fade-out");
    txt.dataset.full = plain;
    if (!plain) {
      txt.replaceChildren();
      txt.dataset.text = "";
      line.classList.add("is-empty");
      return;
    }
    line.classList.remove("is-empty");
    paint(i);
    if (animate) {
      line.classList.remove("animate");
      line.getBoundingClientRect();
      line.classList.add("animate");
    }
  }

  function parseOverlayMessage(value: unknown): OverlayMessage | null {
    if (!isRecord(value)) return null;
    // OBS 経由（obs_data）では数値配列が失われるため，同梱された JSON 文字列を優先する
    if (typeof value.json === "string") {
      try {
        const parsed = parseOverlayMessage(JSON.parse(value.json));
        if (parsed) return parsed;
      } catch {}
    }
    if (typeof value.type !== "string") return null;
    switch (value.type) {
      case "config":
        return isOverlayConfig(value.config) ? { type: "config", config: value.config } : null;
      case "text": {
        const slot = typeof value.slot === "number" ? value.slot : Number(value.slot);
        if (!Number.isInteger(slot) || slot < 0 || slot > 3) return null;
        return {
          type: "text",
          slot,
          text: typeof value.text === "string" ? value.text : "",
          previewText: typeof value.previewText === "string" ? value.previewText : undefined,
          animate: typeof value.animate === "boolean" ? value.animate : false,
        };
      }
      case "interim": {
        const slot = typeof value.slot === "number" ? value.slot : Number(value.slot);
        if (!Number.isInteger(slot) || slot < 0 || slot > 3 || typeof value.text !== "string")
          return null;
        return { type: "interim", slot, text: value.text };
      }
      case "activity":
        return typeof value.speaking === "boolean"
          ? { type: "activity", speaking: value.speaking }
          : null;
      case "clear":
        return {
          type: "clear",
          slots: Array.isArray(value.slots)
            ? value.slots.map(Number).filter(Number.isInteger)
            : undefined,
          slotList: typeof value.slotList === "string" ? value.slotList : undefined,
          soft: typeof value.soft === "boolean" ? value.soft : false,
        };
      case "level":
        return typeof value.v === "number" ? { type: "level", v: value.v } : null;
      case "previewMode":
        return { type: "previewMode", mode: typeof value.mode === "string" ? value.mode : "auto" };
      case "ping":
        return { type: "ping" };
      case "pong":
        return { type: "pong", inOBS: typeof value.inOBS === "boolean" ? value.inOBS : undefined };
      case "hello":
        return {
          type: "hello",
          inOBS: typeof value.inOBS === "boolean" ? value.inOBS : undefined,
          preview: typeof value.preview === "boolean" ? value.preview : undefined,
        };
      default:
        return null;
    }
  }
  function handle(input: unknown) {
    const msg = parseOverlayMessage(input);
    if (!msg) return;
    switch (msg.type) {
      case "config":
        applyConfig(msg.config, { persist: true });
        break;
      case "text": {
        const i = msg.slot;
        cancelClearTimer(i);
        state[i].text =
          isPreview && typeof msg.previewText === "string" ? msg.previewText : msg.text || "";
        state[i].interim = false;
        render(i, isTicker(i) ? false : !!msg.animate);
        if (i === 0) setLoud(lastLv);
        break;
      }
      case "interim": {
        const i = msg.slot;
        cancelClearTimer(i);
        state[i].text = msg.text;
        state[i].interim = true;
        render(i, false);
        if (i === 0) setLoud(lastLv);
        break;
      }
      case "activity":
        state[0].speaking = !!msg.speaking;
        setLoud(lastLv);
        break;
      case "clear": {
        // slots が空配列（旧経路で数値配列が落ちた場合）や未指定なら全行
        let slots = Array.isArray(msg.slots) ? msg.slots.filter((i) => i >= 0 && i <= 3) : [];
        if (typeof msg.slotList === "string")
          slots = msg.slotList
            .split(",")
            .map(Number)
            .filter((i) => i >= 0 && i <= 3);
        if (!slots.length) slots = [0, 1, 2, 3];
        slots.forEach((i) => {
          if (msg.soft) {
            cancelClearTimer(i);
            lines[i].classList.add("fade-out");
            const timer = setTimeout(() => {
              if (clearTimers[i] !== timer) return;
              clearTimers[i] = null;
              if (lines[i].classList.contains("fade-out")) {
                state[i] = { text: "", speaking: false, interim: false };
                render(i, false);
              }
            }, 360);
            clearTimers[i] = timer;
          } else {
            cancelClearTimer(i);
            state[i] = { text: "", speaking: false, interim: false };
            render(i, false);
          }
        });
        setLoud(lastLv);
        break;
      }
      case "level":
        if (cfg.loudReact) setLoud(msg.v);
        break;
      case "previewMode":
        previewMode = msg.mode || "auto";
        applyBackground();
        break;
      case "ping":
        reply({ type: "pong", inOBS });
        break;
    }
  }

  // ---- 受信経路 ---------------------------------------------------------
  let bc = null;
  try {
    bc = new BroadcastChannel("jimakuChan");
    bc.onmessage = (e) => handle(e.data);
  } catch {}
  function reply(m: OverlayMessage) {
    try {
      bc?.postMessage(m);
    } catch {}
  }

  window.addEventListener("jimakuChan", (event) => {
    if (event instanceof CustomEvent) {
      gotAny();
      handle(event.detail);
    }
  }); // OBS ブラウザソース
  document.addEventListener("jimakuChan", (event) => {
    if (event instanceof CustomEvent) {
      gotAny();
      handle(event.detail);
    }
  });
  window.addEventListener("message", (e) => {
    if (!(e.data && e.data.jimakuChan)) return;
    if (e.source !== window.parent && e.source !== window.opener) return; // 親フレーム／開いた元だけ受け付ける
    handle(e.data.jimakuChan);
  });

  // URL の cfg（base64url JSON）で初期スタイル
  // URL の cfg（ソース追加時点のスナップショット）と，最後に受信して保存した設定のうち新しい方を使う
  // （OBS でブラウザソースを再読み込みしても最新の設定で表示されるように）
  const cfgParam = params.get("cfg");
  let urlCfg: Partial<OverlayConfig> | null = null,
    savedCfg: Partial<OverlayConfig> | null = null;
  function decodeBase64UrlJson(value: string): unknown {
    const binary = atob(value.replace(/-/g, "+").replace(/_/g, "/"));
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  }
  if (cfgParam) {
    try {
      const decoded = decodeBase64UrlJson(cfgParam);
      if (isOverlayConfig(decoded)) urlCfg = decoded;
    } catch (e) {
      console.warn("cfg parse error", e);
    }
  }
  try {
    const saved = localStorage.getItem(STORE_KEY);
    const decoded: unknown = saved ? JSON.parse(saved) : null;
    savedCfg = isOverlayConfig(decoded) ? decoded : null;
  } catch {}
  if (urlCfg && savedCfg)
    applyConfig((Number(savedCfg.ts) || 0) > (Number(urlCfg.ts) || 0) ? savedCfg : urlCfg);
  else applyConfig(urlCfg || savedCfg || null);

  // OBS 内で何も受信していない間は小さく待機表示（ページが読めているかの確認用）．最初のメッセージで消える
  let waitEl = null;
  if (inOBS && !isPreview) {
    waitEl = document.createElement("div");
    waitEl.textContent = "jimakuChan 字幕：接続待ち… (" + new Date().toLocaleTimeString() + ")";
    waitEl.style.cssText =
      "position:fixed;left:8px;top:8px;font:14px/1.4 sans-serif;color:#fff;background:rgba(0,0,0,.55);padding:4px 8px;border-radius:6px;opacity:.85";
    document.body.appendChild(waitEl);
    setTimeout(() => {
      if (waitEl) {
        waitEl.remove();
        waitEl = null;
      }
    }, 60000);
  }
  function gotAny() {
    if (waitEl) {
      waitEl.remove();
      waitEl = null;
    }
  }
  // 初期表示（何も受信していない間）
  if (params.get("demo") === "1") {
    state[0].text = params.get("t0") || "音声認識字幕ちゃん";
    render(0, true);
  }
  // プレビュー iframe 内クリック → 親へ通知（表示モードのトグル用）
  if (isPreview)
    document.addEventListener("click", () => {
      try {
        window.parent.postMessage({ jimakuChanEvent: "click" }, "*");
      } catch {}
    });
  // ホストに設定を要求（同一ブラウザ内）
  reply({ type: "hello", inOBS, preview: isPreview });

  window.jimakuOverlay = { handle, applyConfig, getConfig: () => cfg };
})();
