#!/usr/bin/env node
/**
 * App Store 画像用に、「卒業生のプロチーム」の画面を撮る。
 * ボットで、プロ入りした卒業生のチームができて、何シーズンか戦うまで進め、
 * チームの画面（年度別成績・選手一覧）と、いちばん成績の良い年のシーズン画面を開く。
 *   node scripts/build-www.mjs && node scripts/make-pro-shots.mjs 6 4   （App Store の画像はシード6・4シーズンで撮った）
 * 出力：docs/ios/screenshots/13-proteam.png, 14-proyear.png
 */
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
const require = createRequire(import.meta.url);
let playwright;
try { playwright = require('/opt/node22/lib/node_modules/playwright'); } catch (e) { playwright = require('playwright'); }
const here = path.dirname(fileURLToPath(import.meta.url));
const www = path.resolve(here, '..', 'www', 'index.html');
const out = process.env.OUT || path.resolve(here, '..', '..', 'docs', 'ios', 'screenshots');
const seed = +(process.argv[2] || 1);
const SEASONS = +(process.argv[3] || 4);

const browser = await playwright.chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 440, height: 956 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
page.on('dialog', (d) => d.accept());
// 乱数を固定（同じシードなら同じ展開）
await page.addInitScript((sd) => {
  let s = sd >>> 0 || 1; Math.random = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  const st = document.createElement('style'); st.textContent = 'html.is-app .appbar{padding-top:59px !important} html.is-app #screen-month .month-next{top:125px !important} html.is-app .clockbadge{top:70px !important}';
  document.addEventListener('DOMContentLoaded', () => document.head.appendChild(st));
}, seed);
await page.route(/^https?:/, (r) => r.abort());
await page.goto(pathToFileURL(www).href);
await page.waitForTimeout(500);
const active = () => page.evaluate(() => { const a = document.querySelector('.screen.is-active'); return a ? a.id : ''; });
const shot = async (name) => { await page.waitForTimeout(500); await page.screenshot({ path: path.join(out, name + '.png') }); console.log('撮りました: ' + name); };

await page.click('[data-new="1"]');
let found = false;
for (let i = 0; i < 200000; i++) {
  const id = await active();
  if (i % (process.env.EVERY ? +process.env.EVERY : 1000) === 0) console.log(i, id, await page.evaluate(() => { const s = Storage.load(1); return 'プロ' + ((Storage.loadPros(1) || []).length) + '人 シーズン' + (s && s.proLeague && s.proLeague.hist ? s.proLeague.hist.length : 0); }), await page.evaluate(() => (document.querySelector('.clockbadge') || {}).textContent || ''));
  if (id.indexOf('screen-soccer') === 0 || id === 'screen-offseason' && await page.evaluate(() => /サッカー/.test(document.body.innerText.slice(0, 2000)))) { console.error('サッカー部になったので、このシードはやめる'); await browser.close(); process.exit(2); }
  if (i % 100 === 0) {
    const n = await page.evaluate(() => { const s = Storage.load(1); return s && s.proLeague && s.proLeague.hist ? s.proLeague.hist.length : 0; });
    if (n >= SEASONS) { found = true; break; }
  }
  const click = async (sel) => { const l = page.locator('.screen.is-active ' + sel); if (await l.count() && await l.first().isVisible() && await l.first().isEnabled()) { await l.first().click({ timeout: 1500 }).catch(() => {}); return true; } return false; };
  if (await page.locator('#modal:not([hidden]) .spick__item').count()) { await page.locator('#modal:not([hidden]) .spick__item').first().click({ timeout: 1500 }).catch(() => {}); continue; }
  if (await page.locator('#cf-yes:visible').count()) { await page.locator('#cf-yes:visible').first().click().catch(() => {}); continue; }
  if (await page.locator('#modal:not([hidden])').count()) { await page.keyboard.press('Escape'); const c = page.locator('#modal:not([hidden]) .modal__close, #modal:not([hidden]) [data-close]'); if (await c.count()) await c.first().click().catch(() => {}); }
  let done = false;
  if (id === 'screen-pick') done = await click('.dataset__pick');
  if (!done && id === 'screen-ready' && await page.locator('#btn-ready-next').isDisabled()) { await page.click('.screen.is-active #btn-captain').catch(() => {}); done = true; }
  if (!done && id === 'screen-nextup') { await page.click('#nextup-body').catch(() => {}); done = true; }
  if (!done && id === 'screen-trainintro' && await page.locator('#btn-trainintro-go').isDisabled()) { await page.click('.screen.is-active #btn-captain').catch(() => {}); done = true; }
  if (!done) for (const s of ['#btn-ready-next', '#btn-trainintro-go', '#btn-train-take', '#btn-train-done', '#btn-month-next', '#btn-play', '#btn-skip', '#btn-verdict-next', '#btn-growth-next', '#btn-celebrate-next', '#btn-poach-skip', '#btn-result-next']) { if (await click(s)) { done = true; break; } }
  if (!done) { const l = page.locator('.screen.is-active button.btn--primary:visible'); if (await l.count()) await l.first().click({ timeout: 1500 }).catch(() => {}); else { const b = page.locator('.screen.is-active .actions button:visible'); if (await b.count()) await b.last().click({ timeout: 1500 }).catch(() => {}); } }
  await page.waitForTimeout(20);
}
if (!found) { console.error('プロチームのシーズンまで進めませんでした'); await browser.close(); process.exit(1); }
// いちばん良い年（日本一かつリーグ優勝 → 日本一 → 優勝 → 勝ち数）
const best = await page.evaluate(() => {
  const H = Storage.load(1).proLeague.hist.slice();
  H.sort((a, b) => (b.champion * 4 + b.pennant * 2) - (a.champion * 4 + a.pennant * 2) || b.w - a.w);
  return H[0].year;
});
console.log('いちばん良い年: ' + best);
// チームの画面
await page.evaluate(() => UI.prosList(Storage.loadPros(1), Storage.load(1), {}));
await page.waitForTimeout(700);
await shot('13-proteam');
await page.keyboard.press('Escape'); await page.waitForTimeout(300);
await page.evaluate(() => { const c = document.querySelector('#modal:not([hidden]) .modal__close'); if (c) c.click(); });
await page.waitForTimeout(400);
// その年のシーズン画面
await page.evaluate((y) => UI.prosList(Storage.loadPros(1), Storage.load(1), { year: y }), best);
await page.waitForTimeout(700);
await shot('14-proyear');
await browser.close();
