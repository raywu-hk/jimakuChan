// 回帰テスト：逐次翻訳の既定オン（defaultsRev 3）と認識既定の revision 5．既存利用者の保存値も一度だけオンにそろえ，その後のオフは尊重する
//   node test_live_default.mjs   （サーバー不要・file:// で開く）
import { chromium } from 'playwright';
const root = new URL('../../', import.meta.url).href;
const b = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
await ctx.addInitScript({ path: 'fake_sr.js' });
const p = await ctx.newPage();
const errs = []; p.on('pageerror', e => errs.push('PAGEERR: ' + e.message));
let fails = 0;
const check = (name, ok, info = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!ok) fails++; };
const open = async () => { await p.goto(root + 'index.html'); await p.waitForTimeout(1200); };
const live = () => p.evaluate(() => ({ S: window.jimakuApp.S.transLive, interval: window.jimakuApp.S.transLiveInterval, box: document.querySelector('[data-bind="transLive"]').checked }));
const stored = () => p.evaluate(() => JSON.parse(localStorage.getItem('jimakuChan_v2_presets')));

// 1. 初めての利用者
await open();
const recognitionDefault = await p.evaluate(() => ({ current: window.jimakuApp.store.currentId, selected: document.querySelector('#presetSelect').value, recog: window.jimakuApp.S.recog, model: window.jimakuApp.S.recogModel, autoStart: window.jimakuApp.S.autoStart, shortPause: window.jimakuApp.S.shortPause, timer: window.jimakuApp.S.timer, transLive: window.jimakuApp.S.transLive, interval: window.jimakuApp.S.transLiveInterval, running: window.jimakuApp.engine.running }));
check('1 新規：Twitch Stream を選択し，三つのタイミングと逐次翻訳を有効にする', recognitionDefault.current === 'twitch_stream' && recognitionDefault.selected === 'twitch_stream' && recognitionDefault.shortPause === 1000 && recognitionDefault.timer === 5000 && recognitionDefault.transLive === true && recognitionDefault.interval === 1000, JSON.stringify(recognitionDefault));
check('1 新規：TinyASR を選び，認識は自動開始しない', recognitionDefault.recog === 'yue-Hant-HK' && recognitionDefault.model === 'local' && recognitionDefault.autoStart === false && recognitionDefault.running === false, JSON.stringify(recognitionDefault));
let v = await live(); check('1 新規：オン', v.S === true && v.box === true, JSON.stringify(v));
check('1 新規：Chrome 逐次翻訳の間隔は 1000ms', v.interval === 1000, JSON.stringify(v));
const overlay = p.frames().find(frame => frame.url().includes('overlay.html'));
await overlay.waitForFunction(() => document.querySelector('#stage')?.dataset.theme === 'box');
const lowerThird = await overlay.evaluate(() => {
  const stage = document.querySelector('#stage');
  return { theme: stage.dataset.theme, animation: stage.dataset.anim, align: stage.dataset.align, textAlign: getComputedStyle(stage).textAlign, valign: stage.dataset.valign, box: stage.style.getPropertyValue('--box') };
});
check('1 新規：overlay に Twitch centered lower-third を表示する', lowerThird.theme === 'box' && lowerThird.animation === 'fade' && lowerThird.align === 'center' && lowerThird.textAlign === 'center' && lowerThird.valign === 'bottom' && /rgba\(/.test(lowerThird.box), JSON.stringify(lowerThird));

// 2. 既存利用者（rev2・色々設定済み・transLive:false が保存されている／キーが無いプリセットもある）
await p.evaluate(() => {
  const d = JSON.parse(localStorage.getItem('jimakuChan_v2_presets'));
  d.defaultsRev = 2;
  d.presets.default.settings = Object.assign({}, window.jimakuApp.S, { transLive: false, transLiveInterval: 2000, fontSize: 77 });
  d.presets.mine = { name: 'じぶん用', settings: { transLive: false }, builtin: false, lastModified: null };
  d.presets.old = { name: '古い', settings: { fontSize: 50 }, builtin: false, lastModified: null };
  d.current = 'default';
  localStorage.setItem('jimakuChan_v2_presets', JSON.stringify(d));
});
await open();
v = await live(); let d = await stored();
check('2 既存：更新後はオン', v.S === true && v.box === true, JSON.stringify(v));
check('2 既存：他のプリセットもオン', d.presets.mine.settings.transLive === true && d.presets.default.settings.transLive === true);
check('2 既存：キーの無いプリセットは既定（オン）で読める', await p.evaluate(() => new JimakuPresets.PresetStore().get('old').transLive) === true);
check('2 既存：ほかの設定は変わらない', d.presets.default.settings.transLiveInterval === 2000 && d.presets.default.settings.fontSize === 77);
check('2 既存：defaultsRev=5', d.defaultsRev === 5);

// 3. その後に利用者がオフにしたら，再読み込みしてもオフのまま
await p.evaluate(() => { const el = document.querySelector('[data-bind="transLive"]'); if (el.checked) el.click(); });
await p.waitForTimeout(600);
await open();
v = await live(); check('3 オフにした後の再読み込み：オフのまま', v.S === false && v.box === false, JSON.stringify(v));

check('ページエラーなし', errs.length === 0, errs.join(' / '));
console.log(fails ? `\n${fails} FAIL` : '\nALL PASS');
await b.close(); process.exit(fails ? 1 : 0);
