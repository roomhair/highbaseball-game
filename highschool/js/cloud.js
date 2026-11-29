/* ==================================================
   高校野球  cloud.js

   消えない保存先。データ1〜3それぞれに用意する。

   ふだん（本番サイト）は localStorage だけで足りる。
   ただし公開版は claude.ai の中の枠（iframe）で動くので、
   ブラウザによっては「よその組み込み」の保存領域として扱われ、
   しばらく放っておくと丸ごと捨てられてしまう。
   1時間ほど離席しただけで最初からになるのはこれが理由。

   そこで、枠の中で動いているときだけ、同じ中身をサーバー側にも
   置いておき、起動時にブラウザ側が空（または古い）なら書き戻す。
   本番サイトには window.claude が無いので、ここは丸ごと何もしない。
   ================================================== */
'use strict';

const Cloud = (() => {

  let ready = null;      // 保存先を探す約束（一度だけ）
  const sent = {}, sending = {}, pending = {}, timers = {};

  /** 動いている場所に保存先があるか調べる。無ければ null */
  function find() {
    if (ready) return ready;
    ready = (async () => {
      try {
        if (typeof window === 'undefined' || !window.claude ||
            typeof window.claude.use !== 'function') return null;
        const db = await window.claude.use('db');
        if (!db) return null;
        /* 人ごとに別の場所へ。同じ紹介を開いた別の人と混ざらないようにする。
           誰か分からないときは、みんなで1つの場所を使う */
        let base = 'saves/shared-';
        let legacy = 'saves/main';
        try {
          const user = await window.claude.use('user');
          const id = user && await user.id();
          if (id) { base = 'data/users/' + id + '/'; legacy = 'data/users/' + id + '/save'; }
        } catch (e) { /* 分からなければ共通の場所のまま */ }
        return { db, base, legacy };
      } catch (e) {
        return null;
      }
    })();
    return ready;
  }

  /** 保存できる場所があるか（画面の案内に使う） */
  async function available() { return !!(await find()); }

  /* 1つの文書は256KiBまでなので、長い保存は分けて置く（日本語は1文字3バイトになりうる） */
  const CHUNK = 60000;
  const ref = (r, slot, part) => r.db.doc(r.base + 'slot' + slot + (part == null ? '' : 'p' + part));

  async function writeAll(r, slot, raw) {
    const n = Math.ceil(raw.length / CHUNK);
    for (let i = 0; i < n; i++) await ref(r, slot, i).set({ s: raw.slice(i * CHUNK, (i + 1) * CHUNK) });
    await ref(r, slot).set({ n, at: Date.now(), len: raw.length });
  }

  async function readAll(r, slot) {
    const head = await ref(r, slot).get();
    if (!head.exists) return null;
    const d = head.data() || {};
    let raw = '';
    for (let i = 0; i < (d.n || 0); i++) {
      const c = await ref(r, slot, i).get();
      if (!c.exists) return null;
      raw += (c.data() || {}).s || '';
    }
    if (d.len && raw.length !== d.len) return null;
    return { raw, at: d.at || 0 };
  }

  /** 1操作ごとに保存が走るので、少し間を置いてまとめて送る */
  function push(slot, raw) {
    pending[slot] = raw;
    clearTimeout(timers[slot]);
    timers[slot] = setTimeout(() => flush(slot), 2500);
    return true;
  }

  async function flush(slot) {
    const r = await find();
    if (!r) return;
    const raw = pending[slot];
    if (!raw || raw === sent[slot]) return;
    if (sending[slot]) { timers[slot] = setTimeout(() => flush(slot), 1500); return; }
    sending[slot] = true;
    pending[slot] = null;
    try { await writeAll(r, slot, raw); sent[slot] = raw; }
    catch (e) {
      /* 書けなくても遊べなくはならない。次の保存でまた試す */
      console.warn('サーバー側に保存できませんでした', e);
      pending[slot] = pending[slot] || raw;
    } finally { sending[slot] = false; }
  }

  /** 消す（「削除」「はじめから」を選んだとき） */
  async function wipe(slot) {
    const r = await find();
    if (!r) return;
    sent[slot] = ''; pending[slot] = null; clearTimeout(timers[slot]);
    try { await ref(r, slot).delete(); } catch (e) { /* 消せなくても続けられる */ }
    if (slot === 1) { try { await r.db.doc(r.legacy).delete(); } catch (e) { /* 何もしない */ } }
  }

  /**
   * 起動時に一度だけ。サーバー側のほうが新しいデータを、ブラウザ側に書き戻す。
   * 戻り値は書き戻した数。
   * 以前は1つだけを1つの文書に置いていたので、データ1にはそれも探す。
   */
  async function restore() {
    const r = await find();
    if (!r) return 0;
    let n = 0;
    for (let slot = 1; slot <= CONFIG.SLOTS; slot++) {
      try {
        let d = await readAll(r, slot);
        if (!d && slot === 1) {
          const snap = await r.db.doc(r.legacy).get();
          if (snap.exists) {
            const o = snap.data() || {};
            if (typeof o.raw === 'string' && o.raw) d = { raw: o.raw, at: typeof o.at === 'number' ? o.at : 0 };
          }
        }
        if (!d || !d.raw) continue;
        sent[slot] = d.raw;
        const here = Storage.rawGet(slot) || '';
        let hereAt = 0;
        try { if (here) hereAt = JSON.parse(here).at || 0; } catch (e) { /* 壊れていれば0 */ }
        if (here === d.raw) continue;
        /* ブラウザ側のほうが新しければ、そちらを正とする（別の端末で進めた場合） */
        if (here && hereAt >= (d.at || 0)) { push(slot, here); continue; }
        Storage.rawSet(slot, d.raw);
        n++;
      } catch (e) { /* 次のデータへ */ }
    }
    return n;
  }

  return { available, restore, push, wipe };
})();
