import { chromium } from 'playwright';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const v1Root = process.env.JIMAKU_ROOT ? pathToFileURL(resolve(process.env.JIMAKU_ROOT) + '/').href : new URL('../../../', import.meta.url).href;
const v2Root = new URL('v2/', v1Root).href;
const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
let failures = 0;
const check = (name, ok, actual = '') => {
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (actual ? `  ${JSON.stringify(actual)}` : ''));
  if (!ok) failures++;
};

try {
  const v1 = await browser.newPage();
  const v1Errors = [];
  v1.on('pageerror', error => v1Errors.push(error.message));
  await v1.addInitScript(() => {
    class SR extends EventTarget {
      constructor() { super(); this._running = false; }
      start() { this._running = true; if (this.onstart) this.onstart(new Event('start')); }
      stop() { this._running = false; if (this.onend) this.onend(new Event('end')); }
      abort() { this.stop(); }
    }
    class XHR {
      open(method, url) { this.url = url; }
      send() {
        const params = new URL(this.url).searchParams;
        const text = params.get('text');
        window.__translatedInputs.push({ text, source: params.get('source'), target: params.get('target') });
        this.status = 200;
        this.readyState = 4;
        this.responseText = JSON.stringify({ translatedText: `[${params.get('target')}] ${text}`, translatedCount: 1 });
        this.onreadystatechange?.();
      }
    }
    SR.available = async () => 'available';
    window.webkitSpeechRecognition = SR;
    window.SpeechRecognition = SR;
    window.XMLHttpRequest = XHR;
    window.__translatedInputs = [];
  });
  await v1.goto(new URL('index.html', v1Root).href);
  await v1.waitForTimeout(800);
  check('v1 marker controls are absent', await v1.locator('#interim_marker_left, #interim_marker_right').count() === 0);

  const v1Text = 'Confirmed speech only';
  v1Errors.length = 0;
  await v1.goto(new URL('main.html?recog=ja&trans=en&translation_method=gas&gas_key=test&timer=60000&interim_marker_left=%20%3C%3C%20&interim_marker_right=%20%3E%3E', v1Root).href);
  await v1.waitForFunction(() => window.recognitions && window.recognitions[0] && typeof window.recognitions[0].onresult === 'function', undefined, { timeout: 10000 });
  const v1Before = await v1.evaluate(() => ['speech_text-imb', 'speech_text-bg', 'speech_text-fg'].map(id => document.getElementById(id).textContent.trim()));
  const sendV1Result = (text, isFinal, nextInterim = '') => v1.evaluate(({ text, isFinal, nextInterim }) => {
    const result = [{ transcript: text, confidence: isFinal ? 0.98 : 0 }];
    result.isFinal = isFinal;
    const results = [result];
    if (nextInterim) {
      const interim = [{ transcript: nextInterim, confidence: 0 }];
      interim.isFinal = false;
      results.push(interim);
    }
    window.recognitions[0].onresult({ results, resultIndex: 0 });
  }, { text, isFinal, nextInterim });
  await sendV1Result('Unconfirmed words', false);
  await v1.waitForTimeout(100);
  const v1During = await v1.evaluate(() => ['speech_text-imb', 'speech_text-bg', 'speech_text-fg'].map(id => document.getElementById(id).textContent.trim()));
  check('v1 does not display interim speech, even with legacy marker URL values', v1During.every((text, index) => text === v1Before[index]), v1During);
  check('v1 does not request translation before speech is confirmed', await v1.evaluate(() => window.__translatedInputs.length) === 0);
  await sendV1Result(v1Text, true, 'Unconfirmed continuation');
  await v1.waitForTimeout(500);
  const v1Final = await v1.evaluate(() => ['speech_text-imb', 'speech_text-bg', 'speech_text-fg'].map(id => document.getElementById(id).textContent.trim()));
  const v1Translation = await v1.evaluate(() => ['trans_text-imb', 'trans_text-bg', 'trans_text-fg'].map(id => document.getElementById(id).textContent.trim()));
  const v1TranslationInputs = await v1.evaluate(() => window.__translatedInputs);
  check('v1 displays the confirmed result', v1Final.every(text => text === 'Confirmed speech only'), v1Final);
  check('v1 displays and translates only the confirmed portion of a mixed event', v1Translation.every(text => text === '[en] Confirmed speech only') && v1TranslationInputs.length === 1 && v1TranslationInputs[0].text === v1Text, { v1Translation, v1TranslationInputs });
  check('v1 page has no errors', v1Errors.length === 0, v1Errors);

  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  await context.addInitScript({ path: 'fake_sr.js' });
  await context.addInitScript(() => { try { localStorage.clear(); } catch (error) {} });
  const v2 = await context.newPage();
  const v2Errors = [];
  v2.on('pageerror', error => v2Errors.push(error.message));
  await v2.goto(new URL('index.html', v2Root).href);
  await v2.waitForTimeout(1200);
  const overlay = v2.frames().find(frame => frame.url().includes('overlay.html'));
  if (!overlay) throw new Error('v2 preview overlay frame missing');

  await v2.evaluate(() => {
    const settings = window.jimakuApp.S;
    Object.assign(settings, {
      recog: 'ja', recogModel: 'cloud', autoStart: false, shortPause: 0, timer: 0,
      trans: ['en', 'none', 'none'], translationMethod: 'chrome', transLive: true,
      transLiveGas: true, interimLeft: ' << ', interimRight: ' >>', interimOpacity: 100,
    });
    window.jimakuApp.store.update(settings);
    const translator = window.jimakuApp.engine.translator;
    window.__translationCalls = [];
    translator.translateLive = async (text, source, targets) => {
      window.__translationCalls.push({ kind: 'interim', text });
      return targets.flatMap((lang, slot) => lang && lang !== 'none' ? [{ slot, lang, text: `[${lang}] ${text}`, ok: true, via: 'chrome' }] : []);
    };
    translator.translateAll = async (text, source, targets) => {
      window.__translationCalls.push({ kind: 'final', text });
      return targets.flatMap((lang, slot) => lang && lang !== 'none' ? [{ slot, lang, text: `[${lang}] ${text}`, ok: true, via: 'chrome' }] : []);
    };
  });
  await v2.waitForTimeout(250);
  const controls = await v2.evaluate(() => ({
    markers: document.querySelectorAll('[data-bind="interimLeft"], [data-bind="interimRight"], [data-bind="interimOpacity"]').length,
    liveTranslation: document.querySelectorAll('[data-bind="transLive"], [data-bind="transLiveGas"], [data-bind="transLiveInterval"]').length,
  }));
  check('v2 marker and live-translation controls are absent', controls.markers === 0 && controls.liveTranslation === 0, controls);

  const v2Text = 'Confirmed speech only should appear after this sentence ends';
  await v2.evaluate(() => document.getElementById('btnStart').click());
  await v2.waitForTimeout(700);
  const sendV2Result = (type, text) => v2.evaluate(({ type, text }) => {
    window.jimakuApp.engine.recognizer.dispatchEvent(new CustomEvent(type, { detail: { text } }));
  }, { type, text });
  await sendV2Result('interim', v2Text);
  await v2.waitForTimeout(1500);
  const during = await overlay.evaluate(() => [0, 1, 2, 3].map(i => document.getElementById('line' + i).textContent.trim()));
  const translationsDuring = await v2.evaluate(() => window.__translationCalls.slice());
  check('v2 hides interim speech and translation captions', during.every(text => !text), during);
  check('v2 does not request translation before speech is confirmed', translationsDuring.length === 0, translationsDuring);
  await sendV2Result('final', v2Text);
  await overlay.waitForFunction(text => document.getElementById('line0').textContent.trim() === text && document.getElementById('line1').textContent.trim() === `[en] ${text}`, v2Text, { timeout: 10000 });
  const finalLines = await overlay.evaluate(() => [0, 1].map(i => document.getElementById('line' + i).textContent.trim()));
  const translationCalls = await v2.evaluate(() => window.__translationCalls.slice());
  check('v2 displays confirmed speech and its final translation', finalLines[0] === v2Text && finalLines[1] === `[en] ${v2Text}`, finalLines);
  check('v2 makes only one final translation request', translationCalls.length === 1 && translationCalls[0].kind === 'final', translationCalls);
  check('v2 page has no errors', v2Errors.length === 0, v2Errors);

  const legacyOverlay = await context.newPage();
  const legacyOverlayErrors = [];
  legacyOverlay.on('pageerror', error => legacyOverlayErrors.push(error.message));
  await legacyOverlay.addInitScript(() => localStorage.setItem('jimakuChan_v2_overlayConfig', JSON.stringify({ interimLeft: ' << ', interimRight: ' >>', interimOpacity: 100 })));
  await legacyOverlay.goto(new URL('overlay.html?popup=1', v2Root).href);
  await legacyOverlay.waitForFunction(() => window.jimakuOverlay);
  await legacyOverlay.evaluate(() => window.jimakuOverlay.handle({ type: 'text', slot: 0, text: 'Legacy final', interim: 'unconfirmed legacy text' }));
  const legacyText = await legacyOverlay.evaluate(() => document.getElementById('line0').textContent.trim());
  check('v2 ignores legacy overlay marker settings and interim message fields', legacyText === 'Legacy final', legacyText);
  check('v2 legacy overlay page has no errors', legacyOverlayErrors.length === 0, legacyOverlayErrors);
} finally {
  await browser.close();
}

console.log(failures ? `\n${failures} FAILED` : '\nALL PASS');
process.exit(failures ? 1 : 0);