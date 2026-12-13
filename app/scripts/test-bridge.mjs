#!/usr/bin/env node
/**
 * bridge.js（広告・アプリの橋渡し）の動作確認。実機ではなく、ブラウザ（Playwright）に
 * 「ネイティブのふりをする部品（モック）」を差し込んで、呼ばれ方を確かめる。
 *   npm run build:www && node scripts/test-bridge.mjs
 * 確かめること：起動の順序（同意→追跡確認→初期化）／バナーを出す画面・隠す画面／全画面広告の頻度／
 *   広告が失敗してもゲームが止まらない／外のリンクをアプリ内ブラウザで開く／アプリが裏に回ったら保存する
 * 実機（本物のAdMob・Apple）での確認の代わりにはならない。
 */
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
let playwright;
/* ブラウザが入っている Playwright を使う（この環境では、共通の場所に入っているもの。無ければ、npm で入れたもの） */
try { playwright = require('/opt/node22/lib/node_modules/playwright'); } catch (e) { playwright = require('playwright'); }
const { chromium } = playwright;
const here = path.dirname(fileURLToPath(import.meta.url));
const www = path.resolve(here, '..', 'www', 'index.html');

let fails = 0;
const ok = (cond, msg) => { console.log((cond ? '  OK   ' : '  NG   ') + msg); if (!cond) fails++; };

/* ページに差し込む、ネイティブのふりをする部品 */
const MOCK = (opts) => `
(function(){
  var o = ${JSON.stringify(opts)};
  var calls = [], listeners = {};
  window.__calls = calls; window.__fire = function(ev, data){ (listeners[ev]||[]).forEach(function(f){ f(data); }); };
  var rec = function(name, impl){ return function(a){ calls.push([name, a]); return impl ? impl(a) : Promise.resolve(); }; };
  var AdMob = {
    requestConsentInfo: rec('requestConsentInfo', function(){ return Promise.resolve(o.consent || { status:'NOT_REQUIRED', canRequestAds:true, isConsentFormAvailable:false }); }),
    showConsentForm: rec('showConsentForm', function(){ return Promise.resolve({ status:'OBTAINED', canRequestAds:true, privacyOptionsRequirementStatus: (o.consent||{}).privacyOptionsRequirementStatus }); }),
    showPrivacyOptionsForm: rec('showPrivacyOptionsForm'),
    trackingAuthorizationStatus: rec('trackingAuthorizationStatus', function(){ return Promise.resolve({ status:'notDetermined' }); }),
    requestTrackingAuthorization: rec('requestTrackingAuthorization'),
    initialize: rec('initialize', function(){ return o.initFail ? Promise.reject(new Error('init failed')) : Promise.resolve(); }),
    showBanner: rec('showBanner'), hideBanner: rec('hideBanner'), resumeBanner: rec('resumeBanner'),
    prepareInterstitial: rec('prepareInterstitial', function(){ return o.prepareFail ? Promise.reject(new Error('no fill')) : Promise.resolve({ adUnitId: 'x' }); }),
    showInterstitial: rec('showInterstitial', function(){ return o.showHang ? new Promise(function(){}) : Promise.resolve(); }),
    addListener: function(ev, fn){ (listeners[ev] = listeners[ev] || []).push(fn); return Promise.resolve({ remove: function(){ listeners[ev] = (listeners[ev]||[]).filter(function(f){ return f !== fn; }); } }); }
  };
  var Browser = { open: rec('Browser.open') };
  var App = { addListener: function(ev, fn){ (listeners['app:'+ev] = listeners['app:'+ev] || []).push(fn); return Promise.resolve({ remove: function(){} }); } };
  var SplashScreen = { hide: rec('Splash.hide') }, StatusBar = { setStyle: rec('StatusBar.setStyle') };
  var Filesystem = { writeFile: rec('FS.writeFile', function(a){ return Promise.resolve({ uri: 'file:///cache/' + a.path }); }) };
  var Share = { share: rec('Share.share', function(){ return o.shareCancel ? Promise.reject(new Error('Share canceled')) : Promise.resolve({}); }) };
  window.Capacitor = { isNativePlatform: function(){ return true; }, Plugins: { AdMob: AdMob, Browser: Browser, App: App, SplashScreen: SplashScreen, StatusBar: StatusBar, Filesystem: Filesystem, Share: Share } };
  window.__pagehide = 0; window.addEventListener('pagehide', function(){ window.__pagehide++; });
})();`;

async function open(browser, opts, cfgPatch) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  const errs = [], external = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('request', (r) => { const u = r.url(); if (/^https?:/.test(u)) external.push(u); });
  await page.addInitScript(MOCK(opts || {}));
  if (cfgPatch) await page.addInitScript(cfgPatch);
  await page.goto(pathToFileURL(www).href);
  await page.waitForTimeout(1800);
  return { page, errs, external, ctx };
}
const names = (calls) => calls.map((c) => c[0]);
/* 全画面広告は既定で出さない設定。仕組みそのものの確認では、テストの中だけ有効にする */
const WITH_INT = 'Object.defineProperty(window,"HS_ADS_CONFIG",{configurable:true,set(v){v.interstitial.enabled=true;Object.defineProperty(window,"HS_ADS_CONFIG",{value:v,writable:true,configurable:true});},get(){return undefined}});';

(async () => {
  const browser = await chromium.launch();

  console.log('1) 起動の順序（同意→追跡確認→初期化→全画面広告の準備→バナー）');
  {
    const { page, errs, external } = await open(browser, {}, WITH_INT);
    const calls = await page.evaluate(() => window.__calls);
    const n = names(calls);
    ok(n.indexOf('requestConsentInfo') < n.indexOf('trackingAuthorizationStatus') && n.indexOf('trackingAuthorizationStatus') < n.indexOf('requestTrackingAuthorization') && n.indexOf('requestTrackingAuthorization') < n.indexOf('initialize'), '順序: ' + n.slice(0, 8).join(' → '));
    ok(n.includes('prepareInterstitial'), '全画面広告を準備した');
    const banner = calls.find((c) => c[0] === 'showBanner');
    ok(!!banner && banner[1].isTesting === true && /3940256099942544/.test(banner[1].adId), 'トップでバナーを出した（テスト広告のID・isTesting）');
    ok(banner && banner[1].position === 'BOTTOM_CENTER' && banner[1].adSize === 'ADAPTIVE_BANNER', '画面の下・アダプティブ');
    ok(n.includes('Splash.hide'), 'スプラッシュを閉じた');
    ok(errs.length === 0, 'ページのエラーなし ' + JSON.stringify(errs));
    ok(external.length === 0, '外部への通信なし（AdSense・楽天が入っていない） ' + JSON.stringify(external.slice(0, 3)));
    ok(await page.evaluate(() => document.documentElement.classList.contains('is-app') && !document.querySelector('a[href^="../"]')), 'アプリ用の見た目で、相対リンクが残っていない');
  }

  console.log('1b) 既定の設定：全画面広告は出さない（操作を止める広告は入れない）');
  {
    const { page } = await open(browser);
    await page.evaluate(() => { const s = window.HSNative.__state; s.started -= 3600000; s.weight = 99; });
    const c = await page.evaluate(() => new Promise((res) => { let n = 0; window.HSNative.adBreak('season', () => { n++; }); setTimeout(() => res(n), 100); }));
    const n = names(await page.evaluate(() => window.__calls));
    ok(c === 1 && !n.includes('prepareInterstitial') && !n.includes('showInterstitial'), '全画面広告を準備も表示もせず、すぐ続きへ進む');
    ok(n.includes('showBanner'), 'バナーは出す');
  }

  console.log('2) バナー：出さない画面・ダイアログのとき消す');
  {
    const { page } = await open(browser);
    const before = (await page.evaluate(() => window.__calls)).filter((c) => c[0] === 'showBanner').length;
    // 新しく始める → 選択画面（バナーの対象外）
    await page.click('[data-new="1"]');
    await page.waitForTimeout(500);
    const act = await page.locator('.screen.is-active').first().getAttribute('id');
    const c1 = names(await page.evaluate(() => window.__calls));
    ok(act === 'screen-pick' && c1.filter((x) => x === 'hideBanner').length >= 1, '選択画面(' + act + ')ではバナーを隠した');
    // 家に戻る → トップに戻ると再表示
    await page.click('#btn-home');
    await page.waitForTimeout(600);
    const c2 = names(await page.evaluate(() => window.__calls));
    ok(c2.filter((x) => x === 'resumeBanner').length >= 1, 'トップに戻るとバナーを再表示した');
    // ダイアログ（info の中のモーダル等）：メニュー→セーブ（保存するものが無いと出ないので、設定の確認ダイアログを使う）
    await page.evaluate(() => { document.getElementById('modal').hidden = false; });
    await page.waitForTimeout(400);
    const c3 = names(await page.evaluate(() => window.__calls));
    ok(c3.filter((x) => x === 'hideBanner').length >= 2, 'ダイアログが開いているあいだはバナーを隠した');
    ok(before === 1, 'バナーの作成は1回だけ（あとは隠す・再表示）');
  }

  console.log('2b) 画面いっぱいの演出のあいだはバナーを隠す（誤タップ防止）');
  {
    const { page } = await open(browser);
    const h0 = names(await page.evaluate(() => window.__calls)).filter((x) => x === 'hideBanner').length;
    await page.evaluate(() => { const d = document.createElement('div'); d.className = 'pcine'; document.body.appendChild(d); });
    await page.waitForTimeout(300);
    const h1 = names(await page.evaluate(() => window.__calls)).filter((x) => x === 'hideBanner').length;
    ok(h1 > h0, '強奪の演出が出たら、バナーを隠した');
    await page.evaluate(() => document.querySelector('.pcine').remove());
    await page.waitForTimeout(300);
    ok(names(await page.evaluate(() => window.__calls)).includes('resumeBanner'), '演出が終わったら、バナーを戻した');
    await page.evaluate(() => { document.getElementById('curtain').hidden = false; });
    await page.waitForTimeout(300);
    const h2 = names(await page.evaluate(() => window.__calls)).filter((x) => x === 'hideBanner').length;
    ok(h2 > h1, '開幕の幕が出たら、バナーを隠した');
  }

  console.log('3) 全画面広告の頻度');
  {
    const { page } = await open(browser, {}, WITH_INT);
    const run = async (kind) => page.evaluate((k) => new Promise((res) => { let called = 0; window.HSNative.adBreak(k, () => { called++; }); setTimeout(() => res(called), 50); }), kind);
    // 起動直後（最短時間に届かない）は出さない。続きへは進む
    let called = await run('season');
    let shown = (await page.evaluate(() => window.__calls)).filter((c) => c[0] === 'showInterstitial').length;
    ok(called === 1 && shown === 0, '起動直後は出さず、続きへ進んだ');
    // 時間を進める（セッションの開始を、ずっと前にする）
    await page.evaluate(() => { window.HSNative.__state.started -= 10 * 60 * 1000; window.HSNative.__state.weight = 0; });
    // game 2回では出ない（重み1+1<3）→ 3回目で出る
    called = await run('game'); called += await run('game');
    shown = (await page.evaluate(() => window.__calls)).filter((c) => c[0] === 'showInterstitial').length;
    ok(called === 2 && shown === 0, '試合の結果2回では、まだ出さない');
    // 3回目：出る。広告が閉じるまで続きへ進まない
    const p3 = page.evaluate(() => new Promise((res) => { let called = 0; window.HSNative.adBreak('game', () => { called++; res('continued'); }); setTimeout(() => res(called === 0 ? 'waiting' : 'continued'), 300); }));
    ok((await p3) === 'waiting', '3回目は広告を出し、閉じるまで続きへ進まない');
    await page.evaluate(() => window.__fire('interstitialAdDismissed'));
    await page.waitForTimeout(100);
    ok(await page.evaluate(() => window.HSNative.__state.showing === false), '閉じたら続きへ進んだ（広告表示中の状態が戻る）');
    // すぐ次の区間（最短の間隔に届かない）は出さない
    await page.evaluate(() => { window.HSNative.__state.weight = 0; window.HSNative.__state.interstitialReady = true; });
    called = await run('season');
    shown = (await page.evaluate(() => window.__calls)).filter((c) => c[0] === 'showInterstitial').length;
    ok(called === 1 && shown === 1, '直後の大会終わりでも、間隔が足りないので出さない（合計1回のまま）');
    // 間隔を空けると、season（重み3）1回で出る
    await page.evaluate(() => { window.HSNative.__state.lastShownAt -= 10 * 60 * 1000; window.HSNative.__state.interstitialReady = true; });
    await page.evaluate(() => { window.HSNative.adBreak('season', () => {}); });
    await page.waitForTimeout(100);
    shown = (await page.evaluate(() => window.__calls)).filter((c) => c[0] === 'showInterstitial').length;
    ok(shown === 2, '間隔を空けると、大会の終わり1回で出る');
    await page.evaluate(() => window.__fire('interstitialAdFailedToShow'));
    // 上限
    await page.evaluate(() => { const s = window.HSNative.__state; s.shownCount = 6; s.lastShownAt = 0; s.weight = 9; s.interstitialReady = true; });
    called = await run('season');
    shown = (await page.evaluate(() => window.__calls)).filter((c) => c[0] === 'showInterstitial').length;
    ok(called === 1 && shown === 2, '1回の起動の上限に達したら出さない');
  }

  console.log('4) 広告が壊れても、ゲームは止まらない');
  {
    const { page, errs } = await open(browser, { initFail: true });
    const called = await page.evaluate(() => new Promise((res) => { let c = 0; window.HSNative.adBreak('season', () => { c++; }); setTimeout(() => res(c), 50); }));
    ok(called === 1, '初期化に失敗しても adBreak は続きへ進む');
    ok(errs.length === 0 && (await page.locator('.slot').count()) === 3, 'ゲーム（データ選択）は普通に表示されている');
    const b = names(await page.evaluate(() => window.__calls));
    ok(!b.includes('showBanner'), '初期化に失敗したときはバナーを出さない');
  }
  {
    const { page } = await open(browser, { showHang: true }, WITH_INT);
    await page.evaluate(() => { const s = window.HSNative.__state; s.started -= 3600000; s.weight = 9; s.interstitialReady = true; });
    const r = await page.evaluate(() => new Promise((res) => { window.HSNative.adBreak('season', () => res('continued')); setTimeout(() => res('hung'), 1500); }));
    ok(r === 'hung', '（参考）広告から返事が来ないときは、見張り時間（既定120秒）で続きへ進む設計');
  }
  {
    const { page } = await open(browser, {}, WITH_INT);
    await page.evaluate(() => { const s = window.HSNative.__state; s.started -= 3600000; s.weight = 9; s.interstitialReady = true; });
    const c = await page.evaluate(() => new Promise((res) => {
      let n = 0;
      window.HSNative.adBreak('game', () => { n++; });
      window.HSNative.adBreak('game', () => { n++; });   // 広告が開く前に、もう一度押された
      setTimeout(() => { window.__fire('interstitialAdDismissed'); setTimeout(() => res(n), 100); }, 100);
    }));
    ok(c === 1, '広告の表示中に「次へ」を二度押しても、ゲームは1回だけ進む（' + c + '回）');
  }
  {
    const { page } = await open(browser, { consent: { status: 'REQUIRED', canRequestAds: false, isConsentFormAvailable: true } });
    const n = names(await page.evaluate(() => window.__calls));
    ok(n.includes('showConsentForm') && n.includes('initialize'), '同意が必要な地域では、同意の画面を出してから初期化する');
  }
  {
    const { page } = await open(browser, { consent: { status: 'REQUIRED', canRequestAds: false, isConsentFormAvailable: false } });
    // showConsentForm のモックが canRequestAds:true を返す前に、フォームが無い場合
    const n = names(await page.evaluate(() => window.__calls));
    ok(!n.includes('initialize') && !n.includes('showBanner'), '同意が得られない（フォームも出せない）ときは、広告を出さない');
  }
  {
    const { page } = await open(browser, {}, 'window.HS_ADS_CONFIG_PATCH = 1;');
    const ids = await page.evaluate(() => window.HSNative.__internals.adIds());
    ok(ids.test === true, '既定はテスト広告');
  }

  console.log('5) 本番設定の安全装置');
  {
    const patch = 'Object.defineProperty(window,"HS_ADS_CONFIG",{configurable:true,set(v){v.useTestAds=false;Object.defineProperty(window,"HS_ADS_CONFIG",{value:v,writable:true,configurable:true});},get(){return undefined}});';
    const { page } = await open(browser, {}, patch);
    const n = names(await page.evaluate(() => window.__calls));
    ok(!n.includes('initialize') && !n.includes('showBanner') && !n.includes('prepareInterstitial'), '本番にしても、本番IDが空のあいだは広告を出さない');
  }

  console.log('6) 外のリンク・アプリの中断');
  {
    const { page } = await open(browser);
    await page.evaluate(() => { const a = document.createElement('a'); a.href = 'https://roomhaird.com/privacy.html'; a.textContent = 'x'; a.id = 'tl'; document.body.appendChild(a); });
    await page.click('#tl');
    const calls = await page.evaluate(() => window.__calls);
    ok(calls.some((c) => c[0] === 'Browser.open' && /privacy\.html/.test(c[1].url)), '外のリンクはアプリ内ブラウザで開く');
    const before = await page.evaluate(() => window.__pagehide);
    await page.evaluate(() => window.__fire('app:appStateChange', { isActive: false }));
    ok((await page.evaluate(() => window.__pagehide)) === before + 1, 'アプリが裏に回ったら、ゲームに保存させる（pagehide）');
  }

  console.log('7) 広告の同意を、あとから変える入口（EU など）');
  {
    const a = await open(browser);
    ok(await a.page.evaluate(() => !document.getElementById('btn-ad-privacy')), '必要ない地域では、設定にボタンを出さない');
    const { page, errs } = await open(browser, { consent: { status: 'OBTAINED', canRequestAds: true, isConsentFormAvailable: true, privacyOptionsRequirementStatus: 'REQUIRED' } });
    ok(await page.evaluate(() => !!document.querySelector('#screen-settings #btn-ad-privacy')), '必要な地域では、設定画面にボタンを出す');
    await page.evaluate(() => document.getElementById('btn-ad-privacy').click());
    await page.waitForTimeout(200);
    ok(names(await page.evaluate(() => window.__calls)).includes('showPrivacyOptionsForm'), 'ボタンでプライバシー設定の画面を開く');
    ok(errs.length === 0, 'ページのエラーなし ' + JSON.stringify(errs));
  }

  console.log('8) ライセンスの表示');
  {
    const { page, errs } = await open(browser);
    await page.click('#app-licenses');
    await page.waitForTimeout(300);
    const r = await page.evaluate(() => ({ open: !document.getElementById('modal').hidden, txt: document.getElementById('modal-body').textContent, url: location.href }));
    ok(r.open && /MIT License/.test(r.txt) && /Archivo/.test(r.txt) && /SIL Open Font License/.test(r.txt), 'フッターの「ライセンス」で、使用許諾文をゲームの中の窓に出す');
    ok(errs.length === 0, 'ページのエラーなし ' + JSON.stringify(errs));
  }

  console.log('9) 結果画像の共有・保存は、iPhone の共有シートで');
  for (const cancel of [false, true]) {
    const { page, errs } = await open(browser, { shareCancel: cancel });
    const r = await page.evaluate(async () => {
      const fake = { team: { name: '青嵐学院', batters: [], pitchers: [] }, tour: { kind: 'local' },
        lastResult: { win: true, last: false, tourName: '夏の県大会', round: '1回戦', myRuns: 5, opRuns: 2, oppName: '月影総合', extraLines: [] } };
      Share.preview(fake, null, 'save');
      document.getElementById('sh-save').click();
      await new Promise((res) => setTimeout(res, 300));
      document.getElementById('sh-share').click();
      await new Promise((res) => setTimeout(res, 300));
      const c = window.__calls;
      const w = c.filter((x) => x[0] === 'FS.writeFile'), sh = c.filter((x) => x[0] === 'Share.share');
      return { w: w.length, dir: w[0] && w[0][1].directory, b64: w[0] && /^iVBOR/.test(w[0][1].data), sh: sh.map((x) => x[1]), toast: (document.getElementById('toast') || {}).textContent || '' };
    });
    if (!cancel) {
      ok(r.w === 2 && r.dir === 'CACHE' && r.b64, '画像（PNG）をアプリの一時フォルダに書く');
      ok(r.sh.length === 2 && r.sh[0].files && /\.png$/.test(r.sh[0].files[0]) && !r.sh[0].text, '「保存」は画像だけを共有シートに渡す（「画像を保存」が出る）');
      ok(r.sh[1] && /強奪高校野球で/.test(r.sh[1].text || '') && /roomhaird\.com/.test(r.sh[1].text || ''), '「共有」は画像に文章とURLを添える');
    } else ok(!/共有できませんでした/.test(r.toast), '共有シートを自分で閉じたときは、エラーを出さない');
    ok(errs.length === 0, 'ページのエラーなし ' + JSON.stringify(errs));
  }

  await browser.close();
  console.log(fails ? '\n失敗: ' + fails + ' 件' : '\nすべて成功');
  process.exit(fails ? 1 : 0);
})();
