import { chromium } from "playwright";
import { fileURLToPath } from "node:url";
export async function runConfirmedOnlyBrowserChecks(): Promise<void> {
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
      } catch  {}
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
        transLive: true,
        transLiveGas: true,
        interimLeft: " << ",
        interimRight: " >>",
        interimOpacity: 100,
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

    const finalText = "Confirmed speech only should appear after this sentence ends";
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
    await sendResult("interim", finalText);
    await appPage.waitForTimeout(1500);
    const during = await overlay.evaluate(() =>
      [0, 1, 2, 3].map((i) => document.getElementById("line" + i).textContent.trim()),
    );
    const translationsDuring = await appPage.evaluate(() => window.__translationCalls.slice());
    check(
      "The app hides interim speech and translation captions",
      during.every((text) => !text),
      during,
    );
    check(
      "The app does not request translation before speech is confirmed",
      translationsDuring.length === 0,
      translationsDuring,
    );
    await sendResult("final", finalText);
    await overlay.waitForFunction(
      (text) =>
        document.getElementById("line0").textContent.trim() === text &&
        document.getElementById("line1").textContent.trim() === `[en] ${text}`,
      finalText,
      { timeout: 10000 },
    );
    const finalLines = await overlay.evaluate(() =>
      [0, 1].map((i) => document.getElementById("line" + i).textContent.trim()),
    );
    const translationCalls = await appPage.evaluate(() => window.__translationCalls.slice());
    check(
      "The app displays confirmed speech and its final translation",
      finalLines[0] === finalText && finalLines[1] === `[en] ${finalText}`,
      finalLines,
    );
    check(
      "The app makes only one final translation request",
      translationCalls.length === 1 && translationCalls[0].kind === "final",
      translationCalls,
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
