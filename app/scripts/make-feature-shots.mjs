#!/usr/bin/env node
/**
 * App Store 画像用に、「地方大会の優勝」と「よく伸びた投手の詳細・成長履歴」の画面を撮る。
 * ボットで県大会に優勝するまで進め、その時点の部員から、入部時に背が高くて軽かった右投手のうち、
 * 球速と体重がいちばん伸びた選手を選んで、選手の詳細と成長履歴を開く。
 *   node scripts/build-www.mjs && node scripts/make-feature-shots.mjs 6   （App Store の画像はシード6で撮った）
 * 出力：docs/ios/screenshots/10-localwin.png, 11-pitcher.png, 12-bodylog.png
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
for (let i = 0; i < 40000; i++) {
  const id = await active();
  if (i % (process.env.EVERY ? +process.env.EVERY : 500) === 0) console.log(i, id, await page.evaluate(() => (document.querySelector('.clockbadge') || {}).textContent || ''));
  if (id.indexOf('screen-soccer') === 0 || id === 'screen-offseason' && await page.evaluate(() => /サッカー/.test(document.body.innerText.slice(0, 2000)))) { console.error('サッカー部になったので、このシードはやめる'); await browser.close(); process.exit(2); }
  if (id === 'screen-localwin') { await page.evaluate(() => window.scrollTo(0, 0)); await shot('10-localwin'); found = true; break; }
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
if (!found) { console.error('県大会に優勝できませんでした（シードを変えてやり直す）'); await browser.close(); process.exit(1); }

// 選ぶ投手：右投げ、入部時（成長履歴の前）に身長180cm以上で軽い。球速と体重の伸びが大きい順
const pick = await page.evaluate(() => {
  const s = Storage.load(1); if (!s || !s.team) return null;
  const all = Team.all(s.team);
  const c = all.filter((p) => p.throws === 'R' && p.kind === 'pitcher' && (p.bodyLog || []).length).map((p) => {
    const L = p.bodyLog; const dh = L.reduce((a, e) => a + e.dh, 0), dw = L.reduce((a, e) => a + e.dw, 0);
    const dv = L.reduce((a, e) => a + ((e.s && e.s.velo) || 0), 0);
    const h0 = p.ht - dh, w0 = p.wt - dw; const bmi0 = w0 / Math.pow(h0 / 100, 2);
    return { id: p.id, name: p.name, h0: Math.round(h0), w0: Math.round(w0), ht: Math.round(p.ht), wt: Math.round(p.wt), dv, dw: Math.round(dw), bmi0: Math.round(bmi0 * 10) / 10, isP: !!p.isPitcher || p.pos === 'P' || p.role };
  }).filter((x) => x.h0 >= 180 && x.bmi0 <= 20.5).sort((a, b) => (b.dv * 2 + b.dw) - (a.dv * 2 + a.dw));
  return c;
});
console.log(JSON.stringify(pick, null, 1));
if (!pick || !pick.length) { console.error('条件に合う投手がいません（シードを変えてやり直す）'); await browser.close(); process.exit(3); }
// 選手の詳細を開く
await page.evaluate((pid) => { const s = Storage.load(1); const p = Team.all(s.team).find((x) => x.id === pid); UI.openPlayer(p, { team: s.team }); }, pick[0].id);
await page.waitForTimeout(600);
console.log(JSON.stringify(await page.evaluate((pid) => { const s = Storage.load(1); const p = Team.all(s.team).find((x) => x.id === pid); return p.bodyLog.map((e) => [Body.yearOf(e.t), Body.monthOf(e.t), e.dh, e.dw, (e.s || {}).velo || 0]); }, pick[0].id)));
await shot('11-pitcher');
await page.click('#pd-bodylog');
await page.waitForTimeout(400);
// 球速がいちばん伸びた年の見出しまで、成長履歴を送る
await page.evaluate((pid) => {
  const s = Storage.load(1); const p = Team.all(s.team).find((x) => x.id === pid);
  const by = {}; p.bodyLog.forEach((e) => { const y = Body.yearOf(e.t); by[y] = (by[y] || 0) + (((e.s || {}).velo) || 0); });
  const best = Object.keys(by).sort((a, b) => by[b] - by[a])[0];
  const li = [...document.querySelectorAll('.bodylog__year')].find((x) => x.textContent.trim() === best + '年');
  if (li) li.scrollIntoView({ block: 'start' });
}, pick[0].id);
await shot('12-bodylog');
await browser.close();
