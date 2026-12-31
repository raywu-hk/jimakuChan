"use strict";

let api = null;
let model = 0;
let session = 0;

function memory() {
  return new Uint8Array(api.memory.buffer);
}

function allocate(bytes) {
  const ptr = api.tinyasr_alloc(bytes.byteLength);
  new Uint8Array(api.memory.buffer, ptr, bytes.byteLength).set(bytes);
  return ptr;
}

function readString(ptr) {
  if (!ptr) return "";
  const bytes = memory();
  let end = ptr;
  while (bytes[end]) end++;
  return new TextDecoder().decode(bytes.subarray(ptr, end));
}

function inflate(buffer) {
  return new Response(
    new Blob([buffer]).stream().pipeThrough(new DecompressionStream("gzip")),
  ).arrayBuffer();
}

function createSession(languageCode) {
  const language = new TextEncoder().encode(`${languageCode}\0`);
  const languagePtr = allocate(language);
  const errorPtr = api.tinyasr_alloc(512);
  memory()[errorPtr] = 0;
  const result = api.tinyasr_session_new(
    model,
    languagePtr,
    api.tinyasr_clock(),
    1,
    0,
    errorPtr,
    512,
  );
  const error = readString(errorPtr);
  api.tinyasr_dealloc(languagePtr, language.byteLength);
  api.tinyasr_dealloc(errorPtr, 512);
  if (!result) throw new Error(error || "Could not start the TinyASR Cantonese session.");
  return result;
}

function emitEvents(ptr) {
  if (!ptr) return;
  const events = JSON.parse(readString(ptr));
  if (events.length) postMessage({ type: "events", events });
}

async function initialize(message) {
  const result = await WebAssembly.instantiate(message.wasm, {
    env: { now: () => performance.now() / 1000 },
  });
  api = result.instance.exports;
  const asr = await inflate(message.model);
  const vad = await inflate(message.vad);
  const asrPtr = allocate(new Uint8Array(asr));
  const vadPtr = allocate(new Uint8Array(vad));
  const errorPtr = api.tinyasr_alloc(512);
  memory()[errorPtr] = 0;
  model = api.tinyasr_load(asrPtr, asr.byteLength, vadPtr, vad.byteLength, errorPtr, 512);
  const error = readString(errorPtr);
  api.tinyasr_dealloc(asrPtr, asr.byteLength);
  api.tinyasr_dealloc(vadPtr, vad.byteLength);
  api.tinyasr_dealloc(errorPtr, 512);
  if (!model) throw new Error(error || "Could not load the TinyASR Cantonese model.");
  session = createSession(message.lang);
  postMessage({ type: "ready" });
}

function pushAudio(samples) {
  const ptr = allocate(new Uint8Array(samples.buffer, samples.byteOffset, samples.byteLength));
  const result = api.tinyasr_session_push(session, ptr, samples.length);
  api.tinyasr_dealloc(ptr, samples.byteLength);
  emitEvents(result);
}

function finish() {
  if (session) {
    emitEvents(api.tinyasr_session_finish(session));
    api.tinyasr_session_free(session);
    session = 0;
  }
  postMessage({ type: "finished" });
}

self.onmessage = async (event) => {
  const message = event.data;
  try {
    if (message.type === "init") await initialize(message);
    else if (message.type === "audio" && session) pushAudio(message.samples);
    else if (message.type === "stop") finish();
  } catch (error) {
    postMessage({ type: "error", text: String((error && error.message) || error) });
  }
};
