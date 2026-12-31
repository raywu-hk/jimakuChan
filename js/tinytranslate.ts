import { normalizeTinyTranslatePair } from "./tinytranslate_languages.ts";

type PendingRequest =
  | { type: "prepare"; resolve: () => void; reject: (error: Error) => void }
  | { type: "translate"; resolve: (text: string) => void; reject: (error: Error) => void };

function toError(error: unknown): Error {
  return error instanceof Error
    ? error
    : new Error(typeof error === "string" ? error : "TinyTranslate failed");
}

export class TinyTranslateClient implements TinyTranslateApi {
  onProgress: ((progress: TinyTranslateProgress) => void) | null;
  private worker: Worker | null;
  private readyPromise: Promise<void> | null;
  private resolveReady: (() => void) | null;
  private rejectReady: ((error: Error) => void) | null;
  private nextRequestId: number;
  private pending: Map<number, PendingRequest>;
  private readyPairs: Set<string>;

  constructor() {
    this.onProgress = null;
    this.worker = null;
    this.readyPromise = null;
    this.resolveReady = null;
    this.rejectReady = null;
    this.nextRequestId = 0;
    this.pending = new Map();
    this.readyPairs = new Set();
  }

  isSupported(): boolean {
    return (
      typeof Worker === "function" &&
      typeof WebAssembly === "object" &&
      typeof DecompressionStream === "function"
    );
  }

  isPairReady(source: string, target: string): boolean {
    const pair = normalizeTinyTranslatePair(source, target);
    return (
      !!pair &&
      (pair.sourceLanguage === pair.targetLanguage ||
        this.readyPairs.has(`${pair.sourceLanguage}->${pair.targetLanguage}`))
    );
  }

  async prepare(source: string, target: string): Promise<void> {
    const pair = normalizeTinyTranslatePair(source, target);
    if (!pair) throw new Error("TinyTranslate does not support this language pair");
    if (pair.sourceLanguage === pair.targetLanguage || this.isPairReady(source, target)) return;
    await this.initialize();
    const requestId = this.nextId();
    await new Promise<void>((resolve, reject) => {
      this.pending.set(requestId, { type: "prepare", resolve, reject });
      try {
        this.worker?.postMessage({ type: "prepare", requestId, ...pair });
      } catch (error) {
        this.pending.delete(requestId);
        reject(toError(error));
      }
    });
    this.readyPairs.add(`${pair.sourceLanguage}->${pair.targetLanguage}`);
  }

  async translate(text: string, source: string, target: string): Promise<string> {
    if (!text.trim()) return "";
    const pair = normalizeTinyTranslatePair(source, target);
    if (!pair) throw new Error("TinyTranslate does not support this language pair");
    if (pair.sourceLanguage === pair.targetLanguage) return text;
    await this.prepare(source, target);
    await this.initialize();
    const requestId = this.nextId();
    return new Promise<string>((resolve, reject) => {
      this.pending.set(requestId, { type: "translate", resolve, reject });
      try {
        this.worker?.postMessage({ type: "translate", requestId, ...pair, text });
      } catch (error) {
        this.pending.delete(requestId);
        reject(toError(error));
      }
    });
  }

  private nextId(): number {
    this.nextRequestId += 1;
    return this.nextRequestId;
  }

  private initialize(): Promise<void> {
    if (this.readyPromise) return this.readyPromise;
    if (!this.isSupported())
      return Promise.reject(new Error("TinyTranslate is not supported here"));

    try {
      this.worker = new Worker(new URL("./tinytranslate_worker.ts", import.meta.url), {
        type: "module",
      });
    } catch (error) {
      return Promise.reject(toError(error));
    }

    this.readyPromise = new Promise<void>((resolve, reject) => {
      this.resolveReady = resolve;
      this.rejectReady = reject;
    });
    const worker = this.worker;
    if (!worker) {
      this.fail(new Error("TinyTranslate worker did not start"));
      return this.readyPromise;
    }
    worker.onmessage = (event: MessageEvent<TinyTranslateWorkerResponse>) => {
      this.handleMessage(event.data);
    };
    worker.onerror = (event) =>
      this.fail(new Error(event.message || "TinyTranslate worker failed"));
    worker.onmessageerror = () =>
      this.fail(new Error("TinyTranslate worker sent an invalid message"));
    try {
      worker.postMessage({ type: "init" });
    } catch (error) {
      this.fail(toError(error));
    }
    return this.readyPromise;
  }

  private handleMessage(message: TinyTranslateWorkerResponse): void {
    if (message.type === "ready") {
      this.resolveReady?.();
      this.resolveReady = null;
      this.rejectReady = null;
      return;
    }
    if (message.type === "progress") {
      this.onProgress?.({ label: message.label, loaded: message.loaded, total: message.total });
      return;
    }
    if (message.type === "error") {
      const error = new Error(message.message);
      if (message.requestId === null) {
        this.fail(error);
        return;
      }
      const pending = this.pending.get(message.requestId);
      if (!pending) return;
      this.pending.delete(message.requestId);
      pending.reject(error);
      return;
    }

    const pending = this.pending.get(message.requestId);
    if (!pending) return;
    this.pending.delete(message.requestId);
    if (message.type === "prepared" && pending.type === "prepare") pending.resolve();
    else if (message.type === "translated" && pending.type === "translate")
      pending.resolve(message.text);
    else pending.reject(new Error("TinyTranslate worker returned an unexpected response"));
  }

  private fail(error: Error): void {
    this.rejectReady?.(error);
    this.resolveReady = null;
    this.rejectReady = null;
    for (const pending of this.pending.values()) pending.reject(error);
    this.pending.clear();
    this.worker?.terminate();
    this.worker = null;
    this.readyPromise = null;
    this.readyPairs.clear();
  }
}

if (typeof window !== "undefined") window.tinyTranslate = new TinyTranslateClient();
