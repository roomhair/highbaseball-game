/* ==================================================
   高校野球  sim.js

   試合そのもの。1球ずつではなく1打席ずつ決める。
   ・試合の中身は先にぜんぶ計算してしまい、結果を log に並べる。
     画面はそれを順に見せているだけなので、スキップは
     「残りの log をまとめて流す」だけで済む。
   ・打球は「ゴロ／ライナー／フライ／小飛」と「引っ張り／センター／流し」の
     組み合わせで方向まで決める。そうしないと「遊ゴロ」「右安」のような
     スコアブックらしい表示が出せない。
   ================================================== */
'use strict';

const Sim = (() => {

  const C = RNG.clamp.bind(RNG);

  /* ---------- 能力を 0〜1 に直す ---------- */

  function veloScore(p) { return C((p.velo - 116) / 48, 0, 1.35); }   // 164km/hを超えるのは球速の天才だけ

  /** 投手の球威（球速と変化球）。
     変化球だけで押し切れると高校野球らしくないので、球速のほうを重く見る。
     ×1.15 は、制球（p.control/100）や打者のミート・パワー（meet/power/100）と
     実効値（0〜1）の水準をそろえるための補正。無しだと、能力のランクが
     同じA同士でも球威の実効値だけ0.45前後にとどまり（制球や打力は0.7台）、
     打席の判定で投手が一方的に不利になって打高に偏っていた（測定して確認済み。
     打率は.27〜.30、防御率は5前後で、しかもランクが上がるほど悪化していた）。
     ×1.15 はぴったり1.0（完全に同じ水準）までは引き上げていない。
     そこまで引き上げると今度は打率.17〜.19・防御率2台まで落ち込み、
     金属バットで守備もまだ粗い高校野球としては投高すぎた（これも測定済み）。
     打率.22〜.27・防御率3.4〜4.4あたりに収まる水準として選んだ */
  function stuffOf(p) { return C((veloScore(p) * 0.68 + Player.breakScore(p) * 0.32) * 1.15, 0, 1.5); }

  /** 守備陣のまとまり（0〜1）。安打になりにくさに効く */
  function defenseOf(team, pitcherId) {
    const d = Team.defenders(team, pitcherId);
    let sum = 0, n = 0;
    FIELD_POSITIONS.forEach((k) => {
      const p = d[k];
      if (p) { sum += Team.defScore(p, k); n++; }
    });
    return n ? C(sum / n / 100, 0, 1.6) : 0.4;   // 100を超えるのは天才だけ
  }

  /* ---------- 打球の種類と方向 ---------- */

  /* 弾道ごとのゴロ／ライナー／フライ／小飛の割合 */
  const BALL_MIX = {
    1: [0.58, 0.21, 0.19, 0.02],
    2: [0.48, 0.21, 0.28, 0.03],
    3: [0.38, 0.21, 0.37, 0.04],
    4: [0.30, 0.20, 0.45, 0.05],
  };

  /* bias は采配（転がす・フライを上げる）による偏り。
     正ならゴロ寄り、負ならフライ寄り（0.3 でゴロが3割ぶん増える） */
  function battedType(traj, bias) {
    let mix = BALL_MIX[traj] || BALL_MIX[2];
    if (bias) {
      const d = C(bias, -0.4, 0.4);
      mix = mix.slice();
      if (d > 0) {
        const t = Math.min(d, mix[2] + mix[3] - 0.04);
        mix[0] += t; mix[2] -= t * 0.9; mix[3] -= t * 0.1;
      } else {
        const t = Math.min(-d, mix[0] - 0.08);
        mix[0] -= t; mix[2] += t * 0.9; mix[3] += t * 0.1;
      }
    }
    let r = RNG.rand();
    if ((r -= mix[0]) < 0) return 'GB';
    if ((r -= mix[1]) < 0) return 'LD';
    if ((r -= mix[2]) < 0) return 'FB';
    return 'PU';
  }

  /** 引っ張り／センター返し／流し のどれかを返す */
  function sprayZone(pull) {
    const t = C(pull / 100, -1, 1);
    const w = [
      Math.max(0.04, 0.34 + 0.30 * t),          // 引っ張り
      Math.max(0.10, 0.33 - 0.05 * Math.abs(t)), // センター
      Math.max(0.04, 0.33 - 0.30 * t),          // 流し
    ];
    const total = w[0] + w[1] + w[2];
    let r = RNG.rand() * total;
    if ((r -= w[0]) < 0) return 'pull';
    if ((r -= w[1]) < 0) return 'center';
    return 'oppo';
  }

  /* 右打者を基準にした方向の割り当て。左打者は左右を入れ替える。
     同じ位置を何度も並べてあるのは、出やすさの重み付けのため。
     捕手の前に転がるゴロ（捕ゴロ）は本当にまれなので、ここには入れず
     fieldSpot で小さい確率で出す。 */
  const INF_BY_ZONE = {
    pull:   ['3B', '3B', 'SS', 'SS', 'SS'],
    center: ['SS', '2B', 'SS', '2B', 'SS', '2B', 'SS', '2B', 'P', 'P'],
    oppo:   ['1B', '1B', '2B', '2B', '2B'],
  };
  const OF_BY_ZONE = { pull: 'LF', center: 'CF', oppo: 'RF' };

  /* 内野の守備位置。内野安打かどうかの判定に使う */
  const INF_POS = ['P', 'C', '1B', '2B', '3B', 'SS'];

  /** 実際に打席に立つ側。両打ちは、投手と反対の側に立つ */
  function effBats(bat) {
    return bat._eff || (bat.bats === 'B' ? 'L' : bat.bats);
  }

  function mirror(posKey) {
    return { '1B': '3B', '3B': '1B', SS: '2B', '2B': 'SS', LF: 'RF', RF: 'LF' }[posKey] || posKey;
  }

  function fieldSpot(zone, type, bats) {
    let key = (type === 'GB' || type === 'PU')
      ? RNG.pick(INF_BY_ZONE[zone])
      : OF_BY_ZONE[zone];
    /* ライナーは内野を抜けることも、正面を突くこともある */
    if (type === 'LD' && RNG.chance(0.35)) key = RNG.pick(INF_BY_ZONE[zone]);
    /* 本塁の前で止まるボテボテのゴロと、捕手が追う小飛球（ファウルフライ） */
    if (type === 'GB' && RNG.chance(0.012)) key = 'C';
    if (type === 'PU' && RNG.chance(0.10)) key = 'C';
    if (bats === 'L') key = mirror(key);
    return key;
  }

  /* ---------- 1打席 ---------- */

  /**
   * 打席の結果を決める。返り値は
   *   { code, text, bbType, spot, out(アウト数) }
   * code は 'K','BB','HBP','1B','2B','3B','HR','OUT','E'
   *
   * 投手を渡す resolvePA と、球威・制球の数字だけを渡す resolveVs に分けてある。
   * 練習試合ぶんの通算成績も resolveVs を通して作るので、
   * 「通算成績の割に打たない」ということが起きない。
   */
  /* 変化球ごとの、直球からの球速差のめやす。
     ここに無い球種は -10km/h 前後にしておく */
  const PITCH_DROP = {
    'ツーシーム': 2, 'カットボール': 4, 'シュート': 5, 'スプリット': 8,
    'シンカー': 10, 'スライダー': 10, 'フォーク': 13, 'スクリュー': 13,
    'チェンジアップ': 15, 'パーム': 17, 'カーブ': 19, 'ナックルカーブ': 20,
    'ナックル': 22, 'スローカーブ': 28,
  };

  /**
   * この打席で投げた球を1つ決める。見せるためだけのもので、
   * 打席の結果そのものには効かせていない（結果は球威と制球で決まる）。
   * 切れ味のいい変化球ほど投げやすい。疲れてくると球速は落ちる。
   */
  function pickPitch(pit, fatigue) {
    const arms = (pit.pitches || []).filter((q) => q.level > 0);
    const w = [{ name: 'ストレート', weight: 52 }].concat(
      arms.map((q) => ({ name: q.name, weight: 12 + q.level * 7 })));
    const got = RNG.weighted(w);
    const drop = got.name === 'ストレート' ? 0 : (PITCH_DROP[got.name] || 10);
    /* 疲れてくると球速が落ちる。力を入れた球は少し速いが、
       その選手の最速（pit.velo）は超えない */
    const tired = Math.min(9, (fatigue || 0) * 7);
    const speed = Math.min(pit.velo, Math.max(95, Math.round(
      pit.velo - drop - tired - RNG.range(0, 4) + (got.name === 'ストレート' ? 1 : 0))));
    return { name: got.name, speed };
  }

  function resolvePA(bat, pit, defTeam, defRating, fatigue, defenders, offForm, defForm, mods) {
    const d = 1 - (defForm || 0) / 130;
    const stuff = C(stuffOf(pit) * (1 - 0.22 * fatigue) * d, 0, 1.5);
    const ctrl = C((pit.control / 100) * (1 - 0.28 * fatigue) * d, 0, 1.6);
    return resolveVs(bat, stuff, ctrl, defRating, defenders, offForm, false, mods);
  }

  /* mods は采配による補正（打席の結果の確率にかける倍率）。
       kMul 三振 / bbMul 四球 / hrMul 本塁打 / babipMul 安打 / xbhMul 長打 /
       gb ゴロ・フライの偏り / gbHit ゴロの安打 */
  function resolveVs(bat, stuff, ctrl, defRating, defenders, form, practice, mods) {
    const M = mods || {};
    /* その日の調子。ふだんは小さいが、まれに「今日は打てる」日がある。
       これがあるおかげで、力の差がある相手にもたまに勝てる */
    const f = form || 0;
    /* 能力が100を超えるのは天才だけ。そのぶん上限を広げてある */
    const contact = C((bat.meet + f) / 100, 0.02, 3);
    const pw = C((bat.power + f) / 100, 0.02, 3);

    /* 三振・四球・死球 */
    /* 三振。高校野球の全国大会は1打席あたり17%前後 */
    const pK = C(C(0.168 + 0.40 * (stuff - contact), 0.02, 0.55) * (M.kMul || 1), 0.01, 0.7);
    /* 四球。制球の良い投手でも、高校生の打者相手にほとんど出さない
       （4%を切る）ということはないので、制球の効きは少しゆるめてある */
    const pBB = C(C(0.088 + 0.10 * (0.5 - ctrl) - 0.03 * (contact - 0.5), 0.055, 0.30) * (M.bbMul || 1), 0.02, 0.5);
    const pHBP = C(0.010 + 0.02 * (0.5 - ctrl), 0.002, 0.045);

    let r = RNG.rand();
    if ((r -= pK) < 0) {
      return { code: 'K', text: RNG.chance(0.3) ? '見三振' : '空三振', out: 1 };
    }
    if ((r -= pBB) < 0) return { code: 'BB', text: '四球', out: 0 };
    if ((r -= pHBP) < 0) return { code: 'HBP', text: '死球', out: 0 };

    /* ここからインプレー */
    const type = battedType(bat.traj, M.gb);
    const zone = sprayZone(bat.pull);
    const spot = fieldSpot(zone, type, effBats(bat));
    const isOF = spot === 'LF' || spot === 'CF' || spot === 'RF';

    /* 本塁打。フライとライナーからしか出ない。
       高校野球（低反発の金属バット）では本塁打はかなり少なく、
       全国大会でも1チーム1試合あたり0.1〜0.3本ほど。以前は強豪どうしで
       1試合に2本近く出ていて、野球を知る人ほど違和感があったため、
       全体を0.25倍にしてある。パワーのある打者ほど出やすい形は同じ */
    if (type === 'FB' || type === 'LD') {
      /* 試合（公式戦）の本塁打は、全体を0.25倍に抑えたまま（高校野球では少ない）。
         練習試合ぶんの通算成績を作るとき（practice=true）だけ、パワーが高い打者ほど
         ずっと打てるように引き上げてある。見えない練習試合でたくさん打った、という
         ことにして通算本塁打を伸ばすためで、目に見える試合の確率は変えない */
      const base = C(
        0.026 + 0.22 * (pw - 0.42) + 0.016 * (bat.traj - 2) +
        0.03 * (contact - 0.5) - 0.050 * (stuff - 0.45),
        0.0008, 0.20
      ) * (type === 'FB' ? 1.25 : 0.55);
      const pHR = practice
        ? Math.min(0.32, base * 3 * (0.25 + 0.5 * Math.pow(Math.max(0, pw - 0.55) / 0.4, 1.5)))
        : base * 0.25 * (M.hrMul || 1);
      if (RNG.chance(pHR)) {
        const ofKey = effBats(bat) === 'L' ? mirror(OF_BY_ZONE[zone]) : OF_BY_ZONE[zone];
        return { code: 'HR', text: posShort(ofKey) + '本', out: 0, spot: ofKey, bbType: type };
      }
    }

    /* 失策。内野ゴロと、守りにくい打球で起きる。
       守る選手が分かっているときはその選手の守備、
       分からないとき（通算成績を作るとき）はチーム全体の守備で見る */
    if (type === 'GB' || (type === 'LD' && !isOF) || (type === 'FB' && isOF)) {
      const fielder = defenders ? defenders[spot] : null;
      const eff = fielder ? Team.defScore(fielder, spot) : defRating * 100;
      const base = type === 'GB' ? 0.045 : 0.018;
      /* 守備のうまい強豪でも、高校野球では1試合に0.5個ほどは失策が出る */
      const pE = C(base + (52 - eff) / 100 * 0.24, type === 'GB' ? 0.022 : 0.007, 0.26);
      if (RNG.chance(pE)) {
        return { code: 'E', text: posShort(spot) + '失', out: 0, spot, by: fielder ? fielder.id : null, bbType: type };
      }
    }

    /* 安打になるか。打球の種類でまったく違う */
    const babip = (M.babipMul || 1) * C(
      0.315 + 0.34 * (contact - stuff) + 0.07 * (pw - 0.5) +
      0.05 * (bat.speed / 100 - 0.5) - 0.17 * (defRating - 0.45) +
      /* 制球が悪い投手は、四球だけでなく甘い球も増えて打たれやすい（逆も同じ）。
         これが無いと、球速さえあれば制球が壊滅的でも抑え込めてしまっていた */
      0.10 * (0.5 - ctrl),
      0.09, 0.58
    );
    const byType = { GB: 0.235 * (M.gbHit || 1), LD: 0.660, FB: 0.215, PU: 0.020 }[type];
    const pHit = C(byType * (babip / 0.30), 0.01, 0.92);

    if (RNG.chance(pHit)) {
      /* 長打になるか。フライとライナーのほうが伸びる */
      let kind = '1B';
      const sp = bat.speed / 100;
      const xb = M.xbhMul || 1;       // 強振なら長打が増え、ミートに徹すれば減る
      if (type === 'FB') {
        const q = RNG.rand();
        kind = q < 0.45 * xb ? '2B' : (q < 0.45 * xb + 0.02 + sp * 0.05 ? '3B' : '1B');
      } else if (type === 'LD') {
        const q = RNG.rand();
        kind = q < 0.27 * xb ? '2B' : (q < 0.27 * xb + 0.01 + sp * 0.025 ? '3B' : '1B');
      } else if (type === 'GB') {
        kind = RNG.chance((0.04 + sp * 0.03) * xb) ? '2B' : '1B';
      }
      /* 長打の方向は外野で言う */
      const ofKey = effBats(bat) === 'L' ? mirror(OF_BY_ZONE[zone]) : OF_BY_ZONE[zone];
      const mark = kind === '1B' ? '安' : (kind === '2B' ? '二' : '三');
      let where = kind === '1B' ? spot : ofKey;
      let infieldHit = kind === '1B' && INF_POS.indexOf(where) >= 0;
      /* ゴロの単打は、多くが内野を抜けて外野前まで届いてヒットになる。
         内野に止まったまま生きる「内野安打」は、足の速い打者ほど
         多いというだけの、もっと少ない現象にしてある
         （守備の巧拙が悪いチームには従来どおりよく抜けるが、
         全国レベルの強豪同士でもポジション名+安打ばかりに
         見えていたのを直す） */
      if (infieldHit) {
        const pStayInfield = C(0.10 + sp * 0.22, 0.06, 0.34);
        if (!RNG.chance(pStayInfield)) { where = ofKey; infieldHit = false; }
      }
      return { code: kind, text: posShort(where) + mark, out: 0, spot: where, infieldHit, bbType: type };
    }

    /* アウト。どういうアウトだったかを文字にする */
    const mark = type === 'GB' ? 'ゴロ' : (type === 'LD' ? '直' : '飛');
    return { code: 'OUT', text: posShort(spot) + mark, out: 1, spot, bbType: type, isOF };
  }

  /* ---------- 作戦 ----------
     高校野球は走者が出たらまず送る。ここが無いと、
     犠打が1つも付かない不自然な成績になってしまう。 */

  /* 打順ごとの、送りバントの出しやすさ。
     2番が送るのは高校野球の基本形。下位打線もよく送る。
     クリーンアップはまず打たせる。 */
  const BUNT_BY_SLOT = [0.18, 0.64, 0.10, 0.05, 0.09, 0.28, 0.44, 0.48, 0.46];

  /* 打撃能力（ミートとパワーの平均。0〜100）による、小技の出しやすさの補正。
     確率表で持たせてある。打撃能力が低いほど「小技で加点」に頼るので
     バントはやや出しやすく、スクイズはかなり出しやすくなる。
     高いほど打たせたいので、逆にどちらも出しにくくなる */
  const TACTIC_ABILITY_TIERS = [35, 50, 65, 80];
  const BUNT_ABILITY_MULT    = [1.30, 1.10, 1.00, 0.90, 0.75];
  const SQUEEZE_ABILITY_MULT = [2.00, 1.40, 1.00, 0.70, 0.40];

  function battingAbility(bat) { return (bat.meet + bat.power) / 2; }

  function tacticAbilityMult(table, ability) {
    const T = TACTIC_ABILITY_TIERS;
    let tier = T.length;
    for (let i = 0; i < T.length; i++) { if (ability < T[i]) { tier = i; break; } }
    return table[tier];
  }

  /**
   * この打席で作戦に出るか。
   * 強い学校ほど送らない、ではなく、むしろきっちり送るのが高校野球なので、
   * 打順と場面を主にして、打撃能力はそこへの補正にとどめてある。
   */
  function chooseTactic(bat, slot, outs, bases, inning, lead) {
    /* 敬遠。一塁が空いていて二塁か三塁に走者がいる終盤の接戦で、
       クリーンアップの強打者とは勝負を避けて満塁策や併殺狙いにする。
       高校野球でも見る作戦だが、数は少ない */
    if (!bases[0] && (bases[1] || bases[2]) && inning >= 6 && Math.abs(lead) <= 2 &&
        slot >= 2 && slot <= 4 && battingAbility(bat) >= 62 && RNG.chance(0.16)) {
      return 'ibb';
    }
    if (outs >= 2) return null;
    const ability = battingAbility(bat);
    const close = Math.abs(lead) <= 3;

    /* 追っている点差（勝っていれば負の値）。
       2点以上を追っているときは、アウトを1つ差し出しても追いつけないので、
       回に関係なく送りバントもスクイズも出さない */
    const chasing = -lead;
    if (chasing >= 2) return null;

    /* スクイズ。三塁に走者がいる competitive な場面 */
    if (bases[2] && inning >= 5 && close && lead <= 2) {
      let q = 0.10;
      /* 1点ビハインドか同点の一死は、スクイズがいちばん効く場面 */
      if (outs === 1 && lead >= -1 && lead <= 0) q *= 1.6;
      else if (outs === 1) q *= 0.55;
      if (bases[0] && bases[1]) q *= 0.5;      /* 満塁では出しにくい */
      q *= tacticAbilityMult(SQUEEZE_ABILITY_MULT, ability);
      if (RNG.chance(C(q, 0, 0.60))) return 'squeeze';
    }

    /* 送りバント。一塁に走者がいて、三塁には走者がいないとき。
       一二塁から送って一死二三塁にするのも、高校野球ではよくある。
       三塁に走者がいるなら、送っても得点圏の走者を増やさないので
       （スクイズにするかどうかは上のブロックで決めている）、
       ここでは出さない */
    if (!bases[0] || bases[2]) return null;
    if (bases[1] && outs > 0) return null;
    let p = BUNT_BY_SLOT[C(slot, 0, 8)];
    if (bases[1]) p *= 0.55;
    p *= tacticAbilityMult(BUNT_ABILITY_MULT, ability);
    /* 終盤は場面で大きく変わる。
       同点か1点差なら、走者を進めれば追いつける・勝てるので送りやすい */
    if (inning >= 7) {
      if (close) p += (inning >= 9 ? 0.24 : 0.14);
    }
    if (outs === 1) p *= 0.42;
    return RNG.chance(C(p, 0, 0.78)) ? 'bunt' : null;
  }

  /** バントの成否。うまい打者ほど決まる */
  function resolveTactic(kind, bat, pit, defRating, bases) {
    if (kind === 'ibb') return { code: 'BB', text: '申告敬遠', out: 0 };
    if (kind === 'safety') return resolveSafety(bat, pit, defRating, bases);
    const skill = C(0.75 + (bat.meet / 100) * 0.22 - (stuffOf(pit) - 0.45) * 0.12, 0.55, 0.95);
    if (kind === 'squeeze') {
      /* スクイズは決まれば1点、外されれば三塁走者が憤死する */
      return RNG.chance(skill * 0.93)
        ? { code: 'SQ', text: 'スクイズ', out: 1 }
        : { code: 'SQF', text: 'スクイズ失敗', out: 1 };
    }
    if (RNG.chance(skill)) return { code: 'SH', text: '犠打', out: 1 };
    /* 投失＝バントを処理した投手（または前に出た内野手）の失策。打者は生きて走者も進む。
       バント失敗は普通に打者アウト */
    return RNG.chance(0.3)
      ? { code: 'BE', text: '投失', out: 0, by: pit.id }
      : { code: 'BF', text: 'バント失敗', out: 1 };
  }

  /* セーフティバント。自分が生きるために転がす。
     決まる確率は、足の速さが主で、左打者（一塁に近い）は少し有利。
     投手の球威が低く、守備が下手なほど決まる。外されると、ただのアウト
     （走者がいれば進めることもある）。バントの構えで2ストライクから
     ファウルになれば三振もある */
  function resolveSafety(bat, pit, defRating, bases) {
    const hasRunner = !!(bases && bases.some(Boolean));
    const pHit = C(0.10 + (bat.speed - 50) / 190 + (bat.meet - 50) / 600 +
      (effBats(bat) === 'L' ? 0.04 : 0) - (defRating - 0.5) * 0.28 - (stuffOf(pit) - 0.45) * 0.06, 0.04, 0.58);
    const r = RNG.rand();
    if (r < pHit) {
      const spot = RNG.pick(['3B', '3B', 'P', '1B']);
      return { code: '1B', text: posShort(spot) + '安（セーフティ）', out: 0, spot, infieldHit: true, bbType: 'GB', safety: true };
    }
    if (r < pHit + 0.05) return { code: 'BE', text: '投失（セーフティ）', out: 0, by: pit.id };
    if (r < pHit + 0.10) return { code: 'K', text: 'バント三振', out: 1 };
    if (hasRunner && RNG.chance(0.55)) return { code: 'SH', text: '犠打（セーフティ）', out: 1 };
    return { code: 'BF', text: 'セーフティ失敗', out: 1 };
  }

  /* ---------- 采配 ----------
     人が操るチームは、タイムで「采配」を出せる。出した指示は、次の打席だけに効く。
     攻撃の指示は2種類。
       全員に指示 … 盗塁・バント・スクイズ・バスター・セーフティバント・ヒットエンドラン・
                    バスターエンドラン・ミート・強振・ねばる・転がす・フライを上げる
       走者に指示 … ゴロゴー・インパクトゴー・スイングゴー
     守備の指示は、申告敬遠・ストライク優先・際どいコース・直球多め・変化球多め。
     打席の確率にかける倍率（OFFENSE_MODS・DEFENSE_MODS）と、走者の動き
     （advance の go）に分けて効かせている。数字は、高校野球の一般的な傾向
     （盗塁の損益分岐は成功率7割前後、バントは成功すれば1アウトと引き換えに進塁、
     強振は三振も長打も増え、ミートは三振が減って長打が減る、など）に合わせた目安。 */

  const OFFENSE_MODS = {
    meet:      { kMul: 0.82, hrMul: 0.55, babipMul: 1.03, xbhMul: 0.85 },
    power:     { kMul: 1.22, hrMul: 1.55, babipMul: 0.93, xbhMul: 1.25 },
    stick:     { kMul: 0.90, bbMul: 1.28, babipMul: 0.94, hrMul: 0.80 },
    roll:      { gb: 0.30, hrMul: 0.20 },
    fly:       { gb: -0.28, hrMul: 1.30, kMul: 1.08 },
    buster:    { kMul: 0.90, hrMul: 0.35, gb: 0.12, gbHit: 1.20, xbhMul: 0.80 },
    he:        { kMul: 0.55, babipMul: 0.96, hrMul: 0.60, gb: 0.10 },
    busterHE:  { kMul: 0.60, hrMul: 0.35, gb: 0.15, gbHit: 1.15, xbhMul: 0.80 },
  };
  const DEFENSE_MODS = {
    strike: { bbMul: 0.45, kMul: 0.92, babipMul: 1.07, hrMul: 1.15 },   // ストライク優先: 四球は減るが打たれやすい
    edge:   { bbMul: 1.65, kMul: 1.10, babipMul: 0.96, hrMul: 0.92 },   // 際どいコース: 三振は増えるが四球も増える
  };

  function mulIn(m, src) {
    Object.keys(src).forEach((k) => {
      if (k === 'gb') m.gb += src.gb;
      else m[k] = (m[k] == null ? 1 : m[k]) * src[k];
    });
  }

  /** この打席の補正を組み立てる。O は攻撃の指示、D は守備の指示（Set かnull） */
  function buildMods(O, D, pit) {
    const m = { gb: 0 };
    if (O) O.forEach((k) => { if (OFFENSE_MODS[k]) mulIn(m, OFFENSE_MODS[k]); });
    if (D) {
      D.forEach((k) => { if (DEFENSE_MODS[k]) mulIn(m, DEFENSE_MODS[k]); });
      /* 直球多め: 速い投手ほど効く。遅い投手が直球を増やすと打たれる */
      if (D.has('fast')) {
        const e = C(veloScore(pit) - 0.42, -0.35, 0.5);
        mulIn(m, { kMul: 1 + 0.40 * e, babipMul: 1 - 0.18 * e, hrMul: 1 - 0.30 * e });
      }
      /* 変化球多め: 変化球の切れ味の良い投手ほど効く。ゴロも少し増える */
      if (D.has('brk')) {
        const e = C(Player.breakScore(pit) - 0.30, -0.3, 0.5);
        mulIn(m, { kMul: 1 + 0.50 * e, babipMul: 1 - 0.20 * e, bbMul: 1.08, gb: 0.04 });
      }
    }
    return m;
  }

  /** 走者の動かし方（走者に指示・ヒットエンドラン） */
  function goOf(O) {
    if (!O) return null;
    if (O.has('he') || O.has('busterHE')) return 'he';
    if (O.has('sg')) return 'sg';
    if (O.has('ig')) return 'ig';
    if (O.has('gg')) return 'gg';
    return null;
  }

  /* 采配の画面で使う、並び・出せる場面・同時に選べない組み合わせ。
     同時に選べないものは、あとから押したほうが勝ち、先に押していたほうは外れる */
  const ORDER_GROUPS = {
    all: ['steal', 'bunt', 'squeeze', 'buster', 'safety', 'he', 'busterHE', 'meet', 'power', 'stick', 'roll', 'fly'],
    run: ['gg', 'ig', 'sg'],
    def: ['ibb', 'strike', 'edge', 'fast', 'brk'],
  };
  const ORDER_CONFLICT_PAIRS = [
    /* バント系は、打つ作戦・走者を動かす作戦とは両立しない */
    ['bunt', 'squeeze'], ['bunt', 'safety'], ['squeeze', 'safety'],
    ['bunt', 'steal'], ['squeeze', 'steal'], ['safety', 'steal'],
    ['bunt', 'buster'], ['squeeze', 'buster'], ['safety', 'buster'],
    ['bunt', 'he'], ['squeeze', 'he'], ['safety', 'he'],
    ['bunt', 'busterHE'], ['squeeze', 'busterHE'], ['safety', 'busterHE'],
    ['bunt', 'meet'], ['squeeze', 'meet'], ['safety', 'meet'],
    ['bunt', 'power'], ['squeeze', 'power'], ['safety', 'power'],
    ['bunt', 'stick'], ['squeeze', 'stick'], ['safety', 'stick'],
    ['bunt', 'roll'], ['squeeze', 'roll'], ['safety', 'roll'],
    ['bunt', 'fly'], ['squeeze', 'fly'], ['safety', 'fly'],
    ['bunt', 'gg'], ['squeeze', 'gg'], ['safety', 'gg'],
    ['bunt', 'ig'], ['squeeze', 'ig'], ['safety', 'ig'],
    ['bunt', 'sg'], ['squeeze', 'sg'], ['safety', 'sg'],
    /* 走者が動く作戦どうし */
    ['steal', 'he'], ['steal', 'busterHE'], ['steal', 'gg'], ['steal', 'ig'], ['steal', 'sg'],
    ['he', 'busterHE'], ['he', 'gg'], ['he', 'ig'], ['he', 'sg'],
    ['busterHE', 'gg'], ['busterHE', 'ig'], ['busterHE', 'sg'],
    ['gg', 'ig'], ['gg', 'sg'], ['ig', 'sg'],
    /* バスター・エンドランは、強く振る・見送る・上げる打ち方と合わない */
    ['buster', 'busterHE'], ['buster', 'he'], ['buster', 'power'], ['buster', 'fly'],
    ['he', 'power'], ['he', 'stick'], ['he', 'fly'],
    ['busterHE', 'power'], ['busterHE', 'stick'], ['busterHE', 'fly'],
    /* 打ち方どうし */
    ['meet', 'power'], ['meet', 'fly'], ['power', 'stick'], ['power', 'roll'], ['roll', 'fly'],
    /* ゴロゴーはゴロでしか走らない */
    ['gg', 'fly'],
    /* 守備 */
    ['ibb', 'strike'], ['ibb', 'edge'], ['ibb', 'fast'], ['ibb', 'brk'],
    ['strike', 'edge'], ['fast', 'brk'],
  ];
  const ORDER_CONFLICTS = {};
  ORDER_CONFLICT_PAIRS.forEach((pr) => {
    (ORDER_CONFLICTS[pr[0]] = ORDER_CONFLICTS[pr[0]] || []).push(pr[1]);
    (ORDER_CONFLICTS[pr[1]] = ORDER_CONFLICTS[pr[1]] || []).push(pr[0]);
  });

  /** その指示を、いまの場面（走者・アウト）で出せるか */
  function orderAvailable(key, bases, outs) {
    const v = validOrders(new Set([key]), bases, outs);
    return !!v;
  }

  /** 盗塁ができる形か（進む先が空いている走者がいるか） */
  function canSteal(bases) {
    return !!((bases[0] && !bases[1]) || (bases[1] && !bases[2]));
  }

  /** 場面に合わない指示を外す。合うものだけ残す（無ければ null） */
  function validOrders(O, bases, outs) {
    if (!O || !O.size) return null;
    const anyR = bases.some(Boolean), r12 = !!(bases[0] || bases[1]);
    const out = new Set();
    O.forEach((k) => {
      let ok = true;
      switch (k) {
        case 'steal': ok = canSteal(bases); break;
        case 'bunt': case 'buster': case 'busterHE': ok = outs < 2 && r12; break;
        case 'squeeze': ok = outs < 2 && !!bases[2]; break;
        case 'he': case 'gg': case 'ig': case 'sg': ok = anyR; break;
        default: ok = true;
      }
      if (ok) out.add(k);
    });
    return out.size ? out : null;
  }

  /* ---------- 試合を組み立てる ---------- */

  /** その試合のチームの調子。ときどき大きく振れる日がある。
      ここを広げるほど、力の差がある相手にも勝ちやすくなる（下剋上）。
      調子が良い日は、打つほうも投げるほうも良くなる（守りのほうは
      def.form の符号を反転して渡している。反転しないと攻守で打ち消し合い、
      調子を広げても勝敗がほとんど動かなかった） */
  function rollForm() {
    return RNG.chance(0.04) ? RNG.norm(0, 12) : RNG.norm(0, 6);
  }

  function sideState(team, isHome) {
    Team.repair(team);
    const rot = team.rotation.slice();
    return {
      team, isHome,
      form: rollForm(),
      order: 0,
      runs: 0, hits: 0, errors: 0, lob: 0,
      byInning: [],
      pitcherId: rot[0],
      penId: rot.slice(1),
      usedPitchers: [rot[0]],
      bf: 0,           // いまの投手が受けた打者数
      pitcherRuns: 0,  // いまの投手が許した点
    };
  }

  function resetGameStats(team) {
    Team.all(team).forEach((p) => {
      p.game = p.kind === 'pitcher' ? Player.emptyPit() : Player.emptyBat();
      p.gameHl = [];
      /* その日の出来。ふだんは小さいが、10人に1人くらいは大きく振れる。
         「今日は当たっている」「今日はまるで合っていない」を作る */
      p.gameForm = RNG.chance(0.07) ? RNG.norm(0, 7) : RNG.norm(0, 2.6);
      /* 代走で出たかどうかは、その試合だけの印。次の試合には残さない */
      p.pinchRunner = false;
    });
  }

  /* 息が上がりはじめるまでに受けられる打者の数。
     ここを大きく取りすぎると、スタミナ50の投手でも9回まで
     限界に届かず、スタミナがほとんど効かなくなる。
     以前より少し早く減る（スタミナが低いのに、満タンならかなり投げられてしまうため）。
     そのぶん、次の試合までの回復を少し早めてある（Team.restPitchers） */
  function capacityOf(p) { return 7 + p.stamina * 0.40; }

  /**
   * 試合を最後まで計算する。
   * @param {object} away 先攻チーム
   * @param {object} home 後攻チーム
   */
  /* 試合を1打席ずつ進めるジェネレータ。
     yield のたびに log に新しい行が積まれている。
     人が「タイム」をかけられるのは、この yield の位置。 */
  function* playGen(away, home, opt) {
    const noCold = !!(opt && opt.noCold);
    resetGameStats(away); resetGameStats(home);

    const A = sideState(away, false);
    const H = sideState(home, true);
    /* どちらの側を人が操るか。操っている側は自動で投手交代しない */
    const manual = opt && opt.manual;
    if (manual === 'away') A.manual = true;
    if (manual === 'home') H.manual = true;
    const log = (opt && opt.log) || [];
    /* 外から今の状況を見られるようにしておく（タイムの画面で使う） */
    const ctl = (opt && opt.ctl) || {};
    ctl.log = log; ctl.A = A; ctl.H = H;
    if (ctl.auto) { A.autoPilot = true; H.autoPilot = true; }   // スキップ済みなら、はじめからAI監督

    const startA = Team.find(away, A.pitcherId), startH = Team.find(home, H.pitcherId);
    if (startA) { startA.game.gs = 1; startA.game.g = 1; }
    if (startH) { startH.game.gs = 1; startH.game.g = 1; }

    let inning = 1, over = false, cold = false, walkoff = false;

    /* コールドの判定。決勝と全国大会では行わない。
       回の途中でも点差がついた時点で成立する */
    const coldNow = () => {
      if (noCold) return false;
      const diff = Math.abs(A.runs - H.runs);
      return CONFIG.GAME.COLD.some((r) => inning >= r.inning && diff >= r.diff);
    };

    while (!over && inning <= CONFIG.GAME.MAX_INNINGS) {
      for (const half of ['top', 'bottom']) {
        const off = half === 'top' ? A : H;
        const def = half === 'top' ? H : A;

        /* 後攻が勝っている状態で最終回の裏は行わない */
        if (half === 'bottom' && inning >= CONFIG.GAME.INNINGS && H.runs > A.runs) {
          over = true; break;
        }

        const tie = inning >= CONFIG.GAME.TIEBREAK_FROM;
        /* 次に誰の打席から始まるかも入れておく。
           これが無いと、回のはじめに打順の表示が前の回のまま残る */
        log.push({
          k: 'half', inning, half, tie, score: [A.runs, H.runs],
          nextOrder: (off.order % 9) + 1,
        });
        /* 回の頭で止まったとき（タイム）に、前の回のアウトカウントと走者が残って見えないように、
           この回の走者（タイブレークなら無死一二塁）とアウトカウントを、ここで置いておく */
        const startBases = tie ? tieRunners(off, def) : [null, null, null];
        ctl.off = off; ctl.def = def; ctl.inning = inning; ctl.half = half;
        ctl.bases = startBases; ctl.outs = 0;
        yield;
        /* 表の途中でコールドの点差に達しても、まだ試合を終えない
           （後攻が最後の攻撃をする前に、先攻の攻撃中に決まってしまうのは
           おかしいため）。後攻がすでに勝っているときだけ、表でも裏でも
           途中で打ち切ってよい。先攻がリードしている裏は、3アウトまで
           行う（点差だけを見ると、裏が1人も打たずに終わってしまう） */
        /* 後攻がリードしているときの、回の途中の打ち切りは、裏だけ。
           表は、かならず3アウトまで行う（先攻の攻撃で点差が縮まりうるうえ、
           点差がついているだけで、その回がまだ始まらないうちに終わってしまうのは
           おかしい）。表を終えたところで、あらためてコールドを判定する */
        const stopHalf = () => half === 'bottom' && coldNow() && H.runs > A.runs;
        const got = yield* playHalf(off, def, log, inning, half, tie, A, H, stopHalf, ctl, startBases);
        off.byInning[inning - 1] = got;

        if (half === 'bottom' && inning >= CONFIG.GAME.INNINGS && H.runs > A.runs) {
          walkoff = true; over = true; break;
        }
        /* コールドゲーム（決勝と全国大会では行わない）。
           表を終えた時点で先攻がリードしているだけなら、後攻に最後の
           攻撃をさせてから、裏を終えたところであらためて判定する */
        if (coldNow() && (half === 'bottom' || H.runs > A.runs)) { cold = true; over = true; break; }
        if (over) break;
      }
      if (over) break;
      if (inning >= CONFIG.GAME.INNINGS && A.runs !== H.runs) { over = true; break; }
      inning++;
    }

    /* 攻撃が無かった回は null（スコアボードでは「×」）にしておく。
       後攻が勝っていれば最終回の裏は行われない。 */
    const last = Math.max(A.byInning.length, H.byInning.length);
    for (let i = 0; i < last; i++) {
      if (A.byInning[i] == null) A.byInning[i] = 0;
      if (H.byInning[i] == null) H.byInning[i] = null;
    }

    creditDecision(A, H, log, last);
    log.push({ k: 'end', score: [A.runs, H.runs], cold, walkoff, innings: last });

    return {
      away: summary(A), home: summary(H), log,
      winner: A.runs > H.runs ? 'away' : (H.runs > A.runs ? 'home' : 'draw'),
      cold, walkoff, innings: last,
    };
  }

  /** 最後まで一気に計算する。練習試合ぶんの成績づくりや、相手同士の試合で使う */
  function play(away, home, opt) {
    const it = playGen(away, home, opt);
    let r = it.next();
    while (!r.done) r = it.next();
    return r.value;
  }

  /**
   * 「タイム」をかけられる試合。
   * 1打席ずつ計算しながら進むので、途中で交代したぶんが次の打席から効く。
   * 画面側は next() で1歩ずつ進め、log に増えたぶんを出していく。
   */
  function live(away, home, opt) {
    const ctl = {};
    const log = [];
    const o = Object.assign({}, opt, { log, ctl });
    const it = playGen(away, home, o);
    let result = null;

    return {
      log,
      get result() { return result; },
      get done() { return !!result; },
      /** 次の1歩。もう終わっていれば false */
      next() {
        if (result) return false;
        const r = it.next();
        if (r.done) { result = r.value; return false; }
        return true;
      },
      /** いまの状況（タイムの画面で使う） */
      state() {
        return {
          inning: ctl.inning, half: ctl.half,
          off: ctl.off, def: ctl.def, A: ctl.A, H: ctl.H,
          /* いまの走者（bases[0]が一塁）。ここを直接書き換えると代走になる。
             打席と打席のあいだで配列ごと差し替わるので、参照はそのつど
             取り直すこと（保持しておかない） */
          bases: ctl.bases,
          /* いまのアウトカウントと、出してある采配（次の打席だけに効く） */
          outs: ctl.outs || 0,
          orders: ctl.orders || null,
        };
      },
      /** 采配を出す。{ all: [...], run: [...], def: [...] }。空なら取り消し。
          次の打席だけに効き、使い切ったら消える */
      setOrders(o) {
        const has = o && ((o.all && o.all.length) || (o.run && o.run.length) || (o.def && o.def.length));
        ctl.orders = has ? { all: (o.all || []).slice(), run: (o.run || []).slice(), def: (o.def || []).slice() } : null;
      },
      /** スキップのとき。ここから先は、人が操っている側もAI監督が采配する
          （疲れた投手を、そのまま投げさせ続けない） */
      autopilot() {
        ctl.auto = true;
        if (ctl.A) ctl.A.autoPilot = true;
        if (ctl.H) ctl.H.autoPilot = true;
      },
      /** 「6回まで」のスキップが終わったとき。人が操っている側を、また人の采配に戻す */
      manual() {
        ctl.auto = false;
        if (ctl.A) ctl.A.autoPilot = false;
        if (ctl.H) ctl.H.autoPilot = false;
      },
      /** 守っている側の投手を代える。side は 'away' か 'home' */
      changePitcher(side, pid) {
        const S = side === 'home' ? ctl.H : ctl.A;
        if (!S) return false;
        return changePitcher(S, log, ctl.inning || 1, ctl.half || 'top', pid);
      },
      /** 交代を記録に残す（打者の交代・守備位置の入れ替え） */
      note(text) {
        log.push({ k: 'sub', inning: ctl.inning || 1, half: ctl.half || 'top', text, side: null });
      },
    };
  }

  function summary(S) {
    return {
      team: S.team, runs: S.runs, hits: S.hits, errors: S.errors,
      byInning: S.byInning, usedPitchers: S.usedPitchers,
    };
  }

  /**
   * 勝敗投手。「勝ったチームが最後に勝ち越して、そのまま逆転されずに
   * 終えた瞬間」に、両チームでそれぞれ投げていた投手にする。
   * 以前は単純に「勝ったチームでいちばん長く投げた投手」を勝ち投手に
   * していたため、先発が大量に投げても途中で負け越したまま降板し、
   * そのあと救援がその回で追いつき・逆転して勝った場合に、
   * 逆転される前に降りた先発が勝ち投手になってしまっていた。 */
  function creditDecision(A, H, log, innings) {
    /* 完投。勝っても負けても、1人で投げ切れば完投 */
    [A, H].forEach((S) => {
      if (S.usedPitchers.length !== 1) return;
      const p = Team.find(S.team, S.usedPitchers[0]);
      if (p) p.game.cg = 1;
    });

    const win = A.runs > H.runs ? A : (H.runs > A.runs ? H : null);
    if (!win) return;
    const lose = win === A ? H : A;
    const winSide = win === A ? 'away' : 'home';
    const loseSide = win === A ? 'home' : 'away';

    const curPitcher = { away: A.usedPitchers[0], home: H.usedPitchers[0] };
    let winPitcherId = null, losePitcherId = null, ahead = false;
    let lastScore = [0, 0];
    const marginOf = (sc) => (winSide === 'away' ? sc[0] - sc[1] : sc[1] - sc[0]);
    /* 救援投手が出てきたときの点差（セーブの条件に使う） */
    const entryLead = {};
    (log || []).forEach((e) => {
      if (e.k === 'sub' && e.pitcher && (e.side === 'away' || e.side === 'home')) {
        curPitcher[e.side] = e.pitcher;
        if (e.side === winSide) entryLead[e.pitcher] = marginOf(lastScore);
        return;
      }
      if (!e.score) return;
      const margin = marginOf(e.score);
      const aheadNow = margin > 0;
      if (aheadNow && !ahead) {
        winPitcherId = curPitcher[winSide];
        losePitcherId = curPitcher[loseSide];
        /* 勝ち越しの1点を、どの投手が出した走者が挙げたか。
           引き継いだ走者が還って勝ち越されたなら、その走者を出した前の投手が負け投手 */
        if (e.resp && e.resp.length) {
          const before = marginOf(lastScore);
          const k = 1 - before;                   // 何点目で前に出たか（1始まり）
          if (k >= 1 && k <= e.resp.length) losePitcherId = e.resp[k - 1];
        }
      }
      ahead = aheadNow;
      lastScore = e.score;
    });

    /* 先発は5回（5回で終わった試合では4回）を投げ切らないと勝ち投手になれない。
       そのときは、救援のうちいちばん長く投げた投手を勝ち投手にする */
    const starterId = win.usedPitchers[0];
    if (winPitcherId === starterId && win.usedPitchers.length > 1) {
      const st = Team.find(win.team, starterId);
      const need = (innings || 9) >= 6 ? 15 : 12;
      if (st && st.game.outs < need) {
        let best = null;
        win.usedPitchers.slice(1).forEach((id) => {
          const p = Team.find(win.team, id);
          if (p && (!best || p.game.outs > best.game.outs)) best = p;
        });
        if (best) winPitcherId = best.id;
      }
    }

    const w = winPitcherId != null ? Team.find(win.team, winPitcherId) : null;
    if (w) w.game.w = 1;
    const l = losePitcherId != null ? Team.find(lose.team, losePitcherId) : null;
    if (l) l.game.l = 1;
    if (w && win.usedPitchers.length === 1 && lose.runs === 0) w.game.sho = 1;

    /* セーブ。勝ち投手ではない最後の投手が、3点差以内のリードで登板して
       そのまま締めたとき、または3回以上を投げて締めたときに付ける */
    const lastId = win.usedPitchers[win.usedPitchers.length - 1];
    const closer = lastId != null ? Team.find(win.team, lastId) : null;
    if (closer && w && closer !== w && closer.game.outs > 0) {
      const lead = entryLead[lastId];
      if ((lead != null && lead >= 1 && lead <= 3) || closer.game.outs >= 9) closer.game.sv = 1;
    }
  }

  /* 采配の名前（画面の表示と、試合の記録に使う） */
  const ORDER_LABELS = {
    steal: '盗塁', bunt: 'バント', squeeze: 'スクイズ', buster: 'バスター', safety: 'セーフティバント',
    he: 'ヒットエンドラン', busterHE: 'バスターエンドラン', meet: 'ミート', power: '強振', stick: 'ねばる',
    roll: '転がす', fly: 'フライを上げる', gg: 'ゴロゴー', ig: 'インパクトゴー', sg: 'スイングゴー',
    ibb: '申告敬遠', strike: 'ストライク優先', edge: '際どいコース', fast: '直球多め', brk: '変化球多め',
  };
  function ORDER_LABEL_LIST(O, D, tactic) {
    const out = [];
    [O, D].forEach((S) => { if (S) S.forEach((k) => { if (ORDER_LABELS[k]) out.push(ORDER_LABELS[k]); }); });
    return out;
  }

  /* ---------- 半イニング ---------- */

  /* 半分の回を進める。ジェネレータにしてあるのは、
     打席と打席のあいだで止めて「タイム」を受け付けられるようにするため。
     log に積むたびに yield するので、呼ぶ側はそこで止められる。 */
  /** タイブレークの走者（無死一二塁）。走者は前の打順の2人にしておく */
  function tieRunners(off, def) {
    const bases = [null, null, null];
    const i1 = (off.order + 7) % 9, i2 = (off.order + 8) % 9;
    bases[0] = Team.find(off.team, off.team.lineup[i2].pid);
    bases[1] = Team.find(off.team, off.team.lineup[i1].pid);
    /* タイブレークの走者は、還っても投手の自責点にはならない */
    bases.forEach((r) => { if (r) { r._resp = def.pitcherId; r._uer = true; } });
    return bases;
  }

  function* playHalf(off, def, log, inning, half, tie, A, H, stop, ctl, startBases) {
    const offTeam = off.team, defTeam = def.team;
    let outs = 0;
    let bases = startBases || (tie ? tieRunners(off, def) : [null, null, null]);
    let got = 0;
    /* タイムの画面から、いまの走者を見たり代走を出したりできるように、
       外から見えるところに置いておく。bases はここから先、新しい配列に
       差し替えられることがあるので、yield のたびに置き直す */
    const showBases = () => { if (ctl) { ctl.bases = bases; ctl.outs = outs; } };

    /* タイブレークは無死一二塁から（走者は回の頭で置いてある） */
    showBases();

    while (outs < 3) {
      /* コールドが成立したら、回の途中でもそこで終わる。
         回が終わるまで待つと、点差がついた試合があと何人も続いてしまう */
      if (stop && stop()) break;

      /* 投手交代の見きわめ */
      if (maybeChangePitcher(def, off, log, inning, half)) { showBases(); yield; }

      const slotIndex = off.order % 9;
      off.order = (off.order + 1) % 9;
      let pit = Team.find(defTeam, def.pitcherId);
      let slot = offTeam.lineup[slotIndex];
      let bat = slot && Team.find(offTeam, slot.pid);
      if (!bat || !pit) { outs = 3; break; }

      /* 采配。人が操る側が出した指示（次の打席だけに効く）を、場面に合うものだけ受け取る */
      const rawOrders = ctl && !ctl.auto ? ctl.orders : null;
      let O = null, D = null;
      if (rawOrders) {
        if (off.manual) O = new Set([].concat(rawOrders.all || [], rawOrders.run || []));
        if (def.manual) D = new Set(rawOrders.def || []);
      }
      O = validOrders(O, bases, outs);
      if (D && !D.size) D = null;
      /* 指示を出したときは、AI監督の自動の作戦（盗塁・バント・スクイズ）は出さない */
      const userOff = !!O;

      /* 盗塁の指示。一二塁なら2人ともスタートする（重盗）。成功率は走者の足と
         捕手の肩で決まる（損益分岐点は7割前後。二盗より三盗のほうが難しい） */
      if (O && O.has('steal')) {
        const cat = Team.defenders(defTeam, def.pitcherId).C;
        const arm = cat ? (cat.arm * 0.6 + cat.catch * 0.4) : 40;
        const pS = (r, third) => C((third ? 0.64 : 0.73) + (r.speed - arm) / (third ? 120 : 115) + (O.has('stick') ? 0.04 : 0), 0.3, 0.95);
        let text = '', ok = true;
        const gone = (r) => { outs++; pit.game.outs++; return r; };
        if (bases[0] && bases[1] && !bases[2]) {
          const lead = bases[1], back = bases[0];
          let leadOk = true, backOk = true;
          if (RNG.chance(0.45)) leadOk = RNG.chance(pS(lead, true)); else backOk = RNG.chance(pS(back, false));
          bases[0] = null; bases[1] = null;
          if (leadOk) { bases[2] = lead; lead.game.sb++; } else gone(lead);
          if (backOk) { bases[1] = back; back.game.sb++; } else gone(back);
          ok = leadOk && backOk;
          text = '重盗' + (ok ? '成功' : (leadOk ? '（二塁でアウト）' : '（三塁でアウト）'));
        } else if (bases[1] && !bases[2]) {
          const r = bases[1];
          if (RNG.chance(pS(r, true))) { bases[1] = null; bases[2] = r; r.game.sb++; text = r.name + ' 三盗成功'; }
          else { bases[1] = null; gone(r); ok = false; text = r.name + ' 三盗失敗'; }
        } else {
          const r = bases[0];
          if (RNG.chance(pS(r, false))) { bases[0] = null; bases[1] = r; r.game.sb++; text = r.name + ' 盗塁成功'; }
          else { bases[0] = null; gone(r); ok = false; text = r.name + ' 盗塁失敗'; }
        }
        log.push(snap('steal', { text, ok, ord: ['盗塁'] }, off, def, inning, half, outs, bases, A, H, bat, pit));
        showBases(); yield;
        O.delete('steal');
        if (outs >= 3) { off.order = slotIndex; break; }
        O = validOrders(O, bases, outs);
      }

      /* 盗塁。一塁だけが埋まっているときに、足のある選手がしかける。
         2死からもしかけるが、そこは慎重になる。
         走力45以下がまず出ない式にしていたころは、120試合で5個しか
         出ず、通算成績にも並ばなかった。高校野球では見慣れた攻めなので、
         走力なりにきちんと出るようにしてある */
      if (bases[0] && !bases[1] && outs < 3 && !userOff) {
        const runner = bases[0];
        /* 2点以上を追っているときは、アウトになると痛いので滅多にしかけない。
           1つの塁より、続く打者の一打のほうが要る場面 */
        const behind = (off.runs - (off === A ? H.runs : A.runs)) <= -2;
        /* やたらとしかけないように、企てる回数は絞ってある。
           そのかわり、行くと決めたときは決まりやすい */
        const pAttempt = C((runner.speed - 30) / 150, 0.02, 0.34) *
          (outs === 2 ? 0.6 : 1) * (behind ? 0.12 : 1) * (runner.pinchRunner ? 1.35 : 1);
        if (RNG.chance(pAttempt)) {
          const cat = Team.defenders(defTeam, def.pitcherId).C;
          const arm = cat ? (cat.arm * 0.6 + cat.catch * 0.4) : 40;
          const ok = RNG.chance(C(0.70 + (runner.speed - arm) / 115, 0.36, 0.95));
          if (ok) {
            bases[1] = runner; bases[0] = null; runner.game.sb++;
            log.push(snap('steal', { text: runner.name + ' 盗塁成功', ok: true }, off, def, inning, half, outs, bases, A, H, bat, pit));
            showBases(); yield;
          } else {
            bases[0] = null; outs++; pit.game.outs++;      // 盗塁死も、投手が取ったアウト
            log.push(snap('steal', { text: runner.name + ' 盗塁失敗', ok: false }, off, def, inning, half, outs, bases, A, H, bat, pit));
            showBases(); yield;
            if (outs >= 3) {
              /* 盗塁死で3アウト目になると、いまの打者はまだ打席を
                 終えていない。打順を進めてしまったままだと、次にこの
                 チームが攻撃するとき、この打者が丸ごと飛ばされてしまう
                 ので、次はこの打者からになるよう打順を戻しておく */
              off.order = slotIndex;
              break;
            }
          }
        }
      }

      /* ここまでの盗塁で「タイム」が入っていたら、代打・投手交代が
         この打席から反映されるように、打者と投手を取り直す
         （盗塁より前で一度取った bat/pit をそのまま使うと、そのあいだに
         代打を出しても今の打席には間に合わず、退いた選手が打ってしまう） */
      pit = Team.find(defTeam, def.pitcherId) || pit;
      slot = offTeam.lineup[slotIndex] || slot;
      bat = Team.find(offTeam, slot.pid) || bat;

      /* 三盗。二塁だけに走者がいるときに、足の速い選手がまれにしかける。
         二盗よりずっと少なく、一死までしか行かない（二死からは打者に任せる） */
      if (bases[1] && !bases[0] && !bases[2] && outs < 2 && !userOff) {
        const runner = bases[1];
        const pAttempt = C((runner.speed - 55) / 500, 0, 0.06) *
          ((off.runs - (off === A ? H.runs : A.runs)) <= -2 ? 0.2 : 1);
        if (RNG.chance(pAttempt)) {
          const cat = Team.defenders(defTeam, def.pitcherId).C;
          const arm = cat ? (cat.arm * 0.6 + cat.catch * 0.4) : 40;
          const ok = RNG.chance(C(0.62 + (runner.speed - arm) / 120, 0.3, 0.9));
          if (ok) {
            bases[2] = runner; bases[1] = null; runner.game.sb++;
            log.push(snap('steal', { text: runner.name + ' 三盗成功', ok: true }, off, def, inning, half, outs, bases, A, H, bat, pit));
          } else {
            bases[1] = null; outs++; pit.game.outs++;
            log.push(snap('steal', { text: runner.name + ' 三盗失敗', ok: false }, off, def, inning, half, outs, bases, A, H, bat, pit));
          }
          showBases(); yield;
          if (outs >= 3) { off.order = slotIndex; break; }
        }
      }

      /* 暴投・捕逸。走者がいると、投手の制球が悪いほど起きやすい。
         走者はひとつずつ進み、三塁走者は還る（暴投なら自責点、捕逸は自責点にならない） */
      if (bases.some(Boolean)) {
        /* 暴投と捕逸を合わせた確率を、投手の制球と捕手の捕球で決める。
           制球が悪いほど増え、捕手の捕球に反比例して増減する
           （捕球50が基準。捕球100なら半分、捕球25なら2倍）。
           呼び名は、捕手の捕球が低いほど捕逸になりやすい */
        const cat = Team.defenders(defTeam, def.pitcherId).C;
        const catchSkill = Math.max(10, cat ? cat.catch : 40);
        /* 変化球多めはワンバウンドが増え、ストライク優先は減る */
        const wpMul = D ? (D.has('brk') ? 1.4 : 1) * (D.has('strike') ? 0.85 : 1) : 1;
        const pWP = C((0.065 + 0.07 * (0.5 - pit.control / 100)) * (50 / catchSkill) * wpMul, 0.01, 0.20);
        if (RNG.chance(pWP)) {
          const isWP = !RNG.chance(C(0.28 * (50 / catchSkill), 0.10, 0.60));
          let wpRuns = 0;
          if (bases[2]) {
            const r = bases[2]; bases[2] = null; wpRuns++; if (r.game) r.game.r++;
            chargeRun(defTeam, pit, r, isWP && !r._uer);
          }
          if (bases[1]) { bases[2] = bases[1]; bases[1] = null; }
          if (bases[0]) { bases[1] = bases[0]; bases[0] = null; }
          if (wpRuns) {
            off.runs += wpRuns; got += wpRuns; def.pitcherRuns += wpRuns;
          }
          log.push(snap('steal', {
            text: (isWP ? '暴投' : '捕逸') + '　走者が進塁' + (wpRuns ? '（' + wpRuns + '点）' : ''),
            ok: true, runs: wpRuns,
          }, off, def, inning, half, outs, bases, A, H, bat, pit));
          showBases(); yield;
          /* サヨナラ */
          if (off.isHome && inning >= CONFIG.GAME.INNINGS && off.runs > (off === A ? H.runs : A.runs)) return got;
        }
      }

      /* 前の試合から抜けきっていないスタミナの持ち越しを、
         今日すでに受けた打者の数に足しておく。これで「持ち越しが
         多い投手は今日のスタミナも早く減る」がそのまま成り立つ */
      /* 疲れ。試合の中で投げた分に加え、前の登板から抜けきっていない疲れ
         （staminaCarry）が、最初の1球から球威と制球を落とす。
         万全なら8〜9回まで投げられるエースも、短い間隔で投げ続けると、
         登板のたびに落ち込みが大きくなり、長くも持たない */
      const carry = pit.staminaCarry || 0;
      const fatigue = Math.max(0, (def.bf + carry - capacityOf(pit)) / 18) +
        0.9 * Math.min(1, carry / (capacityOf(pit) + 18));
      const defenders = Team.defenders(defTeam, def.pitcherId);
      const defRating = defenseOf(defTeam, def.pitcherId);
      /* まず作戦を考える。出さなければ、ふつうに打つ */
      const lead = off.runs - (off === A ? H.runs : A.runs);
      /* 両打ちは、投手の投げる手と反対側で打つ */
      bat._eff = bat.bats === 'B' ? (pit.throws === 'L' ? 'R' : 'L') : null;
      /* 盗塁などで走者が変わったので、指示をもう一度、場面に合わせて確かめる */
      O = validOrders(O, bases, outs);
      let tactic;
      if (D && D.has('ibb')) tactic = 'ibb';                       // 申告敬遠
      else if (userOff) tactic = O ? (O.has('squeeze') ? 'squeeze' : (O.has('bunt') ? 'bunt' : (O.has('safety') ? 'safety' : null))) : null;
      else tactic = chooseTactic(bat, slotIndex, outs, bases, inning, lead);
      /* 投げた球。見せるためのもので、結果そのものには効かせていない */
      const ball = tactic === 'ibb' ? null : pickPitch(pit, fatigue);
      const res = tactic
        ? resolveTactic(tactic, bat, pit, defRating, bases)
        : resolvePA(bat, pit, defTeam, defRating, fatigue, defenders,
                    off.form + (bat.gameForm || 0), -def.form + (pit.gameForm || 0) * 0.5,
                    (O || D) ? buildMods(O, D, pit) : null);
      res.slotIndex = slotIndex;
      /* 走者の動き（ゴロゴー・インパクトゴー・スイングゴー・ヒットエンドラン）と、
         フライ・転がす の狙い。走者の進塁・併殺・タッチアップに効く（advance） */
      res.go = goOf(O);
      res.flyOrder = !!(O && O.has('fly'));
      res.rollOrder = !!(O && O.has('roll'));
      /* 画面に出す、今回の采配 */
      const ordLabels = ORDER_LABEL_LIST(O, D, tactic);
      /* 指示は、この打席で使い切り */
      if (ctl) ctl.orders = null;

      def.bf++;
      pit.game.bf++;

      const before = outs;
      const out = advance(res, bases, outs, bat, off, def, pit, inning);
      outs = out.outs;
      bases = out.bases;
      got += out.runs;
      off.runs += out.runs;
      def.pitcherRuns += out.runs;

      recordBat(bat, res, out);
      recordPit(pit, res, out);
      /* 失点は、その走者を塁に出した投手に付ける（引き継いだ走者が還ったら
         前の投手の失点）。失策で出た走者や、失策の間に入った点は自責点にしない */
      const respIds = [];
      const byError = res.code === 'E' || res.code === 'BE';
      out.scored.forEach((r) => {
        const self = r === bat;                      // 本塁打の打者は、いまの投手の失点
        const rp = chargeRun(defTeam, pit, self ? null : r, !byError && (self || !r._uer));
        respIds.push(rp.id);
      });
      /* いま塁にいる打者は、この投手が出した走者 */
      if (out.bases.indexOf(bat) >= 0) { bat._resp = pit.id; bat._uer = res.code === 'E' || res.code === 'BE'; }
      /* 球数。1球ずつは投げていないので、打席の結果から見積もる */
      pit.game.np = (pit.game.np || 0) + (res.code === 'K' ? 4 + RNG.int(3)
        : (res.code === 'BB' ? 5 + RNG.int(3) : (res.code === 'HBP' ? 3 : 2 + RNG.int(4)))) +
        (O && O.has('stick') ? 3 : 0) + (D && D.has('edge') ? 1 : 0) - (D && D.has('strike') ? 1 : 0);
      if ((res.code === 'E' || res.code === 'BE') && res.by) {
        const fl = Team.find(defTeam, res.by);
        if (fl) { fl.game.e = (fl.game.e || 0) + 1; }
        def.errors++;
      }
      if (res.code === '1B' || res.code === '2B' || res.code === '3B' || res.code === 'HR') off.hits++;

      log.push(snap('pa', {
        text: res.text, code: res.code, rbi: out.rbi, runs: out.runs,
        /* 打球がどこへ飛んだか。試合中の画面で打球の絵に使う */
        spot: res.spot || null,
        /* 何を投げたか。画面に「スライダー 128km/h」と出す */
        pitch: ball ? ball.name : null,
        pitchSpeed: ball ? ball.speed : null,
        desc: out.desc || '',
        ord: ordLabels,
        /* 還った走者それぞれの責任投手（入った順）。負け投手を決めるのに使う */
        resp: respIds,
      }, off, def, inning, half, outs, bases, A, H, bat, pit, before, slotIndex));
      /* ここが「打席と打席のあいだ」。タイムをかけられるのはこの位置 */
      showBases(); yield;

      /* サヨナラ */
      if (off.isHome && inning >= CONFIG.GAME.INNINGS && off.runs > (off === A ? H.runs : A.runs)) {
        return got;
      }
      if (outs >= 3) break;
    }

    off.lob += bases.filter(Boolean).length;
    if (ctl) ctl.orders = null;
    return got;
  }

  function snap(kind, extra, off, def, inning, half, outs, bases, A, H, bat, pit, prevOuts, slotIndex) {
    const e = Object.assign({ k: kind }, extra);
    e.inning = inning; e.half = half; e.outs = outs;
    e.prevOuts = prevOuts == null ? outs : prevOuts;
    e.bases = bases.map((b) => (b ? b.id : null));
    e.score = [A.runs, H.runs];
    e.batter = bat ? bat.id : null;
    e.batterName = bat ? bat.name : '';
    /* 右打ち・左打ち。試合中の画面で打者の絵をどちら向きに立たせるか */
    e.batterBats = bat ? effBats(bat) : null;
    e.pitcher = pit ? pit.id : null;
    /* いま打った打順（1〜9）。盗塁など打席の外の出来事では次打者を指す */
    e.order = (slotIndex == null ? off.order : slotIndex) + 1;
    return e;
  }

  /* ---------- 走者を進める ---------- */

  function advance(res, bases0, outs, bat, off, def, pit, inning) {
    const bases = bases0.slice();
    const outsBefore = outs;
    let runs = 0, rbi = 0, desc = '';
    const scored = [];

    /* サヨナラの場面（後攻の最終回以降の攻撃）では、本塁打でないかぎり
       勝ち越した瞬間に試合が終わる。その後ろの走者がなお還れる当たりでも、
       そこから先の得点は無かったことにする（打者・残りの走者が
       それ以上の塁へ進んだことにはしておいて構わないが、点だけは数えない） */
    const walkoffCap = off.isHome && inning >= CONFIG.GAME.INNINGS && res.code !== 'HR';
    let stopScoring = false;
    const score = (r) => {
      if (!r || stopScoring) return false;
      runs++; scored.push(r);
      if (walkoffCap && off.runs + runs > def.runs) stopScoring = true;
      return true;
    };
    const sp = (r) => (r ? r.speed / 100 : 0.4);
    /* 走者の足の速さ。-1（遅い）〜+1（速い）。50が平均。
       進塁・本塁突入・タッチアップなど、走塁の確率はすべてこれで上下させる */
    const z = (r) => (r ? C((r.speed - 50) / 50, -1, 1) : 0);

    /* 采配による走者の動き（res.go）。
       he=ヒットエンドラン / sg=スイングゴー（スイングと同時にスタート） /
       ig=インパクトゴー（打った瞬間にスタート） / gg=ゴロゴー（ゴロなら走る）。
       打球が内野を抜ければ次の塁を狙いやすいが、空振りや直接捕られると
       走者が刺される。ゴロゴーは、ゴロのときだけ効く */
    const go = res.go || null;
    const goBonus = go === 'he' || go === 'sg' ? 0.25 : (go === 'ig' ? 0.20 : (go === 'gg' && res.bbType === 'GB' ? 0.18 : 0));

    switch (res.code) {
      case 'K':
        outs++;
        /* スタートを切っていた走者は、空振り三振だと盗塁と同じ形になる */
        if ((go === 'sg' || go === 'he') && outs < 3) {
          const elig = [];
          if (bases[1] && !bases[2]) elig.push(1);
          if (bases[0] && (!bases[1] || elig.indexOf(1) >= 0)) elig.push(0);
          if (elig.length) {
            const lead = bases[elig[0]];
            const caught = RNG.chance(C(0.40 - z(lead) * 0.14, 0.18, 0.62))
              ? (elig.length > 1 && RNG.chance(0.4) ? elig[1] : elig[0]) : -1;
            if (caught >= 0) { outs++; bases[caught] = null; res.text += '（走者盗塁死）'; }
            if (outs < 3) {
              if (elig.indexOf(1) >= 0 && bases[1] && !bases[2]) { bases[2] = bases[1]; bases[1] = null; if (bases[2].game) bases[2].game.sb++; }
              if (elig.indexOf(0) >= 0 && bases[0] && !bases[1]) { bases[1] = bases[0]; bases[0] = null; if (bases[1].game) bases[1].game.sb++; }
            }
          }
        }
        break;

      case 'BB': case 'HBP': {
        /* 押し出しになる形だけ進める */
        if (bases[0]) {
          if (bases[1]) {
            if (bases[2]) { if (score(bases[2])) rbi++; }
            bases[2] = bases[1];
          }
          bases[1] = bases[0];
        }
        bases[0] = bat;
        break;
      }

      case '1B': {
        /* 内野安打は打球が内野で止まっているので、走者はひとつずつしか進めない。
           二塁から還るのは、よほど足があって外野へ抜けかけたときだけ */
        const inf = !!res.infieldHit;
        /* 三塁走者。内野安打でも多くは還れるが、前進守備に突き刺されば止まる */
        if (bases[2] && (!inf || RNG.chance(0.72 + z(bases[2]) * 0.16))) {
          if (score(bases[2])) rbi++;
          bases[2] = null;
        }
        /* 二塁走者。外野へ抜けた当たりなら還れるが、
           内野安打なら三塁で止まるのがふつう */
        if (bases[1]) {
          /* 二死は打った瞬間に全力で走るので、還りやすい */
          const q = inf ? 0.03 + sp(bases[1]) * 0.07 + goBonus * 0.4 : C(0.62 + z(bases[1]) * 0.30 + (outs === 2 ? 0.20 : 0) + goBonus, 0.15, 0.98);
          if (RNG.chance(q)) {
            /* 外野の返球で、本塁でタッチアウトになることもある（二死では走者が先に走るので除く） */
            if (!inf && outs < 2 && RNG.chance(C(0.06 - z(bases[1]) * 0.04 + goBonus * 0.12, 0.015, 0.16))) { outs++; bases[1] = null; res.text += '（本塁憤死）'; }
            else { if (score(bases[1])) rbi++; bases[1] = null; }
          }
          else if (!bases[2]) { bases[2] = bases[1]; bases[1] = null; }
        }
        /* 一塁走者。内野安打から三塁まで行けることはまずない */
        if (bases[0]) {
          const q3 = inf ? 0.02 + goBonus * 0.3 : C(0.26 + z(bases[0]) * 0.22 + (outs === 2 ? 0.10 : 0) + goBonus, 0.04, 0.88);
          if (!bases[2] && RNG.chance(q3)) { bases[2] = bases[0]; bases[0] = null; }
          else if (!bases[1]) { bases[1] = bases[0]; bases[0] = null; }
        }
        bases[0] = bat;
        break;
      }

      case '2B': {
        if (bases[2]) { if (score(bases[2])) rbi++; bases[2] = null; }
        if (bases[1]) { if (score(bases[1])) rbi++; bases[1] = null; }
        if (bases[0]) {
          if (RNG.chance(C(0.40 + z(bases[0]) * 0.28 + (outs === 2 ? 0.20 : 0) + goBonus, 0.10, 0.97))) { if (score(bases[0])) rbi++; }
          else bases[2] = bases[0];
          bases[0] = null;
        }
        bases[1] = bat;
        break;
      }

      case '3B': {
        for (let i = 2; i >= 0; i--) if (bases[i]) { if (score(bases[i])) rbi++; bases[i] = null; }
        bases[2] = bat;
        break;
      }

      case 'HR': {
        for (let i = 2; i >= 0; i--) if (bases[i]) { if (score(bases[i])) rbi++; bases[i] = null; }
        if (score(bat)) rbi++;
        break;
      }

      case 'E': {
        /* 失策。打者は生きて、走者はひとつ進む */
        if (bases[2]) { score(bases[2]); bases[2] = null; }
        if (bases[1]) { bases[2] = bases[1]; bases[1] = null; }
        if (bases[0]) { bases[1] = bases[0]; bases[0] = null; }
        bases[0] = bat;
        break;
      }

      case 'SH': {          /* 送りバント成功 */
        outs++;
        if (outs < 3) {
          if (bases[1] && !bases[2]) { bases[2] = bases[1]; bases[1] = null; }
          if (bases[0] && !bases[1]) { bases[1] = bases[0]; bases[0] = null; }
        }
        break;
      }

      case 'SQ': {          /* スクイズ成功 */
        outs++;
        if (bases[2]) { if (score(bases[2])) rbi++; bases[2] = null; }
        if (outs < 3) {
          if (bases[1] && !bases[2]) { bases[2] = bases[1]; bases[1] = null; }
          if (bases[0] && !bases[1]) { bases[1] = bases[0]; bases[0] = null; }
        }
        break;
      }

      case 'SQF': {         /* スクイズ失敗。三塁走者が本塁で憤死 */
        outs++;
        bases[2] = null;
        if (outs < 3) {
          if (bases[1] && !bases[2]) { bases[2] = bases[1]; bases[1] = null; }
          if (bases[0] && !bases[1]) { bases[1] = bases[0]; bases[0] = null; }
          bases[0] = bat;
        }
        break;
      }

      case 'BF': {          /* バント失敗。打者だけアウト */
        outs++;
        break;
      }

      case 'BE': {          /* 投失。バントの処理を失策。打者は生きて、走者はひとつ進む */
        if (bases[2]) { score(bases[2]); bases[2] = null; }
        if (bases[1]) { bases[2] = bases[1]; bases[1] = null; }
        if (bases[0]) { bases[1] = bases[0]; bases[0] = null; }
        bases[0] = bat;
        break;
      }

      case 'OUT': {
        if (res.bbType === 'GB') {
          /* 併殺の目 */
          if (bases[0] && outs < 2) {
            const DP_BY_SPOT = { SS: 1.12, '2B': 1.05, '3B': 1.0, '1B': 0.62, P: 0.75, C: 0.35 };   // 一塁線のゴロや投手・捕手のゴロは併殺になりにくい
            const goDP = go ? { he: 0.30, sg: 0.35, ig: 0.60, gg: 0.60 }[go] : 1;     // 走者が動いていれば併殺になりにくい
            const pDP = C((0.40 - (bat.speed - 50) * 0.004) * (DP_BY_SPOT[res.spot] || 0.9) * goDP, 0.02, 0.66);
            if (RNG.chance(pDP)) {
              outs += 2;
              bases[0] = null;
              if (outs < 3) {
                /* 併殺の間に三塁走者が還る。三つめのアウトにならなければ点は入る */
                if (bases[2] && RNG.chance(0.80)) { score(bases[2]); bases[2] = null; }   // 併殺打の間の得点に打点は付かない
                if (bases[1] && !bases[2]) { bases[2] = bases[1]; bases[1] = null; }
              }
              res.text = posShort(res.spot) + '併';
              break;
            }
          }
          /* 併殺にならなかったゴロ。一塁に走者がいれば、打者が一塁へ走るので
             走者は押し出されて二塁へ向かう（強制）。守備側の処理は次のどちらか。
             ・打者を一塁で刺す（ボテボテ）。走者は押し出された分だけ進む
             ・二塁で走者を封殺（併殺崩れ・野選）。打者は一塁に生きる
             「一死一二塁のまま変わらない」のような、走者が動かない結果にはならない */
          const forced1 = !!bases[0];
          /* 二塁走者が三塁へ進めるか（走者が詰まっていないとき）。
             一二塁間（右方向）のゴロは打球を見て進めるが、いつもではない。
             三遊間のゴロは打球が三塁側へ向かうので、まず進めない。
             一死では無理をしないぶん、少し下がる */
          const R2_ADV = { '1B': 0.55, '2B': 0.62, SS: 0.10, '3B': 0.05, P: 0.12, C: 0.04 };
          let r2Adv = (R2_ADV[res.spot] != null ? R2_ADV[res.spot] : 0.15) * (outs >= 1 ? 0.8 : 1);
          if (go) r2Adv = Math.max(r2Adv, 0.80);                 // 走者は打球と同時に走っている
          else if (res.rollOrder) r2Adv = Math.min(0.92, r2Adv + 0.10);
          const r2Spd = (r) => 1 + z(r) * 0.35;      // 二塁走者の足で、ゴロの進塁が上下する
          const fc = forced1 && outs < 2 && RNG.chance(0.40);
          outs++;
          if (outs < 3) {
            if (fc) {
              bases[0] = null;                                       // 二塁で封殺
              if (bases[2]) {
                /* 満塁なら三塁走者は押し出されて本塁へ。そうでなければ、飛び出していれば還る */
                const full = !!bases[1];
                if (RNG.chance(full ? 0.85 : 0.35)) { if (score(bases[2])) rbi++; bases[2] = null; }
                else if (full) { /* 本塁でも刺されず、三塁に残る */ }
              }
              if (bases[1] && !bases[2]) { bases[2] = bases[1]; bases[1] = null; }
              bases[0] = bat;
              res.text = posShort(res.spot) + 'ゴロ（封殺）';
            } else {
              /* 三塁走者。満塁なら押し出されて必ず還る。そうでなければ内野ゴロの間に
                 還ることがある（足があるほど還りやすい） */
              if (bases[2]) {
                const force3 = bases[0] && bases[1];
                if (force3) {
                  if (score(bases[2])) rbi++;
                  bases[2] = null;
                } else if (go) {
                  /* 三塁走者がゴロでスタート。還れることが増えるが、本塁で刺されることもある */
                  const pHome = { gg: 0.80, ig: 0.72, sg: 0.78, he: 0.78 }[go] + (bases[2].speed - 50) * 0.002;
                  const pOut = { gg: 0.12, ig: 0.08, sg: 0.10, he: 0.10 }[go] - (bases[2].speed - 50) * 0.001;
                  const u = RNG.rand();
                  if (u < pHome) { if (score(bases[2])) rbi++; bases[2] = null; }
                  else if (u < pHome + pOut) { outs++; bases[2] = null; res.text += '（本塁憤死）'; }
                } else if (RNG.chance(C(0.46 + (bases[2].speed - 50) * 0.006 + (res.rollOrder ? 0.08 : 0), 0.22, 0.80))) {
                  if (score(bases[2])) rbi++;
                  bases[2] = null;
                }
              }
              /* 二塁走者。一塁に走者がいれば押し出されて三塁へ（強制）。
                 いなければ、一二塁間のゴロなら進みやすく、三遊間のゴロなら止まりやすい */
              if (bases[1] && !bases[2]) {
                if (bases[0] || RNG.chance(C(r2Adv * r2Spd(bases[1]), 0, 0.92))) { bases[2] = bases[1]; bases[1] = null; }
              }
              /* 一塁走者は、打者が走るので必ず二塁へ */
              if (bases[0] && !bases[1]) { bases[1] = bases[0]; bases[0] = null; }
            }
          }
        } else {
          /* 飛球でのタッチアップ。外野フライでは、三塁走者が還る（左・中・右とも
             よくある）ほか、右飛なら二塁走者も三塁へ進むことが多い。
             それ以外（左飛・中飛での二塁走者、一塁走者、内野フライ）は稀 */
          const spot = res.spot;
          const fly = res.bbType !== 'LD';          // ライナーは飛び出していて戻れない
          /* 走者がスタートを切っていると、直接捕られたときに戻れず併殺になる */
          if (go && go !== 'gg' && outs < 2 && (bases[0] || bases[1])) {
            const t = go;
            const pDO = res.bbType === 'LD' ? { ig: 0.40, sg: 0.50, he: 0.50 }[t]
              : (res.isOF ? { ig: 0.10, sg: 0.18, he: 0.14 }[t] : { ig: 0.12, sg: 0.20, he: 0.16 }[t]);
            if (RNG.chance(pDO)) {
              const idx = bases[1] && (!bases[0] || RNG.chance(0.6)) ? 1 : 0;
              outs += 2; bases[idx] = null;
              res.text = posShort(res.spot) + (res.bbType === 'LD' ? '直併' : '飛併') + '（走者戻れず）';
              break;
            }
          }
          /* 内野へのライナーで、飛び出した一塁走者が戻れず併殺になることがある */
          if (!fly && !res.isOF && outs < 2 && bases[0] && RNG.chance(0.07)) {
            outs += 2; bases[0] = null;
            res.text = posShort(res.spot) + '直併';
            break;
          }
          if (outs < 2) {
            /* 内野フライで三塁走者がタッチアップして還ることは、まず無い */
            const pHome = (res.isOF ? (fly ? 0.65 : 0.18) : 0) * (res.flyOrder && res.isOF ? 1.25 : 1);   // フライを上げる指示なら、犠飛を狙っている
            const pSecond = res.isOF
              ? (spot === 'RF' ? (fly ? 0.40 : 0.10) : (fly ? 0.06 : 0.02))
              : 0.01;
            const pFirst = res.isOF && fly ? 0.03 : 0.0;
            outs++;
            let scoredNow = false;
            if (bases[2] && RNG.chance(C(pHome * (1 + z(bases[2]) * 0.2), 0, 0.95))) {
              if (res.isOF && fly && RNG.chance(C(0.04 - z(bases[2]) * 0.02, 0.01, 0.07))) {
                /* 外野からの好返球で、三塁走者が本塁でアウト（併殺） */
                outs++; bases[2] = null;
                res.text = posShort(spot) + '飛（本塁補殺）';
              } else {
                if (score(bases[2])) rbi++;
                bases[2] = null; scoredNow = true;
              }
            }
            if (bases[1] && !bases[2] && RNG.chance(C(pSecond * (1 + z(bases[1]) * 0.35), 0, 0.9))) { bases[2] = bases[1]; bases[1] = null; }
            if (bases[0] && !bases[1] && RNG.chance(pFirst)) { bases[1] = bases[0]; bases[0] = null; }
            if (scoredNow) { res.text = posShort(spot) + '犠飛'; res.sf = true; }
            break;
          }
          outs++;
        }
        break;
      }
      default: outs++;
    }

    /* 得点した走者に得点を付ける */
    scored.forEach((r) => { if (r.game) r.game.r++; });

    return { outs, bases, runs, rbi, desc, prevOuts: outsBefore, scored };
  }

  /* ---------- 成績を付ける ---------- */

  function recordBat(bat, res, out) {
    const s = bat.game;
    s.pa++;
    s.rbi += out.rbi;
    switch (res.code) {
      case 'K': s.ab++; s.so++; break;
      case 'BB': case 'HBP': s.bb++; break;
      case '1B': s.ab++; s.h++; break;
      case '2B': s.ab++; s.h++; s.d2++; break;
      case '3B': s.ab++; s.h++; s.d3++; break;
      case 'HR': s.ab++; s.h++; s.hr++; break;
      case 'E': case 'BE': s.ab++; break;
      case 'SH': case 'SQ': s.sh++; break;      /* 犠打は打数に入らない */
      case 'SQF': case 'BF': s.ab++; break;
      default:
        if (res.sf) s.sf++; else s.ab++;
    }
  }

  /** 還った走者 r の失点を、その走者を出した投手に付ける。
      earned が true なら自責点も付ける（null なら失点だけ）。付けた投手を返す */
  function chargeRun(defTeam, cur, r, earned) {
    const rp = (r && r._resp != null && Team.find(defTeam, r._resp)) || cur;
    rp.game.r++;
    if (earned) rp.game.er++;
    return rp;
  }

  function recordPit(pit, res, out) {
    const s = pit.game;
    s.outs += Math.max(0, out.outs - out.prevOuts);
    /* 失点・自責点は playHalf で走者ごとに付ける（chargeRun） */
    switch (res.code) {
      case 'K': s.so++; break;
      case 'BB': case 'HBP': s.bb++; break;
      case '1B': case '2B': case '3B': s.h++; break;
      case 'HR': s.h++; s.hr++; break;
      default: break;
    }
  }

  /* ---------- 投手交代 ---------- */

  /** 自動の投手交代。交代したら true を返す（呼ぶ側はそこで止められる） */
  function maybeChangePitcher(def, off, log, inning, half) {
    if (def.manual && !def.autoPilot) return false;      // 人が操っている側は自動で代えない（スキップしたあとは別）
    if (!def.penId.length) return false;
    const pit = Team.find(def.team, def.pitcherId);
    if (!pit) return false;
    const cap = capacityOf(pit);
    /* 以前は cap + 12 で、スタミナ50の投手でも43人目まで代えず、
       ほとんどの試合が完投になっていた。いまの高校野球は継投が当たり前
       なので、スタミナが切れて少ししたところで代える */
    const tired = (def.bf + (pit.staminaCarry || 0)) > cap + 3;
    /* 打ち込まれたとき。スタミナが残っていても、点を取られ続けたら代える。
       大量失点は早めに、3点でも負けが込んでいるなら代える */
    const R = def.pitcherRuns, bf = def.bf, behind = (off.runs || 0) - (def.runs || 0);
    const beaten = (R >= 6 && bf >= 6) || (R >= 4 && bf >= 8) || (R >= 3 && bf >= 6 && behind >= 3);
    /* 球数。スタミナのある投手でも、140球に近づいたら代える */
    const overPitched = (pit.game.np || 0) >= 125 + (pit.stamina - 50) * 0.4;
    if (!tired && !beaten && !overPitched) return false;

    const nextId = def.penId.shift();
    return changePitcher(def, log, inning, half, nextId);
  }

  /** 投手を代える。人が「タイム」で代えるときもここを通る */
  function changePitcher(def, log, inning, half, nextId) {
    const pit = Team.find(def.team, def.pitcherId);
    const next = Team.find(def.team, nextId);
    if (!next || nextId === def.pitcherId) return false;
    def.penId = def.penId.filter((id) => id !== nextId);
    def.pitcherId = nextId;
    def.usedPitchers.push(nextId);
    def.bf = 0; def.pitcherRuns = 0;
    next.game.g = 1;
    log.push({
      k: 'sub', inning, half, text: '投手交代　' + (pit ? pit.name : '') + ' → ' + next.name,
      side: def.isHome ? 'home' : 'away', pitcher: nextId,
    });
    return true;
  }

  /* ---------- 練習試合ぶんの通算成績 ----------
     ゲームには出てこない練習試合を、試合とまったく同じ計算で回して数字にする。
     こうしておかないと「通算打率の割に大会では打たない」が起きる。
     相手は「その選手が実際にぶつかるくらいの相手」を想定する。 */

  /* level ごとの、相手の先発投手の球威・制球と、守備のまとまり。
     実際に Tournament.makeTeam で作ったチームから測った値を並べてある */
  const PEER = [
    [15, 0.307, 0.337, 0.224],
    [25, 0.366, 0.438, 0.326],
    [35, 0.418, 0.525, 0.437],
    [45, 0.496, 0.636, 0.547],
    [55, 0.545, 0.733, 0.662],
    [65, 0.612, 0.850, 0.760],
    [75, 0.665, 0.914, 0.862],
    [85, 0.743, 0.975, 0.961],
    [95, 0.790, 0.995, 0.994],
  ];

  function peerProfile(level) {
    const lv = C(level, PEER[0][0], PEER[PEER.length - 1][0]);
    for (let i = 1; i < PEER.length; i++) {
      if (lv <= PEER[i][0]) {
        const a = PEER[i - 1], b = PEER[i];
        const t = (lv - a[0]) / (b[0] - a[0]);
        return {
          stuff: a[1] + (b[1] - a[1]) * t,
          ctrl:  a[2] + (b[2] - a[2]) * t,
          def:   a[3] + (b[3] - a[3]) * t,
        };
      }
    }
    const last = PEER[PEER.length - 1];
    return { stuff: last[1], ctrl: last[2], def: last[3] };
  }

  /** その level のチームで、打順に入るくらいの打者像 */
  function peerBatter(level) {
    const m = RNG.stat(level + 8);   // スタメンは控えより8ほど上
    return { meet: m, power: m, speed: m, traj: 2, bats: 'R', pull: 12 };
  }

  /** 打者の練習試合ぶんの成績 */
  function careerBat(bat, pa, level) {
    const pf = peerProfile(level);
    const s = Player.emptyBat();
    for (let i = 0; i < pa; i++) {
      const res = resolveVs(bat, pf.stuff, pf.ctrl, pf.def, null, 0, true);
      s.pa++;
      switch (res.code) {
        case 'K':  s.ab++; s.so++; break;
        case 'BB': case 'HBP': s.bb++; break;
        case '1B': s.ab++; s.h++; break;
        case '2B': s.ab++; s.h++; s.d2++; break;
        case '3B': s.ab++; s.h++; s.d3++; break;
        case 'HR': s.ab++; s.h++; s.hr++; break;
        case 'E':  s.ab++; break;
        default:
          /* 外野フライの一部は犠飛になる */
          if (res.isOF && RNG.chance(0.04)) s.sf++; else s.ab++;
      }
    }
    const single = s.h - s.d2 - s.d3 - s.hr;
    /* 打点と得点は前後の打者しだい。実際の試合で出ている割合から見積もる */
    s.rbi = Math.round(single * 0.26 + s.d2 * 0.43 + s.d3 * 0.58 + s.hr * 1.60 + s.sf);
    s.r = Math.round((s.h + s.bb - s.hr) * 0.303 + s.hr);
    /* 盗塁。試合のほうと同じくらいの割合になるようにしてある。
       Math.round だと 0.4 個が丸ごと消えてしまうので、
       端数は確率で足す（走力のある選手ほど通算に並ぶ） */
    const sbExp = pa * C((bat.speed - 12) / 100 * 0.095, 0, 0.15);
    s.sb = Math.floor(sbExp) + (RNG.chance(sbExp % 1) ? 1 : 0);
    return s;
  }

  /** 投手の練習試合ぶんの成績 */
  function careerPit(pit, outsTarget, level) {
    const foe = peerBatter(level);
    const pf = peerProfile(level);
    const stuff = stuffOf(pit), ctrl = pit.control / 100;
    const s = Player.emptyPit();
    let guard = 0;
    while (s.outs < outsTarget && guard++ < outsTarget * 12 + 200) {
      const res = resolveVs(foe, stuff, ctrl, pf.def, null);
      s.bf++;
      switch (res.code) {
        case 'K': s.so++; s.outs++; break;
        case 'BB': case 'HBP': s.bb++; break;
        case '1B': case '2B': case '3B': s.h++; break;
        case 'HR': s.h++; s.hr++; break;
        case 'E': break;
        default: s.outs++;
      }
    }
    s.r = Math.round((s.h - s.hr) * 0.31 + s.bb * 0.14 + s.hr * 1.45);
    s.er = s.r;
    return s;
  }

  return {
    play, live, resolvePA, resolveVs, stuffOf, veloScore, defenseOf, capacityOf,
    ORDER_LABELS, ORDER_GROUPS, ORDER_CONFLICTS, orderAvailable,
    peerProfile, peerBatter, careerBat, careerPit,
  };
})();
