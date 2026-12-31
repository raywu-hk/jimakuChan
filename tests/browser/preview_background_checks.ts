import assert from "node:assert/strict";
import { chromium } from "playwright";

export async function runPreviewBackgroundChecks(): Promise<void> {
  const appRoot = new URL(process.env.JIMAKU_ROOT || "http://localhost:4444/");
  const browser = await chromium.launch();

  try {
    const page = await browser.newPage();
    await page.goto(appRoot.href);
    await page.waitForFunction(() => window.jimakuApp !== undefined);
    await page.waitForFunction(() => {
      const preview = document.querySelector<HTMLIFrameElement>("#previewFrame");
      return Boolean(preview?.contentDocument?.querySelector("#stage"));
    });

    const overlay = page.frames().find((frame) => frame.url().includes("overlay.html"));
    if (!overlay) throw new Error("Preview overlay frame missing");

    const initial = await overlay.evaluate(() => ({
      background: document.documentElement.style.getPropertyValue("--bg"),
      checker: document.body.classList.contains("checker"),
    }));
    assert.deepEqual(
      initial,
      { background: "transparent", checker: true },
      "the preview should start with a transparent stage",
    );

    await page.locator("#btnPreviewBg").click();
    await overlay.waitForFunction(
      () => document.documentElement.style.getPropertyValue("--bg") === "#000",
    );
    assert.deepEqual(
      await overlay.evaluate(() => ({
        background: document.documentElement.style.getPropertyValue("--bg"),
        checker: document.body.classList.contains("checker"),
      })),
      { background: "#000", checker: false },
      "the background control should advance to black",
    );

    for (let i = 0; i < 3; i++) await page.locator("#btnPreviewBg").click();
    await overlay.waitForFunction(() => document.body.classList.contains("checker"));
    assert.equal(
      await overlay.evaluate(() => document.body.classList.contains("checker")),
      true,
      "the background control should still expose the transparent checker preview",
    );
  } finally {
    await browser.close();
  }
}