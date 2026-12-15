#!/usr/bin/env node
/**
 * App Store に載せる画像（iPhone 6.9インチ＝1320×2868）を作る。
 * make-screenshots.mjs で撮った実際のゲーム画面を少し縮めて下に置き、上に一言の説明を大きく入れる。
 * ゲーム画面そのものは加工しない（文字と背景を足すだけ）。
 *   node scripts/make-screenshots.mjs && node scripts/make-store-images.mjs
 * 出力：docs/ios/store/01.png〜
 */
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
let playwright;
try { playwright = require('/opt/node22/lib/node_modules/playwright'); } catch (e) { playwright = require('playwright'); }
const here = path.dirname(fileURLToPath(import.meta.url));
const shots = path.resolve(here, '..', '..', 'docs', 'ios', 'screenshots');
const out = path.resolve(here, '..', '..', 'docs', 'ios', 'store');
fs.mkdirSync(out, { recursive: true });

// [元の画面, 見出し（<b>は黄色で強調。<br>で2行に）, 小見出し]
const pages = [
  ['06-game', '自分の采配で、<br><b>勝ちにいく</b>', '1打席ずつ進む試合。代打も継投も、監督が決める'],
  ['08-poach', '勝ったら、<br>相手の主力を<b>強奪</b>', '誰を狙い、誰を差し出すか。チームが変わる'],
  ['04-training', '<b>特訓</b>で、<br>狙った力を伸ばす', 'どの練習を選ぶかは、監督しだい'],
  ['05-month', '毎月、<br>選手が<b>育っていく</b>', '身長も体重も、能力も、少しずつ変わる'],
  ['09-growth', '勝てば、<br><b>試合でも成長</b>', '伸びた選手と能力が、ひと目で分かる'],
  ['07-result', '県大会から、<br><b>全国の頂点</b>へ', '打席ごとの結果も、くわしく残る'],
  ['02-pick', '部員を選んで、<br><b>チーム作り</b>', '一人ひとりに、違う個性がある'],
  ['01-top', '登録なし・<br><b>オフライン</b>で遊べる', 'セーブデータは3つまで'],
];

const browser = await playwright.chromium.launch();
const page = await browser.newPage({ viewport: { width: 1320, height: 2868 }, deviceScaleFactor: 1 });
let n = 0;
for (const [src, title, sub] of pages) {
  const file = path.join(shots, src + '.png');
  if (!fs.existsSync(file)) { console.error('画面がありません: ' + src); continue; }
  const img = 'data:image/png;base64,' + fs.readFileSync(file).toString('base64');
  await page.setContent(`<!doctype html><html><head>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@700;900&display=block">
<style>
*{box-sizing:border-box;margin:0}
body{width:1320px;height:2868px;overflow:hidden;font-family:'Noto Sans JP',sans-serif;
  background:linear-gradient(170deg,#0d2152 0%,#163a85 55%,#1f56b8 100%);position:relative}
.deco{position:absolute;inset:0;pointer-events:none}
.cap{position:absolute;left:0;right:0;top:150px;text-align:center;padding:0 70px}
h1{color:#fff;font-weight:900;font-size:100px;line-height:1.22;letter-spacing:.02em;text-shadow:0 6px 0 rgba(0,0,0,.25);word-break:keep-all;white-space:nowrap}
h1 b{color:#ffd84a}
p{margin-top:30px;word-break:keep-all;color:#cfe0ff;font-weight:700;font-size:48px;line-height:1.4}
.phone{position:absolute;left:110px;top:620px;width:1100px;border-radius:70px;overflow:hidden;
  border:12px solid #fff;box-shadow:0 40px 90px rgba(0,0,0,.45)}
.phone img{display:block;width:100%}
</style></head><body>
<svg class="deco" viewBox="0 0 1320 2868" preserveAspectRatio="none">
  <polygon points="0,0 260,0 0,420" fill="#7cc4b6" opacity=".18"/>
  <polygon points="1320,0 1320,520 1020,0" fill="#ffffff" opacity=".06"/>
  <polygon points="0,2868 0,2300 300,2868" fill="#7cc4b6" opacity=".18"/>
</svg>
<div class="cap"><h1>${title}</h1><p>${sub}</p></div>
<div class="phone"><img src="${img}"></div>
</body></html>`);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  const ok = await page.evaluate((t) => document.fonts.check('900 100px "Noto Sans JP"', t), title.replace(/<[^>]+>/g, ''));
  if (!ok) { console.error('フォントが読めませんでした'); process.exit(1); }
  n++;
  const name = String(n).padStart(2, '0') + '.png';
  await page.screenshot({ path: path.join(out, name), type: 'png' });
  console.log('作りました: ' + name + '（' + src + '）');
}
await browser.close();
