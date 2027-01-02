import { chromium } from "playwright";
import { fileURLToPath } from "node:url";
export async function runInterimCaptionBrowserChecks(): Promise<void> {
  const appRoot = new URL(process.env.JIMAKU_ROOT || "http://localhost:4444/");
  const browser = await chromium.launch({
    args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"],
  });
  let failures = 0;
  const check = (name, ok, actual = "") => {
    console.log((ok ? "PASS " : "FAIL ") + name + (actual ? `  ${JSON.stringify(actual)}` : ""));
    if (!ok) failures++;
  };

  try {
    const rootPage = await browser.newPage();
    await rootPage.goto(appRoot.href);
    await rootPage.waitForFunction(() => window.jimakuApp !== undefined);
    check("root route loads the app directly", new URL(rootPage.url()).href === appRoot.href);
    await rootPage.close();

    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    await context.addInitScript({
      path: fileURLToPath(new URL("../../tools/promo_video/fake_sr.js", import.meta.url)),
    });
    await context.addInitScript(() => {
      try {
        localStorage.clear();
      } catch {}
    });
    const appPage = await context.newPage();
    const appErrors = [];
    appPage.on("pageerror", (error) => appErrors.push(error.message));
    await appPage.goto(appRoot.href);
    await appPage.waitForTimeout(1200);
    const overlay = appPage.frames().find((frame) => frame.url().includes("overlay.html"));
    if (!overlay) throw new Error("Preview overlay frame missing");
    const previewWelcome = await overlay.evaluate(() =>
      [0, 1].map((i) => document.getElementById("line" + i).textContent.trim()),
    );
    const translatedLineLanguage = await overlay.evaluate(
      () => document.getElementById("line1").lang,
    );
    check(
      "Preview shows sample speech and translation instead of welcome branding",
      previewWelcome[0] === "字幕の見た目をここで確認できます。" &&
        previewWelcome[1] === "翻訳字幕はこの行に表示されます。",
      previewWelcome,
    );
    check(
      "Translated subtitle lines expose their target language",
      translatedLineLanguage === "en",
      translatedLineLanguage,
    );
    await appPage.getByRole("button", { name: "English" }).click();
    await overlay.waitForFunction(
      () =>
        document.getElementById("line0").textContent.trim() ===
        "Your spoken words will appear here.",
    );
    check(
      "Preview sample follows the English UI language",
      (await overlay.evaluate(() => document.getElementById("line0").textContent.trim())) ===
        "Your spoken words will appear here.",
    );
    await appPage.getByRole("button", { name: "日本語" }).click();
    await overlay.waitForFunction(
      () =>
        document.getElementById("line0").textContent.trim() ===
        "字幕の見た目をここで確認できます。",
    );

    await appPage.evaluate(() => {
      const settings = window.jimakuApp.S;
      Object.assign(settings, {
        recog: "ja",
        recogModel: "cloud",
        autoStart: false,
        shortPause: 0,
        timer: 0,
        trans: ["en", "none", "none"],
        translationMethod: "tinytranslate",
      });
      window.jimakuApp.store.update(settings);
      const translator = window.jimakuApp.engine.translator;
      window.__translationCalls = [];
      translator.translateLive = async (text, source, targets) => {
        window.__translationCalls.push({ kind: "interim", text });
        return targets.flatMap((lang, slot) =>
          lang && lang !== "none"
            ? [{ slot, lang, text: `[${lang}] ${text}`, ok: true, via: "tinytranslate" }]
            : [],
        );
      };
      translator.translateAll = async (text, source, targets) => {
        window.__translationCalls.push({ kind: "final", text });
        return targets.flatMap((lang, slot) =>
          lang && lang !== "none"
            ? [{ slot, lang, text: `[${lang}] ${text}`, ok: true, via: "tinytranslate" }]
            : [],
        );
      };
    });
    await appPage.waitForTimeout(250);
    const controls = await appPage.evaluate(() => ({
      markers: document.querySelectorAll(
        '[data-bind="interimLeft"], [data-bind="interimRight"], [data-bind="interimOpacity"]',
      ).length,
      liveTranslation: document.querySelectorAll(
        '[data-bind="transLive"], [data-bind="transLiveGas"], [data-bind="transLiveInterval"]',
      ).length,
    }));
    check(
      "Removed interim and live-translation controls stay absent",
      controls.markers === 0 && controls.liveTranslation === 0,
      controls,
    );

    const interimText = "Interim speech should appear before this sentence ends";
    const finalText = "Confirmed speech replaces the interim sentence";
    await appPage.evaluate(() => document.getElementById("btnStart").click());
    await appPage.waitForTimeout(700);
    const sendResult = (type, text, detail = {}) =>
      appPage.evaluate(
        ({ type, text, detail }) => {
          window.jimakuApp.engine.recognizer.dispatchEvent(
            new CustomEvent(type, { detail: { text, ...detail } }),
          );
        },
        { type, text, detail },
      );
    await sendResult("interim", interimText);
    await overlay.waitForFunction(
      (text) => document.getElementById("line0").textContent.trim() === text,
      interimText,
    );
    await overlay.waitForFunction(
      (text) => document.getElementById("line1").textContent.trim() === `[en] ${text}`,
      interimText,
    );
    const during = await overlay.evaluate(() => ({
      lines: [0, 1].map((i) => document.getElementById("line" + i).textContent.trim()),
      interim: document.getElementById("line0").classList.contains("is-interim"),
      decoration: getComputedStyle(document.querySelector("#line0 .txt")).textDecorationStyle,
      fontStyles: [0, 1].map((i) =>
        getComputedStyle(document.querySelector(`#line${i} .txt`)).fontStyle,
      ),
    }));
    const translationsDuring = await appPage.evaluate(() => window.__translationCalls.slice());
    check(
      "The app displays interim speech as provisional text",
      during.lines[0] === interimText &&
        during.interim &&
        during.decoration === "dotted" &&
        during.fontStyles.every((fontStyle) => fontStyle === "normal"),
      during,
    );
    check(
      "The app displays a live translation before speech is confirmed",
      during.lines[1] === `[en] ${interimText}` &&
        translationsDuring.length === 1 &&
        translationsDuring[0].kind === "interim",
      translationsDuring,
    );
    await sendResult("final", finalText);
    await overlay.waitForFunction(
      (text) =>
        document.getElementById("line0").textContent.trim() === text &&
        document.getElementById("line1").textContent.trim() === `[en] ${text}` &&
        !document.getElementById("line0").classList.contains("is-interim") &&
        !document.getElementById("line1").classList.contains("is-interim"),
      finalText,
      { timeout: 10000 },
    );
    const finalLines = await overlay.evaluate(() =>
      [0, 1].map((i) => document.getElementById("line" + i).textContent.trim()),
    );
    const translationCalls = await appPage.evaluate(() => window.__translationCalls.slice());
    check(
      "Confirmed speech and translation replace interim captions",
      finalLines[0] === finalText && finalLines[1] === `[en] ${finalText}`,
      finalLines,
    );
    check(
      "The app requests an interim translation and then a final translation",
      translationCalls.length === 2 &&
        translationCalls[0].kind === "interim" &&
        translationCalls[1].kind === "final",
      translationCalls,
    );

    const earlierInterimText = "An earlier interim translation should remain visible";
    const latestInterimText = "The latest interim translation should display";
    const staleInterimText = "An interim translation from the previous sentence";
    const confirmedText = "This confirmed translation must remain displayed";
    await appPage.evaluate(() => {
      const translator = window.jimakuApp.engine.translator;
      window.__liveTranslationTexts = [];
      translator.translateLive = (text, _source, targets) => {
        window.__liveTranslationTexts.push(text);
        const results = targets.flatMap((lang, slot) =>
          lang && lang !== "none"
            ? [{ slot, lang, text: `[${lang}] ${text}`, ok: true, via: "tinytranslate" }]
            : [],
        );
        if (text === "An earlier interim translation should remain visible") {
          return new Promise((resolve) => {
            window.__releaseOldInterimTranslation = () => resolve(results);
          });
        }
        if (text === "The latest interim translation should display") {
          return new Promise((resolve) => {
            window.__releaseLatestInterimTranslation = () => resolve(results);
          });
        }
        if (text === "An interim translation from the previous sentence") {
          return new Promise((resolve) => {
            window.__releasePreviousInterimTranslation = () => resolve(results);
          });
        }
        return Promise.resolve(results);
      };
    });
    await sendResult("interim", earlierInterimText);
    await appPage.waitForFunction(() => window.__liveTranslationTexts.length === 1);
    await sendResult("interim", latestInterimText);
    await appPage.evaluate(() => window.__releaseOldInterimTranslation());
    await appPage.waitForFunction(
      () => typeof window.__releaseLatestInterimTranslation === "function",
      undefined,
      { timeout: 5000 },
    );
    await overlay.waitForFunction(
      (text) => document.getElementById("line1").textContent.trim() === `[en] ${text}`,
      earlierInterimText,
      { timeout: 5000 },
    );
    check(
      "An available interim translation stays visible while the latest one is pending",
      (await overlay.evaluate(() => document.getElementById("line1").textContent.trim())) ===
        `[en] ${earlierInterimText}`,
    );
    await appPage.evaluate(() => window.__releaseLatestInterimTranslation());
    await overlay.waitForFunction(
      (text) => document.getElementById("line1").textContent.trim() === `[en] ${text}`,
      latestInterimText,
    );
    const liveCaption = await overlay.evaluate(() =>
      document.getElementById("line1").textContent.trim(),
    );
    const liveTranslationTexts = await appPage.evaluate(() => window.__liveTranslationTexts);
    check(
      "The latest interim translation replaces the earlier available translation",
      liveTranslationTexts.join("|") === `${earlierInterimText}|${latestInterimText}` &&
        liveCaption === `[en] ${latestInterimText}`,
      { liveTranslationTexts, liveCaption },
    );

    await sendResult("interim", staleInterimText);
    await appPage.waitForFunction(() => window.__liveTranslationTexts.length === 3, undefined, {
      timeout: 5000,
    });
    await sendResult("final", confirmedText);
    await overlay.waitForFunction(
      (text) =>
        document.getElementById("line0").textContent.trim() === text &&
        document.getElementById("line1").textContent.trim() === `[en] ${text}`,
      confirmedText,
    );
    await appPage.evaluate(() => window.__releasePreviousInterimTranslation());
    await appPage.waitForTimeout(100);
    const confirmedTranslation = await overlay.evaluate(() =>
      document.getElementById("line1").textContent.trim(),
    );
    check(
      "An in-flight interim translation cannot overwrite a confirmed caption",
      confirmedTranslation === `[en] ${confirmedText}`,
      confirmedTranslation,
    );

    const previousEouInterim = "The previous sentence interim must be dropped";
    const currentSentenceInterim = "The new sentence interim must stay visible";
    await appPage.evaluate(() => {
      const translator = window.jimakuApp.engine.translator;
      window.__eouTranslationTexts = [];
      window.__eouFinalTexts = [];
      translator.translateLive = (text, _source, targets) => {
        window.__eouTranslationTexts.push(text);
        const results = targets.flatMap((lang, slot) =>
          lang && lang !== "none"
            ? [{ slot, lang, text: `[${lang}] ${text}`, ok: true, via: "tinytranslate" }]
            : [],
        );
        if (text === "The previous sentence interim must be dropped") {
          return new Promise((resolve) => {
            window.__releasePreviousEouTranslation = () => resolve(results);
          });
        }
        return Promise.resolve(results);
      };
      translator.translateAll = (text, _source, targets) => {
        window.__eouFinalTexts.push(text);
        return Promise.resolve(
          targets.flatMap((lang, slot) =>
            lang && lang !== "none"
              ? [{ slot, lang, text: `[${lang}] ${text}`, ok: true, via: "tinytranslate" }]
              : [],
          ),
        );
      };
    });
    await sendResult("interim", previousEouInterim);
    await appPage.waitForFunction(() => window.__eouTranslationTexts.length === 1);
    await sendResult("interim", currentSentenceInterim);
    await overlay.waitForFunction(
      (text) =>
        document.getElementById("line0").textContent.trim() === text &&
        document.getElementById("line0").classList.contains("is-interim"),
      currentSentenceInterim,
    );
    await sendResult("final", previousEouInterim, { reason: "eou" });
    await appPage.evaluate(() => window.__releasePreviousEouTranslation());
    await appPage.waitForFunction(() => window.__eouTranslationTexts.length === 2);
    await overlay.waitForFunction(
      (text) => document.getElementById("line1").textContent.trim() === `[en] ${text}`,
      currentSentenceInterim,
    );
    const eouBoundaryState = await overlay.evaluate(() => ({
      source: document.getElementById("line0").textContent.trim(),
      sourceInterim: document.getElementById("line0").classList.contains("is-interim"),
      translation: document.getElementById("line1").textContent.trim(),
    }));
    const eouBoundaryCalls = await appPage.evaluate(() => ({
      interim: window.__eouTranslationTexts,
      final: window.__eouFinalTexts,
    }));
    check(
      "An older EOU and interim update cannot replace a newer TinyASR sentence",
      eouBoundaryState.source === currentSentenceInterim &&
        eouBoundaryState.sourceInterim &&
        eouBoundaryState.translation === `[en] ${currentSentenceInterim}` &&
        eouBoundaryCalls.interim.join("|") === `${previousEouInterim}|${currentSentenceInterim}` &&
        eouBoundaryCalls.final.length === 0,
      { eouBoundaryState, eouBoundaryCalls },
    );

    const pendingFinalText = "An older final should not overwrite new speech";
    const nextInterimText = "This is the next interim sentence";
    await appPage.evaluate(() => {
      const translator = window.jimakuApp.engine.translator;
      translator.translateAll = (text, _source, targets) => {
        window.__translationCalls.push({ kind: "final", text });
        if (text === "An older final should not overwrite new speech") {
          return new Promise((resolve) => {
            window.__releaseOldFinalTranslation = () =>
              resolve(
                targets.flatMap((lang, slot) =>
                  lang && lang !== "none"
                    ? [{ slot, lang, text: `[${lang}] ${text}`, ok: true, via: "tinytranslate" }]
                    : [],
                ),
              );
          });
        }
        return Promise.resolve([]);
      };
    });
    await sendResult("final", pendingFinalText);
    await appPage.waitForFunction(() => typeof window.__releaseOldFinalTranslation === "function");
    await sendResult("interim", nextInterimText);
    await overlay.waitForFunction(
      (text) =>
        document.getElementById("line0").textContent.trim() === text &&
        document.getElementById("line0").classList.contains("is-interim"),
      nextInterimText,
    );
    await appPage.evaluate(() => window.__releaseOldFinalTranslation());
    await appPage.waitForTimeout(100);
    const staleFinalLine = await overlay.evaluate(() =>
      document.getElementById("line1").textContent.trim(),
    );
    check(
      "An older final translation does not overwrite a newer interim caption",
      staleFinalLine !== `[en] ${pendingFinalText}`,
      staleFinalLine,
    );
    check("The app page has no errors", appErrors.length === 0, appErrors);

    const legacyOverlay = await context.newPage();
    const legacyOverlayErrors = [];
    legacyOverlay.on("pageerror", (error) => legacyOverlayErrors.push(error.message));
    await legacyOverlay.addInitScript(() =>
      localStorage.setItem(
        "jimakuChan_v2_overlayConfig",
        JSON.stringify({ interimLeft: " << ", interimRight: " >>", interimOpacity: 100 }),
      ),
    );
    await legacyOverlay.goto(new URL("overlay.html?popup=1", appRoot).href);
    await legacyOverlay.waitForFunction(() => window.jimakuOverlay);
    await legacyOverlay.evaluate(() =>
      window.jimakuOverlay.handle({
        type: "text",
        slot: 0,
        text: "Original overlay caption",
        previewText: "Preview-only sample",
      }),
    );
    const legacyText = await legacyOverlay.evaluate(() =>
      document.getElementById("line0").textContent.trim(),
    );
    check(
      "Non-preview overlays ignore preview-only text",
      legacyText === "Original overlay caption",
      legacyText,
    );
    await legacyOverlay.evaluate(() =>
      window.jimakuOverlay.handle({
        type: "text",
        slot: 0,
        text: "Legacy final",
        interim: "unconfirmed legacy text",
      }),
    );
    const legacyFinalText = await legacyOverlay.evaluate(() =>
      document.getElementById("line0").textContent.trim(),
    );
    check(
      "Overlays ignore legacy marker settings and interim message fields",
      legacyFinalText === "Legacy final",
      legacyFinalText,
    );
    const softClearState = await legacyOverlay.evaluate(async () => {
      const send = (detail) => window.dispatchEvent(new CustomEvent("jimakuChan", { detail }));
      send({ type: "interim", slot: 0, text: "First caption" });
      send({ type: "clear", slots: [0], soft: true });
      await new Promise((resolve) => setTimeout(resolve, 80));
      send({ type: "interim", slot: 0, text: "New caption" });
      send({ type: "clear", slots: [0], soft: true });
      await new Promise((resolve) => setTimeout(resolve, 320));
      const line = document.getElementById("line0");
      return {
        text: line.textContent.trim(),
        isEmpty: line.classList.contains("is-empty"),
        fading: line.classList.contains("fade-out"),
      };
    });
    check(
      "An older soft-clear timeout does not erase a newer fading caption",
      softClearState.text === "New caption" && !softClearState.isEmpty && softClearState.fading,
      softClearState,
    );
    await legacyOverlay.waitForTimeout(80);
    const clearedLine = await legacyOverlay.evaluate(() => {
      const line = document.getElementById("line0");
      return { text: line.textContent.trim(), isEmpty: line.classList.contains("is-empty") };
    });
    check(
      "The current soft-clear timeout still clears the caption",
      clearedLine.text === "" && clearedLine.isEmpty,
      clearedLine,
    );
    check(
      "The standalone overlay page has no errors",
      legacyOverlayErrors.length === 0,
      legacyOverlayErrors,
    );
  } finally {
    await browser.close();
  }

  console.log(failures ? `\n${failures} FAILED` : "\nALL PASS");
  if (failures) throw new Error(`${failures} browser checks failed.`);
}
