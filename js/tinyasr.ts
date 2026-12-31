/*
 * TinyASR browser-local Cantonese recognizer
 */
(function (global) {
  "use strict";

  const TINYASR_COMMIT = "39021c5372df3d311c9968583c60331e03ab097b";
  const MODEL_COMMIT = "0b8ad96c026b90e3d47e20fa2b3d7b0c87a68239";
  const CACHE_NAME = `jimakuChan-tinyasr-${TINYASR_COMMIT}-${MODEL_COMMIT}`;
  const ASSETS = [
    {
      name: "runtime",
      url: `https://raw.githubusercontent.com/dkaraush/tinyasr/${TINYASR_COMMIT}/web/tinyasr.wasm`,
      size: 885977,
    },
    {
      name: "model",
      url: `https://huggingface.co/TelegramMessenger/TinyASR/resolve/${MODEL_COMMIT}/models/yue.tzf.gz`,
      size: 39728127,
    },
    {
      name: "vad",
      url: `https://huggingface.co/TelegramMessenger/TinyASR/resolve/${MODEL_COMMIT}/models/silero_vad.onnx.gz`,
      size: 1936861,
    },
  ];
  let installPromise: Promise<void> | null = null;

  function supported() {
    return (
      global.location?.protocol !== "file:" &&
      global.isSecureContext !== false &&
      !!global.navigator?.mediaDevices?.getUserMedia &&
      typeof global.Worker === "function" &&
      typeof global.WebAssembly === "object" &&
      typeof global.caches?.open === "function" &&
      typeof global.DecompressionStream === "function"
    );
  }

  async function getCache() {
    if (!supported())
      throw Object.assign(
        new Error("TinyASR requires a secure browser page with WebAssembly and Cache Storage."),
        { code: "unsupported" },
      );
    return global.caches.open(CACHE_NAME);
  }

  async function hasAssets(cache) {
    const entries = await Promise.all(ASSETS.map((asset) => cache.match(asset.url)));
    return entries.every(Boolean);
  }

  async function downloadAsset(cache, asset, onProgress) {
    const response = await global.fetch(asset.url, { mode: "cors" });
    if (!response.ok)
      throw new Error(`TinyASR ${asset.name} download failed (${response.status}).`);
    const total = Number(response.headers.get("content-length")) || asset.size;
    if (!response.body?.tee) {
      const buffer = await response.arrayBuffer();
      await cache.put(asset.url, new global.Response(buffer, { headers: response.headers }));
      onProgress({ asset: asset.name, received: buffer.byteLength, total });
      return;
    }
    const [cachedBody, progressBody] = response.body.tee();
    const store = cache.put(
      asset.url,
      new global.Response(cachedBody, { headers: response.headers }),
    );
    const reader = progressBody.getReader();
    let received = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      received += value.byteLength;
      onProgress({ asset: asset.name, received, total });
    }
    await store;
    onProgress({ asset: asset.name, received: total, total });
  }
  type TinyAsrInstallProgress = { asset: string; received: number; total: number };

  async function readAssets(cache) {
    const responses = await Promise.all(ASSETS.map((asset) => cache.match(asset.url)));
    if (responses.some((response) => !response)) return null;
    return Promise.all(responses.map((response) => response.arrayBuffer()));
  }

  function wordsText(words, previousText = "") {
    let text = "";
    let previous = previousText;
    for (const word of words || []) {
      const part = String(word.text || "");
      if (!part) continue;
      if (previous && !word.join && !/\s$/.test(previous)) text += " ";
      text += part;
      previous = part;
    }
    return text;
  }

  class TinyAsrRecognizer extends EventTarget {
    lang: string;
    processLocally: boolean;
    audioTrack: MediaStreamTrack | null;
    shortPause: number;
    mode: string;
    _wantRunning: boolean;
    _listening: boolean;
    _worker: Worker | null;
    _stream: MediaStream | null;
    _ownsStream: boolean;
    _context: AudioContext | null;
    _source: MediaStreamAudioSourceNode | null;
    _processor: ScriptProcessorNode | null;
    _silence: GainNode | null;
    _committedText: string;
    _partialText: string;
    _pendingFinalReplay: string;
    _pauseTimer: number | null;
    _ending: boolean;
    _stopPromise: Promise<void>;
    _stopResolve: (() => void) | null;
    _stopTimer: number | null;
    _readyResolve: (() => void) | null;
    _readyReject: ((reason?: unknown) => void) | null;
    _readyTimer: number | null;

    constructor(opts: RecognizerOptions = {}) {
      super();
      this.lang = opts.lang || "yue-Hant-HK";
      this.processLocally = true;
      this.audioTrack = opts.audioTrack || null;
      this.shortPause = Math.max(0, Number(opts.shortPause) || 0);
      this.mode = opts.mode || "restart";
      this._wantRunning = false;
      this._listening = false;
      this._worker = null;
      this._stream = null;
      this._ownsStream = false;
      this._context = null;
      this._source = null;
      this._processor = null;
      this._silence = null;
      this._committedText = "";
      this._partialText = "";
      this._pendingFinalReplay = "";
      this._pauseTimer = null;
      this._ending = false;
      this._stopPromise = Promise.resolve();
      this._stopResolve = null;
      this._stopTimer = null;
      this._readyResolve = null;
      this._readyReject = null;
    }

    static usesTinyAsr(opts: Pick<RecognizerOptions, "lang" | "processLocally"> = {}) {
      return !!opts.processLocally && opts.lang === "yue-Hant-HK";
    }

    static supportsSessionMode(opts: Pick<RecognizerOptions, "lang" | "processLocally"> = {}) {
      return !TinyAsrRecognizer.usesTinyAsr(opts);
    }

    static modelLanguage(lang: string): string {
      return lang === "yue-Hant-HK" ? "yue" : lang;
    }

    static toPcm16k(samples: Float32Array, sampleRate: number): Float32Array {
      if (!sampleRate || sampleRate <= 0) throw new Error("Audio sample rate is invalid.");
      if (sampleRate === 16000) return samples.slice();
      const step = sampleRate / 16000;
      const length = Math.floor(samples.length / step);
      const result = new Float32Array(length);
      for (let i = 0; i < length; i++) {
        const position = i * step;
        const left = Math.floor(position);
        const fraction = position - left;
        const right = Math.min(left + 1, samples.length - 1);
        result[i] = samples[left] + (samples[right] - samples[left]) * fraction;
      }
      return result;
    }

    static async availability(): Promise<RecognitionModelStatus> {
      if (!supported()) return "unavailable";
      if (installPromise) return "downloading";
      try {
        return (await hasAssets(await getCache())) ? "available" : "downloadable";
      } catch {
        return "unavailable";
      }
    }

    static install(
      onProgress: (progress: TinyAsrInstallProgress) => void = () => {},
    ): Promise<void> {
      if (installPromise) return installPromise;
      const current = (async () => {
        const cache = await getCache();
        for (const asset of ASSETS) {
          if (!(await cache.match(asset.url))) await downloadAsset(cache, asset, onProgress);
        }
      })().finally(() => {
        installPromise = null;
      });
      installPromise = current;
      return current;
    }

    async _openInputStream() {
      if (this.audioTrack) {
        if (!global.MediaStream)
          throw Object.assign(new Error("MediaStream is not available in this browser."), {
            code: "unsupported",
          });
        this._ownsStream = false;
        return new global.MediaStream([this.audioTrack]);
      }
      try {
        const stream = await global.navigator.mediaDevices.getUserMedia({
          audio: { channelCount: { ideal: 1 } },
        });
        this._ownsStream = true;
        return stream;
      } catch (error) {
        this._ownsStream = false;
        throw error;
      }
    }

    get running() {
      return this._wantRunning;
    }
    get listening() {
      return this._listening;
    }
    get supported() {
      return supported();
    }

    async start() {
      if (this._wantRunning) return;
      if (this._ending) await this._stopPromise;
      this._wantRunning = true;
      this._emitState();
      try {
        const cache = await getCache();
        const assets = await readAssets(cache);
        if (!assets)
          throw Object.assign(
            new Error("Download the TinyASR model before starting local Cantonese recognition."),
            { code: "model-not-installed" },
          );
        if (!this._wantRunning) return;

        this._worker = new Worker(new URL("./tinyasr_worker.ts", import.meta.url), {
          type: "module",
        });
        const ready = new Promise<void>((resolve, reject) => {
          this._readyResolve = () => resolve();
          this._readyReject = reject;
          this._readyTimer = global.setTimeout(
            () => reject(new Error("TinyASR worker startup timed out.")),
            60000,
          );
        });
        this._worker.onmessage = (event) => this._onWorkerMessage(event.data);
        this._worker.onerror = (event) => {
          event.preventDefault();
          const error = new Error(event.message || "TinyASR worker failed.");
          if (this._readyReject) this._readyReject(error);
          else this._fail("runtime-error", error.message);
        };
        this._worker.postMessage(
          {
            type: "init",
            wasm: assets[0],
            model: assets[1],
            vad: assets[2],
            lang: TinyAsrRecognizer.modelLanguage(this.lang),
          },
          assets,
        );
        await ready;
        global.clearTimeout(this._readyTimer);
        this._readyResolve = this._readyReject = null;
        if (!this._wantRunning) return;

        this._stream = await this._openInputStream();
        if (!this._wantRunning) {
          this._cleanup();
          return;
        }
        const AudioContext = global.AudioContext || global.webkitAudioContext;
        if (!AudioContext)
          throw Object.assign(new Error("Web Audio is not available in this browser."), {
            code: "unsupported",
          });
        this._context = new AudioContext({ sampleRate: 16000 });
        await this._context.resume();
        this._source = this._context.createMediaStreamSource(this._stream);
        this._processor = this._context.createScriptProcessor(4096, 1, 1);
        this._silence = this._context.createGain();
        this._silence.gain.value = 0;
        this._processor.onaudioprocess = (event) => {
          if (!this._wantRunning || !this._worker) return;
          const samples = event.inputBuffer.getChannelData(0);
          const pcm = TinyAsrRecognizer.toPcm16k(samples, this._context.sampleRate);
          this._worker.postMessage({ type: "audio", samples: pcm }, [pcm.buffer]);
        };
        this._source.connect(this._processor);
        this._processor.connect(this._silence);
        this._silence.connect(this._context.destination);
        this._listening = true;
        this._emitState();
      } catch (error) {
        if (this._wantRunning) {
          const code =
            error.code || (error.name === "NotAllowedError" ? "not-allowed" : "runtime-error");
          this._fail(code, error.message || String(error));
        }
      }
    }

    stop() {
      this._wantRunning = false;
      this._clearPauseTimer();
      if (this._worker && this._listening) {
        this._ending = true;
        this._cleanupAudio();
        this._listening = false;
        const deferred = Promise.withResolvers<void>();
        this._stopResolve = () => deferred.resolve();
        this._stopPromise = deferred.promise;
        this._stopTimer = global.setTimeout(() => this._cleanup(), 5000);
        try {
          this._worker.postMessage({ type: "stop" });
        } catch {
          this._cleanup();
        }
        this._emitState();
        return this._stopPromise;
      }
      this._cleanup();
      this._committedText = this._partialText = "";
      this._emitState();
      return Promise.resolve();
    }

    configure(opts: Partial<RecognizerOptions> = {}) {
      const restart = this._wantRunning;
      Object.assign(this, opts);
      if (restart) {
        void this.stop();
        void this.start();
      }
    }

    restart() {
      void this.stop();
      global.setTimeout(() => this.start(), 120);
    }

    _onWorkerMessage(message) {
      if (message.type === "ready") {
        if (this._readyResolve) this._readyResolve();
      } else if (message.type === "events") {
        this._handleEvents(message.events || []);
      } else if (message.type === "finished" && this._ending) {
        this._committedText = this._partialText = "";
        this._cleanup();
      } else if (message.type === "error") {
        if (this._readyReject)
          this._readyReject(new Error(message.text || "TinyASR failed to load."));
        else this._fail("runtime-error", message.text || "TinyASR failed.");
      }
    }

    _handleEvents(events) {
      for (const event of events) {
        const previousText = this._currentText();
        if (event.type === "commit") {
          const replay = this._consumeFinalReplay(
            wordsText(event.words, this._committedText),
            true,
          );
          if (!replay.replayed || replay.text) {
            this._committedText += replay.text;
            this._partialText = "";
          }
          this._committedText = this._emitPunctuatedFinals(this._committedText);
        } else if (event.type === "partial") {
          const replay = this._consumeFinalReplay(
            wordsText([...(event.open || []), ...(event.tail || [])], this._committedText),
          );
          this._partialText = replay.text;
        } else if (event.type === "replace") {
          this._committedText = wordsText(event.words);
          this._partialText = "";
          const text = this._currentText().trim();
          this._clearPauseTimer();
          if (text) this._emit("final", { text, replace: true });
          this._committedText = this._partialText = "";
          continue;
        } else if (event.type === "eou") {
          if (event.p > 0.5) {
            const text = this._currentText().trim();
            this._clearPauseTimer();
            if (text) {
              this._pendingFinalReplay = text;
              this._emitPunctuatedFinals(text, true, { reason: "eou" });
            }
            this._committedText = this._partialText = "";
          }
          continue;
        }
        const text = this._currentText();
        if (text.trim()) {
          this._emit("activity", { speaking: true });
          if (text !== previousText) {
            this._emit("interim", { text });
            this._schedulePause(text);
          }
        } else this._clearPauseTimer();
      }
    }

    _currentText() {
      return this._committedText + this._partialText;
    }

    _consumeFinalReplay(text, commit = false) {
      if (!this._pendingFinalReplay || !text) return { text, replayed: false };
      const expected = this._pendingFinalReplay.trim();
      const incoming = text.trim();
      const withoutSentenceEnd = (value) => value.replace(/[。！？]+$/u, "").trim();
      const expectedCore = withoutSentenceEnd(expected);
      const incomingCore = withoutSentenceEnd(incoming);
      if (incomingCore === expectedCore) {
        if (commit) this._pendingFinalReplay = "";
        return { text: "", replayed: true };
      }
      if (
        incoming.startsWith(expected) &&
        (/[。！？]$/u.test(expected) || /^[。！？\s]/u.test(incoming.slice(expected.length)))
      ) {
        if (commit) this._pendingFinalReplay = "";
        return {
          text: incoming
            .slice(expected.length)
            .replace(/^[。！？\s]+/u, "")
            .trimStart(),
          replayed: true,
        };
      }
      if (expectedCore.startsWith(incomingCore) && incomingCore) {
        if (commit) this._pendingFinalReplay = expected.slice(incoming.length).trimStart();
        return { text: "", replayed: true };
      }
      this._pendingFinalReplay = "";
      return { text, replayed: false };
    }

    _emitPunctuatedFinals(text, includeRemainder = false, detail = {}) {
      let remaining = text;
      let match = remaining.match(/[。！？]+/u);
      if (match) this._clearPauseTimer();
      while (match) {
        const boundary = match.index + match[0].length;
        const sentence = remaining.slice(0, boundary).trim();
        if (sentence) this._emit("final", { ...detail, text: sentence });
        remaining = remaining.slice(boundary).trimStart();
        match = remaining.match(/[。！？]+/u);
      }
      if (includeRemainder && remaining.trim())
        this._emit("final", { ...detail, text: remaining.trim() });
      return remaining;
    }

    _schedulePause(text) {
      this._clearPauseTimer();
      if (!(this.shortPause > 0) || !text.trim()) return;
      this._pauseTimer = global.setTimeout(() => {
        this._pauseTimer = null;
        const finalText = this._currentText().trim();
        if (!finalText) return;
        this._pendingFinalReplay = finalText;
        this._emitPunctuatedFinals(finalText, true, { soft: true, reason: "shortPause" });
        this._committedText = this._partialText = "";
      }, this.shortPause);
    }

    _clearPauseTimer() {
      global.clearTimeout(this._pauseTimer);
      this._pauseTimer = null;
    }

    _fail(error, message) {
      this._wantRunning = false;
      this._cleanup();
      this._emit("error", { error, fatal: true, message });
      this._emitState();
    }

    _cleanup() {
      this._clearPauseTimer();
      this._pendingFinalReplay = "";
      global.clearTimeout(this._readyTimer);
      global.clearTimeout(this._stopTimer);
      if (this._readyReject) this._readyReject(new Error("TinyASR startup cancelled."));
      this._readyResolve = this._readyReject = null;
      this._cleanupAudio();
      if (this._worker) this._worker.terminate();
      this._worker = null;
      this._listening = false;
      this._ending = false;
      const resolve = this._stopResolve;
      this._stopResolve = null;
      if (resolve) resolve();
    }

    _cleanupAudio() {
      if (this._processor) {
        this._processor.onaudioprocess = null;
        try {
          this._processor.disconnect();
        } catch {}
      }
      if (this._source) {
        try {
          this._source.disconnect();
        } catch {}
      }
      if (this._silence) {
        try {
          this._silence.disconnect();
        } catch {}
      }
      this._processor = this._source = this._silence = null;
      if (this._stream && this._ownsStream)
        this._stream.getTracks().forEach((track) => track.stop());
      this._stream = null;
      this._ownsStream = false;
      if (this._context) {
        try {
          void this._context.close();
        } catch {}
      }
      this._context = null;
    }

    _emit(type, detail) {
      this.dispatchEvent(new global.CustomEvent(type, { detail }));
    }
    _emitState() {
      this._emit("state", { running: this._wantRunning, listening: this._listening });
    }
  }

  global.TinyAsrRecognizer = TinyAsrRecognizer;
})(window);
