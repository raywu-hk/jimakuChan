import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const read = path => readFile(new URL(path, import.meta.url), 'utf8');
const [mainSource, overlaySource, filterSource, presetsSource, translatorSource] = await Promise.all([
  read('../main.html'),
  read('../v2/js/overlay.js'),
  read('../v2/js/filter.js'),
  read('../v2/js/presets.js'),
  read('../v2/js/translator.js'),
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

console.log('Modern JavaScript URL, UTF-8, sorting, cloning, and timeout checks passed.');