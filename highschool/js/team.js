/* ==================================================
   高校野球  team.js

   チーム（部員の集まり）と、打順・守備位置の組み立て。
   ・野手18人＋投手8人の26人。ここは最初のチーム作りから最後まで変わらない
     （引退した人数だけ新入生が入るので、人数は保たれる）。
   ・DH制で戦う。打順9人のうち1人は指名打者で、投手は打席に立たない。
   ================================================== */
'use strict';

const Team = (() => {

  /** 空のチーム */
  function create(name) {
    return {
      name: name,
      batters: [],     // 野手18人
      pitchers: [],    // 投手8人
      lineup: [],      // [{pid, pos}] × 9（先頭が1番打者）
      rotation: [],    // 投手の起用順（先頭が先発）
      captainId: null, // キャプテン。決めないと特訓に進めない
    };
  }

  /** キャプテン。卒業や強奪で居なくなっていたら null を返す */
  function captain(team) {
    if (!team || !team.captainId) return null;
    return find(team, team.captainId);
  }

  /** キャプテンが部にいなければ、印を外しておく */
  function checkCaptain(team) {
    if (team && team.captainId && !find(team, team.captainId)) team.captainId = null;
    return team;
  }

  function all(team) { return team.batters.concat(team.pitchers); }

  function find(team, pid) {
    return all(team).find((p) => p.id === pid) || null;
  }

  /** ある選手がその守備位置をどれだけ守れるか（0〜100） */
  function defScore(p, posKey) {
    if (posKey === 'DH') return 50;
    /* 左投げの選手は、捕手・二塁・三塁・遊撃には置かない */
    if (p.throws === 'L' && Player.RIGHT_ONLY.indexOf(posKey) >= 0) return 1;
    /* 投手が自分のところの打球を処理するときは、適性の減点をしない */
    if (posKey === 'P') return Math.max(1, p.field * 0.7 + p.catch * 0.2 + p.arm * 0.1);
    const pen = Player.aptPenalty(p.apt ? p.apt[posKey] : 'G');
    const base = p.field * 0.55 + p.catch * 0.27 + p.arm * 0.18;
    /* 守る場所ごとに、要る能力が違う */
    const tilt =
      posKey === 'C'  ? p.arm * 0.12 + p.catch * 0.18 :
      /* 遊撃は二塁より、守備と肩力（深い位置からの長い送球）が大きく効く */
      posKey === 'SS' ? p.field * 0.16 + p.arm * 0.22 + p.speed * 0.04 :
      posKey === '2B' ? p.field * 0.12 + p.speed * 0.06 + p.arm * 0.04 :
      posKey === 'CF' ? p.speed * 0.16 + p.field * 0.04 :
      posKey === 'RF' || posKey === 'LF' ? p.arm * 0.10 : 0;
    return Math.max(1, base + tilt * 0.5 - pen);
  }

  /* ---------- 守備の割り当て ----------
     埋めにくい場所から順に「いちばん良い選手」を取っていく方法だと、
     先に取られた場所のせいで、遊撃が得意な選手が左翼に回るようなことが起きる。
     8つの守備位置と13人の組み合わせを、全体で見ていちばん良くなるように決める
     （ハンガリー法）。 */

  /** cost[i][j] の合計がいちばん小さくなる割り当て。i（行）→ j（列） */
  function bestAssign(cost) {
    const n = cost.length, m = cost[0].length;
    const INF = Infinity;
    const u = new Array(n + 1).fill(0), v = new Array(m + 1).fill(0);
    const link = new Array(m + 1).fill(0), way = new Array(m + 1).fill(0);
    for (let i = 1; i <= n; i++) {
      link[0] = i;
      let j0 = 0;
      const minv = new Array(m + 1).fill(INF);
      const used = new Array(m + 1).fill(false);
      do {
        used[j0] = true;
        const i0 = link[j0];
        let delta = INF, j1 = 0;
        for (let j = 1; j <= m; j++) {
          if (used[j]) continue;
          const cur = cost[i0 - 1][j - 1] - u[i0] - v[j];
          if (cur < minv[j]) { minv[j] = cur; way[j] = j0; }
          if (minv[j] < delta) { delta = minv[j]; j1 = j; }
        }
        for (let j = 0; j <= m; j++) {
          if (used[j]) { u[link[j]] += delta; v[j] -= delta; }
          else minv[j] -= delta;
        }
        j0 = j1;
      } while (link[j0] !== 0);
      do { const j1 = way[j0]; link[j0] = link[j1]; j0 = j1; } while (j0);
    }
    const out = new Array(n).fill(-1);
    for (let j = 1; j <= m; j++) if (link[j]) out[link[j] - 1] = j - 1;
    return out;
  }

  /** 野手が足りないとき、1・2年生の控えを補う（強奪・引退・サッカー部からの復帰が重なって
      9人を割ると、スタメンが組めず試合に進めなくなるため）。足りなければ min 人まで。
      補った選手は、あとで迎える新入生の人数（18人まで）に数えられる */
  function topUpBatters(team, min) {
    let added = false;
    while (team.batters.length < min) {
      team.batters.push(Player.newBatter({ grade: RNG.chance(0.5) ? 1 : 2, practice: true }));
      added = true;
    }
    if (added && typeof Dataset !== 'undefined') {
      Dataset.uniqueNames([team.batters.concat(team.pitchers)]);
    }
    return added;
  }

  /** 投手が足りないとき、1・2年生の投手を補う（継投が組める最低限の人数まで） */
  function topUpPitchers(team, min) {
    let added = false;
    while (team.pitchers.length < min) {
      team.pitchers.push(Player.newPitcher({ grade: RNG.chance(0.5) ? 1 : 2, practice: true }));
      added = true;
    }
    if (added && typeof Dataset !== 'undefined') {
      Dataset.uniqueNames([team.batters.concat(team.pitchers)]);
    }
    return added;
  }

  /** 試合が行える人数（野手9人・投手2人以上）にそろえる。足りなければ特別に補う。
      戻り値は補ったかどうか */
  function ensurePlayable(team) {
    dedupe(team);
    const a = topUpBatters(team, 9);
    const b = topUpPitchers(team, 2);
    if (a || b || (team.lineup || []).length < 9) autoLineup(team);
    return a || b;
  }

  /** 打順と守備位置をおまかせで組む */
  function autoLineup(team) {
    topUpBatters(team, 9);
    topUpPitchers(team, 2);
    const pool = team.batters.slice();
    if (pool.length < 9) { team.lineup = []; autoRotation(team); return team; }

    /* 打撃を第一に組む。ただし捕手・遊撃・中堅は守備の要なので、守備の力も大きく見る。
       ほかの場所は守備を少しだけ見る。どの場所でも、守備適性の低い場所には置きにくくする。
       指名打者は守備をしないので、打力だけで選ぶ。
       そのため、指名打者にする選手の候補（打力の高い順）ごとに、残りの8人で守備を組み、
       全体でいちばん良くなる組み合わせを採る */
    const hitScore = (p) => p.meet * 0.4 + p.power * 0.45 + p.speed * 0.15;
    const DEF_W = { C: 0.9, SS: 0.9, CF: 0.75, '2B': 0.45, '3B': 0.35, RF: 0.3, LF: 0.25, '1B': 0.2 };
    const fieldValue = (p, posKey) => hitScore(p) + defScore(p, posKey) * (DEF_W[posKey] || 0.3)
      - Player.aptPenalty(p.apt ? p.apt[posKey] : 'G') * 0.5;
    const dhValue = (p) => defScore(p, 'DH') + hitScore(p) * 0.25;
    const dhCands = pool.slice().sort((a, b) => hitScore(b) - hitScore(a)).slice(0, 5);
    let bestPick = null;
    dhCands.forEach((d) => {
      const rest = pool.filter((p) => p !== d);
      const cost = FIELD_POSITIONS.map((posKey) => rest.map((p) => -fieldValue(p, posKey)));
      const pk = bestAssign(cost);
      let total = dhValue(d);
      FIELD_POSITIONS.forEach((posKey, i) => { if (rest[pk[i]]) total += fieldValue(rest[pk[i]], posKey); });
      if (!bestPick || total > bestPick.total) bestPick = { total, rest, pk };
    });
    const picked = bestPick.pk;
    const pool8 = bestPick.rest;

    const chosen = [];
    const used = new Set();
    FIELD_POSITIONS.forEach((posKey, i) => {
      const p = pool8[picked[i]];
      if (!p) return;
      used.add(p.id);
      chosen.push({ p, pos: posKey });
    });

    /* レギュラー確約の選手（regularLock）と、鍵を付けた選手（pinned）は、必ずスタメンに入れる。
       守れる場所があれば、そこを守っている控えめの選手と入れ替え、
       どこも守れそうになければ指名打者にする（指名打者がすでに埋まっていれば、
       いちばん守れる場所の選手と入れ替える）。スタメンは9人までなので、9人を超えたぶんは入れられない */
    const isForced = (p) => p.regularLock || p.pinned;
    let forceDH = null;
    pool.filter((p) => isForced(p) && !used.has(p.id)).forEach((lp) => {
      let bi = -1, bs = -1e9;
      chosen.forEach((c, i) => {
        if (isForced(c.p)) return;
        const sc = defScore(lp, c.pos);
        if (sc > bs) { bs = sc; bi = i; }
      });
      if (bi >= 0 && bs >= 38) {
        used.delete(chosen[bi].p.id);
        chosen[bi] = { p: lp, pos: chosen[bi].pos };
        used.add(lp.id);
      } else if (!forceDH) {
        forceDH = lp;
      } else if (bi >= 0) {
        used.delete(chosen[bi].p.id);
        chosen[bi] = { p: lp, pos: chosen[bi].pos };
        used.add(lp.id);
      }
    });

    /* 指名打者は、残っている中でいちばん打てる選手 */
    let dh = null, dhScore = -1e9;
    if (forceDH) { dh = forceDH; dhScore = 1e9; }
    pool.forEach((p) => {
      if (used.has(p.id) || p === forceDH) return;
      const sc = hitScore(p);
      if (sc > dhScore) { dhScore = sc; dh = p; }
    });
    if (dh) { used.add(dh.id); chosen.push({ p: dh, pos: 'DH' }); }

    team.lineup = orderBatters(chosen);
    autoRotation(team);
    return team;
  }

  /** 打順に並べる。1番は走れて当てられる選手、3〜4番は長打 */
  function orderBatters(chosen) {
    const list = chosen.slice();
    const score = {
      lead: (p) => p.speed * 0.5 + p.meet * 0.45 - p.power * 0.10,
      two:  (p) => p.meet * 0.7 + p.speed * 0.2,
      three:(p) => p.meet * 0.45 + p.power * 0.45 + p.speed * 0.10,
      four: (p) => p.power * 0.65 + p.meet * 0.35,
    };
    const out = [];
    const take = (fn) => {
      let best = null, bs = -1e9, bi = -1;
      list.forEach((c, i) => { const s = fn(c.p); if (s > bs) { bs = s; best = c; bi = i; } });
      if (bi >= 0) list.splice(bi, 1);
      return best;
    };
    out[0] = take(score.lead);
    out[2] = take(score.three);
    out[3] = take(score.four);
    out[1] = take(score.two);
    /* 残りは力のある順に5番から。最後の2枠は自然と下位打線になる */
    list.sort((a, b) => Player.rating(b.p) - Player.rating(a.p));
    let k = 4;
    list.forEach((c) => { out[k++] = c; });
    return out.filter(Boolean).map((c) => ({ pid: c.p.id, pos: c.pos }));
  }

  /** 投手の起用順。いちばん良い投手が先発 */
  function autoRotation(team) {
    team.rotation = team.pitchers.slice()
      .sort((a, b) => Player.rating(b) - Player.rating(a))
      .map((p) => p.id);
    /* 番手の並びも組み直す。古い並びが残ると、新しい先発が「2番手」などと出る */
    team.pitcherOrder = null;
    return team.rotation;
  }

  /** 打順に入っていない野手（控え） */
  function bench(team) {
    const inLineup = new Set(team.lineup.map((s) => s.pid));
    return team.batters.filter((p) => !inLineup.has(p.id));
  }

  /** 守備位置 → 選手 の対応表。打球が飛んだ先を決めるときに使う */
  function defenders(team, pitcherId) {
    const map = {};
    team.lineup.forEach((s) => {
      if (s.pos === 'DH') return;
      map[s.pos] = find(team, s.pid);
    });
    map.P = find(team, pitcherId);
    return map;
  }

  /** チーム力（0〜100）。相手の強さを決めるときの目安にする。画面には出さない（内部だけで使う）。
     1試合で投げるのはほとんど先発1人なので、控え投手を同じ重みで混ぜない。
     ここが実際の強さとずれていると「チーム力の割に勝てない」に見えてしまう。 */
  function strength(team) {
    const bat = team.lineup.length
      ? team.lineup.map((s) => Player.rating(find(team, s.pid)) || 0)
      : team.batters.map(Player.rating);
    const order = (team.rotation && team.rotation.length)
      ? team.rotation.map((id) => Player.rating(find(team, id)) || 0)
      : team.pitchers.map(Player.rating).sort((a, b) => b - a);
    const avg = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 40);
    const starter = order[0] || 40;
    const relief = avg(order.slice(1, 3));
    const pit = starter * 0.68 + relief * 0.32;
    return Math.round(avg(bat) * 0.58 + pit * 0.42);
  }

  /**
   * 試合が終わったあとの、投手のスタミナの持ち越し。
   * 「疲労」という別の数字は持たず、次の試合のスタミナの目盛りが
   * どれだけ低いところから始まるかを、そのまま「バッター何人ぶん」で
   * 持ち越す。
   * その試合で自分の限界（capacityOf）の何割を使ったかに応じて積む
   * ので、毎試合めいっぱい投げ続ける投手は試合を重ねるほど消耗が
   * 積み重なり、連戦では完全には回復しない。投げなかった試合・
   * 軽い登板だけの試合は、翌日にはおおむね抜ける。
   * （大会をまたぐ長い休み＝日程が大きく空くときは、この持ち越しとは
   * 別に healPitchers で完全に抜く）
   */
  function restPitchers(team) {
    team.pitchers.forEach((p) => {
      const bf = (p.game && p.game.bf) || 0;
      const before = p.staminaCarry || 0;
      const cap = Sim.capacityOf(p);
      const limit = cap + 18;
      /* 以前は 0.35 と 0.45。疲れが溜まりにくく、連投しても万全のままだったので、
         1試合で積む量を増やし、抜けるのも遅くした */
      /* 試合での減りを少し早くしたぶん（sim.capacityOf）、抜けるのも少し早くした */
      const used = cap > 0 ? (bf / cap) * (limit * 0.48) : 0;
      p.staminaCarry = before * 0.5 + used;
    });
  }

  /** 大会と大会のあいだ、オフシーズンでは抜けきる */
  function healPitchers(team) {
    team.pitchers.forEach((p) => { p.staminaCarry = 0; });
  }

  /** 持ち越したスタミナの消耗が、今日の試合の目盛りの何割にあたるか */
  function staminaCarryFrac(p) {
    const limit = Sim.capacityOf(p) + 18;
    return limit > 0 ? (p.staminaCarry || 0) / limit : 0;
  }

  /** スタミナの残り具合の色分け（3段階） */
  function staminaTier(p) {
    const f = staminaCarryFrac(p);
    return f >= 0.70 ? 'hi' : (f >= 0.40 ? 'mid' : 'lo');
  }

  /** スタミナの残り具合の見せ方（4段階） */
  function staminaLabel(p) {
    const f = staminaCarryFrac(p);
    if (f >= 0.70) return '消耗大';
    if (f >= 0.40) return 'やや消耗';
    if (f >= 0.18) return '軽い消耗';
    return '万全';
  }

  /** 体力の残り（0〜100）。前の登板の疲れが全く無ければ100、消耗が大きいほど0に近い */
  function staminaPct(p) {
    return Math.round(100 * (1 - Math.min(1, staminaCarryFrac(p) / 0.8)));
  }

  /** 体力のゲージ（HTML）。緑→橙→赤。数字も添える */
  function staminaGauge(p) {
    const v = staminaPct(p);
    const tier = v >= 60 ? 'lo' : (v >= 30 ? 'mid' : 'hi');
    return '<span class="fatg fatg--' + tier + '" role="img" aria-label="体力 ' + v + '%" title="体力（前の登板の疲れが抜けた割合）">' +
      '<span class="fatg__bar"><i style="width:' + v + '%"></i></span><b>' + v + '</b></span>';
  }

  /** いちばん良い選手（負けたときに強奪される1人） */
  function bestPlayer(team) {
    return all(team).slice().sort((a, b) => Player.rating(b) - Player.rating(a))[0] || null;
  }

  /** 打順・守備の並びが壊れていないか直す（強奪や卒業のあと） */
  /** 同じ選手（同じID）が2回入っていたら、1人にする。
      強奪の操作が二重に押されたときなどに、同じ選手が2人在籍してしまうことがあった。
      部員の名簿・オーダー・投手の起用順の、どれからも重複を取り除く */
  function dedupe(team) {
    if (!team) return team;
    const uniq = (list, key) => {
      const seen = new Set();
      return (list || []).filter((x) => { const k = key(x); if (seen.has(k)) return false; seen.add(k); return true; });
    };
    team.batters = uniq(team.batters, (p) => p.id);
    team.pitchers = uniq(team.pitchers, (p) => p.id);
    team.lineup = uniq(team.lineup, (sl) => sl.pid);
    if (team.rotation) team.rotation = uniq(team.rotation, (id) => id);
    if (team.pitcherOrder) team.pitcherOrder = uniq(team.pitcherOrder, (id) => id);
    return team;
  }

  function repair(team) {
    dedupe(team);
    checkCaptain(team);
    const ids = new Set(team.batters.map((p) => p.id));
    const ok = team.lineup.filter((s) => ids.has(s.pid));
    if (ok.length < 9) { autoLineup(team); return team; }
    team.lineup = ok.slice(0, 9);
    const pids = new Set(team.pitchers.map((p) => p.id));
    team.rotation = (team.rotation || []).filter((id) => pids.has(id));
    team.pitchers.forEach((p) => { if (!team.rotation.includes(p.id)) team.rotation.push(p.id); });
    return team;
  }

  return {
    create, all, find, defScore, topUpBatters, topUpPitchers, ensurePlayable, autoLineup, autoRotation, orderBatters,
    bench, defenders, strength, bestPlayer, repair, dedupe,
    restPitchers, healPitchers, staminaLabel, staminaTier, staminaPct, staminaGauge,
    captain, checkCaptain,
  };
})();
