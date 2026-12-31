import { chromium } from "playwright";
import { readFileSync } from "fs";

export async function runCloudRecognitionChecks(): Promise<void> {
  const appRoot = new URL(process.env.JIMAKU_ROOT || "http://localhost:4444/");
  const fake = readFileSync(new URL("../../tools/promo_video/fake_sr.js", import.meta.url), "utf8");
  const presetData = {
    presets: {
      twitch_stream: {
        name: "Twitch",
        settings: { recog: "ja", recogModel: "cloud", autoStart: false },
      },
    },
    current: "twitch_stream",
    defaultsRev: 7,
  };
  let ok = true;
  const check = (condition: boolean, message: string) => {
    console.log((condition ? "OK  " : "NG  ") + message);
    if (!condition) ok = false;
  };

  const browser = await chromium.launch();
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.addInitScript(`${fake}
    localStorage.setItem("jimakuChan_v2_presets", ${JSON.stringify(JSON.stringify(presetData))});
    window.SpeechRecognition.available = async () => {
      document.documentElement.dataset.modelCheckDone = "yes";
      return "downloadable";
    };
  `);
  await page.goto(new URL("index.html", appRoot).href);
  await page.waitForFunction(() => document.documentElement.dataset.modelCheckDone === "yes");

  const state = await page.evaluate(() => ({
    warning: document.getElementById("localModelStatus")?.textContent?.trim() || "",
    guideVisible: !document.getElementById("delGuide")?.hidden,
  }));
  check(state.warning.length > 0, "cloud selection explains that Chrome may use an installed local model");
  check(state.guideVisible, "cloud selection keeps local-model removal steps available");

  await browser.close();
  if (!ok) {
    throw new Error("Cloud recognition recovery guidance checks failed.");
  }
}