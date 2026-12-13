#!/usr/bin/env node
/**
 * ブラウザ版（../highschool）を、iOSアプリに同梱する www/ に組み立てる。
 *
 * ・ブラウザ版のファイルは一切書き換えない（読むだけ）。変換は、コピーしたものにだけ行う。
 * ・アプリ版で外すもの
 *     - AdSense のタグ、楽天アフィリエイトの広告（js/ads.js）… アプリの広告は AdMob だけにする
 *     - ← 部屋 のリンク、構造化データ・OGP（アプリでは意味がない）
 * ・アプリ版で足すもの
 *     - native/bridge.js … 広告(AdMob)・安全領域・外部リンク・アプリの中断復帰
 *     - 外部のページ（遊び方ガイド・プライバシーポリシーなど）へのリンクは、絶対URLにして、
 *       アプリ内ブラウザで開く
 * ・遊び方ガイド（guide/）は同梱しない。ウェブ側を開く（更新が1か所で済む）
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { addAdBreak, addTransferHandler, addTransferHtml } from './lib/transforms.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const appDir = path.resolve(here, '..');
const repo = path.resolve(appDir, '..');
const src = path.join(repo, 'highschool');
const out = path.join(appDir, 'www');
const SITE = 'https://roomhaird.com';

const must = (cond, msg) => { if (!cond) { console.error('build-www: ' + msg); process.exit(1); } };

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

const copy = (from, to) => { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(from, to); };
const walk = (dir, fn) => fs.readdirSync(dir, { withFileTypes: true }).forEach((e) => {
  const p = path.join(dir, e.name);
  if (e.isDirectory()) walk(p, fn); else fn(p);
});

/* --- 本体（guide/・OGP画像は除く） --- */
walk(src, (p) => {
  const rel = path.relative(src, p);
  if (rel.startsWith('guide' + path.sep) || rel === 'ogp-v4.png' || rel === 'index.html') return;
  copy(p, path.join(out, rel));
});

/* --- アプリ用に足す部品（ブラウザ版のファイルは触らず、コピーにだけ当てる） --- */
{
  const mainPath = path.join(out, 'js', 'main.js');
  fs.writeFileSync(mainPath, addTransferHandler(addAdBreak(fs.readFileSync(mainPath, 'utf8'))));
  copy(path.join(appDir, 'web-addons', 'transfer.js'), path.join(out, 'js', 'transfer.js'));
}

/* --- 共通ファイル（親フォルダにあるもの）--- */
copy(path.join(repo, 'js', 'theme.js'), path.join(out, 'shared', 'theme.js'));
copy(path.join(repo, 'fonts', 'archivo-var.woff2'), path.join(out, 'fonts', 'archivo-var.woff2'));
/* フォント（SIL Open Font License）の使用許諾文を、フォントと一緒に入れる（再配布の条件） */
/* アプリに含まれるオープンソースの使用許諾文を集める（設定の下の「ライセンス」から、ゲームの中の窓で読める） */
{
  const nm = path.join(appDir, 'node_modules');
  const parts = [
    ['Capacitor (iOS)', path.join(nm, '@capacitor', 'ios', 'LICENSE')],
    ['@capacitor/app', path.join(nm, '@capacitor', 'app', 'LICENSE')],
    ['@capacitor/browser', path.join(nm, '@capacitor', 'browser', 'LICENSE')],
    ['@capacitor/splash-screen', path.join(nm, '@capacitor', 'splash-screen', 'LICENSE')],
    ['@capacitor/status-bar', path.join(nm, '@capacitor', 'status-bar', 'LICENSE')],
    ['@capacitor/filesystem', path.join(nm, '@capacitor', 'filesystem', 'LICENSE')],
    ['@capacitor/share', path.join(nm, '@capacitor', 'share', 'LICENSE')],
    ['@capacitor-community/admob', path.join(nm, '@capacitor-community', 'admob', 'LICENSE')],
    ['webview-native-ui/engine', path.join(appDir, 'native', 'licenses', 'webview-native-ui-engine-LICENSE.txt')],
    ['lz-string', path.join(appDir, 'native', 'licenses', 'lz-string-LICENSE.txt')],
    ['Archivo (font)', path.join(appDir, 'native', 'licenses', 'Archivo-OFL.txt')],
  ];
  const text = parts.map(([name, f]) => { must(fs.existsSync(f), 'ライセンス文が見つかりません: ' + f); return '■ ' + name + '\n\n' + fs.readFileSync(f, 'utf8').trim(); }).join('\n\n\n')
    + '\n\n\n■ Google Mobile Ads SDK / User Messaging Platform\n\nGoogle の利用規約に基づいて使用しています。https://developers.google.com/terms';
  fs.mkdirSync(path.join(out, 'native'), { recursive: true });
  fs.writeFileSync(path.join(out, 'native', 'licenses.js'), 'window.HS_LICENSES = ' + JSON.stringify(text) + ';\n');
}
copy(path.join(appDir, 'native', 'licenses', 'Archivo-OFL.txt'), path.join(out, 'fonts', 'Archivo-OFL.txt'));
copy(path.join(appDir, 'native', 'bridge.js'), path.join(out, 'native', 'bridge.js'));
copy(path.join(appDir, 'native', 'ads-config.js'), path.join(out, 'native', 'ads-config.js'));
copy(path.join(appDir, 'native', 'save-mirror.js'), path.join(out, 'native', 'save-mirror.js'));
copy(path.join(appDir, 'native', 'app.css'), path.join(out, 'native', 'app.css'));
fs.appendFileSync(path.join(out, 'native', 'app.css'), '\n' + fs.readFileSync(path.join(appDir, 'web-addons', 'addons.css'), 'utf8'));

/* --- 本番広告への切り替え（CI の本番ビルドだけ。リポジトリの設定は、いつもテスト広告のまま） ---
   HS_ADS_MODE=prod HS_BANNER_ID=ca-app-pub-…/… HS_INTERSTITIAL_ID=ca-app-pub-…/… node scripts/build-www.mjs */
if (process.env.HS_ADS_MODE === 'prod') {
  const idRe = /^ca-app-pub-\d{16}\/\d{10}$/;
  const b = process.env.HS_BANNER_ID || '', i = process.env.HS_INTERSTITIAL_ID || '';
  if (!idRe.test(b) || !idRe.test(i)) { console.error('build-www: 本番広告には、HS_BANNER_ID と HS_INTERSTITIAL_ID（ca-app-pub-…/…）が必要です'); process.exit(1); }
  const cfg = path.join(out, 'native', 'ads-config.js');
  let t = fs.readFileSync(cfg, 'utf8');
  t = t.replace(/^(\s*)useTestAds: true,/m, '$1useTestAds: false,')
    .replace(/(prod: \{\s*banner: )''(,\s*interstitial: )''/, "$1'" + b + "'$2'" + i + "'");
  must(t.includes(b) && /^\s*useTestAds: false,/m.test(t), '本番広告の設定を書き込めませんでした');
  fs.writeFileSync(cfg, t);
  console.log('build-www: 本番広告のビルドです');
} else {
  console.log('build-www: テスト広告のビルドです');
}

/* --- CSS：フォントの置き場所が違うので直す --- */
const cssPath = path.join(out, 'css', 'style.css');
fs.writeFileSync(cssPath, fs.readFileSync(cssPath, 'utf8').replace("url('../../fonts/archivo-var.woff2')", "url('../fonts/archivo-var.woff2')"));

/* --- index.html --- */
let html = fs.readFileSync(path.join(src, 'index.html'), 'utf8');

// AdSense
const before = html.length;
html = html.replace(/<script async src="https:\/\/pagead2\.googlesyndication\.com[^>]*>\s*<\/script>/g, '');
must(html.length < before, 'AdSense のタグが見つかりません（ブラウザ版の構造が変わった？）');
// 構造化データ・OGP・canonical・検索エンジン向けの記述
html = html.replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/g, '');
html = html.replace(/\s*<meta (property="og:|name="twitter:|name="robots"|name="description")[^>]*>/g, '');
html = html.replace(/\s*<link rel="canonical"[^>]*>/g, '');
html = addTransferHtml(html);
/* アプリでは「ブラウザで遊ぶ」前提の言い回しを、アプリに合う形に直す（ブラウザ版の文章はそのまま） */
const appWording = [
  ['データの引き継ぎ（ブラウザ版⇔アプリ版・バックアップ）', 'データの引き継ぎ（バックアップ・別の端末へ）'],
  ['登録は要らず、スマートフォンでもパソコンでも、ブラウザだけで無料で遊べます。', '登録は要らず、無料で遊べます。'],
  ['データは自分のブラウザに保存されるので、続きから遊べます。', 'データはこの端末に保存されるので、続きから遊べます。'],
];
html = html.replace(/<title>[^<]*<\/title>/, '<title>強奪高校野球</title>');
appWording.push(['    <a href="../contact.html">お問い合わせ</a>\n  </nav>', '    <a href="../contact.html">お問い合わせ</a>\n    <a href="#" id="app-licenses">ライセンス</a>\n  </nav>']);
for (const [a, b] of appWording) { must(html.includes(a), 'アプリ用に直す文が見つかりません: ' + a); html = html.replace(a, b); }
// 共通ファイルの置き場所
html = html.replace('<script src="../js/theme.js"></script>', '<script src="shared/theme.js"></script>');
// 楽天・AdSense の広告（ads.js）は読み込まない。.ad-slot は hidden のまま何も出ない
must(html.includes('<script src="../js/ads.js"></script>'), 'ads.js の読み込みが見つかりません');
html = html.replace('<script src="../js/ads.js"></script>', '');
// ← 部屋 のリンクは、アプリでは使えない（親サイトに出てしまう）
html = html.replace(/<a class="appbar__home" href="\.\.\/">[^<]*<\/a>/, '');
// アプリでは、サイト内の他のページへの案内（部屋トップ・コラム・チームメーカー）は外す。残すのは、遊び方・プライバシー・お問い合わせ
html = html.replace(/\s*<a href="\.\.\/">部屋トップ<\/a>/, '').replace(/\s*<a href="\.\.\/column\/">コラム<\/a>/, '');
html = html.replace(/\s*<p>\s*ゲームの作者による<a href="\.\.\/column\/">[\s\S]*?もあわせてどうぞ。\s*<\/p>/, '');
// 外のページへのリンクは、絶対URLにする（アプリ内ブラウザで開く）
html = html.replace(/href="\.\.\/column\/"/g, `href="${SITE}/column/"`)
  .replace(/href="\.\.\/team\/"/g, `href="${SITE}/team/"`)
  .replace(/href="\.\.\/privacy\.html"/g, `href="${SITE}/privacy.html"`)
  .replace(/href="\.\.\/contact\.html"/g, `href="${SITE}/contact.html"`)
  .replace(/href="\.\.\/"/g, `href="${SITE}/"`)
  .replace(/href="guide\/"/g, `href="${SITE}/highschool/guide/"`);
must(!/href="\.\.\//.test(html), '相対リンク(../)が残っています');
// アプリ専用の CSS と橋渡し（ゲーム本体のスクリプトより前に読ませる）
html = html.replace('<link rel="stylesheet" href="css/style.css">', '<link rel="stylesheet" href="css/style.css">\n  <link rel="stylesheet" href="native/app.css">');
html = html.replace('<script src="js/config.js"></script>', '<script src="native/ads-config.js"></script>\n<script src="native/licenses.js"></script>\n<script src="native/bridge.js"></script>\n<script src="js/config.js"></script>');
must(html.includes('native/bridge.js'), 'bridge.js を差し込めませんでした');
/* 保存データの控えを、アプリ専用の保存先（ファイル）にも置く。storage.js・cloud.js の後、main.js の前 */
must(html.includes('<script src="js/storage.js"></script>'), 'storage.js の読み込みが見つかりません');
html = html.replace('<script src="js/storage.js"></script>', '<script src="js/storage.js"></script>\n<script src="native/save-mirror.js"></script>');
// viewport：拡大縮小を止める（ゲームなので）
html = html.replace('content="width=device-width, initial-scale=1.0, viewport-fit=cover"', 'content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover"');
html = html.replace('<html lang="ja">', '<html lang="ja" class="is-app">');
fs.writeFileSync(path.join(out, 'index.html'), html);

/* --- 最後に、外の広告・アフィリエイトが残っていないか確かめる --- */
const bad = [];
walk(out, (p) => {
  if (!/\.(html|js|css)$/.test(p)) return;
  const t = fs.readFileSync(p, 'utf8');
  if (/googlesyndication|adsbygoogle|rakuten/i.test(t)) bad.push(path.relative(out, p));
});
must(bad.length === 0, 'アプリ版に外部広告の記述が残っています: ' + bad.join(', '));

let size = 0; walk(out, (p) => { size += fs.statSync(p).size; });
console.log('www/ を作りました（' + Math.round(size / 1024) + 'KB）');
