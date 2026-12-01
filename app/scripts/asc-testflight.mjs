#!/usr/bin/env node
/**
 * TestFlight の内部テストを用意する（GitHub Actions の「iOS TestFlight testers」から動かす）。
 *   1. 内部テストのグループ「自分」を作る（すべてのビルドを自動で配る設定）。あればそれを使う
 *   2. アカウント所有者（あなた）を、そのグループのテスターにする → 招待メールが届く
 *   3. いちばん新しいビルドを、そのグループに入れる
 *
 * このリポジトリは公開なので、ログにメールアドレスや名前は出さない。
 * 環境変数：ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_P8
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeToken, api, errText } from './asc-setup.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const BUNDLE_ID = JSON.parse(fs.readFileSync(path.resolve(here, '..', 'capacitor.config.json'), 'utf8')).appId;
const GROUP = '自分';
const summary = process.env.GITHUB_STEP_SUMMARY;
const out = [];
const say = (s) => { console.log(s); out.push(s); };
const finish = (code) => { if (summary) fs.appendFileSync(summary, out.join('\n') + '\n'); process.exit(code); };

async function main() {
  say('## TestFlight の内部テストの用意');
  say('');
  const { ASC_KEY_ID: kid, ASC_ISSUER_ID: iss, ASC_KEY_P8: p8 } = process.env;
  if (!kid || !iss || !p8) { say('❌ Secrets がそろっていません。'); finish(1); }
  const t = makeToken(kid, iss, p8);

  const a = await api(t, 'GET', '/v1/apps?filter[bundleId]=' + encodeURIComponent(BUNDLE_ID));
  const app = a.status === 200 && (a.json.data || [])[0];
  if (!app) { say('❌ App Store Connect にアプリが見つかりません（' + a.status + '）。 ' + errText(a)); finish(1); }

  // 1. グループ
  const gs = await api(t, 'GET', '/v1/apps/' + app.id + '/betaGroups?limit=200');
  if (gs.status !== 200) { say('❌ テストのグループを読めませんでした（' + gs.status + '）。 ' + errText(gs)); finish(1); }
  let group = (gs.json.data || []).find((g) => g.attributes.isInternalGroup && g.attributes.name === GROUP)
    || (gs.json.data || []).find((g) => g.attributes.isInternalGroup);
  if (group) say('✅ 内部テストのグループ「' + group.attributes.name + '」があります。');
  else {
    const c = await api(t, 'POST', '/v1/betaGroups', { data: { type: 'betaGroups',
      attributes: { name: GROUP, isInternalGroup: true, hasAccessToAllBuilds: true },
      relationships: { app: { data: { type: 'apps', id: app.id } } } } });
    if (c.status !== 201) { say('❌ グループを作れませんでした（' + c.status + '）。 ' + errText(c)); finish(1); }
    group = c.json.data;
    say('✅ 内部テストのグループ「' + GROUP + '」を作りました（ビルドは自動で配られます）。');
  }

  // 2. テスター（アカウント所有者）
  const us = await api(t, 'GET', '/v1/users?limit=50');
  if (us.status !== 200) { say('❌ ユーザーの一覧を読めませんでした（' + us.status + '）。 ' + errText(us)); finish(1); }
  const owner = (us.json.data || []).find((u) => (u.attributes.roles || []).includes('ACCOUNT_HOLDER')) || (us.json.data || [])[0];
  if (!owner) { say('❌ アカウント所有者が見つかりません。'); finish(1); }
  const email = owner.attributes.username;
  const mine = await api(t, 'GET', '/v1/betaGroups/' + group.id + '/betaTesters?limit=200');
  const already = mine.status === 200 && (mine.json.data || []).some((b) => (b.attributes.email || '').toLowerCase() === String(email).toLowerCase());
  if (already) say('✅ あなたは、すでにテスターに入っています。');
  else {
    const c = await api(t, 'POST', '/v1/betaTesters', { data: { type: 'betaTesters',
      attributes: { email, firstName: owner.attributes.firstName || '', lastName: owner.attributes.lastName || '' },
      relationships: { betaGroups: { data: [{ type: 'betaGroups', id: group.id }] } } } });
    if (c.status === 201) say('✅ あなたをテスターに追加しました。招待メールが届きます。');
    else if (c.status === 409) {
      // テスターとしては登録済み → グループに入れる
      const f = await api(t, 'GET', '/v1/betaTesters?filter[email]=' + encodeURIComponent(email) + '&limit=1');
      const id = f.status === 200 && (f.json.data || [])[0] && f.json.data[0].id;
      const r = id ? await api(t, 'POST', '/v1/betaGroups/' + group.id + '/relationships/betaTesters', { data: [{ type: 'betaTesters', id }] }) : { status: 0, text: '' };
      if (r.status === 204) say('✅ あなたをグループに追加しました。');
      else { say('❌ テスターを追加できませんでした（' + r.status + '）。 ' + errText(r)); finish(1); }
    } else { say('❌ テスターを追加できませんでした（' + c.status + '）。 ' + errText(c)); finish(1); }
  }

  // 3. ビルド
  const bs = await api(t, 'GET', '/v1/builds?filter[app]=' + app.id + '&sort=-uploadedDate&limit=1');
  const build = bs.status === 200 && (bs.json.data || [])[0];
  if (!build) { say('⏳ ビルドがまだ見つかりません。'); finish(0); }
  const r = await api(t, 'POST', '/v1/betaGroups/' + group.id + '/relationships/builds', { data: [{ type: 'builds', id: build.id }] });
  if (r.status === 204) say('✅ ビルド ' + build.attributes.version + ' をグループに入れました。');
  else say('ℹ️ ビルド ' + build.attributes.version + ' は、すべてのビルドを配る設定で届きます（' + r.status + '）。');
  say('');
  say('iPhone の「TestFlight」アプリを開くか、届いた招待メールの「View in TestFlight」から、インストールしてください。');
  finish(0);
}

main().catch((e) => { say('❌ 予期しないエラー: ' + (e && e.message)); finish(1); });
