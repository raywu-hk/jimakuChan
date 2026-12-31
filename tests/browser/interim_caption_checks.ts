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
    check(
      "Preview shows sample speech and translation instead of welcome branding",
      previewWelcome[0] === "字幕の見た目をここで確認できます。" &&
        previewWelcome[1] === "翻訳字幕はこの行に表示されます。",
      previewWelcome,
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
        translationMethod: "chrome",
      });
      window.jimakuApp.store.update(settings);
      const translator = window.jimakuApp.engine.translator;
      window.__translationCalls = [];
      translator.translateLive = async (text, source, targets) => {
        window.__translationCalls.push({ kind: "interim", text });
        return targets.flatMap((lang, slot) =>
          lang && lang !== "none"
            ? [{ slot, lang, text: `[${lang}] ${text}`, ok: true, via: "chrome" }]
            : [],
        );
      };
      translator.translateAll = async (text, source, targets) => {
        window.__translationCalls.push({ kind: "final", text });
        return targets.flatMap((lang, slot) =>
          lang && lang !== "none"
            ? [{ slot, lang, text: `[${lang}] ${text}`, ok: true, via: "chrome" }]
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
    const sendResult = (type, text) =>
      appPage.evaluate(
        ({ type, text }) => {
          window.jimakuApp.engine.recognizer.dispatchEvent(
            new CustomEvent(type, { detail: { text } }),
          );
        },
        { type, text },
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
    }));
    const translationsDuring = await appPage.evaluate(() => window.__translationCalls.slice());
    check(
      "The app displays interim speech as provisional text",
      during.lines[0] === interimText && during.interim && during.decoration === "dotted",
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

    const oldInterimText = "An older interim translation should be discarded";
    const latestInterimText = "The latest interim translation should display";
    await appPage.evaluate(() => {
      const translator = window.jimakuApp.engine.translator;
      window.__liveTranslationTexts = [];
      translator.translateLive = (text, _source, targets) => {
        window.__liveTranslationTexts.push(text);
        const results = targets.flatMap((lang, slot) =>
          lang && lang !== "none"
            ? [{ slot, lang, text: `[${lang}] ${text}`, ok: true, via: "chrome" }]
            : [],
        );
        if (text === "An older interim translation should be discarded") {
          return new Promise((resolve) => {
            window.__releaseOldInterimTranslation = () => resolve(results);
          });
        }
        return Promise.resolve(results);
      };
    });
    await sendResult("interim", oldInterimText);
    await appPage.waitForFunction(() => window.__liveTranslationTexts.length === 1);
    await sendResult("interim", latestInterimText);
    await appPage.evaluate(() => window.__releaseOldInterimTranslation());
    await appPage.waitForFunction(() => window.__liveTranslationTexts.length === 2, undefined, {
      timeout: 5000,
    });
    await overlay.waitForFunction(
      (text) => document.getElementById("line1").textContent.trim() === `[en] ${text}`,
      latestInterimText,
    );
    const liveCaption = await overlay.evaluate(() =>
      document.getElementById("line1").textContent.trim(),
    );
    const liveTranslationTexts = await appPage.evaluate(() => window.__liveTranslationTexts);
    check(
      "A newer interim speech update replaces a delayed older interim translation",
      liveTranslationTexts.join("|") === `${oldInterimText}|${latestInterimText}` &&
        liveCaption === `[en] ${latestInterimText}`,
      { liveTranslationTexts, liveCaption },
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
                    ? [{ slot, lang, text: `[${lang}] ${text}`, ok: true, via: "chrome" }]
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
