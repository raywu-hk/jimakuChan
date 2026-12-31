import assert from "node:assert/strict";
import { chromium } from "playwright";
export async function runTinyAsrFocusBrowserChecks(): Promise<void> {
  const appRoot = new URL(process.env.JIMAKU_ROOT || "http://localhost:4444/");

  let browser;
  try {
    const origin = appRoot.origin;
    browser = await chromium.launch({
      args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"],
    });
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    await context.grantPermissions(["microphone"], { origin });
    const page = await context.newPage();

    const pageErrors = [];
    const modelRequests = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));
    page.on("request", (request) => {
      if (
        /^(https:\/\/raw\.githubusercontent\.com\/dkaraush\/tinyasr\/|https:\/\/huggingface\.co\/TelegramMessenger\/TinyASR\/)/.test(
          request.url(),
        )
      ) {
        modelRequests.push(request.url());
      }
    });

    await page.goto(new URL("index.html", appRoot).href);
    await page.click("#langEn");
    await page.waitForFunction(() => {
      const status = document.querySelector("#localModelStatus");
      const button = document.querySelector("#btnInstallLocal");
      return (
        status.textContent.includes("model not installed") && !button.hidden && !button.disabled
      );
    });
    await page.click('#tabs button[data-tab="obs"]');
    assert.equal(
      await page.locator("#tabs button.on").getAttribute("data-tab"),
      "obs",
      "the test must start from a non-Basic tab",
    );
    await page.click("#btnStart");
    await page.waitForFunction(
      () =>
        document.querySelector("#engineStatus").textContent ===
        "Download the local Cantonese model first",
    );
    await page.waitForFunction(
      () => document.activeElement === document.querySelector("#btnInstallLocal"),
      null,
      { timeout: 5000 },
    );
    await page.waitForFunction(
      () => {
        const rect = document.querySelector("#btnInstallLocal").getBoundingClientRect();
        return rect.top >= 0 && rect.bottom <= window.innerHeight;
      },
      null,
      { timeout: 5000 },
    );

    const state = await page.evaluate(() => {
      const button = document.querySelector("#btnInstallLocal");
      const rect = button.getBoundingClientRect();
      return {
        activeElement: document.activeElement?.id,
        basicTabActive: document.querySelector("#tabs button.on")?.dataset.tab === "basic",
        buttonVisible: !button.hidden && button.getClientRects().length > 0,
        buttonEnabled: !button.disabled,
        buttonInViewport:
          button.getClientRects().length > 0 && rect.top >= 0 && rect.bottom <= window.innerHeight,
        detailsOpen: button.closest("details")?.open,
        label: button.textContent,
        status: document.querySelector("#engineStatus").textContent,
      };
    });
    assert.deepEqual(
      state,
      {
        activeElement: "btnInstallLocal",
        basicTabActive: true,
        buttonVisible: true,
        buttonEnabled: true,
        buttonInViewport: true,
        detailsOpen: true,
        label: "Get TinyASR model (about 40 MB)",
        status: "Download the local Cantonese model first",
      },
      "a missing model should keep the notice and direct focus to the visible download button",
    );
    assert.deepEqual(modelRequests, [], "focusing the button must not start a model download");

    await page.click('#tabs button[data-tab="obs"]');
    const otherErrorState = await page.evaluate(() => {
      const start = document.querySelector("#btnStart");
      start.focus();
      window.jimakuApp.engine.recognizer.dispatchEvent(
        new CustomEvent("error", {
          detail: { fatal: true, error: "runtime-error" },
        }),
      );
      return {
        activeElement: document.activeElement?.id,
        activeTab: document.querySelector("#tabs button.on")?.dataset.tab,
      };
    });
    assert.deepEqual(
      otherErrorState,
      { activeElement: "btnStart", activeTab: "obs" },
      "other TinyASR errors should not redirect focus or switch tabs",
    );
    assert.deepEqual(pageErrors, [], "the missing-model recovery should not cause page errors");

    console.log(
      "TinyASR missing-model recovery focuses the visible download button without downloading the model.",
    );
  } finally {
    if (browser) await browser.close();
  }
}
