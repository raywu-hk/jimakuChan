declare global {
  interface CaptionLineSettings {
    font: string;
    size: number;
    weight: number;
    color: string;
    strokeColor: string;
    strokeWidth: number;
    nowrap?: boolean;
  }

  interface AppSettings {
    recog: string;
    recogModel: string;
    recogMode: string;
    shortPause: number;
    timer: number;
    bouyomi: boolean;
    autoStart: boolean;
    wordBoost: string;
    wordBoostStrength: number;
    trans: string[];
    translationMethod: string;
    gasKey: string;
    theme: string;
    anim: string;
    boxColor: string;
    boxRadius: number;
    strokeMode: string;
    lines: CaptionLineSettings[];
    bgcolor: string;
    bgTransparent: boolean;
    textAlign: string;
    vAlign: string;
    whiteSpace: string;
    lineSpacing: number[];
    loudReact: boolean;
    loudStrength: string;
    filterOn: boolean;
    extraBad: string;
    extraGood: string;
    wordReplace: string;
    obs: { url: string; password: string; auto: boolean; textSources: string[] };
    [key: string]: unknown;
  }

  interface PresetData {
    presets: Record<
      string,
      {
        name: string;
        settings: Partial<AppSettings>;
        builtin?: boolean;
        lastModified?: string | null;
        [key: string]: unknown;
      }
    >;
    current: string;
    defaultsRev?: number;
    [key: string]: unknown;
  }

  interface PresetStoreApi {
    data: PresetData;
    readonly currentId: string;
    load(): void;
    hasLegacy(): boolean;
    get(id: string): AppSettings;
    list(lang: string): { id: string; name: string; builtin: boolean }[];
    select(id: string): AppSettings;
    update(settings: AppSettings, id?: string): void;
    reset(id?: string): AppSettings;
    exportJSON(): string;
    importJSON(text: string): AppSettings;
  }

  interface UiState {
    lang?: string;
    micGain?: number;
    micGateOn?: boolean;
    micGateDb?: number;
    mic2Vol?: number;
    micDeviceId?: string;
    mic2DeviceId?: string;
    displayMode?: boolean;
    [key: string]: string | boolean | number | undefined;
  }

  interface ChromeDownloadStatus {
    status: string;
    sourceLang: string;
    targetLang: string;
    progress?: number;
    message?: string;
  }

  interface TranslationLanguagePair {
    sourceLanguage: string;
    targetLanguage: string;
    monitor?: (monitor: TranslationMonitor) => void;
  }

  interface TranslationMonitor extends EventTarget {
    addEventListener(
      type: "downloadprogress",
      callback: (event: Event & { loaded: number }) => void,
      options?: boolean | AddEventListenerOptions,
    ): void;
  }

  interface ChromeTranslationSession {
    translate(text: string): Promise<string>;
    destroy(): Promise<void>;
  }

  interface ChromeTranslatorApi {
    isAvailable: boolean;
    onDownloadStatusChange: ((status: ChromeDownloadStatus) => void) | null;
    normalizeLanguageCode(code: string): string;
    resolveChromeLanguagePair(source: string, target: string): Promise<TranslationLanguagePair>;
    translate(text: string, source: string, target: string): Promise<string>;
    preloadLanguagePack(source: string, target: string): Promise<boolean>;
    checkAvailability(): Promise<boolean>;
    cleanup(): Promise<void>;
    getModelSize(source: string, target: string): number;
  }

  interface TranslatorApi {
    method: string;
    gasKey: string;
    count: number;
    gasTotal: number | null;
    onStatus: (text: string, level: string) => void;
    _chrome: ChromeTranslatorApi | null;
    checkChrome(): Promise<boolean>;
    translateLive(text: string, source: string, targets: string[]): Promise<TranslationResult[]>;
    translateAll(text: string, source: string, targets: string[]): Promise<TranslationResult[]>;
    chromeModelStatus(source: string, target: string): Promise<string>;
    preloadChrome(source: string, target: string): Promise<boolean>;
  }

  interface TranslationResult {
    lang: string;
    text: string;
    ok: boolean;
    via: string;
    error?: string;
    slot?: number;
  }

  interface WordFilterApi {
    bad: string[];
    good: string[];
    readonly enabled: boolean;
    setWords(bad: string[], good: string[]): this;
    apply(text: string): string;
  }

  interface MicApi extends EventTarget {
    devices: { deviceId: string; label: string }[];
    stream: MediaStream | null;
    track: MediaStreamTrack | null;
    outTrack: MediaStreamTrack | null;
    rawFallback: MediaStreamTrack | null;
    supported: boolean;
    tabSupported: boolean;
    gateSupported: boolean;
    gateOn: boolean;
    gateReady: boolean;
    procBlocked: boolean;
    readonly needsProcessing: boolean;
    readonly ctxState: AudioContextState | "closed";
    configure(options: Partial<MicOptions>): void;
    refreshDevices(): Promise<{ deviceId: string; label: string }[]>;
    open(deviceId: string | null): Promise<unknown>;
    setSecond(deviceId: string): Promise<boolean>;
    whenReady(timeout?: number): Promise<void>;
    measure(): number;
    close(closeTab?: boolean): void;
  }

  interface MicEventDetail {
    db?: number;
    smooth?: number;
    peak?: number;
    tab?: boolean;
    open?: boolean;
    unsupported?: boolean;
    ok?: boolean;
    deviceId?: string;
    track?: MediaStreamTrack;
  }

  interface MicOptions {
    gainDb: number;
    gateOn: boolean;
    gateDb: number;
    mix2Vol: number;
    muted: boolean;
  }

  interface RecognitionEventDetail {
    running?: boolean;
    listening?: boolean;
    error?: string;
    fatal?: boolean;
    message?: string;
    reason?: string;
    count?: number;
    text?: string;
    replace?: boolean;
    speaking?: boolean;
    [key: string]: unknown;
  }

  interface RecognitionApi extends EventTarget {
    lang: string;
    processLocally: boolean;
    audioTrack: MediaStreamTrack | null;
    fallbackTrack?: MediaStreamTrack | null;
    supported: boolean;
    running: boolean;
    readonly listening: boolean;
    configure(options: Record<string, unknown>): void;
    start(): Promise<void> | void;
    stop(): void | Promise<void>;
    restart(): void;
  }

  interface RecognizerOptions {
    lang?: string;
    processLocally?: boolean;
    phrases?: SpeechRecognitionPhraseLike[];
    shortPause?: number;
    mode?: string;
    audioTrack?: MediaStreamTrack | null;
    fallbackTrack?: MediaStreamTrack | null;
    noStallFallback?: boolean;
  }

  interface TinyAsrApi extends RecognitionApi {
    listening: boolean;
  }

  interface ObsClientApi {
    connected: boolean;
    url: string;
    password: string;
    autoReconnect: boolean;
    obsVersion: string | null;
    onStatus: (status: string, detail?: string) => void;
    onEvent: (eventType: string, eventData: Record<string, unknown>) => void;
    connect(
      url?: string,
      password?: string,
      options?: { autoReconnect?: boolean },
    ): Promise<ObsClientApi>;
    disconnect(): void;
    request(
      requestType: string,
      requestData?: Record<string, unknown>,
    ): Promise<Record<string, unknown>>;
    emitBrowserEvent(eventName: string, eventData: Record<string, unknown>): Promise<boolean>;
    setText(name: string, text: string): Promise<Record<string, unknown>>;
    getCurrentScene(): Promise<string>;
    getVideoSettings(): Promise<Record<string, unknown>>;
    listInputs(kind?: string): Promise<ObsInput[]>;
    listSceneItems(sceneName: string): Promise<ObsSceneItem[]>;
    ensureOverlaySource(
      url: string,
      options?: { inputName?: string; width?: number; height?: number; localFile?: string | null },
    ): Promise<{ created: boolean; inputName: string; scene: string }>;
  }

  interface ObsInput {
    inputName: string;
    inputKind?: string;
  }

  interface ObsSceneItem {
    sourceName: string;
    sceneItemId?: number;
  }

  interface SpeechRecognitionPhraseLike {
    phrase: string;
    boost: number;
  }

  interface SpeechRecognitionLike extends EventTarget {
    lang: string;
    continuous: boolean;
    interimResults: boolean;
    processLocally?: boolean;
    phrases?: SpeechRecognitionPhraseLike[];
    onstart: ((event: Event) => void) | null;
    onend: ((event: Event) => void) | null;
    onerror: ((event: Event & { error?: string; message?: string }) => void) | null;
    onresult:
      | ((
          event: Event & {
            results: ArrayLike<
              ArrayLike<{ transcript: string; confidence?: number }> & { isFinal: boolean }
            >;
            resultIndex: number;
          },
        ) => void)
      | null;
    start(audioTrack?: MediaStreamTrack): void;
    stop(): void;
    abort(): void;
  }

  type RecognitionModelStatus =
    | "available"
    | "downloadable"
    | "downloading"
    | "unavailable"
    | "unknown";

  interface SpeechRecognitionConstructor {
    new (): SpeechRecognitionLike;
    available?(options: { langs: string[]; processLocally: true }): Promise<RecognitionModelStatus>;
    install?(options: { langs: string[]; processLocally: true }): Promise<boolean>;
  }

  interface TranslatorApiConstructor {
    availability(options: TranslationLanguagePair): Promise<RecognitionModelStatus>;
    create(options: TranslationLanguagePair): Promise<ChromeTranslationSession>;
  }

  interface LanguageDetectorSession {
    detect(text: string): Promise<{ detectedLanguage: string; confidence: number }[]>;
    destroy(): Promise<void>;
  }

  interface LanguageDetectorConstructor {
    create(): Promise<LanguageDetectorSession>;
  }

  interface OverlayConfig {
    bgcolor: string;
    bgTransparent: boolean;
    strokeMode: string;
    textAlign: string;
    vAlign: string;
    whiteSpace: string;
    theme: string;
    anim: string;
    boxColor: string;
    boxRadius: number;
    lines: CaptionLineSettings[];
    lineSpacing: number[];
    keepHeight: boolean;
    loudReact: boolean;
    loudStrength: string;
    ts?: number;
  }

  type OverlayMessage =
    | { type: "config"; config: Partial<OverlayConfig> }
    | { type: "interim"; slot: number; text: string }
    | {
        type: "text";
        slot: number;
        text?: string;
        previewText?: string;
        animate?: boolean;
        replace?: boolean;
      }
    | { type: "activity"; speaking: boolean }
    | { type: "clear"; slots?: number[]; slotList?: string; soft?: boolean }
    | { type: "level"; v: number }
    | { type: "previewMode"; mode?: string }
    | { type: "ping" }
    | { type: "pong"; inOBS?: boolean }
    | { type: "hello"; inOBS?: boolean; preview?: boolean };

  interface Window {
    i18n: {
      lang: string;
      setLanguage(lang: string): void;
      t(key: string, ...args: unknown[]): string;
    };
    JimakuPresets: {
      VERSION: string;
      DEFAULTS: AppSettings;
      BUILTIN: Record<string, { name: string; settings: Partial<AppSettings> }>;
      PresetStore: new () => PresetStoreApi;
      clone<T>(value: T): T;
      deepMerge(base: AppSettings, overlay: Partial<AppSettings>): AppSettings;
      fromLegacy(value: Record<string, unknown>): Partial<AppSettings>;
      ui: { load(): UiState; save(value: Partial<UiState>): void };
    };
    JimakuFilter: {
      readonly REPO_BASE: string;
      WordFilter: new (
        bad?: string[],
        good?: string[],
        options?: Partial<{ maskChar: string; keepLength: boolean }>,
      ) => WordFilterApi;
      createFilter(
        lang: string,
        extraBad?: string[],
        extraGood?: string[],
        options?: Partial<{ maskChar: string; keepLength: boolean }>,
      ): Promise<WordFilterApi>;
      loadLists(lang: string): Promise<{ bad: string[]; good: string[] }>;
      langToDir(lang: string): string | null;
    };
    JimakuMic: new () => MicApi;
    JimakuRecognizer: (new (options?: RecognizerOptions) => RecognitionApi) & {
      bindResultEvents(
        recognizer: RecognitionApi,
        handlers: {
          onInterim?: (detail: RecognitionEventDetail) => void;
          onFinal?: (detail: RecognitionEventDetail) => void;
        },
      ): void;
      localAvailability(lang: string): Promise<RecognitionModelStatus>;
      installLocal(lang: string, withEn?: boolean): Promise<boolean>;
    };
    TinyAsrRecognizer: (new (options?: RecognizerOptions) => TinyAsrApi) & {
      usesTinyAsr(options: { lang?: string; processLocally?: boolean }): boolean;
      supportsSessionMode(options: { lang?: string; processLocally?: boolean }): boolean;
      modelLanguage(lang: string): string;
      toPcm16k(samples: Float32Array, sampleRate: number): Float32Array;
      availability(): Promise<RecognitionModelStatus>;
      install(
        onProgress?: (progress: { asset: string; received: number; total: number }) => void,
      ): Promise<void>;
    };
    JimakuTranslator: new () => TranslatorApi;
    ObsClient: (new () => ObsClientApi) & { sha256b64(value: string): Promise<string> };
    BouyomiChanClient: new () => { talk(text: string): void };
    chromeTranslator: ChromeTranslatorApi;
    queryLocalFonts?: () => Promise<{ family: string }[]>;
    gc?: () => void;
    jimakuApp: unknown;
    jimakuOverlay: {
      handle(message: unknown): void;
      applyConfig(config: Partial<OverlayConfig> | null, options?: { persist?: boolean }): void;
      getConfig(): OverlayConfig;
    };
    obsstudio?: unknown;
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
    webkitAudioContext?: typeof AudioContext;
    Translator?: TranslatorApiConstructor;
    LanguageDetector?: LanguageDetectorConstructor;
  }

  interface MediaTrackConstraints {
    suppressLocalAudioPlayback?: boolean;
  }

  interface DisplayMediaStreamOptions {
    preferCurrentTab?: boolean;
    selfBrowserSurface?: "include" | "exclude";
    surfaceSwitching?: "include" | "exclude";
    systemAudio?: "include" | "exclude";
  }

  const Translator: TranslatorApiConstructor;
  const LanguageDetector: LanguageDetectorConstructor;
  const SpeechRecognitionPhrase: new (phrase: string, boost: number) => SpeechRecognitionPhraseLike;
}
export {};
