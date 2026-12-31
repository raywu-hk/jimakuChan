import {
  normalizeTinyTranslatePair,
  type TinyTranslateLanguage,
} from "./tinytranslate_languages.ts";

interface TinyTranslateWorkerScope {
  addEventListener(type: "message", callback: (event: MessageEvent<unknown>) => void): void;
  postMessage(message: TinyTranslateWorkerResponse): void;
  caches: CacheStorage;
}

declare const self: TinyTranslateWorkerScope;

interface TinyTranslateWasmExports {
  memory: WebAssembly.Memory;
  tinytranslate_alloc(size: number): number;
  tinytranslate_dealloc(pointer: number, size: number): void;
  tinytranslate_core_load(
    pointer: number,
    size: number,
    errorPointer: number,
    errorSize: number,
  ): number;
  tinytranslate_load(
    corePointer: number,
    sourceLanguagePointer: number,
    sourceLanguageSize: number,
    sourceInputPointer: number,
    sourceInputSize: number,
    targetLanguagePointer: number,
    targetLanguageSize: number,
    targetOutputPointer: number,
    targetOutputSize: number,
    errorPointer: number,
    errorSize: number,
  ): number;
  tinytranslate_free(pointer: number): void;
  tinytranslate_stream_new(
    translatorPointer: number,
    textPointer: number,
    textSize: number,
    isHtml: number,
    beam: number,
    controlMask: number,
  ): number;
  tinytranslate_stream_next(pointer: number): number;
  tinytranslate_stream_free(pointer: number): void;
}

interface TinyTranslateWasmAsset {
  name: string;
  integrity: string;
}

const UPSTREAM_REVISION = "7a5531ca12c0712394664dd7dc9f94d888c9a6c5";
const UPSTREAM_BASE = `https://raw.githubusercontent.com/dkaraush/tinytranslate/${UPSTREAM_REVISION}`;
const CACHE_NAME = `jimakuChan-tinytranslate-${UPSTREAM_REVISION}`;
const WASM_ASSETS: TinyTranslateWasmAsset[] = [
  {
    name: "tinytranslate.wasm",
    integrity: "sha384-GNtrzs8vcK5WWcorvd0HjT7HbnY2Il3JG3fPhzIgyEiUTN66ceS34idCL679axU8",
  },
  {
    name: "tinytranslate-scalar.wasm",
    integrity: "sha384-9ELYc6ZAspMnMoN6GNeLRVFm02iRf8I//poc5h43p7rjgLf508qGWDc6P3ZIYUic",
  },
];

const encoder = new TextEncoder();
const decoder = new TextDecoder();
let wasm: TinyTranslateWasmExports | null = null;
let coreData: Uint8Array | null = null;
let corePointer = 0;
let translatorPointer = 0;
let activePair = "";
const languageData = new Map<TinyTranslateLanguage, Uint8Array>();
const inputData = new Map<TinyTranslateLanguage, Uint8Array>();
const outputData = new Map<TinyTranslateLanguage, Uint8Array>();
let queue = Promise.resolve();
let initialization: Promise<void> | null = null;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseRequest(value: unknown): TinyTranslateWorkerRequest | null {
  if (!isRecord(value)) return null;
  if (value.type === "init") return { type: "init" };
  if (
    typeof value.requestId !== "number" ||
    !Number.isSafeInteger(value.requestId) ||
    typeof value.sourceLanguage !== "string" ||
    typeof value.targetLanguage !== "string"
  )
    return null;
  const pair = normalizeTinyTranslatePair(value.sourceLanguage, value.targetLanguage);
  if (!pair) return null;
  if (value.type === "prepare") return { type: "prepare", requestId: value.requestId, ...pair };
  if (value.type === "translate" && typeof value.text === "string")
    return { type: "translate", requestId: value.requestId, ...pair, text: value.text };
  return null;
}

function post(message: TinyTranslateWorkerResponse): void {
  self.postMessage(message);
}

function messageOf(error: unknown): string {
  return error instanceof Error
    ? error.message
    : typeof error === "string"
      ? error
      : "TinyTranslate failed";
}

function parseWasmExports(exports: WebAssembly.Exports): TinyTranslateWasmExports {
  const required = [
    "tinytranslate_alloc",
    "tinytranslate_dealloc",
    "tinytranslate_core_load",
    "tinytranslate_load",
    "tinytranslate_free",
    "tinytranslate_stream_new",
    "tinytranslate_stream_next",
    "tinytranslate_stream_free",
  ];
  if (
    !(exports.memory instanceof WebAssembly.Memory) ||
    required.some((name) => typeof exports[name] !== "function")
  )
    throw new Error("TinyTranslate WASM exports are incomplete");
  return exports as unknown as TinyTranslateWasmExports;
}

async function openCache(): Promise<Cache | null> {
  try {
    return await self.caches.open(CACHE_NAME);
  } catch {
    return null;
  }
}

async function readAsset(
  url: string,
  requestId: number,
  label: string,
  integrity?: string,
): Promise<ArrayBuffer> {
  const cache = await openCache();
  let response: Response | undefined;
  if (cache) {
    try {
      response = await cache.match(url);
    } catch {}
  }
  let cacheWrite: Promise<void> | null = null;
  if (!response) {
    response = await fetch(url, {
      mode: "cors",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      ...(integrity ? { integrity } : {}),
    });
    if (!response.ok) throw new Error(`${label}: HTTP ${response.status}`);
    if (cache) cacheWrite = cache.put(url, response.clone()).catch(() => {});
  }

  const total = Number(response.headers.get("content-length")) || 0;
  const reader = response.body?.getReader();
  let buffer: ArrayBuffer;
  if (!reader) {
    buffer = await response.arrayBuffer();
    post({
      type: "progress",
      requestId,
      label,
      loaded: buffer.byteLength,
      total: total || buffer.byteLength,
    });
  } else {
    const chunks: Uint8Array[] = [];
    let loaded = 0;
    let lastProgressAt = 0;
    let lastProgressLoaded = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      loaded += value.byteLength;
      const now = performance.now();
      if (now - lastProgressAt >= 250) {
        post({ type: "progress", requestId, label, loaded, total });
        lastProgressAt = now;
        lastProgressLoaded = loaded;
      }
    }
    if (loaded !== lastProgressLoaded)
      post({ type: "progress", requestId, label, loaded, total: total || loaded });
    const joined = new Uint8Array(loaded);
    let offset = 0;
    for (const chunk of chunks) {
      joined.set(chunk, offset);
      offset += chunk.byteLength;
    }
    buffer = joined.buffer;
  }
  await cacheWrite;
  return buffer;
}

async function readModelPack(name: string, requestId: number): Promise<Uint8Array> {
  const url = `${UPSTREAM_BASE}/models/${name}.ttpack.gz`;
  const compressed = await readAsset(url, requestId, name);
  const bytes = new Uint8Array(compressed);
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return bytes;
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function loadWasm(): Promise<TinyTranslateWasmExports> {
  let lastError = "No compatible TinyTranslate WASM build found";
  for (const asset of WASM_ASSETS) {
    try {
      const url = `${UPSTREAM_BASE}/web/${asset.name}`;
      const buffer = await readAsset(url, 0, asset.name, asset.integrity);
      if (!WebAssembly.validate(buffer)) continue;
      const instance = await WebAssembly.instantiate(buffer, {});
      return parseWasmExports(instance.instance.exports);
    } catch (error) {
      lastError = messageOf(error);
    }
  }
  throw new Error(lastError);
}

async function initialize(): Promise<void> {
  if (!initialization) {
    initialization = loadWasm()
      .then((loaded) => {
        wasm = loaded;
        post({ type: "ready" });
      })
      .catch((error: unknown) => {
        initialization = null;
        throw error;
      });
  }
  await initialization;
}

function memory(): Uint8Array {
  if (!wasm) throw new Error("TinyTranslate WASM is not ready");
  return new Uint8Array(wasm.memory.buffer);
}

function allocate(bytes: Uint8Array): { pointer: number; size: number } {
  if (!wasm) throw new Error("TinyTranslate WASM is not ready");
  const pointer = wasm.tinytranslate_alloc(bytes.byteLength);
  if (!pointer) throw new Error(`TinyTranslate WASM allocation failed (${bytes.byteLength} bytes)`);
  memory().set(bytes, pointer);
  return { pointer, size: bytes.byteLength };
}

function deallocate(allocation: { pointer: number; size: number }): void {
  wasm?.tinytranslate_dealloc(allocation.pointer, allocation.size);
}

function readString(pointer: number): string {
  const bytes = memory();
  const start = pointer >>> 0;
  if (!start || start >= bytes.length) return "";
  let end = start;
  while (end < bytes.length && bytes[end] !== 0) end += 1;
  return decoder.decode(bytes.subarray(start, end));
}

async function ensureModels(
  requestId: number,
  source: TinyTranslateLanguage,
  target: TinyTranslateLanguage,
): Promise<void> {
  if (!coreData) coreData = await readModelPack("core", requestId);
  if (!languageData.has(source)) languageData.set(source, await readModelPack(source, requestId));
  if (!inputData.has(source)) inputData.set(source, await readModelPack(`${source}_in`, requestId));
  if (!languageData.has(target)) languageData.set(target, await readModelPack(target, requestId));
  if (!outputData.has(target))
    outputData.set(target, await readModelPack(`${target}_out`, requestId));
}

function loadCore(): void {
  if (!wasm || !coreData || corePointer) return;
  const data = allocate(coreData);
  const errorPointer = wasm.tinytranslate_alloc(256);
  if (!errorPointer) {
    deallocate(data);
    throw new Error("TinyTranslate could not allocate an error buffer");
  }
  memory()[errorPointer] = 0;
  try {
    corePointer = wasm.tinytranslate_core_load(data.pointer, data.size, errorPointer, 256);
    if (!corePointer)
      throw new Error(readString(errorPointer) || "TinyTranslate could not load its core model");
  } finally {
    deallocate(data);
    wasm.tinytranslate_dealloc(errorPointer, 256);
  }
}

function loadPair(source: TinyTranslateLanguage, target: TinyTranslateLanguage): void {
  if (!wasm) throw new Error("TinyTranslate WASM is not ready");
  const pair = `${source}->${target}`;
  if (activePair === pair && translatorPointer) return;
  loadCore();
  if (!corePointer) throw new Error("TinyTranslate core model is not loaded");
  const sourceLanguage = languageData.get(source);
  const sourceInput = inputData.get(source);
  const targetLanguage = languageData.get(target);
  const targetOutput = outputData.get(target);
  if (!sourceLanguage || !sourceInput || !targetLanguage || !targetOutput)
    throw new Error(`TinyTranslate model packs are missing for ${pair}`);

  if (translatorPointer) wasm.tinytranslate_free(translatorPointer);
  translatorPointer = 0;
  activePair = "";
  const allocations: { pointer: number; size: number }[] = [];
  let errorPointer = 0;
  try {
    allocations.push(allocate(sourceLanguage));
    allocations.push(allocate(sourceInput));
    allocations.push(allocate(targetLanguage));
    allocations.push(allocate(targetOutput));
    errorPointer = wasm.tinytranslate_alloc(256);
    if (!errorPointer) throw new Error("TinyTranslate could not allocate an error buffer");
    memory()[errorPointer] = 0;
    translatorPointer = wasm.tinytranslate_load(
      corePointer,
      allocations[0].pointer,
      allocations[0].size,
      allocations[1].pointer,
      allocations[1].size,
      allocations[2].pointer,
      allocations[2].size,
      allocations[3].pointer,
      allocations[3].size,
      errorPointer,
      256,
    );
    if (!translatorPointer)
      throw new Error(readString(errorPointer) || `TinyTranslate could not load ${pair}`);
    activePair = pair;
  } finally {
    allocations.forEach(deallocate);
    if (errorPointer) wasm.tinytranslate_dealloc(errorPointer, 256);
  }
}

async function prepare(
  request: Extract<TinyTranslateWorkerRequest, { type: "prepare" }>,
): Promise<void> {
  const pair = normalizeTinyTranslatePair(request.sourceLanguage, request.targetLanguage);
  if (!pair) throw new Error("TinyTranslate does not support this language pair");
  await ensureModels(request.requestId, pair.sourceLanguage, pair.targetLanguage);
  loadPair(pair.sourceLanguage, pair.targetLanguage);
  post({ type: "prepared", requestId: request.requestId });
}

async function translate(
  request: Extract<TinyTranslateWorkerRequest, { type: "translate" }>,
): Promise<void> {
  const pair = normalizeTinyTranslatePair(request.sourceLanguage, request.targetLanguage);
  if (!pair) throw new Error("TinyTranslate does not support this language pair");
  await ensureModels(request.requestId, pair.sourceLanguage, pair.targetLanguage);
  loadPair(pair.sourceLanguage, pair.targetLanguage);
  if (!wasm || !translatorPointer) throw new Error("TinyTranslate translator is not loaded");
  const bytes = encoder.encode(request.text);
  const input = allocate(bytes);
  let streamPointer = 0;
  try {
    streamPointer = wasm.tinytranslate_stream_new(
      translatorPointer,
      input.pointer,
      input.size,
      0,
      4,
      0,
    );
    if (!streamPointer) throw new Error("TinyTranslate could not start translation");
    let result = "";
    for (;;) {
      const next = wasm.tinytranslate_stream_next(streamPointer);
      if (!next) break;
      result = readString(next);
    }
    post({ type: "translated", requestId: request.requestId, text: result });
  } finally {
    if (streamPointer) wasm.tinytranslate_stream_free(streamPointer);
    deallocate(input);
  }
}

async function handle(request: TinyTranslateWorkerRequest): Promise<void> {
  if (request.type === "init") {
    await initialize();
    return;
  }
  if (request.type === "prepare") {
    await prepare(request);
    return;
  }
  if (request.type === "translate") await translate(request);
}

self.addEventListener("message", (event) => {
  const request = parseRequest(event.data);
  if (!request) {
    post({ type: "error", requestId: null, message: "TinyTranslate received an invalid request" });
    return;
  }
  const current = queue.then(() => handle(request));
  queue = current.catch((error: unknown) => {
    post({
      type: "error",
      requestId: request.type === "init" ? null : request.requestId,
      message: messageOf(error),
    });
  });
});
