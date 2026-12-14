#!/usr/bin/env node
/**
 * アプリアイコン（1024px・透過なし）とスプラッシュ画像を作る。assets/icon.html を描いて保存する。
 * 正式なアイコンは assets/icon-source-2.jpg（2026-12-14 受領）。prepare-icon-2.cjs で絵を切り出して正方形にし、--from で取り込む。
 * 元の高解像度のアイコンの画像があれば、assets/icon-1024.png をそれに置き換えて、
 * ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png にコピーすれば、そちらが使われる。
 *   node scripts/make-assets.mjs
 *   node scripts/make-assets.mjs --from <画像ファイル> [--bg #ffffff]
 *     … 用意した画像（PNG/JPEG、どの大きさでも）を、1024px・透過なし（App Store の条件）に直してアイコンにする。
 *       透明な部分は --bg の色で塗る。角の丸めは iOS が自動でやるので、画像は四角のままでよい。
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
const appDir = path.resolve(here, '..');
const out = path.join(appDir, 'ios/App/App/Assets.xcassets');

const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const from = arg('--from'), bg = arg('--bg') || '#ffffff';
const browser = await playwright.chromium.launch();
const page = await browser.newPage({ viewport: { width: 1024, height: 1024 }, deviceScaleFactor: 1 });
let icon;
if (from) {
  const src = path.resolve(process.cwd(), from);
  if (!fs.existsSync(src)) { console.error('画像が見つかりません: ' + src); process.exit(1); }
  const mime = /\.jpe?g$/i.test(src) ? 'image/jpeg' : /\.webp$/i.test(src) ? 'image/webp' : 'image/png';
  await page.setContent('<body style="margin:0;background:' + bg + '"><img id="i" style="display:block;width:1024px;height:1024px;object-fit:cover" src="data:' + mime + ';base64,' + fs.readFileSync(src).toString('base64') + '"></body>');
  await page.waitForTimeout(300);
  icon = await page.screenshot({ type: 'png', clip: { x: 0, y: 0, width: 1024, height: 1024 } });
} else {
  await page.goto(pathToFileURL(path.join(appDir, 'assets/icon.html')).href);
  await page.waitForTimeout(500);
  icon = await page.locator('#icon').screenshot({ type: 'png' });
}
fs.writeFileSync(path.join(appDir, 'assets/icon-1024.png'), icon);
fs.writeFileSync(path.join(out, 'AppIcon.appiconset/AppIcon-512@2x.png'), icon);

// スプラッシュ：紺の無地の中央にアイコン（Capacitor の既定は 2732x2732 の正方形1枚を3つの名前で使う）
const sp = await browser.newPage({ viewport: { width: 2732, height: 2732 }, deviceScaleFactor: 1 });
await sp.setContent('<body style="margin:0;background:#0b1d46;display:flex;align-items:center;justify-content:center;height:100vh"><img style="width:560px;border-radius:124px;box-shadow:0 20px 60px rgba(0,0,0,.5)" src="data:image/png;base64,' + icon.toString('base64') + '"></body>');
const splash = await sp.screenshot({ type: 'png' });
['splash-2732x2732.png', 'splash-2732x2732-1.png', 'splash-2732x2732-2.png'].forEach((f) => fs.writeFileSync(path.join(out, 'Splash.imageset', f), splash));
await browser.close();
console.log('アイコンとスプラッシュを作りました');
