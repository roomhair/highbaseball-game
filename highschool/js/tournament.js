/* ==================================================
   高校野球  tournament.js

   相手校を作り、トーナメントの山を組む。
   ・相手は「大会の強さ（level）」から作る。level をそのまま平均能力に
     使っているので、数字を上げれば相手も強くなる。
   ・強さは1試合ごとに確率表から引いた幅だけ上がる。地方大会の表の
     平均は自軍が1試合で強くなる幅に合わせてあるので、勝ち上がっても
     相手との差がひとりでに開いたり縮んだりしない。
     全国大会は別の表（NAT_STEP）を使い、自軍の伸びより速く上がる。
   ・表から引くので、低い確率で前の相手より弱いところが当たる
     （そのほうが大会らしい）。
     ただし準々決勝→準決勝→決勝だけは必ず強くなる。
   ================================================== */
'use strict';

const Tournament = (() => {

  /* 相手校の学年構成。夏の大会なので3年生が主体 */
  function rollGrade() {
    const r = Math.random();
    return r < 0.50 ? 3 : (r < 0.83 ? 2 : 1);
  }

  /* 投手だけは1年生の比率を上げてある。どんな強豪校でも、
     決勝までの見せ場は3年生中心でも、数年後に向けて1年生の投手を
     育てておかないとチームが続かないため */
  function rollPitcherGrade() {
    const r = Math.random();
    return r < 0.40 ? 3 : (r < 0.68 ? 2 : 1);
  }

  /* 秋・春の全国大会は、どの学校も3年生がすでに引退している
     （自軍と同じ事情）ので、相手校にも3年生は出さない */
  function rollGradeNoSenior() {
    return RNG.chance(0.55) ? 2 : 1;
  }

  function rollPitcherGradeNoSenior() {
    return RNG.chance(0.45) ? 2 : 1;
  }

  const FALL_SPRING_KINDS = ['fallPref', 'fallDistrict', 'fallJingu', 'spring'];

  /** level の強さの相手校を1つ作る。kind を渡すと、秋・春の全国大会では
      3年生を出さない（省略時は従来どおり夏の大会として作る） */
  /* 毎月の練習による成長（body.js の practiceGrowth）で自軍が伸びる分、相手を全体に強くして釣り合わせる。
     能力が全体に+1伸びると、相手の強さ（level）の+1.5〜2ほどに相当する */
  const OPP_LEVEL_BONUS = 2.5;

  function makeTeam(name, level, kind) {
    /* 相手の選手は、身長の上限が自校より高く（200cm）、ばらつきは少しだけ小さい */
    Body.setHtProfile({ cap: 200, sd: 0.93 });
    try { return makeTeamInner(name, level, kind); } finally { Body.setHtProfile(null); }
  }

  function makeTeamInner(name, level, kind) {
    level += OPP_LEVEL_BONUS;
    const t = Team.create(name);
    const noSenior = FALL_SPRING_KINDS.indexOf(kind) >= 0;
    /* 強い相手ほど、投手に比べて野手が強く作られすぎていた（投手が弱いのに打線だけ強い）。
       投手を底上げしたぶん、野手を少し下げて、チーム全体の強さは変えない */
    const batLevel = level - Math.max(0, Math.min(6, (level - 45) * 0.12));
    /* 野手13人。守る場所が8つぶん揃うように配る（DHは持ち場にしない） */
    const posList = DATASET_POSITIONS.slice();
    for (let i = 0; i < 5; i++) posList.push(RNG.pick(FIELD_POSITIONS));
    posList.forEach((pos) => {
      const grade = noSenior ? rollGradeNoSenior() : rollGrade();
      t.batters.push(Player.newBatter({ grade, pos, level: batLevel, practice: true, genius: false }));
    });
    for (let i = 0; i < 7; i++) {
      const grade = noSenior ? rollPitcherGradeNoSenior() : rollPitcherGrade();
      const p = Player.newPitcher({ grade, level, practice: true, genius: false });
      /* 夏の全国大会に出てくる学校の投手は、球速を一段上げる（全国の舞台らしい速球） */
      if (kind === 'national') p.velo = Math.min(Body.VELO_MAX, p.velo + CONFIG.FIELD.NAT_VELO_BONUS);
      t.pitchers.push(p);
    }
    /* 相手に天才がいるのは、20チームに1チームほど（そのチームの誰か1人） */
    if (RNG.chance(1 / 35)) Player.forceGenius(RNG.pick(t.batters.concat(t.pitchers)));
    Team.autoLineup(t);
    /* 1000チームに1チーム、4番ショートに部屋がいる（大会や回戦は関係ない） */
    if (test.heya || RNG.chance(1 / 1000)) addHeya(t, batLevel);
    return t;
  }

  /* テストプレイ用（?test=heya）。ふだんは使わない */
  const test = { heya: false };

  /** 相手チームのショートを部屋に入れ替えて、4番に置く */
  function addHeya(t, level) {
    const h = Player.newHeya({ level });
    let idx = t.lineup.findIndex((s) => s.pos === 'SS');
    if (idx < 0) idx = 3;
    const old = t.lineup[idx] && Team.find(t, t.lineup[idx].pid);
    if (old) t.batters = t.batters.filter((p) => p.id !== old.id);
    t.batters.push(h);
    t.lineup[idx] = { pid: h.id, pos: 'SS' };
    const tmp = t.lineup[3]; t.lineup[3] = t.lineup[idx]; t.lineup[idx] = tmp;
    Team.repair(t);
    return t;
  }

  /* 全国大会の1〜3回戦は「早い」表（地方大会の決勝とほぼ同じ強さ）、
     4回戦（無ければ準々決勝）から先は「遅い」表（一気に強くなる）を使う */
  const NAT_LATE_FROM = ['4回戦', '準々決勝', '準決勝', '決勝'];

  /** その大会・その回で使う確率表。roundName は「これから当たる回」の名前 */
  function stepTable(kind, roundName) {
    if (kind === 'national') {
      return NAT_LATE_FROM.indexOf(roundName) >= 0 ? CONFIG.FIELD.NAT_STEP_LATE : CONFIG.FIELD.NAT_STEP_EARLY;
    }
    if (kind === 'fallPref') return CONFIG.FIELD.FALL_PREF_STEP;
    if (kind === 'fallDistrict') return CONFIG.FIELD.FALL_DISTRICT_STEP;
    if (kind === 'fallJingu') return CONFIG.FIELD.FALL_JINGU_STEP;
    if (kind === 'spring') return CONFIG.FIELD.SPRING_STEP;
    return CONFIG.FIELD.STEP;
  }

  /** その大会で使う回の名前の並び。1回戦から決勝まで */
  function roundsFor(kind) {
    /* 秋季県大会は4試合（決勝まで進めば3勝で秋季地区大会へ） */
    if (kind === 'fallPref') return ['1回戦', '準々決勝', '準決勝', '決勝'];
    /* 秋季地区大会は3試合（決勝まで進めば2勝で春の全国大会、
       優勝すれば秋の全国大会へ） */
    if (kind === 'fallDistrict') return ['1回戦', '準決勝', '決勝'];
    if (kind === 'fallJingu') return ['1回戦', '準決勝', '決勝'];
    /* 夏の県大会・夏の全国大会・春の大会は、どれも
       1〜3回戦・準々決勝・準決勝・決勝の6試合 */
    return ['1回戦', '2回戦', '3回戦', '準々決勝', '準決勝', '決勝'];
  }

  /** 確率表から1つ引く。表の平均はそのままに、平均からのぶれだけを STEP_SPREAD 倍に縮める
      （弱い相手・強い相手に当たる振れ幅を小さくする） */
  function rollStep(kind, roundName) {
    const m = stepMean(kind, roundName);
    return m + (rollStepRaw(kind, roundName) - m) * CONFIG.FIELD.STEP_SPREAD;
  }
  function rollStepRaw(kind, roundName) {
    const table = stepTable(kind, roundName);
    const total = table.reduce((a, r) => a + r.weight, 0);
    let r = Math.random() * total;
    for (let i = 0; i < table.length; i++) {
      r -= table[i].weight;
      if (r <= 0) return table[i].add[0] + Math.random() * (table[i].add[1] - table[i].add[0]);
    }
    const last = table[table.length - 1];
    return last.add[0] + Math.random() * (last.add[1] - last.add[0]);
  }

  /** 期待値を動かさない引き。平均0のぶれだけを返す。
      地方大会の決勝から全国大会の1回戦へ移るときに使う。
      地方大会の表を使うので、ぶれ方は大会の中の1試合ぶんと同じになる */
  function rollDrift() {
    return rollStep('local') - stepMean('local');
  }

  /** 表の平均。オフの練習相手の強さなど、めやすが要るところで使う */
  function stepMean(kind, roundName) {
    const table = stepTable(kind, roundName);
    let w = 0, s = 0;
    table.forEach((r) => { w += r.weight; s += r.weight * (r.add[0] + r.add[1]) / 2; });
    return w ? s / w : 0;
  }

  /**
   * 1回戦から決勝までの強さを決める。
   * 1回戦の from から、1試合ごとに確率表で引いた幅だけ積み上げる。
   * 表の平均は自軍が1試合で強くなる幅に合わせてあるので、
   * 勝ち上がる間の「自分と相手の差」はおおむね保たれる。
   * ・低い確率で、前の相手より弱いところが当たる
   * ・ただし準々決勝から先は必ず強くなる
   * from は自軍の強さと関係のない固定値なので、
   * チームが強くなればそのぶん勝ち上がりやすくなる。
   */
  function strengthLadder(from, rounds, scale, kind) {
    const k = scale || 1;
    const out = [from];
    for (let i = 1; i < rounds.length; i++) {
      const mustRise = rounds[i] === '準々決勝' || rounds[i] === '準決勝' || rounds[i] === '決勝';
      let add = rollStep(kind, rounds[i]);
      /* 準々決勝から先は必ず強くなる。引き直さず、下限を入れるだけ */
      if (mustRise && add < 0.6) add = 0.6 + Math.random() * 1.6;
      out.push(out[i - 1] + add * k);
    }
    return out.map((v) => RNG.clamp(Math.round(v), 6, 96));
  }

  /** 山を組む。kind は 'local'（地方大会）か 'national'（全国大会）。
      scale はその年のゆらぎ（1なら平年） */
  function create(kind, from, scale, usedNames, prefPool) {
    const rounds = roundsFor(kind);
    const levels = strengthLadder(from, rounds, scale, kind);
    /* 同じ大会の中で同じ高校名が出ないようにするだけ。
       年をまたげば同じ名前が出てよい（常連校が何年も出てくるほうが自然） */
    const used = usedNames || new Set();
    /* 県大会（夏・秋）は同じ県の高校どうしなので、県の名簿から選ぶ。
       何年かに一度は、前に当たった高校がまた出てくる。
       それ以外（地区大会・全国大会など）は別の県の高校なので、
       県の名簿にある名前は使わない */
    const inPref = prefPool && (kind === 'local' || kind === 'fallPref');
    if (prefPool && !inPref) prefPool.forEach((n) => used.add(n));
    const draw = () => {
      if (inPref) {
        const rest = prefPool.filter((n) => !used.has(n));
        if (rest.length) { const n = NAMES.pick(rest); used.add(n); return n; }
      }
      return NAMES.schoolName(used, kind);
    };
    return {
      kind,
      rounds: rounds.map((name, i) => ({
        name,
        level: levels[i],
        schoolName: draw(),
        done: false,
      })),
      index: 0,
      runsFor: 0, runsAgainst: 0, games: 0,
      finalLevel: levels[levels.length - 1],
    };
  }

  /** いま戦う相手 */
  function currentRound(tour) { return tour.rounds[tour.index] || null; }

  function buildOpponent(tour) {
    const r = currentRound(tour);
    if (!r) return null;
    const t = makeTeam(r.schoolName, r.level, tour.kind);
    /* 決勝は必ず1番手が先発。それ以外は、たまに2番手・3番手が先発する */
    /* 番手の並びは力の順で固定しておく（先発が替わっても、1番手は1番手のまま。
       これが無いと、先発が誰でも結果画面に「1番手・先発」と出てしまう） */
    t.pitcherOrder = t.rotation.slice();
    const isFinal = tour.index >= tour.rounds.length - 1;
    /* 夏の全国大会の決勝の相手は、投手の球速をさらに上げる（エースの平均が153km/hほど） */
    if (isFinal && tour.kind === 'national') {
      t.pitchers.forEach((p) => { p.velo = Math.min(Body.VELO_MAX, p.velo + CONFIG.FIELD.NAT_FINAL_VELO_EXTRA); });
    }
    if (!isFinal && t.rotation.length > 2 && RNG.chance(0.35)) {
      const pick = t.rotation.splice(RNG.chance(0.65) ? 1 : 2, 1)[0];
      t.rotation.unshift(pick);
    }
    return t;
  }

  /** 大会の1試合あたりの得点・失点 */
  function perGame(tour) {
    if (!tour.games) return { rf: 0, ra: 0 };
    return {
      rf: tour.runsFor / tour.games,
      ra: tour.runsAgainst / tour.games,
    };
  }

  return { create, makeTeam, addHeya, test, currentRound, buildOpponent, perGame, strengthLadder, stepMean, rollDrift };
})();
