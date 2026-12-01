#!/usr/bin/env node
/**
 * App Store Connect の準備を確かめ、できることは自動でやる（GitHub Actions の「iOS setup check」から動かす）。
 *
 *   1. API キーで App Store Connect に入れるか（キー・Issuer ID・.p8 が正しいか）
 *   2. Bundle ID（capacitor.config.json の appId）が登録されているか。無ければ登録する
 *   3. App Store Connect に、その Bundle ID のアプリがあるか（アプリの作成は API ではできないので、無ければ案内を出す）
 *
 * 環境変数：ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_P8（.p8 の中身）
 * 秘密の値はログに出さない。
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const cfg = JSON.parse(fs.readFileSync(path.resolve(here, '..', 'capacitor.config.json'), 'utf8'));
const BUNDLE_ID = cfg.appId;
const BUNDLE_NAME = 'Godatsu Koukou Yakyu';
const { ASC_KEY_ID: kid, ASC_ISSUER_ID: iss, ASC_KEY_P8: p8 } = process.env;
const summary = process.env.GITHUB_STEP_SUMMARY;
const out = [];
const say = (line) => { console.log(line); out.push(line); };
const finish = (code) => { if (summary) fs.appendFileSync(summary, out.join('\n') + '\n'); process.exit(code); };

export function makeToken(keyId, issuerId, pem, now = Math.floor(Date.now() / 1000)) {
  const b64u = (b) => Buffer.from(b).toString('base64url');
  const head = b64u(JSON.stringify({ alg: 'ES256', kid: keyId, typ: 'JWT' }));
  const body = b64u(JSON.stringify({ iss: issuerId, iat: now, exp: now + 15 * 60, aud: 'appstoreconnect-v1' }));
  const sig = crypto.sign('sha256', Buffer.from(head + '.' + body), { key: pem, dsaEncoding: 'ieee-p1363' });
  return head + '.' + body + '.' + b64u(sig);
}

export async function api(token, method, url, body) {
  const res = await fetch('https://api.appstoreconnect.apple.com' + url, {
    method, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null; try { json = JSON.parse(text); } catch (e) { /* そのまま */ }
  return { status: res.status, json, text };
}
export const errText = (r) => (r.json && r.json.errors ? r.json.errors.map((e) => e.title + ': ' + e.detail).join(' / ') : r.text.slice(0, 300));

async function main() {
  say('## App Store Connect の準備の確認');
  say('');
  if (!kid || !iss || !p8) { say('❌ Secrets（ASC_KEY_ID / ASC_ISSUER_ID / ASC_KEY_P8）がそろっていません。'); finish(1); }
  if (!/BEGIN PRIVATE KEY/.test(p8)) { say('❌ ASC_KEY_P8 が .p8 ファイルの中身の形ではありません（-----BEGIN PRIVATE KEY----- から全部貼る）。'); finish(1); }
  let token;
  try { token = makeToken(kid, iss, p8); } catch (e) { say('❌ .p8 の鍵を読めませんでした（中身が途中で切れていないか）。'); finish(1); }

  // 1. 入れるか
  const me = await api(token, 'GET', '/v1/bundleIds?limit=1');
  if (me.status === 401) { say('❌ API キーで入れません（401）。キー ID・Issuer ID・.p8 の組み合わせを確かめてください。'); finish(1); }
  if (me.status === 403) { say('❌ API キーの権限が足りません（403）。キーのアクセス権を「Admin」にしてください。 ' + errText(me)); finish(1); }
  if (me.status !== 200) { say('❌ App Store Connect に問い合わせられませんでした（' + me.status + '）。 ' + errText(me)); finish(1); }
  say('✅ API キーで App Store Connect に入れました。');

  // 2. Bundle ID
  const q = await api(token, 'GET', '/v1/bundleIds?filter[identifier]=' + encodeURIComponent(BUNDLE_ID) + '&limit=200');
  const found = q.status === 200 && (q.json.data || []).find((d) => d.attributes && d.attributes.identifier === BUNDLE_ID);
  if (found) {
    say('✅ Bundle ID `' + BUNDLE_ID + '` は登録済みです。');
  } else {
    const c = await api(token, 'POST', '/v1/bundleIds', { data: { type: 'bundleIds', attributes: { identifier: BUNDLE_ID, name: BUNDLE_NAME, platform: 'IOS' } } });
    if (c.status === 201) say('✅ Bundle ID `' + BUNDLE_ID + '` を登録しました。');
    else { say('❌ Bundle ID を登録できませんでした（' + c.status + '）。 ' + errText(c)); finish(1); }
  }

  // 3. アプリ
  const a = await api(token, 'GET', '/v1/apps?filter[bundleId]=' + encodeURIComponent(BUNDLE_ID));
  if (a.status === 200 && (a.json.data || []).length) {
    say('✅ App Store Connect にアプリ「' + a.json.data[0].attributes.name + '」があります。TestFlight のビルドを動かせます。');
    finish(0);
  }
  say('⏳ App Store Connect に、まだアプリがありません。');
  say('   https://appstoreconnect.apple.com/apps の「＋」→「新規 App」で、バンドル ID に `' + BUNDLE_ID + '` を選んで作ってください（アプリの作成は API ではできません）。');
  finish(2);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch((e) => { say('❌ 予期しないエラー: ' + (e && e.message)); finish(1); });
