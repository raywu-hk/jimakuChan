import assert from "node:assert/strict";
import vm from "node:vm";
import { readTypeScript } from "../helpers/read_typescript.ts";
export async function runTwitchPresetChecks(): Promise<void> {
  const presetSource = await readTypeScript(new URL("../../js/presets.ts", import.meta.url));
  const recognizerSource = await readTypeScript(new URL("../../js/recognizer.ts", import.meta.url));

  function makePresetStore(initial) {
    const entries = new Map();
    if (initial) entries.set("jimakuChan_v2_presets", JSON.stringify(initial));
    const localStorage = {
      getItem: (key) => entries.get(key) ?? null,
      setItem: (key, value) => entries.set(key, String(value)),
    };
    const presetWindow = {};
    vm.runInNewContext(presetSource, { window: presetWindow, localStorage, structuredClone });
    return new presetWindow.JimakuPresets.PresetStore();
  }

  const store = makePresetStore();
  assert.equal(store.currentId, "twitch_stream", "a fresh profile should select Twitch Stream");
  const settings = store.get(store.currentId);
  assert.deepEqual(
    [settings.shortPause, settings.timer],
    [1000, 5000],
    "Twitch Stream should apply its approved pause fallback and caption timer",
  );
  assert.deepEqual(
    [settings.textAlign, settings.vAlign],
    ["center", "bottom"],
    "Twitch Stream should center subtitles while keeping them at the bottom",
  );
  assert.deepEqual(settings.lineSpacing, [4, 0, 0], "fresh profiles should use a small first gap");

  const migratedStore = makePresetStore({
    presets: {
      twitch_stream: { name: "Twitch", settings: { lineSpacing: [0, 6, 8] } },
      custom1: { name: "Custom", settings: { lineSpacing: [12, 0, 0] } },
    },
    current: "twitch_stream",
    defaultsRev: 6,
  });
  assert.deepEqual(
    migratedStore.get("twitch_stream").lineSpacing,
    [4, 6, 8],
    "old default spacing should migrate to the small speech-to-translation gap",
  );
  assert.deepEqual(
    migratedStore.get("custom1").lineSpacing,
    [12, 0, 0],
    "a custom nonzero speech-to-translation gap should be preserved",
  );

  let now = 0;
  let nextTimerId = 0;
  const timers = new Map();
  function setFakeTimeout(callback, delay) {
    const id = ++nextTimerId;
    timers.set(id, { callback, at: now + Number(delay) });
    return id;
  }
  function clearFakeTimeout(id) {
    timers.delete(id);
  }
  function advanceTime(ms) {
    now += ms;
    for (;;) {
      const due = [...timers.entries()]
        .filter(([, timer]) => timer.at <= now)
        .sort((a, b) => a[1].at - b[1].at)[0];
      if (!due) return;
      timers.delete(due[0]);
      due[1].callback();
    }
  }

  class FakeSpeechRecognition {
    static instances = [];
    constructor() {
      this.running = false;
      this.onresult = null;
      FakeSpeechRecognition.instances.push(this);
    }
    start() {
      this.running = true;
      this.onstart?.();
    }
    abort() {
      this.running = false;
    }
    stop() {
      if (!this.running) return;
      this.running = false;
      if (this.interimText) this.emit(this.interimText, true);
    }
    emit(text, isFinal) {
      if (!isFinal) this.interimText = text;
      else this.interimText = "";
      const result = [{ transcript: text, confidence: isFinal ? 0.9 : 0 }];
      result.isFinal = isFinal;
      this.onresult?.({ results: [result], resultIndex: 0 });
    }
  }

  const recognizerWindow = {
    SpeechRecognition: FakeSpeechRecognition,
    CustomEvent,
    setTimeout: setFakeTimeout,
    clearTimeout: clearFakeTimeout,
    setInterval: () => 1,
    clearInterval: () => {},
  };
  vm.runInNewContext(recognizerSource, {
    window: recognizerWindow,
    CustomEvent,
    EventTarget,
    setTimeout: setFakeTimeout,
    clearTimeout: clearFakeTimeout,
    setInterval: () => 1,
    clearInterval: () => {},
  });

  const recognizer = new recognizerWindow.JimakuRecognizer({
    shortPause: settings.shortPause,
    mode: "restart",
  });
  const finals = [];
  recognizer.addEventListener("final", (event) => finals.push(event.detail.text));
  await recognizer.start();
  FakeSpeechRecognition.instances[0].emit("Twitch pause boundary", false);
  advanceTime(999);
  assert.deepEqual(finals, [], "Web Speech should not finalize before the 1000 ms pause");
  advanceTime(1);
  assert.deepEqual(
    finals,
    ["Twitch pause boundary"],
    "Web Speech should finalize after the 1000 ms pause",
  );
  recognizer.stop();

  console.log("Twitch preset selection, timing values, and Web Speech pause boundary passed.");
}
