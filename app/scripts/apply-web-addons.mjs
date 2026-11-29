#!/usr/bin/env node
/**
 * ブラウザ版（highschool/）に、「データの引き継ぎ」と「アプリ版の案内」を足す。
 *
 * ★ 勝手に実行しない。ブラウザ版を変えてよいと、あなたが許可したときだけ実行する。
 *   node scripts/apply-web-addons.mjs --target ../highschool [--no-promo]
 *   （--target に別のフォルダを渡すと、そのフォルダのコピーにだけ当てる。確認用）
 * 何度実行しても同じ結果になる。足すもの：
 *   ・js/transfer.js と、トップの「データの引き継ぎ」のリンク（main.js に結び付けを1行）
 *   ・js/app-promo.js（App Store の URL を入れるまで何も出ない）
 *   ・style.css の末尾に、上の2つの見た目
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { addTransferHandler, addTransferHtml, addPromoHtml } from './lib/transforms.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const appDir = path.resolve(here, '..');
const args = process.argv.slice(2);
const ti = args.indexOf('--target');
if (ti < 0 || !args[ti + 1]) { console.error('--target <highschool のフォルダ> が必要です（ブラウザ版そのものに当てるのは、許可があったときだけ）'); process.exit(1); }
const target = path.resolve(process.cwd(), args[ti + 1]);
const promo = !args.includes('--no-promo');

const rw = (rel, fn) => { const p = path.join(target, rel); fs.writeFileSync(p, fn(fs.readFileSync(p, 'utf8'))); };
rw('js/main.js', addTransferHandler);
rw('index.html', (h) => (promo ? addPromoHtml(addTransferHtml(h)) : addTransferHtml(h)));
fs.copyFileSync(path.join(appDir, 'web-addons', 'transfer.js'), path.join(target, 'js', 'transfer.js'));
if (promo) fs.copyFileSync(path.join(appDir, 'web-addons', 'app-promo.js'), path.join(target, 'js', 'app-promo.js'));
const css = fs.readFileSync(path.join(appDir, 'web-addons', 'addons.css'), 'utf8');
rw('css/style.css', (c) => (c.includes('/* データの引き継ぎ */') ? c : c + '\n' + css));
console.log('足しました: ' + target);
