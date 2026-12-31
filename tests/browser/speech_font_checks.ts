import assert from "node:assert/strict";
import { chromium } from "playwright";
export async function runSpeechFontBrowserChecks(): Promise<void> {
  const root = new URL(process.env.JIMAKU_ROOT || "http://localhost:4444/").href;
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await context.newPage();
    const pageErrors = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));
    await page.route("https://fonts.googleapis.com/**", (route) => route.abort());
    await page.goto(root + "index.html");
    await page.waitForFunction(
      () => window.jimakuApp && document.querySelector('#styleRows select[data-font="0"]'),
    );

    const initial = await page.evaluate(() => {
      const select = document.querySelector('#styleRows select[data-font="0"]');
      const option = Array.from(select.options).find((item) => item.value === "Noto Sans HK");
      const hasNotoFamily = (href) =>
        new URL(href).searchParams
          .getAll("family")
          .some((family) => family.startsWith("Noto Sans HK:wght@100..900"));
      const fontLink = [
        ...document.querySelectorAll('link[rel="stylesheet"][href*="fonts.googleapis.com"]'),
      ].find((link) => hasNotoFamily(link.href));
      return {
        recognitionFont: window.jimakuApp.S.lines[0].font,
        translationFonts: window.jimakuApp.S.lines.slice(1).map((line) => line.font),
        selectedFont: select.value,
        option: option ? { value: option.value, label: option.textContent.trim() } : null,
        settingsLoadsNoto: !!fontLink,
      };
    });
    assert.equal(
      initial.recognitionFont,
      "Noto Sans HK",
      "new profiles should use Noto Sans HK for recognition",
    );
    assert.deepEqual(
      initial.translationFonts,
      ["M PLUS Rounded 1c", "M PLUS Rounded 1c", "M PLUS Rounded 1c"],
      "translation fonts should keep their defaults",
    );
    assert.equal(
      initial.selectedFont,
      "Noto Sans HK",
      "the recognition font selector should show the default",
    );
    assert.deepEqual(
      initial.option,
      { value: "Noto Sans HK", label: "Noto Sans Hong Kong" },
      "the selector should expose one Hong Kong family option",
    );
    assert.equal(
      initial.settingsLoadsNoto,
      true,
      "the settings page should request the variable Noto Sans HK family",
    );

    const overlay = page.frames().find((frame) => frame.url().includes("overlay.html"));
    assert.ok(overlay, "the preview overlay should load");
    await overlay.waitForFunction(
      () => document.querySelector("#line0")?.style.fontSizeAdjust === "from-font",
    );
    const overlayFont = await overlay.evaluate(() => {
      const line = document.querySelector("#line0");
      return {
        family: getComputedStyle(line).fontFamily,
        adjust: line.style.fontSizeAdjust,
        loadsNoto: [
          ...document.querySelectorAll('link[rel="stylesheet"][href*="fonts.googleapis.com"]'),
        ].some((link) =>
          new URL(link.href).searchParams
            .getAll("family")
            .some((family) => family.startsWith("Noto Sans HK:wght@100..900")),
        ),
      };
    });
    assert.ok(
      overlayFont.family.includes("Noto Sans HK") &&
        overlayFont.family.includes("M PLUS Rounded 1c") &&
        overlayFont.family.includes("sans-serif"),
      "the overlay should keep the selected font and fallback stack",
    );
    assert.equal(
      overlayFont.adjust,
      "from-font",
      "the Noto font should normalize its fallback size",
    );
    assert.equal(
      overlayFont.loadsNoto,
      true,
      "the overlay should request the variable Noto Sans HK family",
    );

    await page.click('#tabs button[data-tab="look"]');
    const fontSelect = page.locator('#styleRows select[data-font="0"]');
    await fontSelect.selectOption("M PLUS Rounded 1c");
    await overlay.waitForFunction(() => {
      const line = document.querySelector("#line0");
      return (
        line?.style.getPropertyValue("--font").includes("M PLUS Rounded 1c") &&
        line.style.fontSizeAdjust === ""
      );
    });
    await fontSelect.selectOption("Noto Sans HK");
    await page.waitForTimeout(250);
    const restoredFont = await Promise.all([
      page.evaluate(() => ({
        selected: document.querySelector('#styleRows select[data-font="0"]').value,
        setting: window.jimakuApp.S.lines[0].font,
      })),
      overlay.evaluate(() => ({
        adjust: document.querySelector("#line0")?.style.fontSizeAdjust,
        font: document.querySelector("#line0")?.style.getPropertyValue("--font"),
      })),
    ]);
    assert.equal(
      restoredFont[0].selected,
      "Noto Sans HK",
      "the recognition selector should restore Noto Sans HK",
    );
    assert.equal(
      restoredFont[0].setting,
      "Noto Sans HK",
      "the application setting should restore Noto Sans HK",
    );
    assert.equal(
      restoredFont[1].adjust,
      "from-font",
      `the preview should restore font-size-adjust: ${JSON.stringify(restoredFont[1])}`,
    );
    assert.deepEqual(pageErrors, [], "font selection should not cause page errors");
    console.log(
      "Noto Sans Hong Kong default, migration-facing UI, overlay fallback, and font-size adjustment passed.",
    );
  } finally {
    await browser.close();
  }
}
