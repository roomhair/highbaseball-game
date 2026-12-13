/* ==================================================
   アプリ版だけ：保存データの控えを、アプリ専用の保存先（ファイル）にも置く

   ゲームの保存は、ブラウザ版と同じく画面の中の保存領域（localStorage）に書く。
   ただ iPhone では、本体の空きが少なくなったときなどに、この領域が
   消されることがある。そこで、保存のたびに同じ中身を、アプリの領域の
   ファイル（Library/hsbaseball-saves/）にも書いておく。ここはアプリを
   消さない限り残り、iPhone のバックアップにも入る。

   ・書く：ゲームが保存したら、少し間を置いて（まとめて）書く。アプリが裏に回るときは、すぐ書く。
     途中で止まっても壊れないよう、いったん別名で書いてから置き換える。
   ・戻す：起動のとき、画面の側にデータが無い（消えた）か、ファイルのほうが新しければ、
     ファイルから戻す（トップに「別の場所に残っていた記録を戻しました。」と出る）。
   ・データを消したときは、ファイルも消す。
   ・中身はゲームが保存したものをそのまま写す（縮めて保存したものは縮めたまま）。

   js/storage.js・js/cloud.js の後、js/main.js の前に読み込む（build-www.mjs が差し込む）。
   ファイルを扱う部品（@capacitor/filesystem）が無ければ、何もしない。
   ================================================== */
(function () {
  'use strict';
  var Cap = window.Capacitor;
  if (!Cap || typeof Cap.isNativePlatform !== 'function' || !Cap.isNativePlatform()) return;
  var FS = (Cap.Plugins && Cap.Plugins.Filesystem) || (typeof Cap.registerPlugin === 'function' ? Cap.registerPlugin('Filesystem') : null);
  if (!FS || typeof Storage === 'undefined' || typeof Cloud === 'undefined') return;

  var DIR = 'LIBRARY', ENC = 'utf8', FOLDER = 'hsbaseball-saves';
  var log = function () { try { console.log.apply(console, ['[SaveMirror]'].concat([].slice.call(arguments))); } catch (e) { /* 何もしない */ } };

  /* 写す鍵：データ1〜3の中身・保存時刻・プロ入りした選手の記録と、設定 */
  function keys() {
    var out = [];
    for (var n = 1; n <= CONFIG.SLOTS; n++) out.push(Storage.key(n), Storage.atKey(n), Storage.prosKey(n));
    out.push(CONFIG.SETTINGS_KEY);
    return out;
  }
  var fileOf = function (k) { return FOLDER + '/' + k + '.txt'; };
  var get = function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } };

  /* 最後にファイルへ書いた中身（同じなら書かない）。undefined＝まだ分からない */
  var last = {};
  var chain = Promise.resolve();
  var timer = null, ready = false, dirty = false;

  function writeKey(k, v) {
    var path = fileOf(k), tmp = path + '.tmp';
    /* 置き換え先が残っていると名前を変えられない作りもあるので、先に消す
       （その間に止まっても、読むときに別名のほうを探す） */
    return Promise.resolve(FS.writeFile({ path: tmp, data: v, directory: DIR, encoding: ENC, recursive: true }))
      .then(function () { return Promise.resolve(FS.deleteFile({ path: path, directory: DIR })).catch(function () { /* 無ければよい */ }); })
      .then(function () { return FS.rename({ from: tmp, to: path, directory: DIR, toDirectory: DIR }); })
      .then(function () { last[k] = v; });
  }
  function deleteKey(k) {
    return Promise.resolve(FS.deleteFile({ path: fileOf(k), directory: DIR }))
      .catch(function () { /* もう無い */ })
      .then(function () { last[k] = null; });
  }

  /** いまの中身を、変わった鍵だけファイルに書く。順番に（重ならないように） */
  function flush() {
    clearTimeout(timer); timer = null;
    if (!ready) { dirty = true; return chain; }
    chain = chain.then(function () {
      var ks = keys(), p = Promise.resolve();
      ks.forEach(function (k) {
        var v = get(k);
        if (v === last[k]) return;
        p = p.then(function () { return v == null ? deleteKey(k) : writeKey(k, v); })
          .catch(function (e) { log('書けませんでした', k, e && e.message); });
      });
      return p;
    });
    return chain;
  }
  function schedule() {
    if (timer) return;
    timer = setTimeout(flush, 1500);
  }

  function readPath(path) {
    return Promise.resolve(FS.readFile({ path: path, directory: DIR, encoding: ENC }))
      .then(function (r) { return r && typeof r.data === 'string' ? r.data : null; })
      .catch(function () { return null; });
  }
  /* 本体が無ければ、書いている途中で止まったときの別名（.tmp）を探す */
  function readKey(k) {
    return readPath(fileOf(k)).then(function (v) { return v != null ? v : readPath(fileOf(k) + '.tmp'); });
  }
  function put(k, v) {
    try { localStorage.setItem(k, v); return true; } catch (e) {
      try { Storage.squeeze(k); localStorage.setItem(k, v); return true; } catch (e2) { log('戻せませんでした', k); return false; }
    }
  }

  /** 起動のとき。ファイルのほうが新しい（または画面の側に無い）データを戻す。戻した数を返す */
  function restoreFiles() {
    var ks = keys(), files = {};
    return ks.reduce(function (p, k) {
      return p.then(function () { return readKey(k).then(function (v) { files[k] = v; last[k] = v; }); });
    }, Promise.resolve()).then(function () {
      var n = 0;
      for (var s = 1; s <= CONFIG.SLOTS; s++) {
        var sk = Storage.key(s), ak = Storage.atKey(s), pk = Storage.prosKey(s);
        var fSave = files[sk], here = get(sk);
        if (!fSave) continue;
        var fAt = +(files[ak] || 0), hAt = +(get(ak) || 0);
        if (here && hAt >= fAt) continue;          // 画面の側が同じか新しい
        if (put(sk, fSave)) {
          if (files[ak] != null) put(ak, files[ak]);
          if (files[pk] != null) put(pk, files[pk]);
          n++;
        }
      }
      /* プロ入りした選手の記録・設定は、画面の側に無いときだけ戻す */
      for (var t = 1; t <= CONFIG.SLOTS; t++) {
        var pk2 = Storage.prosKey(t);
        if (files[pk2] != null && get(pk2) == null && get(Storage.key(t)) != null) put(pk2, files[pk2]);
      }
      if (files[CONFIG.SETTINGS_KEY] != null && get(CONFIG.SETTINGS_KEY) == null) put(CONFIG.SETTINGS_KEY, files[CONFIG.SETTINGS_KEY]);
      ready = true;
      flush();                                       // 初めて使うときは、いまの中身をまるごと書いておく
      return n;
    }).catch(function (e) { log('読めませんでした', e && e.message); ready = true; flush(); return 0; });
  }

  /* ---------- ゲームの保存に、つなぐ ---------- */
  var orig = { push: Cloud.push, wipe: Cloud.wipe, restore: Cloud.restore };
  Cloud.push = function (slot, raw) { schedule(); return orig.push.apply(Cloud, arguments); };
  Cloud.wipe = function (slot) { schedule(); return orig.wipe.apply(Cloud, arguments); };
  Cloud.restore = function () {
    return Promise.resolve(orig.restore.apply(Cloud, arguments)).catch(function () { return 0; })
      .then(function (a) { return restoreFiles().then(function (b) { return (a || 0) + b; }); });
  };
  ['savePros', 'copyPros', 'saveSettings', 'rawSet', 'remove'].forEach(function (name) {
    var f = Storage[name];
    if (typeof f !== 'function') return;
    Storage[name] = function () { try { return f.apply(Storage, arguments); } finally { schedule(); } };
  });
  /* 裏に回る・閉じるときは、ゲームが保存し終わってから、すぐ書く */
  var now = function () { setTimeout(flush, 0); };
  window.addEventListener('pagehide', now);
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') now(); });

  window.HSSaveMirror = { flush: flush, restore: restoreFiles, __last: last };
})();
