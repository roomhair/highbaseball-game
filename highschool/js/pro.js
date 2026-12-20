/* ==================================================
   高校野球  pro.js

   プロ入りした卒業生の、プロでの毎年（架空）。打つだけ高校野球と同じ仕組み。

   ・卒業生は、自校の卒業生だけで作るプロチーム（○○ユナイテッド）に入る。
   ・現役の野手が9人以上・投手が6人以上そろうと、チームができて、
     2リーグ×6球団・143試合のシーズンを戦う。そろうまでは試合がなく、成績もない。
     （育成選手は、支配下に登録されるまで数えない）
   ・投手が6人のときは全員が先発で、毎試合を完投する。
     7人目からは救援（1人目は抑え、そのあとは中継ぎ）が増え、
     救援が増えるほど、先発が投げる回は短くなる。
   ・毎年、秋の大会がすべて終わったときに、その年（西暦）のシーズンを1年ぶん進める。
     プロ1年目は、ドラフトの翌年。高卒なので、ドラフトの年に18歳、1年目は19歳。
   ・能力は毎年変わる（年齢で伸び・衰えのくじを引く）。成績は能力から作る。
   ・個人タイトル（打者・投手）は、自チームの選手が、その年のリーグ最高の水準
     （毎年少しずつ違う）を超えたときに取る。リーグ優勝した年は MVP も。
   ・引退：年齢・能力・出番で、毎年決まる。
   ・以前の版（チームなしで、指名時に全シーズンを作っておく方式）の記録は、
     すでに見えていた年の成績だけを残し（old: true）、そこから先を新しい方式で続ける。

   成績の水準は、近年の日本のプロ野球の公表成績に合わせてある
   （リーグ平均 打率.245前後・OPS.690前後、防御率3.3前後）。
   ================================================== */
'use strict';

const Pro = (() => {

  const clamp = RNG.clamp;
  const rnd = () => RNG.rand();
  const gauss = () => RNG.gauss();
  const chance = (p) => RNG.chance(p);

  const TEAM_G = 143;
  const MIN_BAT = 9, MIN_PIT = 6;
  const BAT_KEYS = ['meet', 'power', 'speed', 'arm', 'field', 'catch'];

  function binom(n, p) {
    n = Math.max(0, Math.round(n)); p = clamp(p, 0, 1);
    if (!n || !p) return 0;
    if (n > 60) { const m = n * p, sd = Math.sqrt(n * p * (1 - p)); return clamp(Math.round(m + gauss() * sd), 0, n); }
    let c = 0; for (let i = 0; i < n; i++) if (rnd() < p) c++; return c;
  }

  /** 合計 total を、重み w の比で整数に分ける（端数は大きい順に） */
  function split(total, w) {
    const sum = w.reduce((a, v) => a + Math.max(0, v), 0);
    if (total <= 0 || sum <= 0) return w.map(() => 0);
    const raw = w.map((v) => Math.max(0, v) / sum * total);
    const out = raw.map(Math.floor);
    let rest = total - out.reduce((a, v) => a + v, 0);
    raw.map((v, i) => [v - Math.floor(v), i]).sort((a, b) => b[0] - a[0]).forEach((x) => { if (rest > 0) { out[x[1]]++; rest--; } });
    return out;
  }

  const isPit = (x) => x.player && x.player.kind === 'pitcher';
  const draftCal = (x) => Body.START_YEAR + x.year - 1;          // ドラフトの年（西暦）
  const birthOf = (x) => draftCal(x) - 18;
  const ageIn = (x, y) => y - birthOf(x);

  /* ---------- プロでの能力 ---------- */

  /** プロ入り時の能力（高校の能力から。100を超える分は、天才のその能力だけ110まで） */
  function entryAbility(p) {
    if (p.kind === 'pitcher') {
      return {
        velo: Math.min(p.velo, Body.isGenius(p, 'velo') ? 178 : 165),
        control: Math.min(p.control, Body.isGenius(p, 'control') ? 110 : 100),
        stamina: Math.min(p.stamina, Body.isGenius(p, 'stamina') ? 110 : 100),
        pitches: (p.pitches || []).map((q) => ({ name: q.name, level: q.level })),
      };
    }
    const a = { traj: p.traj, pos: p.pos, apt: Object.assign({}, p.apt || {}) };
    BAT_KEYS.forEach((k) => { a[k] = Math.min(p[k], Body.isGenius(p, k) ? 110 : 100); });
    return a;
  }

  /* 高校の能力の目盛りのままだと、プロの成績の式（打つだけ高校野球の目盛り）には強すぎるので、
     成績を作るときだけ、ここで差し引く（能力の表示は高校と同じ目盛り） */
  const BAT_OFF = 8, PIT_OFF = 11;
  /** 成績の式に入れる、打者の実力 */
  function effBat(a) {
    return { meet: a.meet - BAT_OFF, power: a.power - BAT_OFF, speed: a.speed - BAT_OFF * 0.6, traj: a.traj,
      field: a.field - BAT_OFF * 0.6, catch: a.catch - BAT_OFF * 0.6, arm: a.arm - BAT_OFF * 0.6 };
  }
  /** 打力（ミート・パワー・走力・弾道）。打順や起用の目安 */
  function batVal(a) { const e = effBat(a); return e.meet * 0.45 + e.power * 0.4 + e.speed * 0.15 + (e.traj - 2) * 3; }
  /** 投手の力（球速・変化球・制球・スタミナ）。ドラフトの評価と同じ物差しから差し引いたもの */
  function pitVal(a) { return Player.rating({ kind: 'pitcher', velo: a.velo, control: a.control, stamina: a.stamina, pitches: a.pitches }) - PIT_OFF; }
  function valOf(x) { return isPit(x) ? pitVal(x.ab) : batVal(x.ab); }

  /* 毎年の伸び・衰えのくじ（野球チームメーカー・打つだけ高校野球と同じ表）。
     能力ごとに「大きく伸びる／伸びる／ほぼ変わらず／落ちる／大きく落ちる」を1回ずつ引く。
     歳を取るほど落ちる側へ寄る。グループ（脚・打・体・技）で落ち始める年齢が違う */
  const STEP = { bigUp: [7, 14], up: [3, 7], flat: [-1, 2], down: [-4, -1], bigDown: [-11, -4] };
  const ORDER = ['bigUp', 'up', 'flat', 'down', 'bigDown'];
  const GROUP = { speed: 'legs', meet: 'bat', power: 'bat', arm: 'body', field: 'skill', catch: 'skill',
    velo: 'body', control: 'skill', stamina: 'legs', pitch: 'skill' };
  const TABLE = {
    legs: [[21, [0.260, 0.440, 0.220, 0.060, 0.020]], [24, [0.170, 0.400, 0.300, 0.110, 0.020]], [27, [0.045, 0.200, 0.530, 0.200, 0.025]], [29, [0.020, 0.110, 0.550, 0.280, 0.040]],
      [31, [0.012, 0.060, 0.440, 0.420, 0.068]], [33, [0.008, 0.035, 0.330, 0.500, 0.127]], [36, [0.005, 0.020, 0.210, 0.545, 0.220]], [39, [0.003, 0.012, 0.120, 0.510, 0.355]], [99, [0.002, 0.006, 0.060, 0.400, 0.532]]],
    bat: [[21, [0.270, 0.450, 0.210, 0.060, 0.010]], [24, [0.180, 0.410, 0.300, 0.100, 0.010]], [27, [0.070, 0.280, 0.470, 0.170, 0.010]], [29, [0.040, 0.190, 0.550, 0.205, 0.015]],
      [32, [0.022, 0.120, 0.575, 0.265, 0.018]], [35, [0.012, 0.060, 0.440, 0.420, 0.068]], [38, [0.006, 0.030, 0.280, 0.500, 0.184]], [99, [0.003, 0.012, 0.140, 0.470, 0.375]]],
    body: [[21, [0.240, 0.430, 0.260, 0.060, 0.010]], [24, [0.160, 0.390, 0.340, 0.100, 0.010]], [27, [0.060, 0.250, 0.520, 0.160, 0.010]], [29, [0.035, 0.160, 0.580, 0.210, 0.015]],
      [31, [0.020, 0.100, 0.550, 0.310, 0.020]], [34, [0.012, 0.055, 0.420, 0.440, 0.073]], [37, [0.006, 0.030, 0.280, 0.500, 0.184]], [99, [0.003, 0.012, 0.150, 0.460, 0.375]]],
    skill: [[21, [0.220, 0.420, 0.300, 0.050, 0.010]], [24, [0.150, 0.380, 0.380, 0.080, 0.010]], [27, [0.060, 0.260, 0.550, 0.120, 0.010]], [30, [0.040, 0.190, 0.610, 0.150, 0.010]],
      [33, [0.025, 0.130, 0.635, 0.200, 0.010]], [36, [0.015, 0.080, 0.575, 0.310, 0.020]], [39, [0.008, 0.040, 0.400, 0.470, 0.082]], [99, [0.004, 0.020, 0.250, 0.530, 0.196]]],
  };
  const AGING = { stepScale: 0.5, yearNoise: 1.0, noise: 0.6, potYoung: 0.5 };

  function draw(group, age, decl) {
    const tbl = TABLE[group] || TABLE.skill;
    let row = tbl[tbl.length - 1][1];
    for (let i = 0; i < tbl.length; i++) if (age <= tbl[i][0]) { row = tbl[i][1]; break; }
    let r = rnd(), kind = ORDER[ORDER.length - 1];
    for (let j = 0; j < row.length; j++) { r -= row[j]; if (r <= 0) { kind = ORDER[j]; break; } }
    const st = STEP[kind], d = st[0] + rnd() * (st[1] - st[0]);
    return d < 0 ? d * decl : d;
  }

  /** 老け方の個人差（早熟・晩成、衰えやすさ）と、若いうちの伸び（隠し） */
  function devOf(x) {
    if (!x.dev) {
      x.dev = {
        pace: Math.round(clamp(gauss() * 2.0, -4, 4)),
        decl: Math.round(clamp(Math.exp(gauss() * 0.22), 0.7, 1.4) * 100) / 100,
        pot: Math.round(clamp(gauss() * 0.8 + (x.player && x.player.genius ? 0.6 : 0), -1.6, 2) * 100) / 100,
      };
    }
    return x.dev;
  }

  /** 1年ぶんの能力の変化。age はその年の年齢 */
  function develop(x, age) {
    const D = devOf(x), a = x.ab, eff = age + D.pace;
    const year = gauss() * AGING.yearNoise;
    const young = age <= 24 ? D.pot * AGING.potYoung : (age <= 27 ? D.pot * AGING.potYoung * 0.5 : 0);
    const step = (k) => draw(GROUP[k], eff, D.decl) * AGING.stepScale + year + gauss() * AGING.noise + young;
    if (isPit(x)) {
      const gv = Body.isGenius(x.player, 'velo');
      a.velo = Math.round(clamp(a.velo + step('velo') * 0.45, 120, Math.max(gv ? 178 : 165, a.velo)));
      ['control', 'stamina'].forEach((k) => {
        a[k] = Math.round(clamp(a[k] + step(k), 10, Math.max(Body.isGenius(x.player, k) ? 110 : 100, a[k])));
      });
      a.pitches.forEach((q) => {
        const d = step('pitch');
        if (d >= 3.5 && q.level < 7 && chance(0.6)) q.level++;
        else if (d <= -3.5 && q.level > 1 && chance(0.6)) q.level--;
      });
      /* 若いうちは、まれに新しい球種を覚える */
      if (age <= 28 && a.pitches.length < 6 && chance(0.07)) {
        const have = new Set(a.pitches.map((q) => q.name));
        const cand = PITCH_TYPES.map((t) => t.name).filter((n) => !have.has(n));
        if (cand.length) a.pitches.push({ name: RNG.pick(cand), level: RNG.range(1, 2) });
      }
      return;
    }
    BAT_KEYS.forEach((k) => {
      a[k] = Math.round(clamp(a[k] + step(k), 10, Math.max(Body.isGenius(x.player, k) ? 110 : 100, a[k])));
    });
    if (a.traj < 4 && a.power >= 75 && chance(0.25)) a.traj++;
    if (a.traj > 1 && age >= 34 && chance(0.2)) a.traj--;
  }

  /* ---------- 記録をそろえる（新しい方式へ） ---------- */

  /* 以前の版の1シーズン（太字＝タイトル級）を、新しい形の1行にする */
  function oldRow(s, pit, x) {
    const L = s.lines || {};
    const row = { y: s.y, age: ageIn(x, s.y), old: true, titles: [] };
    if (!pit) {
      ['g', 'pa', 'ab', 'h', 'd2', 'd3', 'hr', 'rbi', 'bb', 'hbp', 'sf', 'sb', 'tb', 'war'].forEach((k) => { row[k] = s[k] || 0; });
      const avg = s.ab ? s.h / s.ab : 0;
      if (s.pa >= 443 && L.avg != null && avg >= L.avg) row.titles.push('首位打者');
      if (L.hr != null && s.hr >= L.hr && s.hr > 0) row.titles.push('本塁打王');
      if (L.rbi != null && s.rbi >= L.rbi && s.rbi > 0) row.titles.push('打点王');
      if (L.sb != null && s.sb >= L.sb && s.sb > 0) row.titles.push('盗塁王');
      return row;
    }
    ['g', 'outs', 'w', 'l', 'so', 'er', 'war'].forEach((k) => { row[k] = s[k] || 0; });
    row.pr = s.role === 'SP' ? '先発' : (s.g ? '救援' : '');
    const era = s.outs ? s.er * 27 / s.outs : null;
    if (L.w != null && s.w >= L.w && s.w > 0) row.titles.push('最多勝');
    if (era != null && s.outs >= 429 && L.era != null && era <= L.era) row.titles.push('最優秀防御率');
    if (L.so != null && s.so >= L.so && s.so > 0) row.titles.push('最多奪三振');
    return row;
  }

  /** 1人の記録を新しい形にそろえる。gid が分からない古い記録は、いまのゲームのものにする */
  function ensure(x, gid) {
    if (!x || !x.player) return false;
    if (x.v === 2) return false;
    if (x.gid == null) x.gid = gid;
    const pit = isPit(x);
    const old = x.pro && x.pro.seasons ? x.pro.seasons : [];
    let shown = x.shown || 0;
    /* gid が無かった頃の記録は、経った年ぶんを見えていたことにする（以前の版と同じ扱い） */
    if (x.lastReveal == null && x.pro) shown = 0;
    const seen = old.slice(0, shown);
    x.seasons = seen.map((s) => oldRow(s, pit, x));
    x.ab = entryAbility(x.player);
    devOf(x);
    const lastY = seen.length ? seen[seen.length - 1].y : draftCal(x);
    x.devYear = draftCal(x);               // 能力は、指名の年から新しい方式で育て直す（次のシーズンの前にまとめて）
    if (old.length && shown >= old.length) { x.status = '引退'; x.retireYear = lastY; }
    else x.status = x.round === 6 && !seen.some((s) => s.g > 0) ? '育成' : '現役';
    delete x.pro; delete x.shown;
    x.v = 2;
    return true;
  }

  /**
   * 以前のゲーム（いまとは別の gid）でプロ入りした選手を、いまのゲームのプロチームに加える。
   * どのゲームも年は同じ西暦（START_YEAR）から始まるので、ふつうはそのまま続きになる
   * （いまの年まで、次のシーズンの前に能力がまとめて進む）。
   * 以前のゲームの方が先の年まで進んでいた選手は、記録の年をその分だけ前にずらして、
   * いまの年のシーズンから続きとして戦わせる（年齢・在籍年数・成績の並びは変わらない）。
   * 選手の id がいまのゲームの選手と重なるときは、別の id にする（タイトルの記録や、二重登録の判定がずれないように）。
   * 返り値：1人でも加えたら true
   */
  function adopt(state, list) {
    const gid = state && state.gid;
    if (gid == null || !Array.isArray(list)) return false;
    const nowCal = Body.START_YEAR + state.year - 1;
    const ids = new Set(list.filter((x) => x && x.player && x.gid === gid).map((x) => x.player.id));
    let changed = false;
    list.forEach((x) => {
      if (!x || !x.player || x.gid === gid) return;
      ensure(x, gid);
      if (x.gid === gid) { changed = true; ids.add(x.player.id); return; }
      const lastS = (x.seasons || []).reduce((m, r) => Math.max(m, r.y || 0), 0);
      const last = Math.max(x.devYear || draftCal(x), lastS, x.retireYear || 0, x.promotedYear || 0, draftCal(x));
      const d = last >= nowCal ? (nowCal - 1) - last : 0;
      if (d) {
        x.year += d;
        if (x.devYear != null) x.devYear += d;
        if (x.retireYear != null) x.retireYear += d;
        if (x.promotedYear != null) x.promotedYear += d;
        if (x.lastReveal != null) x.lastReveal += d;
        (x.seasons || []).forEach((r) => { if (r.y != null) r.y += d; });
      }
      /* 年齢の表示は lastReveal（ゲームの年）から。いまの年のシーズンはまだなので、その前の年まで */
      if (x.year <= state.year - 1) x.lastReveal = Math.max(x.lastReveal || x.year, state.year - 1);
      if (ids.has(x.player.id)) {
        let k = 2, nid;
        do { nid = x.player.id + '_' + k++; } while (ids.has(nid));
        x.player.id = nid;
      }
      ids.add(x.player.id);
      x.fromGid = x.gid;
      x.gid = gid;
      x.joinedYear = nowCal;
      changed = true;
    });
    return changed;
  }

  /** 指名の直後に呼ぶ */
  function attach(rec) {
    rec.v = 2;
    rec.ab = entryAbility(rec.player);
    rec.seasons = [];
    rec.status = rec.round === 6 ? '育成' : '現役';
    rec.devYear = draftCal(rec);
    devOf(rec);
    return rec;
  }

  /* ---------- リーグ ---------- */

  const AI_TEAMS = [['北海フロンティアーズ', 0], ['仙台フォレスターズ', 0], ['埼玉ウォリアーズ', 0], ['千葉オーシャンズ', 0], ['東京ブレイズ', 0],
    ['横浜シーガルズ', 1], ['名古屋アイアンズ', 1], ['大阪キャッスルズ', 1], ['神戸ハーバーズ', 1], ['広島スカーレッツ', 1], ['四国サンライズ', 1]];
  const LG_DEFAULT = ['東リーグ', '西リーグ'];

  function teamNameOf(school) {
    const n = String(school || '').replace(/(高等学校|高校|学園|学院)$/, '');
    return (n || 'OB') + 'ユナイテッド';
  }

  /** そのゲームのリーグ（state.proLeague）。無ければ作る */
  function league(state) {
    let L = state.proLeague;
    if (!L) {
      L = state.proLeague = { us: teamNameOf((state.team && state.team.name) || (state.soccer && state.soccer.schoolName)), lg: LG_DEFAULT.slice(), teams: [], hist: [], lastYear: 0 };
      AI_TEAMS.forEach((t) => L.teams.push({ name: t[0], lg: t[1], rating: 64 + gauss() * 3.5 }));
      L.teams.splice(5, 0, { name: L.us, lg: 0, us: true, rating: 60 });
    }
    fixPost(L);
    return L;
  }
  /* 最初の版で使っていた呼び名を、いまの呼び名にそろえる */
  const POST_OLD = [['プレーオフ進出なし', 'ポストシーズン進出なし'], ['日本一決定シリーズ', '日本シリーズ'], ['プレーオフ・', 'クライマックスシリーズ・']];
  function fixPost(L) {
    (L.hist || []).forEach((h) => { POST_OLD.forEach((o) => { if (h.post) h.post = h.post.split(o[0]).join(o[1]); }); });
  }
  function lgName(L, i) { return (L && L.lg && L.lg[i]) || LG_DEFAULT[i]; }

  /** チーム名・リーグ名を変える。だめなら理由の文、よければ '' */
  function rename(state, list, us, lg0, lg1) {
    const L = league(state);
    const clean = (v) => String(v == null ? '' : v).replace(/[<>&"]/g, '').trim().slice(0, 12);
    us = clean(us); lg0 = clean(lg0); lg1 = clean(lg1);
    if (!us || !lg0 || !lg1) return '名前を入力してください';
    if (lg0 === lg1) return '2つのリーグは、別の名前にしてください';
    if (L.teams.some((t) => !t.us && t.name === us)) return 'ほかの球団と同じ名前は使えません';
    const old = L.us;
    if (us !== old) {
      const walk = (o) => {
        if (!o || typeof o !== 'object') return;
        Object.keys(o).forEach((k) => { const v = o[k]; if (v === old) o[k] = us; else if (v && typeof v === 'object') walk(v); });
      };
      walk(L.hist); walk(L.teams);
      L.us = us;
    }
    L.lg = [lg0, lg1];
    return '';
  }

  /* ---------- 打順と投手陣 ---------- */

  const AP_ORDER = ['SS', 'C', 'CF', '2B', '3B', 'RF', 'LF', '1B'];
  const aptOf = (x, pos) => (x.ab.apt && x.ab.apt[pos]) || 'G';

  function buildLineup(bats) {
    const used = {}, slots = [];
    AP_ORDER.forEach((pos) => {
      let best = null, bv = -1e9;
      bats.forEach((x) => {
        if (used[x.player.id]) return;
        const v = batVal(x.ab) - Player.aptPenalty(aptOf(x, pos)) * 0.9 + (x.ab.pos === pos ? 3 : 0);
        if (v > bv) { bv = v; best = x; }
      });
      if (best) { used[best.player.id] = 1; slots.push({ x: best, pos, v: batVal(best.ab) - Player.aptPenalty(aptOf(best, pos)) * 0.35 }); }
    });
    const dh = bats.filter((x) => !used[x.player.id]).sort((a, b) => batVal(b.ab) - batVal(a.ab))[0];
    if (dh) { used[dh.player.id] = 1; slots.push({ x: dh, pos: 'DH', v: batVal(dh.ab) }); }
    /* 打順：3番＝いちばん打てる、4番＝長打、1番＝出塁と足、2番＝ミート、5番＝長打、あとは打力順 */
    const rest = slots.slice(), ord = {};
    const take = (n, f) => { if (!rest.length) return; const b = rest.reduce((m, s) => (f(s.x.ab) > f(m.x.ab) ? s : m)); ord[n] = b; rest.splice(rest.indexOf(b), 1); };
    take(3, batVal); take(4, (a) => a.power); take(1, (a) => a.meet * 0.5 + a.speed * 0.8); take(2, (a) => a.meet); take(5, (a) => a.power);
    rest.sort((a, b) => batVal(b.x.ab) - batVal(a.x.ab));
    [6, 7, 8, 9].forEach((n) => { if (rest.length) ord[n] = rest.shift(); });
    const starters = [];
    for (let n = 1; n <= 9; n++) if (ord[n]) { ord[n].ord = n; starters.push(ord[n]); }
    const bench = bats.filter((x) => !used[x.player.id]).sort((a, b) => batVal(b.ab) - batVal(a.ab));
    return { starters, bench };
  }

  /* 救援投手1人が1年に投げられる回の目安。救援が増えるほど、先発は短い回で降りる */
  const RELIEF_IP = 62, RELIEF_PER_GAME_MAX = 3.3;

  function buildStaff(pits) {
    const spKey = (x) => pitVal(x.ab) + (x.ab.stamina - 60) * 0.15;
    const sorted = pits.slice().sort((a, b) => spKey(b) - spKey(a));
    const sp = sorted.slice(0, 6);
    const rp = sorted.slice(6).sort((a, b) => pitVal(b.ab) - pitVal(a.ab));
    return { sp, rp };
  }

  function teamRating(lu, staff) {
    let bat = 0;
    for (let i = 0; i < 9; i++) bat += lu.starters[i] ? lu.starters[i].v : 50;
    bat /= 9;
    const avg = (l) => l.reduce((a, x) => a + pitVal(x.ab), 0) / Math.max(1, l.length);
    let pit;
    if (!staff.rp.length) pit = avg(staff.sp) - 2.5;          // 救援がいない（毎試合完投）ぶん、少し割り引く
    else {
      const top = staff.rp.slice(0, 4).map((x) => pitVal(x.ab));
      while (top.length < 4) top.push(55);
      pit = 0.72 * avg(staff.sp) + 0.28 * (top.reduce((a, v) => a + v, 0) / 4);
    }
    const raw = 0.55 * bat + 0.45 * pit;
    return { rating: 64 + 7 * Math.tanh((raw - 64) / 10), bat, pit };
  }

  function winP(ra, rb) { return 1 / (1 + Math.exp(-(ra - rb) / 13)); }
  function series(ra, rb, need, advA, maxG) {
    let a = advA || 0, b = 0, g = 0; const p = winP(ra, rb);
    while (a < need && b < need && g < maxG) { if (rnd() < p) a++; else b++; g++; }
    return { a, b, aWin: a >= need || (a > b && g >= maxG) };
  }

  function playLeague(L, year, usRating) {
    const T = L.teams;
    T.forEach((t) => {
      if (t.us) t.rating = usRating;
      else t.rating = clamp(0.55 * t.rating + 0.45 * 64 + gauss() * 2.6, 54, 74);
      t.w = 0; t.l = 0;
    });
    for (let i = 0; i < T.length; i++) for (let j = i + 1; j < T.length; j++) {
      const g = T[i].lg === T[j].lg ? 25 : 3, w = binom(g, winP(T[i].rating, T[j].rating));
      T[i].w += w; T[i].l += g - w; T[j].w += g - w; T[j].l += w;
    }
    const res = { year, lg: [] };
    [0, 1].forEach((lg) => {
      const tm = T.filter((t) => t.lg === lg); tm.forEach((t) => { t.tb = rnd(); });
      tm.sort((a, b) => b.w - a.w || b.tb - a.tb);
      const s1 = tm[0], s2 = tm[1], s3 = tm[2];
      const f = series(s2.rating, s3.rating, 2, 0, 3), w1 = f.aWin ? s2 : s3;
      const fin = series(s1.rating, w1.rating, 4, 1, 6), champ = fin.aWin ? s1 : w1;
      res.lg.push({
        lg, order: tm.map((t) => ({ name: t.name, w: t.w, l: t.l, us: !!t.us })),
        first: { hi: s2.name, lo: s3.name, a: f.a, b: f.b, win: w1.name },
        final: { hi: s1.name, lo: w1.name, a: fin.a, b: fin.b, win: champ.name },
        champ: champ.name, pennant: s1.name,
      });
    });
    const c0 = T.find((t) => t.name === res.lg[0].champ), c1 = T.find((t) => t.name === res.lg[1].champ);
    const js = series(c0.rating, c1.rating, 4, 0, 7);
    res.js = { e: c0.name, w: c1.name, a: js.a, b: js.b, win: js.aWin ? c0.name : c1.name };
    T.forEach((t) => { delete t.w; delete t.l; delete t.tb; });
    return res;
  }

  function usOutcome(res, name) {
    let me = null, lgi = -1, rank = 0;
    res.lg.forEach((r) => r.order.forEach((t, i) => { if (t.name === name) { me = t; lgi = r.lg; rank = i + 1; } }));
    const r = res.lg[lgi];
    let post;
    if (rank >= 4) post = 'ポストシーズン進出なし';
    else if (res.js.win === name) post = '日本一';
    else if (r.champ === name) post = '日本シリーズ敗退';
    else if (rank >= 2 && r.first.win !== name) post = 'クライマックスシリーズ・ファーストステージ敗退';
    else post = 'クライマックスシリーズ・ファイナルステージ敗退';
    return { rank, lg: lgi, w: me.w, l: me.l, pennant: rank === 1, post, champion: post === '日本一' };
  }

  /* ---------- 打者の1年 ---------- */

  function batGames(x, isStarter, benchIdx) {
    const inj = rnd() < 0.07 ? 0.45 : 1;
    if (isStarter) return Math.round(clamp(TEAM_G * (0.94 + gauss() * 0.04), 100, TEAM_G) * inj);
    return Math.round(clamp(62 - benchIdx * 9 + (batVal(x.ab) - 62) * 1.4 + gauss() * 10, 0, 100) * inj);
  }

  function batLine(x, G) {
    const a = effBat(x.ab), r = batVal(x.ab);
    const s = { g: G, pa: 0, ab: 0, h: 0, d2: 0, d3: 0, hr: 0, rbi: 0, r: 0, bb: 0, hbp: 0, sh: 0, sf: 0, so: 0, sb: 0, cs: 0, tb: 0 };
    if (G <= 0) return s;
    const paPerG = G >= 100 ? 4.0 + clamp((r - 70) / 14, 0, 1) * 0.35 : 2.4 + clamp((r - 70) / 14, 0, 1) * 1.8;
    const PA = Math.round(G * paPerG);
    const k = clamp(0.23 - (a.meet - 72) * 0.004 + (a.power - 70) * 0.0015, 0.08, 0.26);
    const bb = clamp(0.07 + (a.meet - 72) * 0.0012 + (a.power - 72) * 0.001, 0.03, 0.15);
    const babip = clamp(0.272 + (a.meet - 72) * 0.0022 + (a.speed - 70) * 0.0012, 0.27, 0.37);
    const hrRate = clamp(0.017 + (a.power - 72) * 0.0019 + (a.traj - 2) * 0.007, 0.002, 0.075);
    const t3 = clamp(0.015 + (a.speed - 70) * 0.0012, 0.002, 0.06);
    const d2 = clamp(0.19 + (a.power - 70) * 0.002 + (a.speed - 70) * 0.001, 0.1, 0.32);
    for (let i = 0; i < PA; i++) {
      s.pa++;
      let u = rnd();
      if (u < k) { s.so++; s.ab++; continue; }
      u -= k;
      if (u < bb) { s.bb++; continue; }
      u -= bb;
      if (u < 0.009) { s.hbp++; continue; }
      if (rnd() < 0.012) { s.sh++; continue; }
      if (rnd() < 0.012) { s.sf++; s.rbi++; continue; }
      s.ab++;
      if (rnd() < hrRate) { s.hr++; s.h++; continue; }
      if (rnd() < babip) {
        s.h++;
        const y = rnd();
        if (y < t3) s.d3++; else if (y < t3 + d2) s.d2++;
      }
    }
    const onBase = s.h - s.hr + s.bb + s.hbp;
    const att = onBase * clamp((a.speed - 64) * 0.008, 0, 0.28);
    const sbp = clamp(0.62 + (a.speed - 70) * 0.008, 0.4, 0.9);
    const nAtt = Math.max(0, Math.round(att + gauss() * Math.sqrt(att + 0.01)));
    for (let j = 0; j < nAtt; j++) { if (rnd() < sbp) s.sb++; else s.cs++; }
    s.r = Math.max(s.hr, Math.round(s.hr + (onBase - s.cs) * (0.30 + (a.speed - 70) * 0.003) + gauss() * 3));
    s.rbi += Math.max(0, Math.round(s.hr * 1.6 + (s.h - s.hr) * (0.22 + (a.power - 70) * 0.002) + gauss() * 3));
    s.rbi = Math.max(s.rbi, s.hr);
    s.tb = s.h + s.d2 + 2 * s.d3 + 3 * s.hr;
    return s;
  }

  /* セイバー指標（推定）。wOBA → wRC+（リーグ平均＝100）、守備（UZR の推定）、WAR */
  const WOBA_W = { bb: 0.69, hbp: 0.72, s: 0.89, d2: 1.27, d3: 1.62, hr: 2.10 };
  const WOBA_LG = { woba: 0.336, scale: 1.20, rpa: 0.127 };
  function wOBA(s) {
    const den = (s.ab || 0) + (s.bb || 0) + (s.sf || 0) + (s.hbp || 0);
    if (!den) return null;
    const sg = (s.h || 0) - (s.d2 || 0) - (s.d3 || 0) - (s.hr || 0);
    return (WOBA_W.bb * (s.bb || 0) + WOBA_W.hbp * (s.hbp || 0) + WOBA_W.s * sg + WOBA_W.d2 * (s.d2 || 0) + WOBA_W.d3 * (s.d3 || 0) + WOBA_W.hr * (s.hr || 0)) / den;
  }
  function wrcPlus(s) {
    const w = wOBA(s); if (w == null) return null;
    return Math.round(((w - WOBA_LG.woba) / WOBA_LG.scale + WOBA_LG.rpa) / WOBA_LG.rpa * 100);
  }
  const UZR_W = { '1B': [0.20, 0.10, 0.02, 0.5], '2B': [0.34, 0.12, 0.06, 1.1], '3B': [0.28, 0.12, 0.10, 0.9], SS: [0.36, 0.12, 0.10, 1.2],
    LF: [0.26, 0.06, 0.10, 0.8], CF: [0.34, 0.06, 0.10, 1.1], RF: [0.26, 0.06, 0.14, 0.8] };
  function estUZR(x, pos, G) {
    const w = UZR_W[pos]; if (!w || !G) return null;
    const a = effBat(x.ab);
    let v = ((a.field - 70) * w[0] + (a.catch - 70) * w[1] + (a.arm - 70) * w[2]) * w[3] * 0.75 - Player.aptPenalty(aptOf(x, pos)) * 0.2;
    v += (rnd() - 0.5) * 7;
    v = clamp(v, -20, 20) * Math.min(1, G / TEAM_G);
    return Math.round(v * 10) / 10;
  }
  const POS_ADJ = { C: 11, SS: 6.6, '2B': 2.2, '3B': 2.2, CF: 2.2, LF: -6.6, RF: -6.6, '1B': -11, DH: -19.8 };
  function batWar(s) {
    if (!s || !s.pa || !s.g) return 0;
    const w = wrcPlus(s); if (w == null) return 0;
    const bat = (w / 100 - 1) * WOBA_LG.rpa * s.pa;
    const adj = (POS_ADJ[s.pos] || 0) * Math.min(1, s.g / TEAM_G) * (s.ord ? 1 : 0.6);
    return Math.round((bat + (s.uzr || 0) + adj + 20 * s.pa / 600) / 10 * 10) / 10;
  }

  /* ---------- 投手の1年 ---------- */

  function rates(x, sc, cgOnly) {
    const era = clamp(4.55 - (sc - 62) * 0.085 + gauss() * 0.4 + (cgOnly ? 0.25 : 0), 1.0, 7.0);
    return {
      era,
      k9: clamp(6.4 + (sc - 60) * 0.09 + (x.ab.velo - 150) * 0.04 + gauss() * 0.6, 3.5, 12.5),
      bb9: clamp(3.3 - (x.ab.control - 60) * 0.035 + gauss() * 0.35, 1.0, 5.5),
    };
  }

  function fill(line, rt) {
    const ip = line.outs / 3;
    line.er = Math.round(rt.era * ip / 9);
    line.so = Math.round(ip / 9 * rt.k9);
    line.bb = Math.round(ip / 9 * rt.bb9);
    line.h = Math.round(ip / 9 * clamp(8.4 + (rt.era - 3.8) * 0.9, 5.5, 12));
    line.hr = Math.round(ip / 9 * clamp(0.95 + (rt.era - 3.8) * 0.16, 0.25, 1.9));
    return line;
  }
  const emptyPit = () => ({ g: 0, gs: 0, cg: 0, w: 0, l: 0, sv: 0, hld: 0, outs: 0, h: 0, hr: 0, bb: 0, so: 0, er: 0 });
  function pitWar(s) { const ip = (s.outs || 0) / 3; return ip ? Math.round((5.2 - s.er * 9 / ip) * ip / 90 * 10) / 10 : 0; }

  /** 投手陣の1年。W・L はチームの勝ち負けを分ける。返すのは [{ x, line, pr }] */
  function pitchSeason(staff, W, L) {
    const sp = staff.sp, rp = staff.rp, nr = rp.length;
    const rows = [];
    const reliefPerGame = Math.min(RELIEF_PER_GAME_MAX, nr * RELIEF_IP / TEAM_G);
    /* 先発の登板数：6人で143試合を回す。けがをした先発の分は、ほかの先発が埋める */
    const gsW = sp.map(() => (rnd() < 0.08 ? 0.5 : 1));
    const gs = split(TEAM_G, gsW);
    let spOuts = 0;
    sp.forEach((x, i) => {
      const line = emptyPit();
      line.g = line.gs = gs[i];
      let ipps;
      if (!nr) { ipps = 9; line.cg = line.gs; }
      else {
        ipps = clamp(9 - reliefPerGame + (x.ab.stamina - 65) * 0.03 + (pitVal(x.ab) - 70) * 0.02 + gauss() * 0.3, 5.0, 8.9);
        line.cg = binom(line.gs, clamp(0.02 + (ipps - 6.5) * 0.12, 0, 0.6));
      }
      line.outs = Math.round(line.gs * ipps * 3);
      spOuts += line.outs;
      rows.push({ x, line, pr: '先発', ipps });
    });
    /* 救援：1人目は抑え、あとは中継ぎ。投げる回は、先発が投げなかった回を分ける */
    let rpOuts = Math.max(0, TEAM_G * 27 - spOuts);
    if (nr) {
      const cap = rp.map((x, i) => Math.round((i === 0 ? 60 : 70) * 3 * (rnd() < 0.08 ? 0.45 : 1)));
      const wts = rp.map((x, i) => (i === 0 ? 1.0 : clamp(1 - i * 0.09, 0.25, 1)) * Math.exp((pitVal(x.ab) - 65) * 0.03));
      let share = split(rpOuts, wts).map((v, i) => Math.min(v, cap[i]));
      const over = rpOuts - share.reduce((a, v) => a + v, 0);
      if (over > 0) {                       // 救援が投げきれない分は、先発が長く投げる
        const add = split(over, rows.map((r) => r.line.gs));
        rows.forEach((r, i) => { r.line.outs += add[i]; });
      }
      rp.forEach((x, i) => {
        const line = emptyPit();
        line.outs = share[i];
        line.g = Math.min(72, Math.max(line.outs ? 1 : 0, Math.round(line.outs / 3 / clamp(1.0 + gauss() * 0.06, 0.8, 1.3))));
        rows.push({ x, line, pr: i === 0 ? '抑え' : '中継ぎ' });
      });
    }
    rows.forEach((r) => { r.rt = rates(r.x, pitVal(r.x.ab), !nr); fill(r.line, r.rt); });
    /* 勝ち負け。救援がいなければ全部先発に付く */
    const spRows = rows.filter((r) => r.pr === '先発'), rpRows = rows.filter((r) => r.pr !== '先発');
    /* 救援に付く勝ち負けは、救援が投げた回の割合に応じて（救援が多いほど、先発に付く分は減る） */
    const rShare = rpRows.reduce((t, r) => t + r.line.outs, 0) / (TEAM_G * 27);
    const dsW = 1 - Math.min(0.26, rShare * 1.25), dsL = 1 - Math.min(0.22, rShare * 1.05);
    const Ws = Math.round(W * dsW), Ls = Math.round(L * dsL);
    split(Ws, spRows.map((r) => r.line.gs * Math.exp((3.9 - r.rt.era) * 0.25))).forEach((v, i) => { spRows[i].line.w = v; });
    split(Ls, spRows.map((r) => r.line.gs * Math.exp((r.rt.era - 3.9) * 0.25))).forEach((v, i) => { spRows[i].line.l = v; });
    if (rpRows.length) {
      split(W - Ws, rpRows.map((r) => r.line.outs * Math.exp((3.9 - r.rt.era) * 0.2))).forEach((v, i) => { rpRows[i].line.w = v; });
      split(L - Ls, rpRows.map((r) => r.line.outs * Math.exp((r.rt.era - 3.9) * 0.2))).forEach((v, i) => { rpRows[i].line.l = v; });
      const cgW = spRows.reduce((a, r) => a + Math.round(r.line.cg * (r.line.gs ? r.line.w / r.line.gs : 0)), 0);
      const closer = rpRows[0];
      closer.line.sv = Math.max(0, Math.min(Math.round(closer.line.g * clamp(0.62 + (closer.rt.era < 3 ? 0.06 : 0) + gauss() * 0.05, 0.4, 0.8)),
        Math.round((W - cgW) * 0.6)));
      rpRows.slice(1).forEach((r, i) => { r.line.hld = Math.max(0, Math.round(r.line.g * clamp(0.42 - i * 0.04 + gauss() * 0.05, 0.05, 0.6))); });
    }
    return rows;
  }

  /* ---------- 個人タイトル ---------- */

  const BAT_TITLES = [['首位打者', 'avg', 0.330, 0.016], ['本塁打王', 'hr', 40, 8], ['打点王', 'rbi', 112, 13], ['盗塁王', 'sb', 38, 9], ['最多安打', 'h', 182, 11]];
  const PIT_TITLES = [['最優秀防御率', 'era', 2.1, 0.32], ['最多勝', 'w', 16, 2.2], ['最多奪三振', 'so', 200, 22], ['最多セーブ', 'sv', 40, 5], ['最多ホールド', 'hld', 40, 6]];
  const f3 = (v) => { const s = v.toFixed(3); return s.replace(/^0/, ''); };

  function awardTitles(brows, prows, pennant) {
    const out = [], qPA = TEAM_G * 3.1;
    BAT_TITLES.forEach((t) => {
      const bm = t[2] + gauss() * t[3];
      let best = null, bv = -1;
      brows.forEach((r) => {
        const v = t[1] === 'avg' ? (r.s.pa >= qPA && r.s.ab ? r.s.h / r.s.ab : -1) : r.s[t[1]];
        if (v > bv) { bv = v; best = r; }
      });
      if (best && bv > bm) out.push({ x: best.x, title: t[0], v: t[1] === 'avg' ? f3(bv) : String(bv) });
    });
    PIT_TITLES.forEach((t) => {
      const bm = t[2] + gauss() * t[3];
      const isEra = t[1] === 'era';
      let best = null, bv = isEra ? 99 : -1;
      prows.forEach((r) => {
        const ip = r.line.outs / 3;
        const v = isEra ? (ip >= TEAM_G ? r.line.er * 9 / ip : 99) : r.line[t[1]];
        if (isEra ? v < bv : v > bv) { bv = v; best = r; }
      });
      if (best && (isEra ? bv < bm : bv > bm)) out.push({ x: best.x, title: t[0], v: isEra ? bv.toFixed(2) : String(bv) });
    });
    if (pennant) {     /* MVP：リーグ優勝した年の、チームでいちばん貢献した選手 */
      let bx = null, bw = -99;
      brows.forEach((r) => { if (r.s.war > bw) { bw = r.s.war; bx = r.x; } });
      prows.forEach((r) => { const w = pitWar(r.line); if (w > bw) { bw = w; bx = r.x; } });
      if (bx && bw >= 3) out.push({ x: bx, title: 'MVP', v: '' });
    }
    return out;
  }

  /* ---------- 1年を進める ---------- */

  /** チームの選手（このゲームの、その年に試合に出られる現役） */
  function rosterOf(list, gid, year) {
    return list.filter((x) => x.v === 2 && x.gid === gid && x.status === '現役' && draftCal(x) < year);
  }
  function counts(list, gid, year) {
    const act = rosterOf(list, gid, year);
    return { bat: act.filter((x) => !isPit(x)).length, pit: act.filter(isPit).length };
  }

  /**
   * 秋の大会がすべて終わったときに呼ぶ。いまの年（西暦）のシーズンを進める。
   * 返り値：{ year, formed, n, h } または null（もう進めてある／何もない）
   */
  function runSeason(state, list) {
    const gid = state.gid, gameYear = state.year, year = Body.START_YEAR + gameYear - 1;
    list.forEach((x) => { ensure(x, gid); });
    adopt(state, list);               // 以前のゲームでプロ入りした選手も、このチームに加える
    const mine = list.filter((x) => x.v === 2 && x.gid === gid);
    mine.forEach((x) => { if (x.year < gameYear) x.lastReveal = gameYear; });
    const L = league(state);
    if (L.lastYear >= year) return null;
    L.lastYear = year;
    /* ① 能力の変化（チームができていない年のぶんも、毎年）。育成選手の支配下登録も */
    mine.forEach((x) => {
      if (x.status === '引退' || draftCal(x) >= year) return;
      for (let y = (x.devYear || draftCal(x)) + 1; y <= year; y++) {
        develop(x, ageIn(x, y));
        x.devYear = y;
        if (x.status === '育成') {
          const v = valOf(x), yrs = y - draftCal(x);
          if ((v >= 64 && chance(0.6)) || (yrs >= 2 && v >= 58 && chance(0.35))) { x.status = '現役'; x.promotedYear = y; }
        }
      }
    });
    const act = rosterOf(list, gid, year);
    const bats = act.filter((x) => !isPit(x)), pits = act.filter(isPit);
    const report = { year, formed: false, bat: bats.length, pit: pits.length };
    if (bats.length >= MIN_BAT && pits.length >= MIN_PIT) {
      report.formed = true;
      const lu = buildLineup(bats), staff = buildStaff(pits), tr = teamRating(lu, staff);
      const res = playLeague(L, year, tr.rating), me = usOutcome(res, L.us);
      const rk = me.rank;
      /* ② 打者 */
      const cur = [];
      lu.starters.forEach((s) => cur.push({ x: s.x, st: true, ord: s.ord, pos: s.pos }));
      lu.bench.forEach((x, i) => cur.push({ x, st: false, bi: i, ord: 0, pos: x.ab.pos }));
      cur.forEach((c) => { c.G = batGames(c.x, c.st, c.bi || 0); if (c.x.promotedYear === year && c.G < 10) c.G = RNG.range(10, 45); });
      /* 控えの出番は、チームぜんたいで限りがある（控えが大勢いても、打席の合計が増えすぎないように） */
      const BENCH_G = 330;
      const bsum = cur.reduce((t, c) => t + (c.st ? 0 : c.G), 0);
      if (bsum > BENCH_G) cur.forEach((c) => { if (!c.st) c.G = Math.round(c.G * BENCH_G / bsum); });
      /* けがで休んだ先発の代わりに多く出た控えは、先発（出場が多い9人）として扱う */
      const top9 = cur.slice().sort((a, b) => b.G - a.G).slice(0, 9);
      const outs = cur.filter((c) => c.st && top9.indexOf(c) < 0).sort((a, b) => b.G - a.G);
      top9.filter((c) => !c.st).forEach((c) => {
        const o = outs.shift(); if (!o) return;
        c.st = true; c.ord = o.ord; c.pos = Player.aptPenalty(aptOf(c.x, o.pos)) <= 15 || o.pos === 'DH' ? o.pos : c.x.ab.pos;
        o.st = false; o.ord = 0; o.pos = o.x.ab.pos;
      });
      const brows = cur.map((c) => {
        const s = Object.assign({ y: year, age: ageIn(c.x, year), rk, ord: c.ord, pos: c.pos, titles: [] }, batLine(c.x, c.G));
        s.uzr = estUZR(c.x, c.pos, Math.round(c.G * (c.st ? 1 : 0.6)));
        s.war = batWar(s);
        c.x.seasons.push(s);
        return { x: c.x, s };
      });
      /* ③ 投手 */
      const prows = pitchSeason(staff, me.w, me.l).map((r) => {
        const s = Object.assign({ y: year, age: ageIn(r.x, year), rk, pr: r.pr, titles: [] }, r.line);
        s.war = pitWar(s);
        r.x.seasons.push(s);
        return { x: r.x, line: s };
      });
      const titles = awardTitles(brows, prows, me.pennant);
      titles.forEach((t) => { const se = t.x.seasons[t.x.seasons.length - 1]; se.titles.push(t.title); });
      const sum = (rows, k) => rows.reduce((a, r) => a + ((r.s ? r.s[k] : r.line[k]) || 0), 0);
      const h = {
        year, rank: me.rank, lg: me.lg, w: me.w, l: me.l, pennant: me.pennant, post: me.post, champion: me.champion,
        rating: Math.round(tr.rating * 10) / 10, bat: Math.round(tr.bat * 10) / 10, pit: Math.round(tr.pit * 10) / 10,
        nb: bats.length, np: pits.length, sp: staff.sp.length, rp: staff.rp.length, res,
        titles: titles.map((t) => ({ id: t.x.player.id, name: t.x.player.name, title: t.title, v: t.v })),
        hr: sum(brows, 'hr'), era: (() => { const o = sum(prows, 'outs'); return o ? Math.round(sum(prows, 'er') * 27 / o * 100) / 100 : 0; })(),
      };
      L.hist.push(h);
      report.h = h;
    }
    /* ④ 引退 */
    const retired = [];
    /* チームができる前の年は、試合が無いので出番も無い。その年は数えず、引退も年齢（41歳）だけにする
       （以前は、チームができる前の「出番の無い年」も数えていて、チームができた途中の若い選手が引退していた） */
    mine.forEach((x) => {
      if (x.status === '引退' || draftCal(x) >= year) return;
      const age = ageIn(x, year);
      if (!report.formed) {
        if (age >= 41) { x.status = '引退'; x.retireYear = year; retired.push(x.player.name); }
        return;
      }
      /* 前の版のデータ：数え方を直したので、実際にチームで戦った年から数え直す */
      if (x.teamYears == null) {
        const ts = x.seasons.filter((t) => !t.old && t.y < year);
        x.teamYears = ts.length;
        let idle = 0;
        for (let k = ts.length - 1; k >= 0 && !(ts[k].g > 0); k--) idle++;
        x.idle = idle;
      }
      /* チームで戦った年数（チームができる前の年・以前の版の記録は数えない） */
      x.teamYears += 1;
      const n = x.teamYears;
      if (x.status === '育成') {
        if (n >= 4) { x.status = '引退'; x.retireYear = year; retired.push(x.player.name); }
        return;
      }
      const e = x.seasons[x.seasons.length - 1];
      const played = e && e.y === year ? (e.gs != null ? e.g * 2 + e.gs * 3 : e.g) : 0;
      x.idle = played === 0 ? (x.idle || 0) + 1 : 0;
      const v = valOf(x);
      let go = false;
      if (age >= 41) go = true;
      else if (age >= 35 && v < 80 && chance(0.45)) go = true;
      else if (age >= 33 && played < 30 && chance(0.4)) go = true;
      else if (x.idle >= 3 && age >= 24 && chance(0.6)) go = true;
      else if (n >= 6 && v < 58 && chance(0.3)) go = true;
      if (go) { x.status = '引退'; x.retireYear = year; retired.push(x.player.name); }
    });
    if (report.h) report.h.retired = retired;
    report.retired = retired;
    return report;
  }

  /* ---------- 表示用 ---------- */

  function batTotals(rows) {
    const t = { g: 0, pa: 0, ab: 0, h: 0, d2: 0, d3: 0, hr: 0, rbi: 0, r: 0, bb: 0, hbp: 0, sh: 0, sf: 0, so: 0, sb: 0, cs: 0, tb: 0, war: 0, uzr: 0 };
    rows.forEach((s) => Object.keys(t).forEach((k) => { t[k] += s[k] || 0; }));
    t.war = Math.round(t.war * 10) / 10; t.uzr = Math.round(t.uzr * 10) / 10;
    return t;
  }
  function pitTotals(rows) {
    const t = Object.assign(emptyPit(), { war: 0 });
    rows.forEach((s) => Object.keys(t).forEach((k) => { t[k] += s[k] || 0; }));
    t.war = Math.round(t.war * 10) / 10;
    return t;
  }
  function batCalc(s) {
    const ab = s.ab || 0, den = ab + (s.bb || 0) + (s.hbp || 0) + (s.sf || 0);
    const avg = ab ? s.h / ab : 0, obp = den ? (s.h + s.bb + s.hbp) / den : 0;
    const tb = s.tb != null ? s.tb : s.h + s.d2 + 2 * s.d3 + 3 * s.hr, slg = ab ? tb / ab : 0;
    return { avg, obp, slg, ops: obp + slg, has: ab > 0 };
  }
  const eraOf = (s) => (s.outs ? s.er * 27 / s.outs : null);
  const whipOf = (s) => (s.outs ? ((s.h || 0) + (s.bb || 0)) * 3 / s.outs : null);
  function warOf(x) { return Math.round((x.seasons || []).reduce((a, s) => a + (s.war || 0), 0) * 10) / 10; }
  function titlesOf(x) {
    const m = {};
    (x.seasons || []).forEach((s) => (s.titles || []).forEach((t) => { (m[t] = m[t] || []).push(s.y); }));
    return Object.keys(m).map((k) => ({ name: k, years: m[k] }));
  }
  /** いちばん多く出た「打順＋守備位置」（例：3遊）か、投手の役割 */
  function mainRole(x) {
    const ss = (x.seasons || []).filter((s) => !s.old);
    if (isPit(x)) {
      const m = {}; let best = null;
      ss.forEach((s) => { if (!s.g) return; m[s.pr] = (m[s.pr] || 0) + s.g; if (!best || m[s.pr] > m[best]) best = s.pr; });
      return best;
    }
    const m = {}; let best = null;
    ss.forEach((s) => { if (!(s.g > 0)) return; const k = roleText(s); m[k] = (m[k] || 0) + s.g; if (!best || m[k] > m[best]) best = k; });
    return best;
  }
  function roleText(s) {
    if (s.old) return '';
    if (s.pr) return s.pr;
    if (!(s.g > 0)) return '';
    return s.ord ? s.ord + posShort(s.pos === 'DH' ? 'DH' : s.pos) : '控' + posShort(s.pos);
  }

  return {
    TEAM_G, MIN_BAT, MIN_PIT,
    ensure, attach, adopt, runSeason, league, lgName, rename, counts, rosterOf, teamNameOf,
    isPit, draftCal, ageIn, birthOf, batVal, pitVal, valOf,
    batTotals, pitTotals, batCalc, eraOf, whipOf, wrcPlus, warOf, titlesOf, mainRole, roleText, f3,
    _develop: develop, _pitchSeason: pitchSeason, _buildStaff: buildStaff, _entryAbility: entryAbility,
  };
})();
