/* ==================================================
   高校野球  transfer.js  ── データの引き継ぎ（バックアップ）

   ・ブラウザ版とアプリ版は、保存場所が別（ブラウザとアプリは、お互いの保存を見られない）。
     そこで、データ1〜3のどれかを「引き継ぎコード」（文字列）に書き出し、
     もう一方で貼り付けて読み込めるようにする。サーバーも、アカウント登録も要らない。
   ・コードの中身は、そのデータの保存（進行）と、そのデータのプロ入りした選手の記録。
   ・読み込みは、選んだデータ（1〜3）に書き込む。使われているデータは、上書きの確認をする。
   ・書き出しでは、元のデータは変わらない。読み込みは、書き込む先のデータだけが変わる。
   ・コードは gzip で縮めてある（対応していない端末では縮めない形で出す）。
   ================================================== */
'use strict';

const Transfer = (() => {

  const PREFIX_GZ = 'HSB1.';     // 縮めた形
  const PREFIX_RAW = 'HSB0.';    // 縮めない形

  const esc = (s) => UI.esc(s);

  /* ---------- 文字列 ⇔ バイト列 ⇔ base64 ---------- */
  function toB64(bytes) {
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function fromB64(str) {
    const s = atob(str.replace(/-/g, '+').replace(/_/g, '/'));
    const out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  }
  async function pipe(bytes, stream) {
    const buf = await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer();
    return new Uint8Array(buf);
  }

  /** 引き継ぎコードを作る。そのデータが無ければ null */
  async function encode(slot) {
    const saveRaw = Storage.rawGet(slot);
    if (!saveRaw) return null;
    const payload = JSON.stringify({ app: 'hsbaseball', t: 1, save: saveRaw, pros: Storage.loadPros(slot) });
    const bytes = new TextEncoder().encode(payload);
    if (typeof CompressionStream === 'function') {
      try { return PREFIX_GZ + toB64(await pipe(bytes, new CompressionStream('gzip'))); } catch (e) { /* 縮めない形へ */ }
    }
    return PREFIX_RAW + toB64(bytes);
  }

  /** コードを読み解く。形が違う・壊れているときは Error。戻り値は { saveRaw, pack, pros } */
  async function decode(code) {
    const text = String(code || '').replace(/\s+/g, '');
    let bytes;
    try {
      if (text.indexOf(PREFIX_GZ) === 0) {
        if (typeof DecompressionStream !== 'function') throw new Error('この端末では、縮めた形のコードを読めません');
        bytes = await pipe(fromB64(text.slice(PREFIX_GZ.length)), new DecompressionStream('gzip'));
      } else if (text.indexOf(PREFIX_RAW) === 0) {
        bytes = fromB64(text.slice(PREFIX_RAW.length));
      } else throw new Error('引き継ぎコードではありません');
    } catch (e) {
      throw new Error(e && /この端末|引き継ぎコード/.test(e.message) ? e.message : 'コードが壊れています（途中で切れていないか確かめてください）');
    }
    let obj, pack;
    try {
      obj = JSON.parse(new TextDecoder().decode(bytes));
      pack = JSON.parse(obj.save);
    } catch (e) { throw new Error('コードの中身を読めませんでした'); }
    if (!obj || obj.app !== 'hsbaseball' || !pack || !pack.d) throw new Error('強奪高校野球のデータではありません');
    if (pack.v !== CONFIG.SAVE_VERSION) throw new Error('保存の形式が、このバージョンと合いません');
    if (!pack.d.team && pack.d.mode !== 'soccer') throw new Error('進行のデータが入っていません');
    return { saveRaw: obj.save, pack, pros: Array.isArray(obj.pros) ? obj.pros : [] };
  }

  /** 同じ学校（同じゲーム）がすでに入っているデータの番号（無ければ 0）と、その保存時刻 */
  function sameGame(dec) {
    const gid = dec.pack.d.gid;
    if (gid == null) return { n: 0, at: 0 };
    for (let m = 1; m <= CONFIG.SLOTS; m++) {
      try { const raw = Storage.rawGet(m); if (!raw) continue; const p = JSON.parse(raw); if (p && p.d && p.d.gid === gid) return { n: m, at: p.at || 0 }; } catch (e) { /* 次へ */ }
    }
    return { n: 0, at: 0 };
  }

  /** 読み込んだデータを、データ n に書き込む。
      同じ学校は1つのデータにしか置けないので、ほかのデータに同じ学校があれば、そちらは空きにする */
  function write(n, dec) {
    const same = sameGame(dec);
    if (same.n && same.n !== n) Storage.remove(same.n);
    Storage.remove(n);                                  // プロ入りした記録も一緒に消す
    Storage.rawSet(n, dec.saveRaw);
    try { localStorage.setItem(Storage.atKey(n), String(dec.pack.at || Date.now())); } catch (e) { /* 時刻だけ書けなくても続ける */ }
    Storage.claim(n);
    Storage.savePros(dec.pros, n);
  }

  /* ---------- 画面 ---------- */
  function slotLabel(it, n) {
    if (!it) return 'データ' + n + '（空き）';
    const m = it.meta || {};
    return 'データ' + n + '　' + (m.school || '') + '　' + (m.year || 1) + '年目' + (m.clock ? '（' + m.clock + '）' : '');
  }

  function open(h) {
    h = h || {};
    const list = Storage.list();
    const opts = (withEmpty) => list.map((it, i) => ({ it, n: i + 1 })).filter((x) => withEmpty || x.it)
      .map((x) => '<option value="' + x.n + '">' + esc(slotLabel(x.it, x.n)) + '</option>').join('');
    const hasAny = list.some(Boolean);
    UI.modal(
      '<h3 class="modal__title">データの引き継ぎ</h3>' +
      '<p class="note">ブラウザ版とアプリ版は、保存が別々です。「引き継ぎコード」を書き出して、もう一方で読み込むと、続きから遊べます。バックアップにも使えます。サーバーやアカウントは要りません。</p>' +
      '<h4 class="sub">書き出す</h4>' +
      (hasAny
        ? '<label class="field"><span class="field__label">書き出すデータ</span><select id="tr-from" class="field__input">' + opts(false) + '</select></label>' +
          '<div class="actions actions--modal"><button type="button" class="btn btn--primary" id="tr-make">引き継ぎコードを作る</button></div>' +
          '<textarea id="tr-code" class="field__input transfer__code" rows="4" readonly hidden></textarea>' +
          '<div class="actions actions--modal" id="tr-copywrap" hidden><button type="button" class="btn" id="tr-copy">コードをコピー</button></div>'
        : '<p class="note">書き出せるデータがまだありません。</p>') +
      '<h4 class="sub">読み込む</h4>' +
      '<label class="field"><span class="field__label">引き継ぎコード（貼り付け）</span><textarea id="tr-in" class="field__input transfer__code" rows="4" placeholder="HSB1.…"></textarea></label>' +
      '<label class="field"><span class="field__label">読み込み先</span><select id="tr-to" class="field__input">' + opts(true) + '</select></label>' +
      '<div class="actions actions--modal"><button type="button" class="btn btn--primary" id="tr-load">読み込む</button></div>' +
      '<p class="note" id="tr-msg" role="status"></p>',
      {
        kind: 'transfer',
        onOpen(body) {
          const $ = (id) => body.querySelector('#' + id);
          const msg = (t, bad) => { const m = $('tr-msg'); m.textContent = t; m.style.color = bad ? '#c0504d' : ''; };
          if ($('tr-make')) {
            $('tr-make').addEventListener('click', async () => {
              const code = await encode(+$('tr-from').value);
              if (!code) { msg('そのデータは空です', true); return; }
              const ta = $('tr-code'); ta.value = code; ta.hidden = false; $('tr-copywrap').hidden = false;
              ta.focus(); ta.select();
              msg('コードを作りました（' + Math.round(code.length / 1024 * 10) / 10 + 'KB）。コピーして、もう一方の「読み込む」に貼り付けてください。');
            });
            $('tr-copy').addEventListener('click', async () => {
              const ta = $('tr-code');
              try { await navigator.clipboard.writeText(ta.value); msg('コピーしました'); }
              catch (e) { ta.focus(); ta.select(); msg('コピーできませんでした。選択された文字を、長押しでコピーしてください', true); }
            });
          }
          $('tr-load').addEventListener('click', async () => {
            let dec;
            try { dec = await decode($('tr-in').value); } catch (e) { msg(e.message, true); return; }
            const n = +$('tr-to').value;
            /* 同じ学校の、もっと新しいデータがこの端末にあるなら読み込まない（古い時点に戻すことはできない） */
            const same = sameGame(dec);
            if (same.n && same.at > (dec.pack.at || 0)) {
              msg('この端末のデータ' + same.n + 'に、同じ学校のもっと新しい進行があります。古い時点には戻せません。', true);
              return;
            }
            const go = () => {
              try { write(n, dec); } catch (e) { msg('書き込めませんでした（保存できる容量がいっぱいかもしれません）', true); return; }
              UI.closeModal();
              UI.toast('データ' + n + 'に読み込みました');
              if (h.refresh) h.refresh();
            };
            if (list[n - 1] || (same.n && same.n !== n)) {
              UI.confirmBox({
                title: 'データ' + n + 'に上書き',
                body: 'データ' + n + 'の記録は消えて、読み込んだデータになります。' +
                  (same.n && same.n !== n ? '同じ学校が入っているデータ' + same.n + 'は空きになります（同じ学校は1つのデータにしか保存できません）。' : '') + 'よろしいですか？',
                yes: '上書きして読み込む',
              }, go);
            } else go();
          });
        },
      });
  }

  return { open, encode, decode, write };
})();
