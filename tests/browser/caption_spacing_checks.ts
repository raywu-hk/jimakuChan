import assert from "node:assert/strict";
import { chromium } from "playwright";

export async function runCaptionSpacingBrowserChecks(): Promise<void> {
  const appRoot = new URL(process.env.JIMAKU_ROOT || "http://localhost:4444/");
  const browser = await chromium.launch();

  try {
    const page = await browser.newPage();
    await page.goto(appRoot.href);
    await page.waitForFunction(() => {
      const doc = document.querySelector<HTMLIFrameElement>("#previewFrame")?.contentDocument;
      return Boolean(doc?.querySelector("#line0 .txt")?.textContent?.trim());
    });
    await page.waitForFunction(() => {
      const doc = document.querySelector<HTMLIFrameElement>("#previewFrame")?.contentDocument;
      return Boolean(doc?.querySelector<HTMLElement>("#line1")?.lang);
    });
    await page.locator('[data-tab="look"]').click();

    const gap = page.locator('[data-bind="lineSpacing.0"]');
    const defaultGap = await page.evaluate(() => {
      const doc = document.querySelector<HTMLIFrameElement>("#previewFrame")?.contentDocument;
      const speech = doc?.querySelector("#line0 .txt");
      const translation = doc?.querySelector("#line1 .txt");
      if (!speech || !translation) return null;
      return translation.getBoundingClientRect().top - speech.getBoundingClientRect().bottom;
    });
    assert.ok(defaultGap !== null && defaultGap <= 8, `default caption gap was ${defaultGap}px`);
    assert.equal(
      await gap.inputValue(),
      "4",
      "speech-to-translation spacing should default to 4px",
    );

    const speechPositions = await page.evaluate(() => {
      const frame = document.querySelector<HTMLIFrameElement>("#previewFrame");
      const doc = frame?.contentDocument;
      const speech = doc?.querySelector<HTMLElement>("#line0");
      const translation = doc?.querySelector<HTMLElement>("#line1");
      const unusedTranslation = doc?.querySelector<HTMLElement>("#line2");
      const overlay = frame?.contentWindow?.jimakuOverlay;
      if (!speech || !translation || !unusedTranslation || !overlay) return null;
      const config = overlay.getConfig();
      const translationText = translation.textContent || "";
      const positions = [];
      for (const theme of ["outline", "box", "pill"]) {
        overlay.applyConfig({ ...config, theme });
        const withTranslation = speech.getBoundingClientRect().top;
        const visibleTranslationHeight = translation.getBoundingClientRect().height;
        overlay.handle({ type: "clear", slots: [1] });
        const withoutTranslation = speech.getBoundingClientRect().top;
        const emptyTranslationHeight = translation.getBoundingClientRect().height;
        const unusedTranslationHeight = unusedTranslation.getBoundingClientRect().height;
        overlay.handle({ type: "text", slot: 1, text: translationText });
        positions.push({
          theme,
          withTranslation,
          withoutTranslation,
          visibleTranslationHeight,
          emptyTranslationHeight,
          unusedTranslationHeight,
        });
      }
      overlay.applyConfig(config);
      return positions;
    });
    assert.ok(
      speechPositions !== null &&
        speechPositions.every(
          (position) =>
            Math.abs(position.withTranslation - position.withoutTranslation) <= 1 &&
            Math.abs(position.visibleTranslationHeight - position.emptyTranslationHeight) <= 1 &&
            position.unusedTranslationHeight === 0,
        ),
      `speech caption layout changed when translation cleared: ${JSON.stringify(speechPositions)}`,
    );

    await gap.focus();
    await gap.press("End");
    await page.waitForFunction(
      () => document.querySelector<HTMLInputElement>('[data-bind="lineSpacing.0"]')?.value === "60",
    );
    await page.waitForFunction(() => {
      const doc = document.querySelector<HTMLIFrameElement>("#previewFrame")?.contentDocument;
      const speech = doc?.querySelector("#line0");
      return Boolean(speech && doc?.defaultView?.getComputedStyle(speech).marginBottom === "60px");
    });
    const adjustedGap = await page.evaluate(() => {
      const doc = document.querySelector<HTMLIFrameElement>("#previewFrame")?.contentDocument;
      const speech = doc?.querySelector("#line0 .txt");
      const translation = doc?.querySelector("#line1 .txt");
      if (!speech || !translation) return null;
      return translation.getBoundingClientRect().top - speech.getBoundingClientRect().bottom;
    });
    assert.ok(
      adjustedGap !== null && adjustedGap >= defaultGap + 50,
      `the spacing control should increase the visible gap; got ${adjustedGap}px`,
    );
  } finally {
    await browser.close();
  }
}
