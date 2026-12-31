import { chromium } from "playwright";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
export async function runSoftPauseBrowserChecks(): Promise<void> {
  const appRoot = new URL(process.env.JIMAKU_ROOT || "http://localhost:4444/");
  const b = await chromium.launch();
  const ctx = await b.newContext();
  await ctx.addInitScript({
    path: fileURLToPath(new URL("../../tools/promo_video/fake_sr.js", import.meta.url)),
  });
  const p = await ctx.newPage();
  const errs = [];
  p.on("pageerror", (e) => errs.push(e.message));
  await p.goto(new URL("index.html", appRoot).href);
  await p.waitForTimeout(1200);
  await p.evaluate(() => {
    const settings = window.jimakuApp.S;
    Object.assign(settings, {
      recog: "ja",
      recogModel: "cloud",
      recogMode: "continuous",
      autoStart: false,
      shortPause: 750,
      timer: 0,
    });
    window.jimakuApp.store.update(settings);
  });
  await p.reload();
  await p.waitForTimeout(700);
  await p.click("#btnStart");
  await p.waitForFunction(() => window.webkitSpeechRecognition.active, undefined, {
    timeout: 10000,
  });
  await p.evaluate(() => {
    window.__finals = [];
    window.jimakuApp.engine.recognizer.addEventListener("final", (e) =>
      window.__finals.push(e.detail),
    );
  });
  await p.evaluate(() => {
    const inst = window.webkitSpeechRecognition.active;
    inst._emit("", "こんばんは 今日 も", false);
    setTimeout(() => inst._emit("", "こんばんは 今日 も よろしく", false), 200);
  });
  await p.waitForTimeout(400);
  const overlay = p.frames().find((frame) => frame.url().includes("overlay.html"));
  const interimCaption = await overlay.evaluate(() => ({
    text: document.getElementById("line0").textContent.trim(),
    provisional: document.getElementById("line0").classList.contains("is-interim"),
  }));
  assert.deepEqual(
    interimCaption,
    { text: "こんばんは今日もよろしく", provisional: true },
    "the app should show the latest interim speech before the pause fallback",
  );
  await p.waitForFunction(() => window.__finals.length === 1, undefined, { timeout: 3000 });
  const firstFinal = await p.evaluate(() => window.__finals[0].text);
  assert.equal(
    firstFinal,
    "こんばんは 今日 も よろしく",
    "shortPause should still finalize the latest recognized text",
  );
  await overlay.waitForFunction(
    () =>
      !document.getElementById("line0").classList.contains("is-interim") &&
      document.getElementById("line0").textContent.trim() === "こんばんは今日もよろしく",
  );
  await p.evaluate(() => {
    const inst = window.webkitSpeechRecognition.active;
    inst._emit("", "こんばんは 今日 も よろしく お願いします", false);
    setTimeout(() => inst._emit("こんばんは 今日 も よろしく お願いします", "", true), 150);
  });
  await p.waitForFunction(() => window.__finals.length === 2, undefined, { timeout: 3000 });
  const lastFinal = await p.evaluate(() => window.jimakuApp.engine.lastFinal);
  assert.equal(
    lastFinal,
    "お願いします",
    "a real final should add only the continuation after the soft final",
  );
  const finals = await p.evaluate(() => window.__finals.map((detail) => detail.text));
  assert.deepEqual(
    finals,
    ["こんばんは 今日 も よろしく", "お願いします"],
    "the soft final and continuation should each be emitted once",
  );
  assert.deepEqual(errs, [], "the app should not raise browser errors");
  console.log("Interim speech, soft pause finalization, and correction passed.");
  await b.close();
}
