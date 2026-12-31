import assert from "node:assert/strict";
import { TinyTranslateClient } from "../../js/tinytranslate.ts";
import {
  normalizeTinyTranslateLanguage,
  normalizeTinyTranslatePair,
} from "../../js/tinytranslate_languages.ts";

export async function runTinyTranslateChecks(): Promise<void> {
  assert.equal(normalizeTinyTranslateLanguage("yue-Hant-HK"), "yue");
  assert.equal(normalizeTinyTranslateLanguage("en-US"), "en");
  assert.equal(normalizeTinyTranslateLanguage("zh-TW"), "zh");
  assert.equal(normalizeTinyTranslateLanguage("xx-YY"), null);
  assert.deepEqual(normalizeTinyTranslatePair("yue-Hant-HK", "en-US"), {
    sourceLanguage: "yue",
    targetLanguage: "en",
  });

  const workerDescriptor = Object.getOwnPropertyDescriptor(globalThis, "Worker");
  const requests: TinyTranslateWorkerRequest[] = [];

  class FakeWorker {
    onmessage: ((event: MessageEvent<TinyTranslateWorkerResponse>) => void) | null = null;
    onerror: ((event: ErrorEvent) => void) | null = null;
    onmessageerror: ((event: MessageEvent) => void) | null = null;

    postMessage(request: TinyTranslateWorkerRequest): void {
      requests.push(request);
      if (request.type === "init") {
        this.respond({ type: "ready" });
      } else if (request.type === "prepare") {
        this.respond({
          type: "progress",
          requestId: request.requestId,
          label: "core",
          loaded: 10,
          total: 20,
        });
        this.respond({ type: "prepared", requestId: request.requestId });
      } else {
        this.respond({
          type: "translated",
          requestId: request.requestId,
          text: `${request.targetLanguage}:${request.text}`,
        });
      }
    }

    terminate(): void {}

    private respond(data: TinyTranslateWorkerResponse): void {
      this.onmessage?.(new MessageEvent<TinyTranslateWorkerResponse>("message", { data }));
    }
  }

  Object.defineProperty(globalThis, "Worker", {
    configurable: true,
    writable: true,
    value: FakeWorker,
  });

  try {
    const client = new TinyTranslateClient();
    const progress: TinyTranslateProgress[] = [];
    client.onProgress = (value) => progress.push(value);
    assert.equal(await client.translate("字幕", "yue-Hant-HK", "en-US"), "en:字幕");
    assert.equal(client.isPairReady("yue-Hant-HK", "en-US"), true);
    assert.deepEqual(progress, [{ label: "core", loaded: 10, total: 20 }]);
    assert.deepEqual(requests, [
      { type: "init" },
      { type: "prepare", requestId: 1, sourceLanguage: "yue", targetLanguage: "en" },
      { type: "translate", requestId: 2, sourceLanguage: "yue", targetLanguage: "en", text: "字幕" },
    ]);

    assert.equal(await client.translate("same", "zh-HK", "zh-TW"), "same");
    assert.equal(client.isPairReady("zh-HK", "zh-TW"), true);
    await assert.rejects(client.translate("text", "xx", "en"), /does not support/);
    assert.equal(requests.length, 3);
  } finally {
    if (workerDescriptor) Object.defineProperty(globalThis, "Worker", workerDescriptor);
    else Reflect.deleteProperty(globalThis, "Worker");
  }
}