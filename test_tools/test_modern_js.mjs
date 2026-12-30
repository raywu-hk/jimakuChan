import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const read = path => readFile(new URL(path, import.meta.url), 'utf8');
const [mainSource, overlaySource, filterSource, presetsSource, translatorSource, indexSource, videoHypeSource] = await Promise.all([
  read('../main.html'),
  read('../v2/js/overlay.js'),
  read('../v2/js/filter.js'),
  read('../v2/js/presets.js'),
  read('../v2/js/translator.js'),
  read('../index.html'),
  read('../v2/tools/promo_video/video_hype.html'),
]);

function extractFunction(source, signature) {
  const start = source.indexOf(signature);
  assert.notEqual(start, -1, `${signature} should exist`);
  const bodyStart = source.indexOf('{', start);
  let depth = 0;
  for (let i = bodyStart; i < source.length; i++) {
    if (source[i] === '{') depth++;
    else if (source[i] === '}' && --depth === 0) return source.slice(start, i + 1);
  }
  assert.fail(`${signature} should have a closing brace`);
}

const getParam = extractFunction(mainSource, 'function getParam(name, url)');
const queryContext = {
  URL,
  URLSearchParams,
  window: {
    location: {
      href: 'https://example.test/main.html?duplicate=first&duplicate=second&plus=a+b&empty=&flag',
      search: '?duplicate=first&duplicate=second&plus=a+b&empty=&flag',
    },
  },
};
vm.runInNewContext(`const pageParams = new URLSearchParams(window.location.search);\n${getParam}\nthis.getParam = getParam;`, queryContext);
assert.equal(queryContext.getParam('duplicate'), 'first');
assert.equal(queryContext.getParam('plus'), 'a b');
assert.equal(queryContext.getParam('empty'), '');
assert.equal(queryContext.getParam('flag'), '');
assert.equal(queryContext.getParam('missing'), null);
assert.equal(queryContext.getParam('token', 'https://example.test/other?token=a%2Bb=tail'), 'a+b=tail');

const decodeBase64UrlJson = extractFunction(overlaySource, 'function decodeBase64UrlJson(value)');
const decodeContext = {
  atob: value => Buffer.from(value, 'base64').toString('latin1'),
  TextDecoder,
  Uint8Array,
  JSON,
};
vm.runInNewContext(`${decodeBase64UrlJson}\nthis.decodeBase64UrlJson = decodeBase64UrlJson;`, decodeContext);
const encodedConfig = Buffer.from(JSON.stringify({ text: '字幕' })).toString('base64url');
assert.equal(decodeContext.decodeBase64UrlJson(encodedConfig).text, '字幕');
const invalidUtf8 = Buffer.from([0x7b, 0x22, 0x78, 0x22, 0x3a, 0x22, 0xc3, 0x28, 0x22, 0x7d]).toString('base64url');
assert.throws(() => decodeContext.decodeBase64UrlJson(invalidUtf8), TypeError);

const filterContext = {};
vm.runInNewContext(filterSource, filterContext);
const goodWords = ['short', 'long phrase'];
const filter = new filterContext.JimakuFilter.WordFilter([], goodWords);
assert.deepEqual(Array.from(filter.good), ['long phrase', 'short']);
assert.deepEqual(goodWords, ['short', 'long phrase'], 'sorting should not mutate the caller array');

const clone = presetsSource.match(/^  const clone = o => .*;$/m)?.[0];
assert.ok(clone, 'preset clone helper should exist');
const cloneContext = { structuredClone };
vm.runInNewContext(`${clone}\nthis.clone = clone;`, cloneContext);
const original = { lines: [{ font: 'Rounded', size: 25 }] };
const cloned = cloneContext.clone(original);
assert.notEqual(cloned, original);
assert.notEqual(cloned.lines, original.lines);
cloned.lines[0].size = 30;
assert.equal(original.lines[0].size, 25, 'preset clones should not share nested objects');

const expectedSignal = { timeout: true };
let timeoutMs = 0;
let fetchSignal = null;
const translatorContext = {
  window: {},
  AbortController: class { constructor() { this.signal = {}; } abort() {} },
  AbortSignal: { timeout: ms => { timeoutMs = ms; return expectedSignal; } },
  fetch: async (_url, options) => {
    fetchSignal = options.signal;
    return { ok: true, text: async () => 'translated' };
  },
  setTimeout: () => 1,
  clearTimeout() {},
};
vm.runInNewContext(translatorSource, translatorContext);
const translator = new translatorContext.window.JimakuTranslator();
assert.equal(await translator._gas('hello', 'en', 'ja'), 'translated');
assert.equal(timeoutMs, 12000);
assert.equal(fetchSignal, expectedSignal);

function trustedTypesContainer(rejectInnerHTML = true) {
  let children = [{}];
  return {
    get childCount() { return children.length; },
    replaceChildren(...nextChildren) { children = nextChildren; },
    set innerHTML(_) {
      if (rejectInnerHTML) throw new TypeError('Trusted Types blocked innerHTML');
      children = [];
    },
  };
}

const clearFailures = [];
const noticeMsg = trustedTypesContainer();
const statusEl = { style: {}, textContent: '' };
const noticeContext = {
  document: { getElementById: id => ({ recogModelStatus: statusEl, onDeviceNoticeMsg: noticeMsg })[id] },
  window: {},
  getRecognitionModel: () => 'cloud',
  updateOnDeviceNoticeVisibility() {},
};
const checkOnDeviceAvailability = extractFunction(indexSource, 'function checkOnDeviceAvailability()');
vm.runInNewContext(`${checkOnDeviceAvailability}\nthis.checkOnDeviceAvailability = checkOnDeviceAvailability;`, noticeContext);
try { noticeContext.checkOnDeviceAvailability(); } catch (error) { clearFailures.push(`v1 notice: ${error.message}`); }

const content = trustedTypesContainer();
const emoji = trustedTypesContainer();
const videoElements = { bg: { style: {} }, rays: { style: {} }, speed: { style: {} }, content, emo: emoji };
const videoContext = {
  PAL: [['#fff', '#000', '#f0f']],
  cutEls: {},
  $: id => videoElements[id],
  document: { createElement: () => { throw new Error('unexpected element creation'); } },
};
const buildCut = extractFunction(videoHypeSource, 'function buildCut(c, i)');
vm.runInNewContext(`${buildCut}\nthis.buildCut = buildCut;`, videoContext);
try { videoContext.buildCut({ bg: 0, dark: false, noLines: false, type: 'empty', emoji: [] }, 0); } catch (error) { clearFailures.push(`promo cut: ${error.message}`); }
const permissiveContent = trustedTypesContainer(false);
videoElements.content = permissiveContent;
try { videoContext.buildCut({ bg: 0, dark: false, noLines: false, type: 'empty', emoji: [] }, 0); } catch (error) { clearFailures.push(`promo emoji: ${error.message}`); }

assert.deepEqual(clearFailures, [], 'DOM clear paths should work when Trusted Types rejects innerHTML assignments');
assert.equal(noticeMsg.childCount, 0, 'v1 model notices should clear before availability checks');
assert.equal(content.childCount, 0, 'promo cut content should clear before rendering');
assert.equal(permissiveContent.childCount, 0, 'promo cut content should be empty before rendering');
assert.equal(emoji.childCount, 0, 'promo emoji should clear before rendering');

console.log('Modern JavaScript URL, UTF-8, sorting, cloning, timeout, and DOM clear checks passed.');