/* ==================================================
   高校野球  storage.js

   途中経過をブラウザに保存する。閉じても続きから遊べるように。
   ・「データ1〜3」の3つまで保存できる（大学野球と同じ仕組み）。
     データ1は、以前の1つだけの保存と同じ鍵（CONFIG.SAVE_KEY）なので、
     これまでの記録はそのままデータ1として残る。
   ・データ選択画面に出す見出し（学校名・何年目・いまの月・どこまで進んだか・
     最終プレイ日時）は meta として一緒に持つ。meta が無い古い記録は、
     一覧を出すときに中身から作る。
   ・保存できない環境（プライベートモード等）でも遊べなくはならない。
   ・保存が溢れたときは、まずほかのデータ・プロ入りした選手の記録を縮めて（圧縮して）
     場所を空け、いまのデータも縮めて保存し直す。それでも書けなければ、古い記録
     （成長履歴の古い月・古い大会の試合ごとの記録）を削った複製で保存し直す。
     それでも書けなければ、画面でお知らせする。
   ・プロ入りした選手の記録は年々増えていくので、いつも縮めて保存する。
     縮めた中身は、先頭に印（Storage.LZ_MARK）が付く。読むときは印を見て戻す。
     ふだんのデータは、保存のたびに縮めると遅い端末で待たされるので、溢れたときだけ縮める。
   ・別のタブで先に進められたデータを、古いタブが上書きして過去に戻してしまわない
     ように、保存のたびに「最後に保存した時刻」を確かめる。
   ・設定（乙子園の名前など）は、ゲームを最初からやり直しても
     残しておきたいので別の鍵に分けてある。
   ================================================== */
'use strict';

/* 保存の置き場所。ブラウザが保存を禁止しているとき（ファイルを直接開いた・プライベートモード等）は、
   画面を閉じるまでのあいだだけ覚えておく仮の置き場所で代わりにする（遊べなくはしない） */
const LS = (() => {
  try {
    const k = '__hsbaseball_test';
    localStorage.setItem(k, '1');
    localStorage.removeItem(k);
    return localStorage;
  } catch (e) {
    const m = {};
    return {
      memory: true,
      getItem: (k) => (Object.prototype.hasOwnProperty.call(m, k) ? m[k] : null),
      setItem: (k, v) => { m[k] = String(v); },
      removeItem: (k) => { delete m[k]; },
    };
  }
})();

const Storage = {

  /* テストプレイ（?test=bear など）のあいだは、何も保存せず、保存済みの記録も見せない。
     ふだんの記録を壊さないため */
  testMode: false,

  /* いま遊んでいるデータの番号（プロ入りした選手の記録は、データごとに分けて持つ） */
  active: null,

  /* データごとの、このタブが最後に読んだ・書いた時刻。別のタブに追い越されたかの判定に使う */
  stamp: {},

  /** データ番号（1〜3）の鍵。データ1は、以前の1つだけの保存と同じ鍵 */
  key(slot) { return slot === 1 ? CONFIG.SAVE_KEY : CONFIG.SAVE_KEY + '.' + slot; },
  atKey(slot) { return this.key(slot) + '.at'; },

  /** 本当にブラウザに保存できるか（できないときは閉じると消える） */
  persistent() { return !LS.memory; },

  /* ---------- 縮める（圧縮） ---------- */
  LZ_MARK: '\u0002lz1:',
  canPack() { return typeof LZString !== 'undefined'; },
  pack(s) { return this.LZ_MARK + LZString.compressToUTF16(s); },
  /** 保存された文字列を、もとの JSON に戻す（縮めていなければそのまま） */
  unpack(v) {
    if (v == null || v.indexOf(this.LZ_MARK) !== 0) return v;
    if (!this.canPack()) return null;
    const s = LZString.decompressFromUTF16(v.slice(this.LZ_MARK.length));
    return s == null || s === '' ? null : s;
  },
  getText(k) { return this.unpack(LS.getItem(k)); },

  /** 書く。溢れたら、ほかの記録を縮めて場所を空け、自分も縮めて書き直す。書けなければ例外 */
  setText(k, s, alwaysPack) {
    if (alwaysPack && this.canPack()) {
      try { LS.setItem(k, this.pack(s)); return; } catch (e) { this.squeeze(k); LS.setItem(k, this.pack(s)); return; }
    }
    try { LS.setItem(k, s); return; } catch (e) { /* 溢れた */ }
    this.squeeze(k);
    try { LS.setItem(k, s); return; } catch (e) { /* まだ溢れている */ }
    if (!this.canPack()) throw new Error('quota');
    LS.setItem(k, this.pack(s));
  },

  /** 場所を空ける：このゲームの記録のうち、縮めていないもの（except 以外）を縮めて書き直す。
      大きいものから。縮めると小さくなるので、置き換えは溢れない */
  squeeze(except) {
    if (!this.canPack() || LS.memory) return;
    const keys = [];
    for (let n = 1; n <= CONFIG.SLOTS; n++) keys.push(this.key(n), this.prosKey(n));
    keys.filter((k) => k !== except).map((k) => {
      let v = null; try { v = LS.getItem(k); } catch (e) { /* 読めなければ飛ばす */ }
      return { k, v };
    }).filter((x) => x.v && x.v.length > 2000 && x.v.indexOf(this.LZ_MARK) !== 0)
      .sort((a, b) => b.v.length - a.v.length)
      .forEach((x) => { try { LS.setItem(x.k, this.pack(x.v)); } catch (e) { /* そのまま */ } });
  },

  /** プロ入りした選手の記録のうち、縮めていないものを縮める（一度縮めれば、以後は何もしない） */
  packPros() {
    if (this.testMode || !this.canPack() || LS.memory) return;
    for (let n = 1; n <= CONFIG.SLOTS; n++) {
      try {
        const v = LS.getItem(this.prosKey(n));
        if (v && v.length > 2000 && v.indexOf(this.LZ_MARK) !== 0) LS.setItem(this.prosKey(n), this.pack(v));
      } catch (e) { /* そのまま */ }
    }
  },

  rawGet(slot) { try { return this.getText(this.key(slot)); } catch (e) { return null; } },
  rawSet(slot, raw) { this.setText(this.key(slot), raw); },

  /* いま何をしている途中か（一覧の見出し用） */
  PHASE_TEXT: {
    'pick-bat': 'チーム作り', 'pick-pit': 'チーム作り', ready: 'チーム作り',
    'train-intro': '特訓', training: '特訓', 'training-result': '特訓',
    opening: '大会の開幕', nextup: '次の試合', pregame: '試合前', game: '試合', verdict: '試合の結果',
    growth: '試合後の成長', result: '試合の結果', poach: '強奪', celebrate: '優勝', localwin: '地方大会優勝',
    champion: '全国優勝', offseason: 'オフシーズン', 'new-bat': '新入生の入部', 'new-pit': '新入生の入部',
    'spring-result': '春の大会の発表', 'winter-result': '春の大会の発表',
  },
  TOUR_TEXT: { local: '夏の県大会', fallPref: '秋の県大会', fallDistrict: '秋季地区大会' },

  /** 一覧用の見出しを作る */
  metaOf(state) {
    try {
      const soccer = state.mode === 'soccer';
      const school = soccer
        ? ((state.soccer && state.soccer.schoolName) || (state.team && state.team.name) || '')
        : ((state.team && state.team.name) || '');
      let clock = '';
      if (state.clockT != null && typeof Body !== 'undefined') clock = Body.yearOf(state.clockT) + '年' + Body.monthOf(state.clockT) + '月';
      let phase = this.PHASE_TEXT[state.phase] || '';
      if (soccer) phase = 'サッカー部';
      const s = state.settings || {};
      const tourName = state.tour ? ({
        national: s.nationalName, fallJingu: s.jinguName, spring: s.springName,
      }[state.tour.kind] || this.TOUR_TEXT[state.tour.kind] || '') : '';
      if (tourName && ['opening', 'nextup', 'pregame', 'game', 'verdict', 'growth', 'result', 'poach'].indexOf(state.phase) >= 0) {
        const rd = state.tour.rounds && state.tour.rounds[state.tour.index];
        phase = tourName + (rd ? ' ' + rd.name : '');
      }
      return {
        school: school || '（チーム作り中）',
        year: state.year || 1, clock, phase, mode: soccer ? 'soccer' : 'baseball',
      };
    } catch (e) {
      return { school: '', year: 1, clock: '', phase: '', mode: 'baseball' };
    }
  },

  /** 保存が溢れたときのために、削れる古い記録を削った複製を作る */
  compactClone(state) {
    const c = JSON.parse(JSON.stringify(state));
    const players = [];
    [c.team, c.opponent].forEach((t) => { if (t) (t.batters || []).concat(t.pitchers || []).forEach((p) => players.push(p)); });
    players.forEach((p) => { if (Array.isArray(p.bodyLog) && p.bodyLog.length > 24) p.bodyLog = p.bodyLog.slice(-24); });
    if (Array.isArray(c.history)) c.history.forEach((h, i) => { if (i < c.history.length - 30) delete h.games; });
    return c;
  },

  /** 保存する。true＝保存した／'conflict'＝別のタブで先に進められている／false＝保存できなかった */
  save(slot, state) {
    if (this.testMode) return true;
    if (!slot) return false;
    try {
      /* 別のタブがこのデータを自分より新しく保存していたら、古いほうが上書きして過去に戻さない */
      const cur = +(LS.getItem(this.atKey(slot)) || 0);
      if (cur > (this.stamp[slot] || 0)) return 'conflict';
    } catch (e) { /* 確かめられなければ、そのまま保存する */ }
    const write = (st) => {
      const at = Date.now();
      const raw = JSON.stringify({
        v: CONFIG.SAVE_VERSION, seq: Player.currentSeq(), at, meta: this.metaOf(st), d: st,
      });
      this.setText(this.key(slot), raw);
      try { LS.setItem(this.atKey(slot), String(at)); } catch (e) { /* 時刻だけ書けなくても続ける */ }
      this.stamp[slot] = at;
      /* 公開版では、消えない場所にも同じ中身を置いておく。本番サイトでは Cloud が何もしない */
      if (typeof Cloud !== 'undefined') Cloud.push(slot, raw);
      return true;
    };
    try {
      return write(state);
    } catch (e) {
      /* 溢れた。古い記録を削った複製で、もう一度 */
      try { return write(this.compactClone(state)); } catch (e2) {
        console.warn('保存できませんでした', e2);
        return false;
      }
    }
  },

  /** このタブが、このデータの持ち主になる（新しく始める・上書きするとき） */
  claim(slot) {
    try { this.stamp[slot] = +(LS.getItem(this.atKey(slot)) || 0); } catch (e) { this.stamp[slot] = 0; }
  },

  /** 読み込む。壊れていたら null（勝手に消さない） */
  load(slot) {
    if (this.testMode) return null;
    try {
      const raw = this.getText(this.key(slot));
      if (!raw) return null;
      const pack = JSON.parse(raw);
      if (!pack || pack.v !== CONFIG.SAVE_VERSION || !pack.d) return null;
      if (pack.seq) Player.setSeq(pack.seq);
      this.stamp[slot] = pack.at || +(LS.getItem(this.atKey(slot)) || 0) || 0;
      return pack.d;
    } catch (e) {
      return null;
    }
  },

  /** 一覧（データ1〜3）。空きは null */
  list() {
    const out = [];
    if (this.testMode) { for (let i = 1; i <= CONFIG.SLOTS; i++) out.push(null); return out; }
    for (let i = 1; i <= CONFIG.SLOTS; i++) {
      let item = null;
      try {
        const stored = LS.getItem(this.key(i));
        const raw = stored ? this.unpack(stored) : null;
        if (stored && !raw) item = { slot: i, at: 0, meta: {}, broken: true };
        else if (raw) {
          const pack = JSON.parse(raw);
          const ok = pack && pack.v === CONFIG.SAVE_VERSION && pack.d;
          item = { slot: i, at: (pack && pack.at) || 0, meta: (pack && pack.meta) || (ok ? this.metaOf(pack.d) : {}), broken: !ok };
        }
      } catch (e) {
        item = { slot: i, at: 0, meta: {}, broken: true };
      }
      out.push(item);
    }
    return out;
  },

  /** 空いているデータの番号（なければ 0） */
  firstEmpty() {
    const l = this.list();
    for (let i = 0; i < l.length; i++) if (!l[i]) return i + 1;
    return 0;
  },

  remove(slot) {
    if (this.testMode) return;
    try { LS.removeItem(this.key(slot)); LS.removeItem(this.atKey(slot)); } catch (e) { /* 何もしない */ }
    try { localStorage.removeItem(this.prosKey(slot)); } catch (e) { /* 何もしない */ }       // そのデータのプロ入りした選手の記録も消える
    delete this.stamp[slot];
    if (typeof Cloud !== 'undefined') Cloud.wipe(slot);
  },

  loadSettings() {
    const base = Object.assign({}, CONFIG.DEFAULTS);
    try {
      const raw = localStorage.getItem(CONFIG.SETTINGS_KEY);
      if (raw) Object.assign(base, JSON.parse(raw) || {});
    } catch (e) { /* 既定のまま */ }
    if (base.nationalName === CONFIG.OLD_NATIONAL_NAME) base.nationalName = CONFIG.DEFAULTS.nationalName;
    return base;
  },

  /* ---------- プロ入りした選手の記録（データごと） ----------
     データ1〜3それぞれに別の鍵（highschool-pros.1 など）で持つ。
     そのデータを削除する・上書きして始め直すと、記録も一緒に消える。
     選手は能力・通算成績・活躍シーンまで丸ごと保存する */
  prosKey(slot) { return 'highschool-pros.' + slot; },

  loadPros(slot) {
    if (this.testMode) return [];
    const n = slot || this.active;
    if (!n) return [];
    try {
      const raw = this.getText(this.prosKey(n));
      const list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list : [];
    } catch (e) { return []; }
  },

  savePros(list, slot) {
    if (this.testMode) return;
    const n = slot || this.active;
    if (!n) return;
    try { this.setText(this.prosKey(n), JSON.stringify(list), true); } catch (e) { /* 保存できなくても続けられる */ }
  },

  /** データをほかの番号へ保存したとき、プロ入りした選手の記録も一緒に写す */
  copyPros(from, to) {
    if (this.testMode || !from || !to || from === to) return;
    try {
      const raw = this.getText(this.prosKey(from));
      if (raw) this.setText(this.prosKey(to), raw, true); else LS.removeItem(this.prosKey(to));
    } catch (e) { /* 写せなくても続けられる */ }
  },

  /** データごとに分ける前は、全部のプロ入りした選手が1つの鍵（highschool-pros）に入っていた。
      一度だけ、その選手が属していたデータ（ゲームの gid が同じもの）へ振り分ける。
      どのデータにも当てはまらない記録（古い記録）は、いちばん若い番号の既存のデータに入れる */
  migrateOldPros() {
    if (this.testMode) return;
    try {
      const raw = localStorage.getItem('highschool-pros');
      if (raw == null) return;
      const list = JSON.parse(raw);
      const gids = {};
      let firstExisting = 0;
      for (let n = 1; n <= CONFIG.SLOTS; n++) {
        const r = this.rawGet(n);
        if (!r) continue;
        if (!firstExisting) firstExisting = n;
        try { const d = JSON.parse(r).d; if (d && d.gid) gids[d.gid] = n; } catch (e) { /* 壊れていれば飛ばす */ }
      }
      const per = {};
      (Array.isArray(list) ? list : []).forEach((x) => {
        const n = (x && x.gid && gids[x.gid]) || firstExisting;
        if (!n) return;
        (per[n] = per[n] || []).push(x);
      });
      Object.keys(per).forEach((n) => {
        const cur = this.loadPros(+n);
        this.setText(this.prosKey(+n), JSON.stringify(cur.concat(per[n])), true);
      });
      localStorage.removeItem('highschool-pros');
    } catch (e) { /* 移せなければ、元の記録は消さずに残す */ }
  },

  saveSettings(settings) {
    try {
      localStorage.setItem(CONFIG.SETTINGS_KEY, JSON.stringify(settings));
    } catch (e) { /* 保存できなくても続けられる */ }
  },
};
