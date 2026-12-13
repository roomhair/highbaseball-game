#!/usr/bin/env node
/**
 * native/save-mirror.js（保存データの控えを、アプリ専用の保存先＝ファイルにも置く）の動作確認。
 * ブラウザ（Playwright）に「ファイルを扱うネイティブ部品」のふりをする部品を差し込み、
 * その中身は、このスクリプトの側（Node）に持つ。ページを開き直しても残る＝アプリの領域のファイルと同じ。
 *   npm run build:www && node scripts/test-save-mirror.mjs
 * 確かめること：保存したらファイルにも書かれる／画面の側の保存が消えても、起動時にファイルから戻る／
 *   画面の側のほうが新しければ戻さない／データを消したらファイルも消える
 */
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
let playwright;
try { playwright = require('/opt/node22/lib/node_modules/playwright'); } catch (e) { playwright = require('playwright'); }
const { chromium } = playwright;
const here = path.dirname(fileURLToPath(import.meta.url));
const www = pathToFileURL(path.resolve(here, '..', 'www', 'index.html')).href;

let fails = 0;
const ok = (cond, msg) => { console.log((cond ? '  OK   ' : '  NG   ') + msg); if (!cond) fails++; };

const files = new Map();     // アプリの領域のファイル（ページを開き直しても残る）
const fsOp = (op, a) => {
  const key = (a.directory || '') + ':' + (a.path || a.from || '');
  if (op === 'writeFile') { files.set(key, a.data); return {}; }
  if (op === 'readFile') { if (!files.has(key)) throw new Error('File does not exist'); return { data: files.get(key) }; }
  if (op === 'deleteFile') { if (!files.has(key)) throw new Error('File does not exist'); files.delete(key); return {}; }
  if (op === 'rename') { const to = (a.toDirectory || a.directory) + ':' + a.to; if (!files.has(key)) throw new Error('no src'); if (files.has(to)) throw new Error('destination exists'); files.set(to, files.get(key)); files.delete(key); return {}; }   // iOS と同じく、置き換え先があると失敗する作りで試す
  throw new Error('unknown ' + op);
};
const MOCK = `
(function(){
  var call = function(op){ return function(a){ return window.__fs(op, a || {}).then(function(r){ if (r && r.__err) throw new Error(r.__err); return r; }); }; };
  var noop = function(){ return Promise.resolve(); };
  var AdMob = { requestConsentInfo: function(){ return Promise.resolve({ status:'NOT_REQUIRED', canRequestAds:true }); }, trackingAuthorizationStatus: function(){ return Promise.resolve({ status:'authorized' }); },
    requestTrackingAuthorization: noop, initialize: noop, showBanner: noop, hideBanner: noop, resumeBanner: noop, prepareInterstitial: noop, showInterstitial: noop,
    addListener: function(){ return Promise.resolve({ remove: function(){} }); } };
  window.Capacitor = { isNativePlatform: function(){ return true; }, Plugins: {
    AdMob: AdMob, App: { addListener: function(){ return Promise.resolve({ remove: function(){} }); } }, Browser: { open: noop }, SplashScreen: { hide: noop }, StatusBar: { setStyle: noop },
    Filesystem: { writeFile: call('writeFile'), readFile: call('readFile'), deleteFile: call('deleteFile'), rename: call('rename') } } };
})();`;

async function open(browser) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });   // 新しい文脈＝画面の側の保存は空
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.exposeFunction('__fs', (op, a) => { try { return fsOp(op, a); } catch (e) { return { __err: e.message }; } });
  await page.addInitScript(MOCK);
  await page.goto(www);
  await page.waitForTimeout(1500);
  return { ctx, page, errs };
}
const fileVal = (k) => files.get('LIBRARY:hsbaseball-saves/' + k + '.txt');

const browser = await chromium.launch();
try {
  console.log('1. 遊んで保存すると、ファイルにも書かれる');
  let A = await open(browser);
  await A.page.click('[data-new="1"]'); await A.page.waitForTimeout(400);
  await A.page.locator('.screen.is-active .dataset__pick').first().click(); await A.page.waitForTimeout(400);
  await A.page.locator('.screen.is-active .dataset__pick').first().click().catch(() => {}); await A.page.waitForTimeout(2500);
  const local = await A.page.evaluate(() => localStorage.getItem('hsbaseball.save'));
  ok(!!local, '画面の側に保存がある');
  ok(fileVal('hsbaseball.save') === local, 'ファイルにも、同じ中身が書かれている');
  ok(fileVal('hsbaseball.save.at') === await A.page.evaluate(() => localStorage.getItem('hsbaseball.save.at')), '保存時刻も書かれている');
  ok(![...files.keys()].some((k) => k.endsWith('.tmp')), '書きかけのファイルが残っていない');
  ok(A.errs.length === 0, 'エラーなし ' + JSON.stringify(A.errs));
  const savedSchool = await A.page.evaluate(() => JSON.parse(localStorage.getItem('hsbaseball.save')).meta.school);
  await A.ctx.close();

  console.log('2. 画面の側の保存が消えても、起動時にファイルから戻る');
  let B = await open(browser);
  await B.page.waitForTimeout(1500);
  const back = await B.page.evaluate(() => localStorage.getItem('hsbaseball.save'));
  ok(back === local, 'データ1が戻った');
  const top = await B.page.textContent('body');
  ok(/別の場所に残っていた記録を戻しました/.test(top), 'トップに「戻しました」と出る');
  ok(top.includes(savedSchool), 'データ1の欄に学校名（' + savedSchool + '）が出る');
  ok(B.errs.length === 0, 'エラーなし ' + JSON.stringify(B.errs));

  console.log('3. 画面の側のほうが新しければ、ファイルで上書きしない');
  await B.page.evaluate(() => {
    const p = JSON.parse(localStorage.getItem('hsbaseball.save')); p.meta.school = '新しいほう'; p.at = Date.now() + 5000;
    localStorage.setItem('hsbaseball.save', JSON.stringify(p)); localStorage.setItem('hsbaseball.save.at', String(p.at));
  });
  const newer = await B.page.evaluate(() => localStorage.getItem('hsbaseball.save'));
  files.set('LIBRARY:hsbaseball-saves/hsbaseball.save.at', '1');   // ファイルの側は古い
  await B.page.evaluate(() => window.HSSaveMirror.restore());
  ok(await B.page.evaluate(() => localStorage.getItem('hsbaseball.save')) === newer, '新しいほうが残っている');
  await B.page.evaluate(() => window.HSSaveMirror.flush());
  ok(fileVal('hsbaseball.save') === newer, 'ファイルも新しいほうに書き換わった');

  console.log('3b. 書いている途中で止まった（別名のファイルだけ残った）ときも戻せる');
  const cur = fileVal('hsbaseball.save');
  files.delete('LIBRARY:hsbaseball-saves/hsbaseball.save.txt'); files.set('LIBRARY:hsbaseball-saves/hsbaseball.save.txt.tmp', cur);
  await B.page.evaluate(() => { localStorage.removeItem('hsbaseball.save'); localStorage.removeItem('hsbaseball.save.at'); return window.HSSaveMirror.restore(); });
  ok(await B.page.evaluate(() => localStorage.getItem('hsbaseball.save')) === cur, '別名のファイルから戻った');
  await B.page.evaluate(() => window.HSSaveMirror.flush());

  console.log('4. データを消したら、ファイルも消える');
  await B.page.evaluate(() => { Storage.remove(1); return window.HSSaveMirror.flush(); });
  await B.page.waitForTimeout(300);
  ok(fileVal('hsbaseball.save') == null, 'データ1のファイルが消えた');
  await B.ctx.close();

  console.log('5. ファイルが無い（初めて）ときは、何も戻さずに普通に始まる');
  files.clear();
  const C = await open(browser);
  ok(!/別の場所に残っていた記録を戻しました/.test(await C.page.textContent('body')), '「戻しました」は出ない');
  ok(C.errs.length === 0, 'エラーなし ' + JSON.stringify(C.errs));
  await C.ctx.close();
} finally { await browser.close(); }

console.log(fails ? '\n' + fails + ' 件失敗' : '\nすべて成功');
process.exit(fails ? 1 : 0);
