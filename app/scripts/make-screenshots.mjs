#!/usr/bin/env node
/**
 * App Store 掲載用スクリーンショット（iPhone 6.9インチ＝1320×2868）を、実際のゲーム画面から作る。
 * アプリ用の www/ を、iPhone 16 Pro Max 相当の画面（440×956・3倍）で動かして撮る。
 * ・誇張・加工はしない。ゲームの実際の画面そのもの（ステータスバーのぶんの余白だけ足す）。
 * ・本物の端末・シミュレータでの画面ではない。提出前に、TestFlight の実機で撮ったものに差し替えると、より確実。
 *   npm run screenshots
 */
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
const require = createRequire(import.meta.url);
let playwright;
/* ブラウザが入っている Playwright を使う（この環境では、共通の場所に入っているもの。無ければ、npm で入れたもの） */
try { playwright = require('/opt/node22/lib/node_modules/playwright'); } catch (e) { playwright = require('playwright'); }
const here = path.dirname(fileURLToPath(import.meta.url));
const www = path.resolve(here, '..', 'www', 'index.html');
const out = path.resolve(here, '..', '..', 'docs', 'ios', 'screenshots');
fs.mkdirSync(out, { recursive: true });

const browser = await playwright.chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 440, height: 956 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(e.message));
page.on('dialog', (d) => d.accept());
await page.addInitScript(() => { const s = document.createElement('style'); s.textContent = 'html.is-app .appbar{padding-top:59px !important} html.is-app #screen-month .month-next{top:125px !important} html.is-app .clockbadge{top:70px !important}'; document.addEventListener('DOMContentLoaded', () => document.head.appendChild(s)); });
await page.goto(pathToFileURL(www).href);
await page.waitForTimeout(600);

const want = { 'screen-pick': '02-pick', 'screen-ready': '03-ready', 'screen-training': '04-training', 'screen-month': '05-month', 'screen-game': '06-game', 'screen-result': '07-result', 'screen-poach': '08-poach', 'screen-growth': '09-growth' };
const got = new Set();
const shot = async (name) => { await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(500); await page.screenshot({ path: path.join(out, name + '.png') }); console.log('撮りました: ' + name); };
const active = () => page.evaluate(() => { const a = document.querySelector('.screen.is-active'); return a ? a.id : ''; });

await page.click('[data-new="1"]');
for (let i = 0; i < 700 && got.size < Object.keys(want).length; i++) {
  const id = await active();
  if (process.env.SHOT_DEBUG && i % 10 === 0) console.log(i, id);
  if (want[id] && !got.has(id)) {
    if (id === 'screen-game') { for (let k = 0; k < 7; k++) { await page.click('#game-stage').catch(() => {}); await page.waitForTimeout(160); } }
    got.add(id); await shot(want[id]);
  }
  const click = async (sel) => { const l = page.locator('.screen.is-active ' + sel); if (await l.count() && await l.first().isVisible() && await l.first().isEnabled()) { await l.first().click({ timeout: 1500 }).catch(() => {}); return true; } return false; };
  if (await page.locator('#modal:not([hidden]) .spick__item').count()) { await page.locator('#modal:not([hidden]) .spick__item').first().click({ timeout: 1500 }).catch(() => {}); await page.waitForTimeout(150); continue; }
  if (await page.locator('#cf-yes:visible').count()) { await page.locator('#cf-yes:visible').first().click().catch(() => {}); continue; }
  let done = false;
  if (id === 'screen-pick') done = await click('.dataset__pick');
  if (!done && id === 'screen-ready' && await page.locator('#btn-ready-next').isDisabled()) { await page.click('.screen.is-active #btn-captain').catch(() => {}); done = true; }
  if (!done && id === 'screen-nextup') { await page.click('#nextup-body').catch(() => {}); done = true; }
  if (!done && id === 'screen-trainintro' && await page.locator('#btn-trainintro-go').isDisabled()) { await page.click('.screen.is-active #btn-captain').catch(() => {}); done = true; }
  if (!done) for (const s of ['#btn-ready-next', '#btn-trainintro-go', '#btn-train-take', '#btn-train-done', '#btn-month-next', '#btn-play', '#btn-skip', '#btn-verdict-next', '#btn-growth-next', '#btn-celebrate-next', '#btn-poach-skip', '#btn-result-next']) { if (await click(s)) { done = true; break; } }
  if (!done) { const l = page.locator('.screen.is-active button.btn--primary:visible'); if (await l.count()) await l.first().click({ timeout: 1500 }).catch(() => {}); }
  await page.waitForTimeout(70);
}
// トップ（データ選択）：進行があるデータを見せる
await page.click('#btn-home').catch(() => {});
await page.waitForTimeout(400);
await shot('01-top');
await browser.close();
console.log('撮れた画面: ' + [...got].join(', ') + (errs.length ? '\nエラー: ' + errs.join('; ') : '\nエラーなし'));
