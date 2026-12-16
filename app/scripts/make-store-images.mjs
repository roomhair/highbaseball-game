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
  ['08-poach', '倒したチームから、<br>選手を<b>強奪</b>', '誰を狙い、誰を差し出すか。チームが変わる'],
  ['04-training', '<b>特訓</b>で、<br>選手を育成', 'どの練習を選ぶかは、監督しだい'],
  // 2枚を上下に重ねる。[画面, 切り出す範囲（CSS px の上端・下端）]
  [[['11-pitcher', 82, 330], ['12-bodylog', 122, 702]], '体格の良い選手は、<br><b>急激に伸びる</b>ことも', '183cm・67kgで入部 → 最速138→156km/h'],
  ['10-localwin', '地方大会を制して、<br><b>全国大会</b>へ', '県の代表として、全国の頂点を目指す'],
  [[['14-proyear', 14, 420], ['13-proteam', 14, 480]], 'プロ入りした卒業生で、<br><b>プロチーム</b>を結成', '毎年143試合。リーグ優勝・日本一を目指す'],
  ['06-game', '自分の采配で、<br><b>勝ちにいく</b>', '1打席ずつ進む試合。代打も継投も、監督が決める'],
  ['05-month', '毎月、<br>選手が<b>育っていく</b>', '身長も体重も、能力も、少しずつ変わる'],
  ['09-growth', '勝てば、<br><b>試合でも成長</b>', '伸びた選手と能力が、ひと目で分かる'],
  ['01-top', '登録なし・<br><b>オフライン</b>で遊べる', 'セーブデータは3つまで'],
];

const browser = await playwright.chromium.launch();
const page = await browser.newPage({ viewport: { width: 1320, height: 2868 }, deviceScaleFactor: 1 });
let n = 0;
for (const [src, title, sub] of pages) {
  const data = (name) => { const f = path.join(shots, name + '.png'); if (!fs.existsSync(f)) throw new Error('画面がありません: ' + name); return 'data:image/png;base64,' + fs.readFileSync(f).toString('base64'); };
  // 1枚なら端末の形の枠に。2枚なら、それぞれ切り出したカードを上下に並べる（元は 440px 幅を3倍で撮った画面）
  let shotsHtml;
  if (Array.isArray(src)) {
    // 左右は、ポップアップの枠の内側（CSS px で 16〜424）だけを使う
    const X0 = 16, X1 = 424, W = 1080, k = W / ((X1 - X0) * 3);
    let top = 640;
    shotsHtml = src.map(([name, y0, y1]) => {
      const h = Math.round((y1 - y0) * 3 * k);
      const html = '<div class="card" style="top:' + top + 'px;height:' + h + 'px"><img src="' + data(name) + '" style="width:' + Math.round(1320 * k) + 'px;left:' + (-Math.round(X0 * 3 * k)) + 'px;top:' + (-Math.round(y0 * 3 * k)) + 'px"></div>';
      top += h + 44; return html;
    }).join('');
  } else {
    shotsHtml = '<div class="phone"><img src="' + data(src) + '"></div>';
  }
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
.card{position:absolute;left:120px;width:1080px;border-radius:48px;overflow:hidden;box-shadow:0 30px 70px rgba(0,0,0,.45);background:#fff}
.card img{position:absolute}
</style></head><body>
<svg class="deco" viewBox="0 0 1320 2868" preserveAspectRatio="none">
  <polygon points="0,0 260,0 0,420" fill="#7cc4b6" opacity=".18"/>
  <polygon points="1320,0 1320,520 1020,0" fill="#ffffff" opacity=".06"/>
  <polygon points="0,2868 0,2300 300,2868" fill="#7cc4b6" opacity=".18"/>
</svg>
<div class="cap"><h1>${title}</h1><p>${sub}</p></div>
${shotsHtml}
</body></html>`);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  const ok = await page.evaluate((t) => document.fonts.check('900 100px "Noto Sans JP"', t), title.replace(/<[^>]+>/g, ''));
  if (!ok) { console.error('フォントが読めませんでした'); process.exit(1); }
  n++;
  const name = String(n).padStart(2, '0') + '.png';
  await page.screenshot({ path: path.join(out, name), type: 'png' });
  console.log('作りました: ' + name + '（' + [].concat(src).join(',') + '）');
}
await browser.close();
