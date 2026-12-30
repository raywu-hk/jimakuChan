import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const source = await readFile(new URL('../../js/tinyasr.js', import.meta.url), 'utf8');
const recognizerSource = await readFile(new URL('../../js/recognizer.js', import.meta.url), 'utf8');
const presetsSource = await readFile(new URL('../../js/presets.js', import.meta.url), 'utf8');
const i18nSource = await readFile(new URL('../../js/i18n.js', import.meta.url), 'utf8');
const appSource = await readFile(new URL('../../js/app.js', import.meta.url), 'utf8');
const indexSource = await readFile(new URL('../../index.html', import.meta.url), 'utf8');
let clock = 0;
let nextTimerId = 0;
let getUserMediaCalls = 0;
const timers = new Map();
function setFakeTimeout(callback, delay) {
  const id = ++nextTimerId;
  timers.set(id, { callback, at: clock + Number(delay) });
  return id;
}
function clearFakeTimeout(id) { timers.delete(id); }
function advanceTime(ms) {
  clock += ms;
  for (;;) {
    const due = [...timers.entries()].filter(([, timer]) => timer.at <= clock).sort((a, b) => a[1].at - b[1].at)[0];
    if (!due) return;
    timers.delete(due[0]);
    due[1].callback();
  }
}
const context = {
  window: {
    location: { protocol: 'https:' },
    isSecureContext: true,
    navigator: { mediaDevices: { getUserMedia: async () => { getUserMediaCalls++; throw new Error('must not request microphone without a model'); } } },
    caches: { open: async () => ({ match: async () => null }) },
    Worker: class {},
    WebAssembly,
    DecompressionStream,
    CustomEvent,
    setTimeout: setFakeTimeout,
    clearTimeout: clearFakeTimeout,
  },
  Float32Array,
  EventTarget,
};
vm.runInNewContext(source, context);
vm.runInNewContext(recognizerSource, context);

const { TinyAsrRecognizer } = context.window;
class FakeMediaStream {
  constructor(tracks) { this.tracks = tracks; }
  getTracks() { return this.tracks; }
}
context.window.MediaStream = FakeMediaStream;
assert.ok(TinyAsrRecognizer, 'TinyASR recognizer should be exported');
assert.equal(TinyAsrRecognizer.usesTinyAsr({ lang: 'yue-Hant-HK', processLocally: true }), true);
assert.equal(TinyAsrRecognizer.usesTinyAsr({ lang: 'yue-Hant-HK', processLocally: false }), false);
assert.equal(TinyAsrRecognizer.usesTinyAsr({ lang: 'ja', processLocally: true }), false);
assert.equal(TinyAsrRecognizer.supportsSessionMode({ lang: 'yue-Hant-HK', processLocally: true }), false);
assert.equal(TinyAsrRecognizer.supportsSessionMode({ lang: 'yue-Hant-HK', processLocally: false }), true);
assert.equal(TinyAsrRecognizer.supportsSessionMode({ lang: 'ja', processLocally: true }), true);
const savedMode = { lang: 'yue-Hant-HK', processLocally: true, mode: 'restart' };
assert.equal(TinyAsrRecognizer.supportsSessionMode(savedMode), false);
assert.equal(savedMode.mode, 'restart', 'checking TinyASR mode support should not change the saved setting');
assert.equal(TinyAsrRecognizer.modelLanguage('yue-Hant-HK'), 'yue');

function makePresetStore(values = {}) {
  const entries = new Map(Object.entries(values));
  const localStorage = {
    getItem: key => entries.get(key) ?? null,
    setItem: (key, value) => entries.set(key, String(value)),
    removeItem: key => entries.delete(key),
  };
  const presetWindow = {};
  vm.runInNewContext(presetsSource, { window: presetWindow, localStorage, structuredClone });
  return { store: new presetWindow.JimakuPresets.PresetStore(), localStorage };
}

const freshPresets = makePresetStore();
const freshSettings = freshPresets.store.get(freshPresets.store.currentId);
assert.equal(freshPresets.store.currentId, 'twitch_stream', 'fresh profiles should select the Twitch Stream preset');
assert.deepEqual([freshSettings.recog, freshSettings.recogModel, freshSettings.autoStart], ['yue-Hant-HK', 'local', false], 'fresh profiles should default to local Cantonese without auto-start');
assert.deepEqual([freshSettings.shortPause, freshSettings.timer], [1000, 5000], 'Twitch Stream should use the approved pause fallback and caption timer');
assert.deepEqual([freshSettings.theme, freshSettings.anim, freshSettings.textAlign, freshSettings.vAlign], ['box', 'fade', 'center', 'bottom'], 'Twitch Stream should use a centered lower-third layout');
assert.match(freshSettings.boxColor, /rgba\(\d+,\s*\d+,\s*\d+,\s*0\.88\)/, 'Twitch Stream should use a translucent dark panel');
assert.equal(freshSettings.lines[0].font, 'Noto Sans HK', 'fresh profiles should default the recognition line to Noto Sans HK');
assert.deepEqual(freshSettings.lines.slice(1).map(line => line.font), ['M PLUS Rounded 1c', 'M PLUS Rounded 1c', 'M PLUS Rounded 1c'], 'fresh profiles should keep translation line fonts unchanged');
assert.equal(freshPresets.store.get('gaming').lines[0].font, 'M PLUS Rounded 1c', 'built-in preset fonts should stay unchanged');
assert.deepEqual([freshPresets.store.get('gaming').theme, freshPresets.store.get('gaming').anim, freshPresets.store.get('gaming').timer, freshPresets.store.get('gaming').shortPause], ['outline', 'pop', 5000, 1000], 'the Gaming preset should stay unchanged');
assert.equal(freshPresets.store.get('meeting').lines[0].font, 'Noto Sans JP', 'preset-specific recognition fonts should stay unchanged');
assert.equal(freshPresets.store.list('en').find(preset => preset.id === 'twitch_stream').name, '🎥 Twitch stream', 'the preset should have an English name');
assert.equal(freshPresets.store.list('ja').find(preset => preset.id === 'twitch_stream').name, '🎥 Twitch配信用', 'the preset should have a Japanese name');
assert.equal(TinyAsrRecognizer.usesTinyAsr({ lang: freshSettings.recog, processLocally: freshSettings.recogModel === 'local' }), true, 'fresh default settings should select TinyASR');
freshPresets.store.update({ recog: 'en-US', recogModel: 'cloud', autoStart: true });
const resetSettings = freshPresets.store.reset();
assert.equal(freshPresets.store.currentId, 'twitch_stream', 'reset should keep the selected Twitch Stream preset');
assert.deepEqual([resetSettings.recog, resetSettings.recogModel, resetSettings.autoStart], ['yue-Hant-HK', 'local', false], 'reset profiles should use the TinyASR default');
assert.equal(resetSettings.lines[0].font, 'Noto Sans HK', 'reset profiles should restore the recognition font default');

const savedTwitchPredecessor = {
  presets: {
    gaming: { name: 'Gaming', settings: { shortPause: 875, timer: 4321, transLiveInterval: 2000, interimLeft: ' << ', marker: 'keep' }, builtin: true, lastModified: null },
    custom1: { name: 'Saved profile', settings: { shortPause: 625, timer: 8765, transLive: false }, builtin: false, lastModified: null },
  },
  current: 'gaming',
  defaultsRev: 5,
};
const savedV2 = makePresetStore({ jimakuChan_v2_presets: JSON.stringify(savedTwitchPredecessor) });
assert.equal(savedV2.store.currentId, 'gaming', 'existing v2 profiles should keep the selected preset');
assert.deepEqual(JSON.parse(JSON.stringify(savedV2.store.data.presets.gaming.settings)), { shortPause: 875, timer: 4321, marker: 'keep' }, 'migration should preserve Gaming choices and remove obsolete caption settings');
assert.deepEqual(JSON.parse(JSON.stringify(savedV2.store.data.presets.custom1.settings)), { shortPause: 625, timer: 8765 }, 'migration should preserve custom choices and remove obsolete caption settings');
assert.ok(savedV2.store.data.presets.twitch_stream, 'existing stores should receive the new built-in preset');
const savedV2Reloaded = makePresetStore({ jimakuChan_v2_presets: savedV2.localStorage.getItem('jimakuChan_v2_presets') });
assert.equal(savedV2Reloaded.store.currentId, 'gaming', 'reloading existing v2 data should not change the selected preset');
assert.deepEqual(JSON.parse(JSON.stringify(savedV2Reloaded.store.data.presets.gaming.settings)), { shortPause: 875, timer: 4321, marker: 'keep' }, 'reloading should preserve migrated Gaming settings');
const resetGaming = savedV2Reloaded.store.reset();
assert.equal(savedV2Reloaded.store.currentId, 'gaming', 'reset should keep an existing Gaming selection');
assert.deepEqual([resetGaming.theme, resetGaming.anim, resetGaming.shortPause, resetGaming.timer], ['outline', 'pop', 1000, 5000], 'reset should restore the selected Gaming preset without selecting Twitch Stream');
const v1Store = makePresetStore({
  jimakuChan_presets: JSON.stringify({ custom1: { name: 'Legacy stream', settings: { recog: 'en-US', short_pause: '625', timer: '4321' } } }),
  selectedPreset: 'custom1',
});
assert.equal(v1Store.store.currentId, 'custom1', 'v1 migration should preserve its selected preset');
assert.deepEqual([v1Store.store.get('custom1').shortPause, v1Store.store.get('custom1').timer], [625, 4321], 'v1 migration should preserve its explicit timing values');

const oldPresetData = {
  presets: {
    default: { name: 'Standard', settings: {} },
    custom1: { name: 'Saved choices', settings: { recog: 'en-US', recogModel: 'local', autoStart: false, lines: [{ font: 'Noto Sans JP' }] } },
    custom2: { name: 'Implicit old defaults' },
  },
  current: 'default',
  defaultsRev: 3,
};
const upgradedPresets = makePresetStore({ jimakuChan_v2_presets: JSON.stringify(oldPresetData) });
const upgradedDefault = upgradedPresets.store.get('default');
assert.deepEqual([upgradedDefault.recog, upgradedDefault.recogModel, upgradedDefault.autoStart], ['ja', 'cloud', true], 'existing profiles should retain old effective defaults');
assert.equal(upgradedDefault.lines[0].font, 'M PLUS Rounded 1c', 'existing profiles should retain the old implicit recognition font');
const upgradedCustom = upgradedPresets.store.get('custom1');
assert.deepEqual([upgradedCustom.recog, upgradedCustom.recogModel, upgradedCustom.autoStart], ['en-US', 'local', false], 'existing explicit recognition settings should stay unchanged');
assert.equal(upgradedCustom.lines[0].font, 'Noto Sans JP', 'existing explicit recognition fonts should stay unchanged');
const upgradedImplicit = upgradedPresets.store.get('custom2');
assert.deepEqual([upgradedImplicit.recog, upgradedImplicit.recogModel, upgradedImplicit.autoStart], ['ja', 'cloud', true], 'profiles without a settings object should retain old effective defaults');
assert.equal(upgradedImplicit.lines[0].font, 'M PLUS Rounded 1c', 'profiles without a saved recognition font should retain the old implicit font');
const migratedSnapshot = upgradedPresets.localStorage.getItem('jimakuChan_v2_presets');
assert.equal(JSON.parse(migratedSnapshot).defaultsRev, 6, 'caption migration should advance the defaults revision');
const reloadedPresets = makePresetStore({ jimakuChan_v2_presets: migratedSnapshot });
assert.deepEqual(
  [reloadedPresets.store.get('default').recog, reloadedPresets.store.get('default').recogModel, reloadedPresets.store.get('default').autoStart],
  ['ja', 'cloud', true],
  'recognition default migration should be idempotent',
);
assert.equal(reloadedPresets.store.get('default').lines[0].font, 'M PLUS Rounded 1c', 'font migration should remain stable after reload');
reloadedPresets.store.update({ lines: [{ font: 'Noto Sans HK' }] }, 'default');
const afterFontChoice = makePresetStore({ jimakuChan_v2_presets: reloadedPresets.localStorage.getItem('jimakuChan_v2_presets') });
assert.equal(afterFontChoice.store.get('default').lines[0].font, 'Noto Sans HK', 'the migration should not overwrite a later user font choice');
const importedPresets = makePresetStore();
importedPresets.store.importJSON(JSON.stringify({ app: 'jimakuChan', version: 'old', data: oldPresetData }));
const importedSettings = importedPresets.store.get('default');
assert.deepEqual([importedSettings.recog, importedSettings.recogModel, importedSettings.autoStart], ['ja', 'cloud', true], 'imported old profiles should retain old effective defaults');
assert.equal(importedSettings.lines[0].font, 'M PLUS Rounded 1c', 'imported old profiles should retain the old implicit recognition font');
const legacyPresets = makePresetStore({
  jimakuChan_presets: JSON.stringify({ default: { name: 'Legacy', settings: {} } }),
  selectedPreset: 'default',
});
const legacySettings = legacyPresets.store.get('default');
assert.deepEqual([legacySettings.recog, legacySettings.recogModel, legacySettings.autoStart], ['ja', 'cloud', true], 'v1 migration should retain old effective defaults');
const legacySingleConfig = makePresetStore();
legacySingleConfig.store.importJSON(JSON.stringify({ recog: 'ja', size1: 25 }));
const legacySingleSettings = legacySingleConfig.store.get('default');
assert.deepEqual([legacySingleSettings.recog, legacySingleSettings.recogModel, legacySingleSettings.autoStart], ['ja', 'cloud', true], 'single v1 config imports should retain old effective defaults');

let externalTrackStops = 0;
const externalTrack = { stop() { externalTrackStops++; } };
const sharedInput = new TinyAsrRecognizer({ audioTrack: externalTrack });
sharedInput._stream = await sharedInput._openInputStream();
assert.equal(sharedInput._stream.getTracks()[0], externalTrack, 'TinyASR should consume the mic controller track');
assert.equal(getUserMediaCalls, 0, 'TinyASR should not open a second microphone when a shared track is provided');
sharedInput._cleanupAudio();
assert.equal(externalTrackStops, 0, 'TinyASR cleanup should not stop the mic controller track');
let ownedTrackStops = 0;
context.window.navigator.mediaDevices.getUserMedia = async () => {
  getUserMediaCalls++;
  return new FakeMediaStream([{ stop() { ownedTrackStops++; } }]);
};
const directInput = new TinyAsrRecognizer();
directInput._stream = await directInput._openInputStream();
assert.equal(getUserMediaCalls, 1, 'TinyASR should still open its own microphone when no shared track is provided');
directInput._cleanupAudio();
assert.equal(ownedTrackStops, 1, 'TinyASR cleanup should stop a stream it opened itself');
for (const script of ['i18n', 'recognizer', 'app']) {
  assert.ok(indexSource.includes(`<script src="./js/${script}.js"></script>`), `${script}.js should use its unversioned local asset URL`);
}

const sessionButtons = ['restart', 'continuous'].map(value => {
  const button = {
    dataset: { val: value, i18n: value === 'restart' ? 'modeRestart' : 'modeCont' },
    textContent: '', disabled: false, on: false,
  };
  button.classList = { toggle: (name, enabled) => { if (name === 'on') button.on = enabled; } };
  return button;
});
const uiLabelDocument = {
  documentElement: {},
  querySelectorAll: selector => selector === '[data-i18n]' ? sessionButtons : [],
  dispatchEvent() {},
};
const i18nContext = { window: {}, document: uiLabelDocument, CustomEvent: class {} };
vm.runInNewContext(i18nSource, i18nContext);
const languageButtons = { ja: {}, en: {} };
for (const button of Object.values(languageButtons)) {
  button.classList = { toggle() {} };
  button.addEventListener = (_, handler) => { button.activate = handler; };
}
const sessionSegment = { querySelectorAll: () => sessionButtons, removeAttribute() {} };
const appContext = {
  window: {
    i18n: i18nContext.window.i18n,
    TinyAsrRecognizer: { usesTinyAsr: options => options.lang === 'yue-Hant-HK' && options.processLocally },
  },
  document: uiLabelDocument,
  S: { recog: 'yue-Hant-HK', recogModel: 'local', recogMode: 'restart' },
  uiState: { lang: 'ja' },
  ui: { save() {} },
  engine: { running: false, recognizer: null, obs: { connected: false } },
  $: selector => ({
    '[data-seg="recogMode"]': sessionSegment,
    '#recogModeStatus': { hidden: true },
    '#tinyAsrPauseStatus': { hidden: true },
    '#langJa': languageButtons.ja,
    '#langEn': languageButtons.en,
  })[selector],
  $$: () => [],
  t: (...args) => i18nContext.window.i18n.t(...args),
  fillTransSelects() {}, renderStyleRows() {}, renderPresetSelect() {}, renderMicSelect() {}, updateMuteUI() {}, updateMicProcUI() {}, setMicPill() {},
  setObsUI() {}, refreshTranslatorUI() {}, refreshLocalModelUI() {}, rebuildFilters() {},
};
const refreshRecogMode = appSource.match(/function refreshRecogModeUI\(\) \{[\s\S]*?\n  \}/);
const initLang = appSource.match(/function initLang\(\) \{[\s\S]*?\n  \}/);
assert.ok(refreshRecogMode, 'Session UI refresh should exist');
assert.ok(initLang, 'language UI initialization should exist');
vm.runInNewContext(`${refreshRecogMode[0]}\n${initLang[0]}`, appContext);
appContext.initLang();
assert.deepEqual(sessionButtons.map(button => button.textContent), ['文ごとに再起動', '連続']);
assert.deepEqual(sessionButtons.map(button => button.disabled), [true, false]);
assert.deepEqual(sessionButtons.map(button => button.on), [false, true]);
assert.equal(appContext.S.recogMode, 'restart', 'TinyASR UI should preserve the saved session mode');
languageButtons.en.activate();
assert.deepEqual(sessionButtons.map(button => button.textContent), ['Restart per sentence', 'Continuous']);
appContext.S.recogModel = 'cloud';
appContext.refreshRecogModeUI();
assert.deepEqual(sessionButtons.map(button => button.textContent), [
  'Restart per sentence (fast, classic)', 'Continuous (no clipped starts, slower finalize)',
]);
assert.deepEqual(sessionButtons.map(button => button.disabled), [false, false]);
assert.deepEqual(sessionButtons.map(button => button.on), [true, false]);

const interimHandler = appSource.match(/function onInterim\(text(?:, tinyAsr = false)?\) \{[\s\S]*?\n  \}/);
const finalHandler = appSource.match(/async function onFinal\(text, detail = \{\}(?:, tinyAsr = false)?\) \{[\s\S]*?\n  \}/);
const tidyFunction = appSource.match(/const CJK = .*;\n  const RE_CJK_SPACE = .*;\n  const RE_CJK_SPACE_EDGE = .*;\n  function tidy\(text\) \{[\s\S]*?\n  \}/);
assert.ok(interimHandler, 'subtitle interim handler should exist');
assert.ok(finalHandler, 'subtitle final handler should exist');
assert.ok(tidyFunction, 'recognition text cleanup should exist');
assert.match(appSource, /if \(tinyAsr && engine\.mic && engine\.mic\.track\) opts\.audioTrack = engine\.mic\.outTrack \|\| engine\.mic\.track;/, 'TinyASR should receive the selected and processed mic track');
const subtitleCalls = [];
const translationInputs = [];
const subtitleContext = {
  S: { recog: 'yue-Hant-HK', trans: ['en'], bouyomi: false },
  engine: {
    filterRecog: null, filterTrans: [], speechTimer: null,
    shown: [{ text: '' }, { text: '' }, { text: '' }, { text: '' }], muted: false,
    translator: {
      translateAll: async text => {
        translationInputs.push(text);
        return [{ ok: true, slot: 0, text: '译文', via: 'gas' }];
      },
    },
  },
  tidy: text => String(text || '').trim(), applyReplace: text => text,
  filt: (_filter, text) => text,
  t: key => key,
  setSpeechActive: speaking => { subtitleContext.engine.speaking = speaking; },
  endWelcome() {}, showLine: (...args) => {
    subtitleCalls.push(args);
    subtitleContext.engine.shown[args[0]] = { text: args[1] };
  },
  startSpeechTimer() {}, setPill() {}, startTransTimer() {}, updateTransCount() {},
};
vm.runInNewContext(`let utteranceSeq = 0;\n${tidyFunction[0]}\n${interimHandler[0]}\n${finalHandler[0]}`, subtitleContext);
subtitleContext.onInterim('途中結果.');
assert.equal(subtitleCalls.length, 0, 'recognition interim text should not be sent to a subtitle row');
assert.equal(subtitleContext.engine.speaking, true, 'interim recognition should still signal speech activity');
await subtitleContext.onFinal('確定結果.', {}, true);
assert.deepEqual(subtitleCalls.filter(call => call[0] === 0).at(-1).slice(0, 2), [0, '確定結果'], 'TinyASR final subtitles should hide a trailing period');
assert.equal(subtitleCalls.filter(call => call[0] === 0).at(-1)[2], true, 'TinyASR final text should enter on the empty confirmed-only row');
assert.equal(translationInputs.at(-1), '確定結果', 'TinyASR translation input should hide a trailing period');
assert.equal(subtitleContext.engine.speaking, false, 'final recognition should clear speech activity');
subtitleContext.onInterim('Speech titel');
assert.deepEqual(subtitleCalls.filter(call => call[0] === 0).at(-1).slice(0, 2), [0, '確定結果'], 'interim corrections should keep the prior confirmed caption visible');
await subtitleContext.onFinal('Speech title', {}, true);
assert.deepEqual(subtitleCalls.filter(call => call[0] === 0).at(-1).slice(0, 2), [0, 'Speech title'], 'TinyASR EOU should replace the prior confirmed caption with corrected final text');
assert.equal(subtitleCalls.filter(call => call[0] === 0).at(-1)[2], true, 'TinyASR EOU should animate its confirmed correction');
assert.equal(translationInputs.at(-1), 'Speech title', 'TinyASR EOU should still send the corrected text to translation');
await subtitleContext.onFinal('Web Speech.', {}, false);
assert.deepEqual(subtitleCalls.filter(call => call[0] === 0).at(-1).slice(0, 2), [0, 'Web Speech.'], 'other recognizers should keep trailing punctuation');
assert.equal(subtitleCalls.filter(call => call[0] === 0).at(-1)[2], true, 'other recognizers should keep their existing final entrance animation');
assert.equal(translationInputs.at(-1), 'Web Speech.', 'other recognizer translation input should stay unchanged');
await subtitleContext.onFinal('New TinyASR line', {}, true);
assert.equal(subtitleCalls.filter(call => call[0] === 0).at(-1)[2], true, 'TinyASR should animate confirmed text when it arrives');
await subtitleContext.onFinal('Corrected TinyASR line', { replace: true }, true);
assert.equal(subtitleCalls.filter(call => call[0] === 0).at(-1)[2], false, 'TinyASR corrections should replace the confirmed line without replaying its entrance animation');
assert.equal(subtitleCalls.filter(call => call[0] === 1).at(-1)[2], false, 'TinyASR correction translations should replace their confirmed line without replaying its entrance animation');

const pcm = TinyAsrRecognizer.toPcm16k(new Float32Array([0, 1, 2, 3, 4, 5]), 48000);
assert.deepEqual(Array.from(pcm), [0, 3], '48 kHz mono samples should be resampled to 16 kHz');
assert.throws(() => TinyAsrRecognizer.toPcm16k(new Float32Array([1]), 0), /sample rate is invalid/);

const recognizer = new TinyAsrRecognizer();
const interim = [];
const finals = [];
recognizer.addEventListener('interim', event => interim.push(event.detail.text));
recognizer.addEventListener('final', event => finals.push(event.detail.text));
recognizer._handleEvents([
  { type: 'partial', open: [{ text: '廣東', join: true }], tail: [{ text: '話', join: true }] },
  { type: 'commit', words: [{ text: '你好' }] },
  { type: 'eou', p: 0.9 },
]);
assert.deepEqual(interim, ['廣東話', '你好']);
assert.deepEqual(finals, ['你好'], 'end-of-turn events should produce final text');

const spacedRecognizer = new TinyAsrRecognizer({ shortPause: 0 });
const spacingFinals = [];
context.window.JimakuRecognizer.bindResultEvents(spacedRecognizer, {
  onInterim: detail => subtitleContext.onInterim(detail.text),
  onFinal: detail => spacingFinals.push(subtitleContext.onFinal(detail.text, detail, true)),
});
spacedRecognizer._handleEvents([
  { type: 'commit', words: [{ text: 'Speech', join: false }] },
  { type: 'partial', open: [{ text: 'title', join: false }, { text: 'needs', join: false }], tail: [{ text: 'spaces', join: false }] },
]);
const subtitleCountBeforeSpacingFinal = subtitleCalls.length;
spacedRecognizer._handleEvents([{ type: 'eou', p: 0.9 }]);
await Promise.all(spacingFinals);
assert.deepEqual(subtitleCalls.filter(call => call[0] === 0).at(-1).slice(0, 2), [0, 'Speech title needs spaces']);
assert.ok(subtitleCalls.length > subtitleCountBeforeSpacingFinal, 'TinyASR should display its spaced text only after EOU confirms it');
assert.equal(translationInputs.at(-1), 'Speech title needs spaces', 'TinyASR translation input should keep English word spaces');

const joinedRecognizer = new TinyAsrRecognizer({ shortPause: 0 });
const joinedWords = [];
joinedRecognizer.addEventListener('interim', event => joinedWords.push(event.detail.text));
joinedRecognizer._handleEvents([{ type: 'partial', open: [
  { text: 'Hello', join: false }, { text: ',', join: true }, { text: 'world', join: false },
], tail: [] }]);
joinedRecognizer._handleEvents([{ type: 'partial', open: [{ text: '廣', join: true }, { text: '東', join: true }], tail: [] }]);
assert.deepEqual(joinedWords, ['Hello, world', '廣東'], 'TinyASR join=true should suppress only the space before that word');

spacedRecognizer._handleEvents([{ type: 'replace', words: [
  { text: 'Speech', join: false }, { text: 'title', join: false }, { text: 'needs', join: false }, { text: 'spacing', join: false },
] }]);
await Promise.all(spacingFinals);
assert.deepEqual(subtitleCalls.filter(call => call[0] === 0).at(-1).slice(0, 2), [0, 'Speech title needs spacing'], 'TinyASR replacement subtitles should keep word spaces');
assert.equal(translationInputs.at(-1), 'Speech title needs spacing', 'TinyASR replacement text sent to translation should keep word spaces');

const eouBoundaries = new TinyAsrRecognizer({ shortPause: 0 });
const boundaryEvents = [];
eouBoundaries.addEventListener('interim', event => boundaryEvents.push(['interim', event.detail.text]));
eouBoundaries.addEventListener('final', event => boundaryEvents.push(['final', event.detail.text]));
eouBoundaries._handleEvents([{ type: 'partial', open: [{ text: '第一句' }], tail: [] }]);
eouBoundaries._handleEvents([{ type: 'eou', p: 0.9 }]);
eouBoundaries._handleEvents([{ type: 'partial', open: [{ text: '第二句' }], tail: [] }]);
eouBoundaries._handleEvents([{ type: 'eou', p: 0.9 }]);
assert.deepEqual(boundaryEvents, [
  ['interim', '第一句'], ['final', '第一句'],
  ['interim', '第二句'], ['final', '第二句'],
], 'each EOU should finalize one subtitle, and the next speech should start independently');

const sentenceRecognizer = new TinyAsrRecognizer({ shortPause: 0 });
const sentenceFlow = [];
const sentencePromises = [];
const sentenceTranslationStart = translationInputs.length;
context.window.JimakuRecognizer.bindResultEvents(sentenceRecognizer, {
  onInterim: detail => { sentenceFlow.push(['interim', detail.text]); subtitleContext.onInterim(detail.text, true); },
  onFinal: detail => {
    sentenceFlow.push(['final', detail.text]);
    sentencePromises.push(subtitleContext.onFinal(detail.text, detail, true));
  },
});
sentenceRecognizer._handleEvents([
  { type: 'commit', words: [{ text: '第一句。' }] },
  { type: 'partial', open: [{ text: '第二句' }], tail: [] },
]);
sentenceRecognizer._handleEvents([{ type: 'eou', p: 0.9 }]);
await Promise.all(sentencePromises);
assert.deepEqual(sentenceFlow.filter(([type]) => type === 'final'), [
  ['final', '第一句。'], ['final', '第二句'],
], 'committed Japanese full stops should finalize separate subtitles');
assert.deepEqual(translationInputs.slice(sentenceTranslationStart), ['第一句。', '第二句'], 'each sentence should reach translation separately');

const replayRecognizer = new TinyAsrRecognizer({ shortPause: 0 });
const replayEvents = [];
replayRecognizer.addEventListener('interim', event => replayEvents.push(['interim', event.detail.text]));
replayRecognizer.addEventListener('final', event => replayEvents.push(['final', event.detail.text]));
replayRecognizer._handleEvents([{ type: 'partial', open: [{ text: '第一句' }], tail: [] }]);
replayRecognizer._handleEvents([{ type: 'eou', p: 0.9 }]);
replayRecognizer._handleEvents([{ type: 'partial', open: [{ text: '第一句！' }], tail: [] }]);
replayRecognizer._handleEvents([
  { type: 'commit', words: [{ text: '第一句！' }] },
  { type: 'partial', open: [{ text: '第二句' }], tail: [] },
]);
replayRecognizer._handleEvents([{ type: 'eou', p: 0.9 }]);
replayRecognizer._handleEvents([{ type: 'commit', words: [{ text: '第二句。' }] }]);
assert.deepEqual(replayEvents.filter(([type]) => type === 'final'), [
  ['final', '第一句'], ['final', '第二句'],
], 'post-EOU partial and commit replays must not merge a prior sentence into the next final');
assert.deepEqual(replayEvents.filter(([type]) => type === 'interim'), [
  ['interim', '第一句'], ['interim', '第二句'],
], 'post-EOU replay must not reopen an already finalized sentence');

const replayWithNextRecognizer = new TinyAsrRecognizer({ shortPause: 0 });
const replayWithNextEvents = [];
replayWithNextRecognizer.addEventListener('interim', event => replayWithNextEvents.push(['interim', event.detail.text]));
replayWithNextRecognizer.addEventListener('final', event => replayWithNextEvents.push(['final', event.detail.text]));
replayWithNextRecognizer._handleEvents([{ type: 'partial', open: [{ text: '第一句。' }], tail: [] }]);
replayWithNextRecognizer._handleEvents([{ type: 'eou', p: 0.9 }]);
replayWithNextRecognizer._handleEvents([{ type: 'commit', words: [{ text: '第一句。第二句' }] }]);
replayWithNextRecognizer._handleEvents([{ type: 'eou', p: 0.9 }]);
assert.deepEqual(replayWithNextEvents.filter(([type]) => type === 'final'), [
  ['final', '第一句。'], ['final', '第二句'],
], 'a commit containing an EOU-finalized sentence and its continuation should retain only the continuation');

const punctuationRecognizer = new TinyAsrRecognizer({ shortPause: 0 });
const punctuationEvents = [];
punctuationRecognizer.addEventListener('interim', event => punctuationEvents.push(['interim', event.detail.text]));
punctuationRecognizer.addEventListener('final', event => punctuationEvents.push(['final', event.detail.text]));
punctuationRecognizer._handleEvents([{ type: 'commit', words: [{ text: '第一句？！第二句。第三句、第四句' }] }]);
assert.deepEqual(punctuationEvents, [
  ['final', '第一句？！'], ['final', '第二句。'], ['interim', '第三句、第四句'],
], 'full-width sentence endings should split, repeated endings should stay together, and 、 should not split');

const incrementalRecognizer = new TinyAsrRecognizer({ shortPause: 0 });
const incrementalEvents = [];
incrementalRecognizer.addEventListener('interim', event => incrementalEvents.push(['interim', event.detail.text]));
incrementalRecognizer.addEventListener('final', event => incrementalEvents.push(['final', event.detail.text]));
incrementalRecognizer._handleEvents([{ type: 'commit', words: [{ text: '第一' }] }]);
incrementalRecognizer._handleEvents([{ type: 'commit', words: [{ text: '句。', join: true }] }]);
incrementalRecognizer._handleEvents([{ type: 'partial', open: [{ text: '第二句' }], tail: [] }]);
assert.deepEqual(incrementalEvents, [
  ['interim', '第一'], ['final', '第一句。'], ['interim', '第二句'],
], 'punctuation should split accumulated incremental commits without dropping earlier words');

const fallbackRecognizer = new TinyAsrRecognizer({ shortPause: freshSettings.shortPause });
const fallbackFinals = [];
fallbackRecognizer.addEventListener('final', event => fallbackFinals.push({ ...event.detail }));
fallbackRecognizer._handleEvents([{ type: 'partial', open: [{ text: '第一' }], tail: [] }]);
advanceTime(60);
fallbackRecognizer._handleEvents([{ type: 'partial', open: [{ text: '第二' }], tail: [] }]);
advanceTime(999);
assert.equal(fallbackFinals.length, 0, 'a changed transcript should restart the fallback pause timer');
advanceTime(1);
assert.deepEqual(fallbackFinals, [{ text: '第二', soft: true, reason: 'shortPause' }], 'a positive shortPause should finalize when EOU is absent');

const immediateEou = new TinyAsrRecognizer({ shortPause: freshSettings.shortPause });
const immediateFinals = [];
immediateEou.addEventListener('final', event => immediateFinals.push({ ...event.detail }));
immediateEou._handleEvents([{ type: 'partial', open: [{ text: '確認' }], tail: [] }]);
advanceTime(50);
immediateEou._handleEvents([{ type: 'eou', p: 0.51 }]);
advanceTime(freshSettings.shortPause);
assert.deepEqual(immediateFinals, [{ text: '確認' }], 'high-confidence EOU should finalize immediately and cancel the fallback');

const zeroPause = new TinyAsrRecognizer({ shortPause: 0 });
const zeroPauseFinals = [];
zeroPause.addEventListener('final', event => zeroPauseFinals.push({ ...event.detail }));
zeroPause._handleEvents([{ type: 'partial', open: [{ text: '待機' }], tail: [] }, { type: 'eou', p: 0.5 }]);
advanceTime(1000);
assert.deepEqual(zeroPauseFinals, [], 'shortPause zero should disable fallback and reject EOU at the threshold');

const stoppedPause = new TinyAsrRecognizer({ shortPause: 100 });
const stoppedPauseFinals = [];
stoppedPause.addEventListener('final', event => stoppedPauseFinals.push(event.detail.text));
stoppedPause._handleEvents([{ type: 'partial', open: [{ text: '停止' }], tail: [] }]);
stoppedPause.stop();
advanceTime(100);
assert.deepEqual(stoppedPauseFinals, [], 'stopping should cancel a pending pause fallback');

const correctionRecognizer = new TinyAsrRecognizer({ shortPause: 0 });
const resultFlow = [];
context.window.JimakuRecognizer.bindResultEvents(correctionRecognizer, {
  onInterim: detail => resultFlow.push(['subtitle-interim', detail.text]),
  onFinal: detail => {
    resultFlow.push(['subtitle-final', detail.text, !!detail.replace]);
    resultFlow.push(['translation', detail.text]);
  },
});
correctionRecognizer._handleEvents([{ type: 'partial', open: [{ text: '訂正前' }], tail: [] }]);
correctionRecognizer._handleEvents([{ type: 'replace', words: [{ text: '訂正後' }] }]);
assert.deepEqual(resultFlow, [
  ['subtitle-interim', '訂正前'],
  ['subtitle-final', '訂正後', true],
  ['translation', '訂正後'],
], 'interim and corrected final results should reach subtitle and translation handlers');

const finishingRecognizer = new TinyAsrRecognizer();
const finishMessages = [];
let workerTerminatedAfterFinish = false;
finishingRecognizer._worker = {
  postMessage: message => finishMessages.push(message.type),
  terminate: () => { workerTerminatedAfterFinish = true; },
};
finishingRecognizer._listening = true;
finishingRecognizer.addEventListener('final', event => resultFlow.push(['subtitle-final', event.detail.text, !!event.detail.replace]));
const stopPromise = finishingRecognizer.stop();
assert.deepEqual(finishMessages, ['stop'], 'stopping a live recognizer should ask TinyASR to flush its final correction');
assert.equal(workerTerminatedAfterFinish, false, 'the worker should stay alive until it returns finish events');
finishingRecognizer._onWorkerMessage({ type: 'events', events: [{ type: 'replace', words: [{ text: '訂正済' }] }] });
finishingRecognizer._onWorkerMessage({ type: 'finished' });
await stopPromise;
assert.equal(workerTerminatedAfterFinish, true, 'the worker should be released after finish events arrive');
assert.deepEqual(resultFlow.at(-1), ['subtitle-final', '訂正済', true]);

let modelError = null;
let fallbackCount = 0;
const noModel = new TinyAsrRecognizer();
noModel.addEventListener('error', event => { modelError = event.detail.error; });
noModel.addEventListener('fallback', () => { fallbackCount++; });
await noModel.start();
assert.equal(modelError, 'model-not-installed');
assert.equal(fallbackCount, 0, 'missing local models must not trigger cloud fallback');
assert.equal(noModel.running, false);

let trackStopped = 0;
let contextClosed = 0;
let workerTerminated = 0;
const stopped = new TinyAsrRecognizer();
stopped._ownsStream = true;
stopped._stream = { getTracks: () => [{ stop: () => { trackStopped++; } }] };
stopped._context = { close: () => { contextClosed++; } };
stopped._worker = { terminate: () => { workerTerminated++; } };
stopped.stop();
assert.equal(trackStopped, 1);
assert.equal(contextClosed, 1);
assert.equal(workerTerminated, 1);

console.log('TinyASR routing, session labels, subtitle punctuation, word spacing, cache busting, EOU boundaries, pause timing, event propagation, and cleanup passed.');