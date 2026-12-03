/* ==================================================
   高校野球  growth.js

   試合が終わったあとの成長と、まれに起きる「覚醒」。
   ・出た選手は、その試合でどれだけ活躍したかに応じて伸びる。
     ベンチの選手もわずかに伸びる（練習はしているので）。
   ・覚醒は一人につき高校3年間で一度だけ。何度も起きると
     「たまに起きるから嬉しい」が薄れてしまう。
   ・活躍した試合は文章にして残しておき、引退のときに上位3つを見せる。
   ================================================== */
'use strict';

const Growth = (() => {

  /** 打者のその試合の出来（0を平均、大きいほど良い） */
  function batPerf(s) {
    if (!s.pa) return 0;
    return s.h * 1.0 + s.d2 * 0.5 + s.d3 * 1.0 + s.hr * 2.0 +
           s.rbi * 0.5 + s.bb * 0.3 + s.sb * 0.4 - s.so * 0.15 - (s.ab - s.h) * 0.12;
  }

  /** 投手のその試合の出来 */
  function pitPerf(s) {
    if (!s.outs) return 0;
    const ip = s.outs / 3;
    return ip * 0.9 + s.so * 0.30 - s.er * 0.85 - s.bb * 0.15 - s.h * 0.08;
  }

  /* 学年が下のほうが伸びしろがある */
  const GRADE_GAIN = { 1: 1.30, 2: 1.10, 3: 0.95 };

  /**
   * 能力は上に行くほど伸びにくい。
   * 1試合の伸びを大きくすると、頭打ちが無い限り大会の途中で全員Sになってしまう。
   *
   * ただし「残りに比例」にはしていない。それだと弱い選手ほど速く伸びるので、
   * 特訓で積み上げた差が大会の途中で勝手に埋まってしまい、
   * 上手に遊んでも勝率に出なくなる。
   * 65あたりまでは満額で伸ばし、そこから上だけを急に鈍らせている。
   */
  /* top はその選手のその能力の上限（body.js）。省くと100（従来どおり） */
  function headroom(value, top) {
    const G = CONFIG.GROWTH;
    const left = RNG.clamp(Math.max(0, (top == null ? 100 : top) - value) / G.HEAD_SPAN, 0, 1);
    return RNG.clamp(Math.pow(left, G.HEAD_CURVE), 0.04, 1);
  }

  function gainFor(value, points, top) {
    return Math.max(0, Math.round(
      points * headroom(value, top) * RNG.clamp(RNG.norm(1, 0.35), 0.2, 1.9)));
  }

  /* 制球・スタミナだけが毎試合まとまった予算をもらい、球速・変化球は
     別枠の低確率抽選だった。結果、投手は制球・スタミナばかり上がり
     球速・変化球がほとんど伸びない、という偏りが起きていた。
     そこで球速・変化球（野手は弾道）も同じ予算の分け先に混ぜ、
     頭打ちも他の能力と同じ式で受けるようにしてある（virtual: true）。 */
  function statListFor(p) {
    if (p.kind === 'pitcher') return PITCHER_STATS.concat(VIRTUAL_PIT_STATS);
    return BATTER_STATS.concat(VIRTUAL_BAT_STATS);
  }

  /* 試合で投げた投手の、変化球が別枠で1つ上がる確率（1試合あたり） */
  const PITCH_EXTRA_GAME = 0.10;

  const VIRTUAL_PIT_STATS = [
    { key: 'velo', label: '球速', virtual: true },
    { key: 'pitch', label: '変化球', virtual: true },
  ];
  const VIRTUAL_BAT_STATS = [
    { key: 'traj', label: '弾道', virtual: true },
  ];

  /* 球速・変化球・弾道は0〜100の目盛りではないので、headroom/gainFor に
     渡す前に0〜100へ正規化し、伸びたぶんを実際の単位へ戻す。
     端数は選手ごとに溜めておき、貯まったら1つ繰り上げる
     （そうしないと1試合ぶんの伸びが端数のまま消えてしまう）。 */
  function growVelo(p, points, ups) {
    const normBefore = RNG.clamp((p.velo - 108) / 52, 0, 1) * 100;
    const gain = gainFor(normBefore, points * Body.gm(p, 'velo') * Body.statRate('velo'), Body.ceil(p, 'velo'));
    if (gain <= 0) return;
    /* 0〜100の伸びをkm/hに戻す換算。52/100だと1試合で数km/hも
       伸びてしまっていたので、半分の26/100に弱めてある */
    p._veloAcc = (p._veloAcc || 0) + gain * 26 / 100;
    const whole = Math.floor(p._veloAcc);
    if (whole <= 0) return;
    p._veloAcc -= whole;
    const before = p.velo;
    p.velo = Math.min(Body.isGenius(p, 'velo') ? 178 : Body.VELO_MAX, Math.max(before, Math.min(Body.veloLimit(p, before + whole), Math.floor(Body.capOf(p, 'velo')))));
    if (p.velo > before) {
      ups.push({ key: 'velo', label: '球速', amount: p.velo - before, before, after: p.velo, unit: 'km/h' });
    }
  }

  function growPitch(p, points, ups) {
    const room = (p.pitches || []).filter((q) => q.level < 7);
    if (!room.length) return;
    const best = Math.max(...p.pitches.map((q) => q.level));
    const gain = gainFor(best / 7 * 100, points * Body.gm(p, 'pitch'), Body.ceil(p, 'pitch'));
    if (gain <= 0) return;
    p._pitchAcc = (p._pitchAcc || 0) + gain * 7 / 100;
    let whole = Math.floor(p._pitchAcc);
    if (whole <= 0) return;
    p._pitchAcc -= whole;
    while (whole-- > 0) {
      const rm = p.pitches.filter((q) => q.level < 7);
      if (!rm.length) break;
      const q = RNG.pick(rm);
      const before = q.level;
      q.level = Math.min(7, before + 1);
      ups.push({ key: 'pitch', label: q.name, amount: q.level - before, before, after: q.level });
    }
  }

  function growTraj(p, points, ups) {
    if (p.traj >= 4) return;
    const gain = gainFor((p.traj - 1) / 3 * 100, points * Body.gm(p, 'traj'), Body.ceil(p, 'traj'));
    if (gain <= 0) return;
    p._trajAcc = (p._trajAcc || 0) + gain / 100;   // 弾道は上がりにくく（以前の1/3）
    const whole = Math.floor(p._trajAcc);
    if (whole <= 0) return;
    p._trajAcc -= whole;
    const before = p.traj;
    p.traj = Math.min(4, before + whole);
    if (p.traj > before) {
      ups.push({ key: 'traj', label: '弾道', amount: p.traj - before, before, after: p.traj });
    }
  }

  /**
   * 試合後の成長。戻り値は画面に出すための一覧。
   * ctx = { year, tourLabel, roundName, oppName, win, walkoff, myRuns, oppRuns }
   */
  function afterGame(team, ctx) {
    const report = [];
    const records = [];
    /* 覚醒は1試合・1チームにつき1人まで。判定はここで集めておき、
       2人以上同時に当たったらあとで1人に絞る */
    const pendingAwaken = [];
    Team.all(team).forEach((p) => {
      Body.ensure(p);      // 古い保存データの選手には、身体を補う
      const isPit = p.kind === 'pitcher';
      const s = p.game;
      const played = isPit ? s.outs > 0 : s.pa > 0;
      const perf = isPit ? pitPerf(s) : batPerf(s);

      /* 伸びしろの元。出た選手ほど、活躍した選手ほど多い */
      const G = CONFIG.GROWTH;
      let points = played ? G.BASE + RNG.clamp(perf, -1.5, 8) * G.PERF : G.BENCH;
      points *= GRADE_GAIN[p.grade] || 1;
      points *= RNG.clamp(RNG.norm(1, 0.28), 0.3, 1.9);

      const ups = [];
      const stats = statListFor(p);
      /* その試合の伸びしろの合計を出し、持っている能力ぜんぶに配る。
         1つに固めると +40 も跳ねて何が伸びたのか分からなくなるので、
         配る先を広くして、1つあたりは MAX_STEP で頭を押さえてある。
         出番が無かった選手は、そのうち2つだけ。 */
      const budget = points * (isPit ? G.PER_GAME_PIT : G.PER_GAME_BAT);
      const picked = RNG.shuffle(stats.slice()).slice(0, played ? stats.length : 2);
      /* 配る比率もばらけさせる。毎回きれいに等分だと機械的に見える */
      const w = picked.map(() => 0.45 + Math.random());
      const wsum = w.reduce((a, b) => a + b, 0) || 1;
      picked.forEach((st, i) => {
        const share = budget * w[i] / wsum;
        if (st.key === 'velo') { growVelo(p, share, ups); return; }
        if (st.key === 'pitch') { growPitch(p, share, ups); return; }
        if (st.key === 'traj') { growTraj(p, share, ups); return; }
        const before = p[st.key];
        /* 伸びやすさ（体格と個体差）で量が変わり、その能力の上限は超えない */
        /* 天才の能力は、1試合の上がり幅の上限も大きい */
        const add = Math.min(Body.isGenius(p, st.key) ? G.MAX_STEP + 4 : G.MAX_STEP, Body.room(p, st.key), gainFor(before, share * Body.ease(p, st.key) * Body.statRate(st.key), Body.ceil(p, st.key)));
        if (add > 0) {
          p[st.key] = Body.stat(p, st.key, before + add);
          if (p[st.key] > before) {
            ups.push({ key: st.key, label: st.label, amount: p[st.key] - before, before, after: p[st.key] });
          }
        }
      });
      /* 投げた投手は、低い確率で変化球が1つ上がる（上の伸びとは別枠。2026-12 に少しだけ足した） */
      if (isPit && played && RNG.chance(PITCH_EXTRA_GAME)) {
        const rm = (p.pitches || []).filter((q) => q.level < 7);
        if (rm.length) {
          const q = RNG.pick(rm), before = q.level;
          q.level = before + 1;
          const same = ups.find((u) => u.key === 'pitch' && u.label === q.name);
          if (same) { same.amount += 1; same.after = q.level; }
          else ups.push({ key: 'pitch', label: q.name, amount: 1, before, after: q.level });
        }
      }

      /* 守備についた選手は、その場所の適性が上がることがある。
         下手なうちほど上がりやすく（G 30%）、上手くなるほど鈍る（B 5%）。
         守った場所だけが上がる（右翼を守って捕手が上手くなる道理はない） */
      if (!isPit && played) {
        const slot = (team.lineup || []).find((sl) => sl.pid === p.id);
        const up = slot ? Player.tryAptUp(p, slot.pos) : null;
        if (up) {
          ups.push({ key: 'apt', label: posName(slot.pos) + '適性', pos: slot.pos,
                     amount: 1, before: up.before, after: up.after, apt: true });
        }
      }

      /* ---- 覚醒（判定だけ。実際に反映するのは、重複を1人に絞ってから） ---- */
      let awakenRoll = false;
      if (!p.awakened && played) {
        const chance = RNG.clamp(0.004 + Math.max(0, perf) * 0.004, 0.004, 0.035) * 0.5;   // 覚醒の出やすさ（以前の半分）
        if (RNG.chance(chance)) awakenRoll = true;
      }
      if (awakenRoll) pendingAwaken.push({ p, isPit, stats, ups });

      records.push({ p, isPit, played, perf, ups, awakenRoll });
    });

    /* 覚醒は1試合・1チームにつき1人まで。2人以上同時に当たったら1人に絞り、
       残りは覚醒しなかったことにする（通常の成長ぶんはそのまま残る） */
    if (pendingAwaken.length > 1) {
      const chosen = RNG.pick(pendingAwaken);
      records.forEach((r) => { if (r.awakenRoll && r.p !== chosen.p) r.awakenRoll = false; });
      pendingAwaken.length = 0;
      pendingAwaken.push(chosen);
    }
    pendingAwaken.forEach(({ p, isPit, stats, ups }) => {
      p.awakened = true;
      /* 覚醒も、少数の能力に固めず持っている能力ぜんぶに配る。
         合計は変えていないが、1つが +15 跳ねることは無くなる。
         通常の成長と同じ能力に乗ることがあるので（mergeUps でまとまる）、
         ここを絞らないと合わせて +24 になってしまっていた */
      const per = isPit ? [4, 9] : [3, 8];
      /* 球速・変化球・弾道は0〜100の目盛りではないので、ここでは対象にしない
         （velo/pitch はこのすぐ下、traj はさらにその下で別枠として扱う） */
      stats.filter((st) => !st.virtual).forEach((st) => {
        const before = p[st.key];
        p[st.key] = Body.stat(p, st.key, before + RNG.range(per[0], per[1]));
        Body.capUp(p, st.key, p[st.key] - before);       // 覚醒で上がったぶん、上限も上がる
        ups.push({ key: st.key, label: st.label, amount: p[st.key] - before, before, after: p[st.key], awake: true });
      });
      if (isPit) {
        const vb = p.velo;
        p.velo = Math.min(Body.isGenius(p, 'velo') ? 178 : Body.VELO_MAX, Math.max(vb, Body.veloLimit(p, vb + RNG.range(3, 7))));
        Body.capUp(p, 'velo', p.velo - vb);
        ups.push({ key: 'velo', label: '球速', amount: p.velo - vb, before: vb, after: p.velo, unit: 'km/h', awake: true });
        /* 決め球が一段階よくなる */
        if (p.pitches.length) {
          const lb = p.pitches[0].level;
          p.pitches[0].level = Math.min(7, lb + 1);
          ups.push({ key: 'pitch', label: p.pitches[0].name, amount: p.pitches[0].level - lb,
                     before: lb, after: p.pitches[0].level, awake: true });
        }
      } else if (p.traj < 4 && RNG.chance(0.06)) {
        const tb = p.traj;
        p.traj++;
        ups.push({ key: 'traj', label: '弾道', amount: 1, before: tb, after: p.traj, awake: true });
      }
    });

    records.forEach(({ p, played, perf, ups, awakenRoll }) => {
      Body.noteGrowth(p, ups);      // 成長履歴にも載せる
      if (ups.length || awakenRoll) {
        report.push({ pid: p.id, name: p.name, grade: p.grade, kind: p.kind, played, awakened: awakenRoll, ups: mergeUps(ups) });
      }

      /* ---- 名場面 ---- */
      const hl = highlightOf(p, ctx, perf);
      if (hl) {
        p.hl.push(hl);
        p.hl.sort((a, b) => b.score - a.score);
        if (p.hl.length > 12) p.hl.length = 12;
      }
    });

    /* 覚醒した選手を先に、そのあと伸びの大きい順 */
    report.sort((a, b) =>
      (b.awakened - a.awakened) ||
      (b.ups.reduce((s, u) => s + u.amount, 0) - a.ups.reduce((s, u) => s + u.amount, 0)));
    return report;
  }

  /** 同じ能力への上げ幅は1行にまとめる（通常の成長と覚醒が重なることがある） */
  function mergeUps(ups) {
    const out = [];
    ups.forEach((u) => {
      const hit = out.find((x) => x.label === u.label);
      if (hit) {
        hit.amount += u.amount;
        hit.after = u.after;                 // 最後に落ち着いた値を残す
        hit.awake = hit.awake || u.awake;
      }
      else out.push(Object.assign({}, u));
    });
    return out.sort((a, b) => upRank(a) - upRank(b));
  }

  /* 画面に出すときの並び。毎回ばらばらだと、どこが伸びたのか探すことになる。
     選手の詳細や特訓の画面と同じ並びにしてある。
     ここに無いもの（守備適性・変化球など）は後ろにまとめる */
  const UP_ORDER = ['traj', 'meet', 'power', 'speed', 'arm', 'field', 'catch',
                    'velo', 'control', 'stamina'];

  function upRank(u) {
    const i = UP_ORDER.indexOf(u.key);
    return i < 0 ? UP_ORDER.length : i;
  }

  /** 打った球種の呼び名（状況の言葉と組み合わせて「勝ち越しタイムリー」などにする） */
  const HIT_WORD = { HR: 'ホームラン', '3B': '三塁打', SQ: 'スクイズ', BB: '押し出し', HBP: '押し出し' };
  function hitWord(code) { return HIT_WORD[code] || 'タイムリー'; }

  /* 満塁・3ラン・2ラン・ソロの呼び分け */
  const HR_RUN_WORD = { 1: 'ソロホームラン', 2: 'ツーランホームラン', 3: 'スリーランホームラン', 4: '満塁ホームラン' };

  /**
   * 試合ログから、この打者にとっていちばんの当たり（先制・同点・勝ち越し・サヨナラ）を探す。
   * 何打数何安打という数字ではなく「〇〇戦で勝ち越しホームラン」のように場面で語れるようにする。
   */
  function findKeyHit(pid, ctx) {
    if (!ctx.log || !ctx.mySide) return null;
    const mine = ctx.mySide === 'away' ? 0 : 1;
    const opp = 1 - mine;
    const RANK = { walkoff: 5, turn: 4, ahead: 3, tie: 2, first: 1 };
    const KIND_WORD = { walkoff: 'サヨナラ', turn: '逆転', ahead: '勝ち越し', tie: '同点', first: '先制' };
    /* 「逆転スリーランホームラン」「ダメ押し2点タイムリー」のように、
       場面の言葉に打ったものを続ける（2点以上は「2点タイムリー」と点で書く） */
    const phrase = (word, code, rbi) => {
      let what;
      if (code === 'HR') what = HR_RUN_WORD[Math.min(4, Math.max(1, rbi))] || 'ホームラン';
      else if (code === '3B') what = rbi >= 2 ? rbi + '点三塁打' : '三塁打';
      else if (code === 'SQ') what = 'スクイズ';
      else if (code === 'BB' || code === 'HBP') return word + 'の押し出し';
      else if (code === 'OUT') what = '犠牲フライ';
      else what = rbi >= 2 ? rbi + '点タイムリー' : 'タイムリー';
      return word + what;
    };
    let prev = [0, 0];
    let best = null;
    let bestHr = null; // 場面が付かなくても、本塁打なら最後の砦として残す
    let bestAny = null; // 打点をあげたいちばん大きな打席（場面の書き出し用）
    /* 「1-3 8回裏 無死一二塁」。自軍の得点を先に書く（打つ前の得点・アウト・走者） */
    let prevB = [null, null, null];
    const OUT_WORD = ['無死', '一死', '二死'];
    const baseWord = (b) => {
      const on = [b[0] ? '一' : '', b[1] ? '二' : '', b[2] ? '三' : ''].join('');
      return on === '一二三' ? '満塁' : (on ? on + '塁' : '走者なし');
    };
    const sceneOf = (e, before, b) =>
      before[mine] + '-' + before[opp] + ' ' + e.inning + '回' + (e.half === 'top' ? '表' : '裏') + ' ' +
      (OUT_WORD[e.prevOuts || 0] || '') + baseWord(b);
    for (let i = 0; i < ctx.log.length; i++) {
      const e = ctx.log[i];
      if (e.k === 'half') { prevB = e.tie ? ['t', 't', null] : [null, null, null]; continue; }
      if (e.k === 'steal') { prev = e.score; prevB = e.bases; continue; }   // 暴投・捕逸で入った点も前の得点に含める
      if (e.k !== 'pa') { continue; }
      if (e.batter === pid && e.rbi > 0) {
        const beforeMine = prev[mine], beforeOpp = prev[opp];
        const afterMine = e.score[mine], afterOpp = e.score[opp];
        const scene = sceneOf(e, prev, prevB);
        const isLast = !ctx.log[i + 1] || ctx.log[i + 1].k === 'end';
        let kind = null;
        if (ctx.walkoff && isLast && afterMine > afterOpp) kind = 'walkoff';
        else if (beforeMine === 0 && beforeOpp === 0 && afterMine > afterOpp) kind = 'first';   // 先制
        else if (beforeMine < beforeOpp && afterMine > afterOpp) kind = 'turn';       // 逆転
        else if (beforeMine === beforeOpp && afterMine > afterOpp) kind = 'ahead';    // 勝ち越し
        else if (beforeMine < beforeOpp && afterMine === afterOpp) kind = 'tie';
        /* 場面の言葉。どれにも当たらなければ、リードしているなら「ダメ押し」、
           まだ負けているなら「追い上げ」 */
        const word = kind ? KIND_WORD[kind] : (beforeMine > beforeOpp ? 'ダメ押し' : '追い上げ');
        const text = phrase(word, e.code, e.rbi);
        if (!bestAny || e.rbi > bestAny.rbi) bestAny = { rbi: e.rbi, scene, text };
        if (kind && ['1B', '2B', '3B', 'HR', 'BB', 'HBP', 'SQ'].indexOf(e.code) >= 0) {
          const r = RANK[kind];
          if (!best || r > best.r || (r === best.r && e.rbi > best.rbi)) {
            best = { r, kind, code: e.code, rbi: e.rbi, scene, text };
          }
        }
        if (e.code === 'HR' && (!bestHr || e.rbi > bestHr.rbi)) bestHr = { rbi: e.rbi, scene, text };
      }
      prev = e.score;
      prevB = e.bases;
    }
    if (best) return { scene: best.scene, text: best.text };
    if (bestHr) return { scene: bestHr.scene, text: bestHr.text };
    return bestAny ? { scene: bestAny.scene, text: null, anyText: bestAny.text } : null;
  }

  /** その試合が「名場面」に残るか */
  function highlightOf(p, ctx, perf) {
    const isPit = p.kind === 'pitcher';
    const s = p.game;
    if (isPit ? !s.outs : !s.pa) return null;

    let score = perf;
    if (ctx.win) score += 1.2;
    if (ctx.walkoff && !isPit) score += 1.5;
    /* 大きい舞台ほど値打ちがある */
    const stage = ctx.roundName === '決勝' ? 2.2 : (ctx.roundName === '準決勝' ? 1.4 : 0.6);
    score += stage * (['national', 'spring', 'fallJingu'].indexOf(ctx.tourLabel) >= 0 ? 1.6 : 1);
    if (score < 2.2) return null;

    const where = (ctx.tourName || '') + ctx.roundName + '・' + ctx.oppName + '戦';
    let line;
    if (isPit) {
      /* 投球回は「7回1/3」の書き方。失点は自責点ではなく失点の数 */
      const ip = Math.floor(s.outs / 3) + '回' + (s.outs % 3 ? (s.outs % 3) + '/3' : '');
      line = ip + ' ' + s.h + '安打 ' + s.r + '失点 ' + s.so + '奪三振';
      if (s.sho) line += '（完封）';
      else if (s.cg) line += '（完投）';
      if (s.w) line += '（勝利投手）';
      else if (s.sv) line += '（セーブ）';
    } else {
      const found = findKeyHit(p.id, ctx);
      const keyHit = found && found.text;
      if (keyHit) {
        line = keyHit;
      } else if (s.hr) {
        line = HR_RUN_WORD[Math.min(4, Math.max(1, s.rbi || 1))] || 'ホームラン';
      } else if (s.rbi >= 1) {
        line = s.h >= 3 ? s.h + '安打' + s.rbi + '打点の活躍'
          : ((found && found.anyText) || (s.rbi >= 2 ? s.rbi + '点タイムリー' : 'タイムリー'));
      } else if (s.h >= 3) {
        line = s.h + '安打の猛打賞';
      } else {
        /* 目立った一打が無かった試合。最後の手段として数字だけ残す */
        /* 無安打の試合は、活躍シーンとして残さない */
        if (!s.h) return null;
        line = s.ab + '打数' + s.h + '安打';
      }
      /* いつの場面か（1-3 8回裏 無死一二塁）を頭に付ける。
         猛打賞のように場面で語れない行には付けない */
      const specific = keyHit || s.hr || (s.rbi >= 1 && s.h < 3);
      if (found && found.scene && specific && line.indexOf('打数') < 0) line = found.scene + ' ' + line;
    }
    return { score: Math.round(score * 10) / 10, year: ctx.year, where, line, win: !!ctx.win };
  }

  /** 試合の成績を、大会と通算に足しこむ */
  function commitStats(team) {
    Team.all(team).forEach((p) => {
      const played = p.kind === 'pitcher' ? (p.game.outs > 0 || p.game.g > 0) : p.game.pa > 0;
      if (played) { p.game.g = 1; } else { p.game.g = 0; }
      Player.addStats(p.tour, p.game);
      Player.addStats(p.career, p.game);
    });
  }

  /** 大会が始まるときに、大会成績をまっさらにする */
  function resetTour(team) {
    Team.all(team).forEach((p) => {
      p.tour = p.kind === 'pitcher' ? Player.emptyPit() : Player.emptyBat();
    });
  }

  /** オフシーズンの練習試合ぶん（通算成績にだけ積む）。
     相手は地方大会に出てくるくらいの高校を想定する。ここを自軍の強さに
     合わせてしまうと、強くなっても通算成績が伸びなくなってしまう */
  function offseasonPractice(team) {
    /* 大会の真ん中あたり（1回戦から3試合ぶん上がったところ）を相手にする */
    const peer = Math.round(CONFIG.FIELD.local.from + Tournament.stepMean('local') * 3);
    Team.all(team).forEach((p) => {
      const games = RNG.range(8, 18);
      if (p.kind === 'pitcher') Player.addStats(p.career, Player.seedPracticePit(p, games, peer));
      else Player.addStats(p.career, Player.seedPracticeBat(p, games, peer));
    });
  }

  return { afterGame, commitStats, resetTour, offseasonPractice, batPerf, pitPerf };
})();
