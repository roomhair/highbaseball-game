/* ==================================================
   高校野球  ui.js

   画面の出し入れと、どの画面からも使う部品。
   ・選手の詳細（能力・高校通算成績・名場面）とオーダー変更は
     どこからでも開けるよう、ここにまとめてある。
   ・選手名はここから変えられる。ユーザーが自分の部員に
     好きな名前を付けられたほうが、引退のときに効く。
   ================================================== */
'use strict';

const UI = (() => {

  const el = (id) => document.getElementById(id);

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function html(id, s) { const n = el(id); if (n) n.innerHTML = s; return n; }

  /** 勝敗投手・セーブ・本塁打。verdict/result 両方の画面で使う。
      スポーツニュースの速報でよく見る「[勝]投手名」のような、
      色つきの短いラベルを頭に置く形にしてある。全部を1行に詰め込むと
      どのラベルの名前か分からなくなるので、1行1項目の左寄せにした。 */
  function decisionLines(r) {
    const who = (d) => esc(d.name);
    const row = (cls, badge, text) =>
      '<div class="decisions__row"><b class="decisions__badge decisions__badge--' + cls + '">' + badge + '</b>' +
      '<span class="decisions__name">' + text + '</span></div>';
    const rows = [];
    if (r.winPitcher) rows.push(row('win', '勝', who(r.winPitcher)));
    if (r.losePitcher) rows.push(row('lose', '敗', who(r.losePitcher)));
    if (r.savePitcher) rows.push(row('save', 'S', who(r.savePitcher)));
    if (r.homers && r.homers.length) {
      rows.push(row('hr', '本', r.homers.map((h) =>
        who(h) + (h.hr > 1 ? '×' + h.hr : '')).join('、')));
    }
    return rows.length ? '<div class="decisions">' + rows.join('') + '</div>' : '';
  }

  /* ---------- 画面の切り替え ---------- */

  let current = 'screen-top';

  function show(id) {
    document.querySelectorAll('.screen').forEach((s) => s.classList.remove('is-active'));
    const n = el(id);
    if (n) n.classList.add('is-active');
    current = id;
    /* 「← 部屋」（部屋のトップへ戻るリンク）は、ゲームのトップ画面だけに出す。
       プレイ中の画面では、うっかり押して離れてしまわないよう隠す */
    const home = document.querySelector('.appbar__home');
    if (home) home.hidden = id !== 'screen-top';
    window.scrollTo(0, 0);
    refreshClock();
  }

  /* 左上の小さな「◯年目 ◯月」。チーム作り・優勝や強奪の全画面の演出では出さない */
  const NO_CLOCK = ['screen-top', 'screen-pick', 'screen-ready', 'screen-celebrate', 'screen-champion', 'screen-localwin', 'screen-soccer-game'];
  let clockGetter = null;
  function setClockGetter(fn) { clockGetter = fn; }
  function refreshClock() {
    const b = el('clockbadge');
    if (!b) return;
    const t = clockGetter && NO_CLOCK.indexOf(current) < 0 ? clockGetter() : '';
    b.textContent = t || '';
    b.hidden = !t;
  }

  function currentScreen() { return current; }

  /* ---------- 幕（開幕前の軽いアニメーション） ---------- */

  function curtain(lines, done) {
    const c = el('curtain');
    const t = el('curtain-text');
    if (!c || !t) { done(); return; }
    t.innerHTML = lines;
    c.hidden = false;
    c.classList.remove('is-out');
    /* 次のフレームで class を付けて、CSS のアニメーションを走らせる */
    requestAnimationFrame(() => c.classList.add('is-in'));
    setTimeout(() => {
      c.classList.add('is-out');
      setTimeout(() => {
        c.hidden = true;
        c.classList.remove('is-in', 'is-out');
        done();
      }, 420);
    }, 1150);
  }

  /* ---------- ふきだし（モーダル） ---------- */

  function modal(content, opts) {
    const m = el('modal');
    html('modal-body', content);
    m.hidden = false;
    m.dataset.kind = (opts && opts.kind) || '';
    document.body.classList.add('is-modal');
    /* いちばん上から出す。閉じたときの位置が残っていると、
       オーダー変更を開き直したときに途中から始まってしまう。
       描き直し（refresh）はここを通らないので、
       並べ替えの最中に飛ばされることはない */
    const panel = m.querySelector('.modal__body');
    if (panel) panel.scrollTop = 0;
    if (opts && opts.onOpen) opts.onOpen(el('modal-body'));
  }

  /** 閉じる。戻り先（closeModal.back）が指定してあれば、そこへ戻るだけ */
  function closeModal() {
    if (closeModal.back) { const f = closeModal.back; closeModal.back = null; f(); return; }
    const m = el('modal');
    m.hidden = true;
    document.body.classList.remove('is-modal');
    if (closeModal.after) { const f = closeModal.after; closeModal.after = null; f(); }
  }

  /**
   * 「よろしいですか？」を聞く。
   * ブラウザの window.confirm は、このページのような枠（sandbox）の中では
   * 出ないことがあるので、自前のふきだしで聞く。
   */
  /** 画面の下に、短い知らせを出す（数秒で消える） */
  let toastTimer = null;
  function toast(text) {
    let t = document.getElementById('toast');
    if (!t) { t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
    t.textContent = text;
    requestAnimationFrame(() => t.classList.add('is-on'));
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('is-on'), 4200);
  }

  function confirmBox(opt, onYes) {
    modal(
      '<h3 class="modal__title">' + esc(opt.title || '確認') + '</h3>' +
      '<p class="confirmbox">' + esc(opt.body || '') + '</p>' +
      '<div class="actions actions--modal">' +
        '<button type="button" class="btn" id="cf-no">' + esc(opt.no || 'やめる') + '</button>' +
        '<button type="button" class="btn ' + (opt.yesClass || 'btn--danger') + '" id="cf-yes">' + esc(opt.yes || 'はい') + '</button>' +
      '</div>',
      {
        kind: 'confirm',
        onOpen(body) {
          body.querySelector('#cf-no').addEventListener('click', () => {
            closeModal.back = null; closeModal.after = null; closeModal();
            if (opt.onNo) opt.onNo();
          });
          body.querySelector('#cf-yes').addEventListener('click', () => {
            closeModal.back = null; closeModal.after = null; closeModal();
            onYes();
          });
        },
      }
    );
  }

  /* ---------- 数字の書式 ---------- */

  function avg(h, ab) {
    if (!ab) return '.---';
    const v = h / ab;
    return (v >= 1 ? '1' : '') + v.toFixed(3).replace(/^0/, '');
  }

  function era(er, outs) {
    if (!outs) return '-.--';
    return (er * 27 / outs).toFixed(2);
  }

  function ipText(outs) {
    const w = Math.floor(outs / 3), r = outs % 3;
    return w + (r ? ' ' + r + '/3' : '');
  }

  /* ---------- 選手の部品 ---------- */

  /** 能力ひとつ（S〜G と数字）。initial を渡すと「獲得時」の値も添える */
  function stat(label, value, unit, initial) {
    const r = rankOf(value);
    const init = (initial != null && initial !== value)
      ? '<span class="stat__init">獲得時 ' + initial + (unit ? esc(unit) : '') + '</span>' : '';
    return '<div class="stat"><span class="stat__label">' + esc(label) + '</span>' +
      '<span class="stat__rank rank-' + r + '">' + r + '</span>' +
      '<span class="stat__num' + (value >= 101 ? ' is-ss' : '') + '">' + value + (unit ? esc(unit) : '') + '</span>' + init + '</div>';
  }

  function rankSpan(value) {
    const r = rankOf(value);
    return '<span class="rank rank-' + r + '">' + r + '</span>';
  }

  /** 評価と素の数字を並べて出す（特訓の画面などで使う） */
  function rankNum(value) {
    const r = rankOf(value);
    return '<span class="rank rank-' + r + '">' + r + '</span><b class="rankval' + (value >= 101 ? ' is-ss' : '') + '">' + value + '</b>';
  }

  /* 守備適性は色を付けない。能力の評価（S〜G）と見分けがつかなくなるため */
  function aptSpan(letter) {
    return '<span class="apt-letter">' + letter + '</span>';
  }

  function pullText(v) {
    if (v >= 55) return '強い引っ張り';
    if (v >= 20) return '引っ張り';
    if (v > -20) return 'センター返し';
    if (v > -55) return '広角';
    return '流し打ち';
  }

  /** 弾道。曲がっていない小さな矢印を、弾道の角度（1が低く、4が高い）で傾けて描き、
      横に数字を添える */
  function trajIcon(n, withNum) {
    const ang = { 1: 8, 2: 28, 3: 48, 4: 68 }[n] || 28;
    return '<span class="traj traj--' + n + '" title="弾道' + n + '">' +
      '<svg viewBox="0 0 18 14" aria-hidden="true"><g transform="rotate(' + (-ang) + ' 2 12)">' +
      '<line x1="2" y1="12" x2="14" y2="12"/><path d="M16.5 12 L12 9.6 V14.4Z"/></g></svg>' +
      (withNum === false ? '' : '<b>' + n + '</b>') + '</span>';
  }

  /** 強奪で加入した選手の「いつ・どこから」。何年生のときに入ったかで言う（古いデータは年目のまま） */
  function fromText(f) {
    return (f.grade ? f.grade + '年生の時に ' : f.year + '年目に ') + esc(f.school) + ' から加入';
  }

  function handMark(p) {
    return (p.throws === 'L' ? '左' : '右') + '投' + Player.batsText(p);
  }

  /** 投手の番手の並び。試合前に先発を選んでも番手は動かさないので、
      並びを持っていればそれ、なければ起用順 */
  function pitOrderOf(team) {
    const ids = new Set((team.pitchers || []).map((p) => p.id));
    const base = ((team.pitcherOrder && team.pitcherOrder.length ? team.pitcherOrder : team.rotation) || [])
      .filter((id) => ids.has(id));
    (team.rotation || []).forEach((id) => { if (base.indexOf(id) < 0) base.push(id); });
    return base;
  }
  /** 並びを保存し、先発（いまの rotation[0]）を頭にした起用順を作る */
  function setPitOrder(team, order) {
    const starter = (team.rotation || [])[0];
    team.pitcherOrder = order.slice();
    team.rotation = order.indexOf(starter) < 0 ? order.slice()
      : [starter].concat(order.filter((id) => id !== starter));
  }

  /** その選手がオーダーのどこにいるか。控えなら「控え」 */
  function roleText(team, p) {
    if (!team) return '';
    if (p.kind === 'pitcher') {
      const i = pitOrderOf(team).indexOf(p.id);
      if (i < 0) return '投手';
      return (i + 1) + '番手' + ((team.rotation || [])[0] === p.id ? '・先発' : '');
    }
    const i = (team.lineup || []).findIndex((s) => s.pid === p.id);
    if (i < 0) return '控え';
    return (i + 1) + '番 ' + posShort(team.lineup[i].pos);
  }

  /** 一覧用の1行。能力は評価だけでなく素の数字も添える */
  function playerRow(p, opts) {
    opts = opts || {};
    const isPit = p.kind === 'pitcher';
    const cells = isPit
      ? ['<td class="c"><b class="rankval">' + p.velo + '</b></td>',
         '<td class="c">' + rankNum(p.control) + '</td>',
         '<td class="c">' + rankNum(p.stamina) + '</td>',
         /* 変化球は全部出す。表は .tablewrap で横スクロールできるので、
            途中で切って「+n」にする必要はない */
         '<td class="t-break">' + Player.pitchesInOrder(p).map((q) =>
           '<span class="luball">' + esc(q.name) + '<b>' + q.level + '</b></span>').join('') +
         '</td>'].join('')
      : ['<td class="c">' + trajIcon(p.traj) + '</td>',
         '<td class="c">' + rankNum(p.meet) + '</td>',
         '<td class="c">' + rankNum(p.power) + '</td>',
         '<td class="c">' + rankNum(p.speed) + '</td>',
         '<td class="c">' + rankNum(p.arm) + '</td>',
         '<td class="c">' + rankNum(p.field) + '</td>',
         '<td class="c">' + rankNum(p.catch) + '</td>'].join('');
    /* 自分のチームを渡されたときは、打順・守備位置（控えなら「控え」）も出す */
    const role = opts.team ? '<td class="c role">' + roleText(opts.team, p) + '</td>' : '';
    const nm = opts.nameLink
      ? '<button type="button" class="linkbtn nmlink" data-pid="' + p.id + '">' + esc(p.name) + '</button>'
      : esc(p.name);
    return '<tr data-pid="' + p.id + '" class="prow' + (opts.mark ? ' is-' + opts.mark : '') + '">' +
      '<td class="c g' + p.grade + '">' + p.grade + '</td>' +
      '<td class="nm">' + (opts.showBody && p.regularLock ? '<span class="nm__lock" title="1年生からのレギュラー確約を約束した選手">' + lockIcon(true) + '</span>' : '') + nm + (p.genius && !p.animal ? '<em class="gen-mark" title="天才">★</em>' : '') + (p.awakened ? '<em class="awake-dot" title="覚醒">◆</em>' : '') +
        /* チーム作り・新入生選びでは、名前の下に身長・体重を小さく添える */
        (opts.showBody && p.ht != null ? '<small class="nm__body">' + Math.round(p.ht) + 'cm・' + Math.round(p.wt) + 'kg</small>' : '') + '</td>' +
      role +
      /* 投手の一覧に「位置」の列はいらない（全員 投） */
      (isPit ? '' : '<td class="c">' + posShort(p.pos) + '</td>') +
      '<td class="c hand">' + handMark(p) + '</td>' +
      cells + '</tr>';
  }

  function rosterTable(players, opts) {
    opts = opts || {};
    const isPit = (players[0] || {}).kind === 'pitcher';
    const head = isPit
      ? '<th>球速</th><th>制球</th><th>スタ</th><th class="t-break">変化球</th>'
      : '<th>弾道</th><th>ミート</th><th>パワー</th><th>走力</th><th>肩力</th><th>守備</th><th>捕球</th>';
    const roleHead = opts.team ? '<th>役割</th>' : '';
    return '<div class="tablewrap"><table class="roster">' +
      '<thead><tr><th>年</th><th class="nm">選手</th>' + roleHead +
      (isPit ? '' : '<th>位置</th>') + '<th class="hand">利き</th>' + head + '</tr></thead>' +
      '<tbody>' + players.map((p) => playerRow(p, opts)).join('') + '</tbody></table></div>';
  }

  /* ---------- 並び替えのできる選手一覧 ----------
     放出する選手を選ぶときなど、学年や役割で見たいことがあるので、
     表の上に並び替えのボタンを付けられるようにしてある。 */

  const SORTS = [
    { key: 'order',  label: '打順' },
    { key: 'grade',  label: '学年' },
    { key: 'rating', label: '能力' },
    { key: 'pos',    label: '守備位置' },
  ];

  function posRank(p) {
    const i = DATASET_POSITIONS.indexOf(p.pos);
    return i < 0 ? 99 : i;
  }

  function roleRank(team, p) {
    if (!team) return 50;
    if (p.kind === 'pitcher') {
      const i = pitOrderOf(team).indexOf(p.id);
      return i < 0 ? 90 : i;
    }
    const i = (team.lineup || []).findIndex((sl) => sl.pid === p.id);
    return i < 0 ? 50 : i;
  }

  function sortPlayers(players, key, team) {
    const list = players.slice();
    const byRating = (a, b) => Player.rating(b) - Player.rating(a);
    if (key === 'grade') list.sort((a, b) => b.grade - a.grade || byRating(a, b));
    else if (key === 'rating') list.sort(byRating);
    else if (key === 'pos') list.sort((a, b) => posRank(a) - posRank(b) || byRating(a, b));
    else if (key === 'order') list.sort((a, b) => roleRank(team, a) - roleRank(team, b));
    return list;
  }

  /** 並び替えボタン付きの一覧。root（要素）に描く */
  function rosterPanel(root, players, opts) {
    opts = opts || {};
    /* 投手に打順は無いので、投手の一覧は能力順から始め、「打順」のボタンも出さない */
    const isPit = players.length && players[0].kind === 'pitcher';
    let key = opts.sort || (opts.team && !isPit ? 'order' : 'rating');
    if (isPit && key === 'order') key = 'rating';
    function draw() {
      root.innerHTML =
        '<div class="sortbar"><span class="sortbar__label">並び替え</span>' +
        SORTS.filter((s2) => s2.key !== 'order' || (opts.team && !isPit))
          .filter((s2) => s2.key !== 'pos' || players[0].kind !== 'pitcher')
          .map((s2) => '<button type="button" class="sortbtn' + (s2.key === key ? ' is-on' : '') +
            '" data-sort="' + s2.key + '">' + s2.label + '</button>').join('') +
        '<button type="button" class="sortbtn sortbtn--body" data-bodylist="1">詳細</button>' +
        '</div>' + rosterTable(sortPlayers(players, key, opts.team), opts);
      root.querySelectorAll('.sortbtn[data-sort]').forEach((b) => b.addEventListener('click', () => {
        key = b.dataset.sort; draw();
      }));
      root.querySelector('[data-bodylist]').addEventListener('click', () => openBodyList(opts.team, players, key));
      if (opts.onRow) {
        root.querySelectorAll('tr.prow').forEach((tr) =>
          tr.addEventListener('click', () => opts.onRow(tr.dataset.pid, tr, root)));
      }
      /* 選手名だけは、行の本来のクリック（選ぶ・放出するなど）とは別に、
         ステータスを見られるようにしておく */
      if (opts.nameLink) {
        root.querySelectorAll('.nmlink').forEach((btn) => btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const p = players.find((x) => x.id === btn.dataset.pid);
          if (p) openPlayer(p, { team: opts.team, rename: opts.nameLinkRename });
        }));
      }
    }
    draw();
  }

  /* ---------- 体格の一覧 ----------
     全選手の、名前・学年・投打・守備適性・能力・体格をひと目で見られる表 */
  function openBodyList(team, players, sortKey) {
    const all = team ? Team.all(team) : players;
    /* 並びは、いま見ている一覧と同じにする（一覧の並び替えで選んだ順）。
       もう一方の区分（一覧に出ていない側）は、野手は打順・投手は能力順 */
    const panelKind = players && players[0] ? players[0].kind : null;
    const keyFor = (kind) => {
      const k = panelKind && (panelKind === 'pitcher') === (kind === 'pitcher') ? sortKey : null;
      const d = kind === 'pitcher' ? 'rating' : (team ? 'order' : 'rating');
      const kk = k || d;
      return kind === 'pitcher' && kk === 'order' ? 'rating' : kk;
    };
    const bats = sortPlayers(all.filter((p) => p.kind !== 'pitcher'), keyFor('batter'), team);
    const pits = sortPlayers(all.filter((p) => p.kind === 'pitcher'), keyFor('pitcher'), team);
    const apt = (p) => '<td class="bl__apt">' + FIELD_POSITIONS.map((k) =>
      '<b>' + ((p.apt && p.apt[k]) || 'G') + '</b>').join('') + '</td>';
    const body = (p) => '<td class="bl__body">' + (p.ht != null ? Math.round(p.ht) + 'cm<br>' + Math.round(p.wt) + 'kg' : '-') + '</td>';
    const head = (p) => '<td class="bl__g">' + p.grade + '</td><td class="bl__nm"><button type="button" class="linkbtn bl__name" data-pid="' + p.id + '">' + esc(p.name) + '</button>' +
      (p.animal ? '<em class="bl__gen">動物</em>' : (p.genius ? '<em class="bl__gen">天才</em>' : '')) + '</td><td class="bl__h">' + esc(handMark(p)) + '</td>';
    const batRow = (p) => '<tr>' + head(p) + body(p) +
      '<td class="c">' + trajIcon(p.traj) + '</td>' +
      [p.meet, p.power, p.speed, p.arm, p.field, p.catch].map((v) => '<td class="c">' + rankNum(v) + '</td>').join('') + apt(p) + '</tr>';
    const pitRow = (p) => '<tr>' + head(p) + body(p) +
      '<td class="c"><b class="rankval">' + p.velo + '</b></td><td class="c">' + rankNum(p.control) + '</td><td class="c">' + rankNum(p.stamina) + '</td>' +
      '<td class="bl__pit">' + esc(Player.pitchesInOrder(p).map((q) => q.name + q.level).join('・')) + '</td></tr>';
    const aptTh = '<th class="bl__apth">' + FIELD_POSITIONS.map((k) => '<span>' + posShort(k) + '</span>').join('') + '</th>';
    /* 守備適性の列は野手だけ。投手には出さない */
    const table = (title, rows, ths, withApt) => rows.length
      ? '<h4 class="sub">' + title + '（' + rows.length + '人）</h4><div class="bl__wrap"><table class="bl">' +
        '<thead><tr><th>年</th><th>選手</th><th>投打</th><th>体格</th>' + ths + (withApt ? aptTh : '') + '</tr></thead><tbody>' +
        rows.join('') + '</tbody></table></div>' : '';
    const listHtml =
      '<h3 class="modal__title">体格・能力の一覧</h3>' +
      table('野手', bats.map(batRow), '<th>弾道</th><th>ミ</th><th>パ</th><th>走</th><th>肩</th><th>守</th><th>捕</th>', true) +
      table('投手', pits.map(pitRow), '<th>球速</th><th>制球</th><th>スタ</th><th>変化球</th>') +
      '<div class="actions actions--modal"><button type="button" class="btn btn--wide" data-close>閉じる</button></div>';

    /* 一覧を描き、名前を押したら、その選手の個人画面を一覧の上に出す（戻ると同じ位置から） */
    const wire = (b) => {
      b.querySelectorAll('[data-close]').forEach((x) => x.addEventListener('click', () => closeModal()));
      b.querySelectorAll('.bl__name').forEach((n) => n.addEventListener('click', () => {
        const q = all.find((x) => x.id === n.dataset.pid);
        if (!q) return;
        const panel = document.querySelector('.modal__body');
        const top = panel ? panel.scrollTop : 0;
        const back = () => {
          closeModal.back = null;
          html('modal-body', listHtml);
          wire(el('modal-body'));
          const pn = document.querySelector('.modal__body');
          if (pn) pn.scrollTop = top;
        };
        html('modal-body', playerDetail(q, { team, rename: false }) +
          '<div class="actions actions--modal"><button type="button" class="btn" id="bl-pback">一覧に戻る</button></div>');
        const body = el('modal-body');
        wireBodyLog(body, q);
        body.querySelector('#bl-pback').addEventListener('click', back);
        closeModal.back = back;
        if (panel) panel.scrollTop = 0;
      }));
    };
    modal(listHtml, { kind: 'bodylist', onOpen: wire });
  }

  /* ---------- 選手の詳細 ---------- */

  function careerBatLine(s) {
    return '<table class="statline"><thead><tr><th>試合</th><th>打数</th><th>安打</th><th>本塁打</th><th>打点</th><th>盗塁</th><th>四球</th><th>三振</th><th>打率</th></tr></thead>' +
      '<tbody><tr><td>' + s.g + '</td><td>' + s.ab + '</td><td>' + s.h + '</td><td>' + s.hr + '</td><td>' + s.rbi +
      '</td><td>' + s.sb + '</td><td>' + s.bb + '</td><td>' + s.so + '</td><td class="hl">' + avg(s.h, s.ab) + '</td></tr></tbody></table>';
  }

  function careerPitLine(s) {
    return '<table class="statline"><thead><tr><th>試合</th><th>勝</th><th>敗</th><th>投球回</th><th>被安打</th><th>奪三振</th><th>四球</th><th>自責</th><th>防御率</th></tr></thead>' +
      '<tbody><tr><td>' + s.g + '</td><td>' + s.w + '</td><td>' + s.l + '</td><td>' + ipText(s.outs) + '</td><td>' + s.h +
      '</td><td>' + s.so + '</td><td>' + s.bb + '</td><td>' + s.er + '</td><td class="hl">' + era(s.er, s.outs) + '</td></tr></tbody></table>';
  }

  function playerDetail(p, opts) {
    opts = opts || {};
    const isPit = p.kind === 'pitcher';

    const init = p.initial || {};
    let abilities = '<div class="stats">';
    if (isPit) {
      const veloInit = (init.velo != null && init.velo !== p.velo)
        ? '<span class="stat__init">獲得時 ' + init.velo + ' km/h</span>' : '';
      abilities += '<div class="stat"><span class="stat__label">最速</span><span class="stat__num stat__num--wide">' + p.velo + ' km/h</span>' + veloInit + '</div>';
      abilities += stat('制球', p.control, null, init.control) + stat('スタミナ', p.stamina, null, init.stamina);
      abilities += '<div class="stat"><span class="stat__label">体力</span>' +
        '<span class="stat__num stat__num--wide">' + Team.staminaGauge(p) + '</span></div>';
      abilities += '</div><h4 class="sub">変化球</h4><ul class="pitchlist">' +
        Player.pitchesInOrder(p).map((q) => {
          const iq = (init.pitches || []).find((x) => x.name === q.name);
          /* 獲得時の変化量は、その球種の行の右端に出す（獲得後に覚えた球種は「獲得後に習得」） */
          const initNote = iq ? (iq.level !== q.level ? '<span class="stat__init">獲得時 ' + iq.level + '</span>' : '<span></span>')
            : (init.pitches && init.pitches.length ? '<span class="stat__init">獲得後に習得</span>' : '<span></span>');
          return '<li><span>' + esc(q.name) + '</span><b>' + q.level + '</b>' +
            '<i class="bar"><i style="width:' + (q.level / 7 * 100) + '%"></i></i>' + initNote + '</li>';
        }).join('') + '</ul>';
    } else {
      abilities += stat('ミート', p.meet, null, init.meet) + stat('パワー', p.power, null, init.power) +
        stat('走力', p.speed, null, init.speed) + stat('肩力', p.arm, null, init.arm) +
        stat('守備', p.field, null, init.field) + stat('捕球', p.catch, null, init.catch);
      abilities += '</div>';
      abilities += '<div class="minor"><span>弾道 ' + trajIcon(p.traj) + '</span>' +
        '<span>打球傾向 <b>' + pullText(p.pull) + '</b>（' + (p.pull > 0 ? '+' : '') + p.pull + '）</span></div>';
      abilities += '<h4 class="sub">守備適性</h4><div class="aptrow">' +
        FIELD_POSITIONS.map((k) => '<span class="apt"><i>' + posShort(k) + '</i>' + aptSpan(p.apt[k]) + '</span>').join('') +
        '</div>';
    }

    const top = (p.hl || []).filter((h) => !/打数0安打$/.test(h.line)).sort((a, b) => b.score - a.score).slice(0, 3);
    const hl = top.length
      ? '<h4 class="sub">活躍シーン</h4><ol class="hllist">' + top.map((h) =>
          '<li><span class="hl__where">' + esc(h.where) + '</span><span class="hl__line">' + esc(h.line) + '</span></li>').join('') + '</ol>'
      : '';

    return '<div class="pdetail">' +
      '<div class="pdetail__head">' +
        (p.animal ? '<span class="pdetail__genius">動物</span>'
          : (p.genius ? '<span class="pdetail__genius">天才：' + esc(Body.geniusLabel(p)) + '</span>' : '')) +
        '<div class="pdetail__name" id="pd-name">' + esc(p.name) +
          (opts.age != null ? '<span class="pdetail__age">' + opts.age + '歳</span>' : '') + '</div>' +
        (opts.rename === false ? '' : '<button type="button" class="linkbtn" id="pd-rename">名前を変える</button>') +
        '<div class="pdetail__meta">' + p.grade + '年　' + (isPit ? '投手' : posName(p.pos)) + '　' +
        (opts.rename === false ? handMark(p) : '<button type="button" class="linkbtn handbtn" id="pd-hand">' + handMark(p) + '</button>') +
        (opts.team && opts.team.captainId === p.id ? '　<b class="capmark">主将</b>' : '') +
        (p.awakened ? '　<b class="awake">覚醒</b>' : '') + '</div>' +
        (p.ht != null
          ? '<div class="pdetail__body">' + esc(Body.label(p)) +
            (p.initial && p.initial.ht != null && !p.animal
              ? '<span class="pdetail__bodyinit">（獲得時 ' + Math.round(p.initial.ht) + 'cm・' + Math.round(p.initial.wt) + 'kg）</span>' : '') +
            '<button type="button" class="linkbtn bodylogbtn" id="pd-bodylog">成長履歴</button>' +
            '</div>' : '') +
        (p.from ? '<div class="pdetail__from">' + fromText(p.from) + '</div>' : '') +
      '</div>' +
      abilities +
      '<h4 class="sub">高校通算成績<span class="sub__note">練習試合を含む</span></h4>' +
      (isPit ? careerPitLine(p.career) : careerBatLine(p.career)) +
      hl +
      '</div>';
  }

  /** 投打の書き換え。投打の文字を押すと、右投・左投、右打・左打・両打を選べる */
  function wireHand(body, p, onRename) {
    const btn = body.querySelector('#pd-hand');
    if (!btn) return;
    btn.addEventListener('click', () => {
      const box = document.createElement('div');
      box.className = 'handpick';
      const row = (label, key, opts) =>
        '<div class="handpick__row"><span>' + label + '</span>' + opts.map((o) =>
          '<button type="button" class="btn btn--small' + (p[key] === o[0] ? ' is-on' : '') + '" data-k="' + key + '" data-v="' + o[0] + '">' + o[1] + '</button>').join('') + '</div>';
      const draw = () => {
        box.innerHTML = row('投げ', 'throws', [['R', '右投'], ['L', '左投']]) +
          row('打ち', 'bats', [['R', '右打'], ['L', '左打'], ['B', '両打']]) +
          '<p class="tiny">左投げは、捕手・二塁・三塁・遊撃の適性がGになります（右投げに戻せば元に戻ります）。</p>';
        box.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
          if (b.dataset.k === 'throws') Player.setThrows(p, b.dataset.v); else p.bats = b.dataset.v;
          btn.textContent = handMark(p);
          draw();
          if (onRename) onRename(p);
        }));
      };
      draw();
      const old = body.querySelector('.handpick');
      if (old) { old.remove(); return; }
      btn.parentNode.appendChild(box);
    });
  }

  /* 体格の成長履歴（月ごと）。選手の詳細の上に重ねて出し、戻るボタンで詳細に戻る */
  const BODY_STAT_NAME = { meet: 'ミート', power: 'パワー', speed: '走力', arm: '肩力', field: '守備', catch: '捕球', control: '制球', stamina: 'スタミナ', velo: '最速', traj: '弾道' };
  const bodyStatName = (k) => BODY_STAT_NAME[k] || (k.indexOf('pitch:') === 0 ? k.slice(6) : k);
  function signed(v, unit) { return (v > 0 ? '+' : (v < 0 ? '−' : '±')) + Math.abs(v) + (unit || ''); }
  function bodyLogHtml(p) {
    const log = (p.bodyLog || []).slice().reverse();
    if (!log.length) return '<p class="note">まだ成長の記録はありません。月が進むと、ここに1か月ごとの変化が残ります。</p>';
    let lastYear = null;
    /* その月の終わりの身長・体重。いまの値から、新しい月から順に増減を引いて戻していく */
    const r1 = (v) => Math.round(v * 10) / 10;
    let hNow = r1(p.ht), wNow = r1(p.wt);
    /* 能力も同じように、いまの値から戻して「何から何になったか」を出す */
    const cur = {};
    const curOf = (k) => {
      if (cur[k] != null) return cur[k];
      if (k.indexOf('pitch:') === 0) {
        const q = Player.pitchesInOrder(p).find((x) => x.name === k.slice(6));
        return q ? q.level : null;
      }
      return p[k] != null ? p[k] : null;
    };
    const stText = (k, d) => {
      const after = curOf(k);
      if (after == null) return bodyStatName(k) + signed(d, k === 'velo' ? 'km/h' : '');
      const before = after - d;
      cur[k] = before;
      const isLetter = k !== 'velo' && k !== 'traj' && k.indexOf('pitch:') !== 0;
      const fmt = (v) => isLetter ? rankOf(v) + Math.round(v) : String(Math.round(v)) + (k === 'velo' ? 'km/h' : '');
      return bodyStatName(k) + ' ' + signed(d) + '（' + fmt(before) + '→' + fmt(after) + '）';
    };
    const rows = log.map((e) => {
      const hAt = hNow, wAt = wNow;
      hNow = r1(hNow - e.dh); wNow = r1(wNow - e.dw);
      const y = Body.yearOf(e.t), m = Body.monthOf(e.t);
      const head = y !== lastYear ? '<li class="bodylog__year">' + y + '年</li>' : '';
      lastYear = y;
      const stats = Object.keys(e.s || {}).filter((k) => e.s[k]).map((k) =>
        '<span class="bodylog__st">' + stText(k, e.s[k]) + '</span>').join('');
      return head + '<li class="bodylog__row"><span class="bodylog__m">' + m + '月</span>' +
        '<span class="bodylog__b">身長' + hAt.toFixed(1) + 'cm</span>' +
        '<span class="bodylog__b">体重' + wAt.toFixed(1) + 'kg</span>' + stats + '</li>';
    }).join('');
    return '<ul class="bodylog">' + rows + '</ul>';
  }

  function wireBodyLog(body, p) {
    const btn = body.querySelector('#pd-bodylog');
    if (!btn) return;
    btn.addEventListener('click', () => {
      const detail = body.querySelector('.pdetail');
      if (!detail) return;
      const prevBack = closeModal.back;
      const box = document.createElement('div');
      box.className = 'bodylogbox';
      box.innerHTML = '<h3 class="modal__title">' + esc(p.name) + '　成長履歴</h3>' +
        '<p class="tiny">身長' + Math.round(p.ht * 10) / 10 + 'cm・体重' + Math.round(p.wt * 10) / 10 + 'kg（いま）</p>' +
        '<div class="bodylogscroll">' + bodyLogHtml(p) + '</div>' +
        '<div class="actions actions--modal"><button type="button" class="btn" id="bl-back">選手に戻る</button></div>';
      const back = () => {
        box.remove(); detail.hidden = false; closeModal.back = prevBack;
        const panel = document.querySelector('.modal__body');
        if (panel) panel.scrollTop = 0;
      };
      detail.hidden = true;
      detail.parentNode.insertBefore(box, detail.nextSibling);
      box.querySelector('#bl-back').addEventListener('click', back);
      closeModal.back = back;
      const panel = document.querySelector('.modal__body');
      if (panel) panel.scrollTop = 0;
    });
  }

  /** 名前の書き換えを受け付ける（詳細をどこに描いても使える） */
  function wireRename(body, p, onRename) {
    wireHand(body, p, onRename);
    wireBodyLog(body, p);
    const btn = body.querySelector('#pd-rename');
    if (!btn) return;
    btn.addEventListener('click', () => {
      const holder = body.querySelector('#pd-name');
      holder.innerHTML =
        '<input type="text" class="field__input field__input--inline" id="pd-input" maxlength="12" value="' + esc(p.name) + '">' +
        '<button type="button" class="btn btn--small" id="pd-save">決定</button>';
      const input = body.querySelector('#pd-input');
      input.focus(); input.select();
      const save = () => {
        const v = input.value.trim();
        if (v) p.name = v.slice(0, 12);
        holder.textContent = p.name;
        btn.hidden = false;
        if (onRename) onRename(p);
      };
      body.querySelector('#pd-save').addEventListener('click', save);
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') save(); });
      btn.hidden = true;
    });
  }

  /** 選手の詳細をふきだしで開く */
  function openPlayer(p, opts) {
    opts = opts || {};
    modal(playerDetail(p, opts), {
      kind: 'player',
      onOpen(body) { wireRename(body, p, opts.onRename); },
    });
  }

  /* ---------- 並べ替え（指でもマウスでも） ----------
     行の左はしの取っ手をつまむと、その行が指について動く。
     動かしているあいだ、すれ違った行とその場で入れ替わる。
     つまめるのは取っ手だけ。行全体をつまめるようにすると
     画面のスクロールができなくなってしまう。 */

  function makeSortable(list, opt) {
    let drag = null;      // いま動かしている行
    let grabY = 0;        // 行の上はしから指までの距離
    let lastY = 0;        // いちばん新しい指の位置
    let raf = 0;

    /* 入れ替えや自動スクロールで行の位置が動いても、
       指の下から離れないように毎回置き直す */
    function place() {
      if (!drag) return;
      drag.style.transform = '';
      const nat = drag.getBoundingClientRect();
      drag.style.transform = 'translateY(' + ((lastY - grabY) - nat.top) + 'px)';
    }

    /* 見た目のまん中が隣の行のまん中を越えたら、その場で入れ替える */
    function reorder() {
      if (!drag) return;
      for (let guard = 0; guard < 24; guard++) {
        const r = drag.getBoundingClientRect();
        const mid = r.top + r.height / 2;
        const next = drag.nextElementSibling;
        const prev = drag.previousElementSibling;
        if (next && next.classList.contains('lurow')) {
          const nr = next.getBoundingClientRect();
          if (mid > nr.top + nr.height / 2) {
            list.insertBefore(next, drag);
            place();
            if (opt.onMove) opt.onMove(list);
            continue;
          }
        }
        if (prev && prev.classList.contains('lurow')) {
          const pr = prev.getBoundingClientRect();
          if (mid < pr.top + pr.height / 2) {
            list.insertBefore(drag, prev);
            place();
            if (opt.onMove) opt.onMove(list);
            continue;
          }
        }
        break;
      }
    }

    /** スクロールする入れ物（ふきだしの中身など）を探す */
    function scrollerOf(node) {
      for (let n = node.parentElement; n; n = n.parentElement) {
        const ov = getComputedStyle(n).overflowY;
        if ((ov === 'auto' || ov === 'scroll') && n.scrollHeight > n.clientHeight + 2) return n;
      }
      return null;
    }
    const scroller = scrollerOf(list);

    /* 上や下のはしまで持っていくと、ひとりでにスクロールする。
       これが無いと、控えの選手をいちばん上まで持ち上げられない */
    function tick() {
      if (!drag) { raf = 0; return; }
      const box = scroller
        ? scroller.getBoundingClientRect()
        : { top: 0, bottom: window.innerHeight };
      const margin = 64;
      let dir = 0;
      if (lastY < box.top + margin) dir = -1;
      else if (lastY > box.bottom - margin) dir = 1;
      if (dir) {
        if (scroller) scroller.scrollTop += dir * 14;
        else window.scrollBy(0, dir * 14);
        place();
        reorder();
      }
      raf = requestAnimationFrame(tick);
    }

    list.addEventListener('pointerdown', (e) => {
      const grip = e.target.closest('.lugrip');
      if (!grip) return;
      const row = grip.closest('.lurow');
      if (!row) return;
      drag = row;
      lastY = e.clientY;
      grabY = e.clientY - row.getBoundingClientRect().top;
      row.classList.add('is-dragging');
      list.classList.add('is-sorting');
      place();
      try { list.setPointerCapture(e.pointerId); } catch (_) { /* 古い端末では省く */ }
      if (!raf) raf = requestAnimationFrame(tick);
      e.preventDefault();
    });

    list.addEventListener('pointermove', (e) => {
      if (!drag) return;
      e.preventDefault();
      lastY = e.clientY;
      place();
      reorder();
    });

    const end = () => {
      if (!drag) return;
      drag.style.transform = '';
      drag.classList.remove('is-dragging');
      list.classList.remove('is-sorting');
      drag = null;
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      if (opt.onDone) {
        opt.onDone(Array.from(list.children).map((n) => n.dataset.pid).filter(Boolean));
      }
    };
    list.addEventListener('pointerup', end);
    list.addEventListener('pointercancel', end);
  }

  /* ---------- オーダー変更 ----------
     野手18人をひとつづきの並びで出す。上から9人がスタメンで、
     残りが控え。控えの選手を上に持ち上げれば、そのままスタメンに入る。
     守備位置は選手について回るので、1人の守備位置を変えても
     他の選手は動かない。そのかわり重複したら決定を止める。 */

  /** オーダー変更の選手名の下に添える、身長・体重 */
  function bodyTiny(p) {
    return p.ht != null ? ' ' + Math.round(p.ht) + 'cm・' + Math.round(p.wt) + 'kg' : '';
  }

  /** 鍵のマーク。付いているときは閉じた鍵（金色）、付いていないときは開いた鍵 */
  function lockIcon(on) {
    return on
      ? '<svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><rect x="3" y="7" width="10" height="7.5" rx="1.6" fill="currentColor"/><path d="M5.2 7V5.2a2.8 2.8 0 0 1 5.6 0V7" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>'
      : '<svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><rect x="3" y="7" width="10" height="7.5" rx="1.6" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M5.2 7V5.2a2.8 2.8 0 0 1 5.4-1" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>';
  }

  function lineupEditor(team, onDone) {

    /* 選手ID → 守備位置。'BENCH' なら控え。
       スタメンかどうかは「並びの上から9人」ではなく、守備位置が付いているかで決まる。
       控えの選手に守備位置を付ければ、それだけでスタメンに入る。 */
    const BENCH = 'BENCH';
    const posOf = {};
    team.batters.forEach((p) => { posOf[p.id] = BENCH; });
    team.lineup.forEach((sl) => { posOf[sl.pid] = sl.pos; });

    /* 並び順（18人ぶん）。打順はこの並びのうち、守備位置が付いている人だけで数える */
    let order = team.lineup.map((sl) => sl.pid)
      .concat(team.batters.map((p) => p.id).filter((id) => !team.lineup.some((sl) => sl.pid === id)));

    let picked = null;      // 入れ替えようとして選んだ選手（番号をタップ）
    let lockMsg = '';       // レギュラー確約の選手を外そうとしたときの知らせ
    let tab = 'bat';        // 'bat' か 'pit'

    /* レギュラー確約（regularLock）の選手は、スタメンから外せない。
       外れてしまう操作は、元に戻して知らせる */
    const lockedPlayers = () => team.batters.filter((p) => p.regularLock);
    const snapshot = () => ({ pos: Object.assign({}, posOf), order: order.slice() });
    const restore = (s) => {
      Object.keys(posOf).forEach((k) => { delete posOf[k]; });
      Object.assign(posOf, s.pos);
      order = s.order.slice();
    };
    /** fn で並びを動かし、確約の選手が控えになってしまったら元に戻す。戻したら false */
    const guarded = (fn) => {
      const snap = snapshot();
      fn();
      const bad = lockedPlayers().filter((p) => posOf[p.id] === BENCH);
      if (!bad.length) { lockMsg = ''; return true; }
      restore(snap);
      lockMsg = bad.map((p) => p.name).join('・') + 'は、1年生からレギュラー確約が条件なので、スタメンから外せません（試合中の交代はできます。3年生が引退したあとは控えにできます）。';
      return false;
    };
    let showBad = false;    // 決定を押すまでは赤くしない

    function batterIds() {
      /* 部員が入れ替わっていても落ちないように、毎回そろえ直す */
      const ids = team.batters.map((p) => p.id);
      order = order.filter((id) => ids.indexOf(id) >= 0)
        .concat(ids.filter((id) => order.indexOf(id) < 0));
      order.forEach((id) => { if (posOf[id] == null) posOf[id] = BENCH; });
      /* スタメン（打順どおり）を上、控えを下にそろえる */
      order = order.filter((id) => posOf[id] !== BENCH).concat(order.filter((id) => posOf[id] === BENCH));
      return order;
    }

    /** スタメン（守備位置が付いている人）を並び順で */
    function starters() { return batterIds().filter((id) => posOf[id] !== BENCH); }

    /** 守備位置の過不足を調べる */
    function problems() {
      const st = starters();
      const used = {}, dup = [];
      st.forEach((id) => {
        const k = posOf[id];
        if (used[k]) { if (dup.indexOf(k) < 0) dup.push(k); } else used[k] = true;
      });
      const missing = LINEUP_POSITIONS.filter((k) => !used[k]);
      return { dup, missing, count: st.length };
    }

    function aptRow(p) {
      return FIELD_POSITIONS.map((k) =>
        '<span class="luapt"><i>' + posShort(k) + '</i>' + aptSpan(p.apt[k]) + '</span>').join('');
    }

    function batRow(pid, no, prob, i) {
      const p = Team.find(team, pid);
      if (!p) return '';
      const pos = posOf[pid];
      const bench = pos === BENCH;
      /* どの選手も同じ選び方。「控」を選べば外れ、守備位置を選べば入る */
      const options = ['<option value="' + BENCH + '"' + (bench ? ' selected' : '') + (p.regularLock ? ' disabled' : '') + '>控</option>']
        .concat(LINEUP_POSITIONS.map((k) =>
          '<option value="' + k + '"' + (k === pos ? ' selected' : '') + '>' + posShort(k) + '</option>')).join('');
      const bad = showBad && !bench && prob.dup.indexOf(pos) >= 0;
      return '<li class="lurow' + (bench ? ' is-bench' : '') + (bad ? ' is-bad' : '') + (picked === p.id ? ' is-picked' : '') + '" data-pid="' + p.id + '">' +
        '<span class="lugrip" aria-hidden="true"><i></i><i></i><i></i></span>' +
        '<span class="luno luno--swap" role="button" tabindex="0" title="タップして入れ替え">' + (bench ? '控' : no) + '</span>' +
        '<span class="lupos">' +
          '<select class="possel' + (bench ? ' is-bench' : '') + '" data-pid="' + p.id + '">' +
            options + '</select>' +
        '</span>' +
        '<span class="lumain">' +
          '<span class="luname"><button type="button" class="linkbtn pname" data-pid="' + p.id + '">' + esc(p.name) + '</button>' +
          (p.regularLock
            /* レギュラーを約束した選手は、赤い閉じた鍵。外せない（押すと理由を出す） */
            ? '<button type="button" class="lupin is-on is-promise" data-pid="' + p.id + '" aria-pressed="true" title="レギュラーを約束した選手">' + lockIcon(true) + '</button></span>'
            : '<button type="button" class="lupin' + (p.pinned ? ' is-on' : '') + '" data-pid="' + p.id + '" aria-pressed="' + (p.pinned ? 'true' : 'false') + '"' +
              ' title="' + (p.pinned ? '鍵を外す' : '鍵を付ける（おまかせでも、必ずスタメンに入れる）') + '">' + lockIcon(!!p.pinned) + '</button></span>') +
          '<span class="tiny">' + p.grade + '年 ' + handMark(p) + bodyTiny(p) + '</span>' +
        '</span>' +
        '<span class="lustats lustats--row">' + trajIcon(p.traj) +
          [['ミ', p.meet], ['パ', p.power], ['走', p.speed], ['肩', p.arm], ['守', p.field], ['捕', p.catch]].map((x) =>
            '<span class="lus"><i>' + x[0] + '</i>' + rankNum(x[1]) + '</span>').join('') + '</span>' +
        '<span class="luapts">' + aptRow(p) + '</span>' +
        '<span class="luarrow">' +
          '<button type="button" class="btn btn--tiny up" data-i="' + i + '"' + (i === 0 ? ' disabled' : '') + '>▲</button>' +
          '<button type="button" class="btn btn--tiny down" data-i="' + i + '"' + (i === order.length - 1 ? ' disabled' : '') + '>▼</button>' +
        '</span>' +
      '</li>';
    }

    function pitRow(pid, i) {
      const p = Team.find(team, pid);
      if (!p) return '';
      return '<li class="lurow" data-pid="' + p.id + '">' +
        '<span class="lugrip" aria-hidden="true"><i></i><i></i><i></i></span>' +
        '<span class="luno luno--wide">' + (i + 1) + '番手' + (team.rotation[0] === p.id ? '<br><small>先発</small>' : '') + '</span>' +
        '<span class="lumain">' +
          '<button type="button" class="linkbtn pname" data-pid="' + p.id + '">' + esc(p.name) + '</button>' +
          '<span class="tiny">' + p.grade + '年 ' + handMark(p) + bodyTiny(p) + '</span>' +
        '</span>' +
        '<span class="lustats">最速<b class="rankval">' + p.velo + '</b>　制' + rankNum(p.control) +
          '　ス' + rankNum(p.stamina) +
          '　<span style="white-space:nowrap">体力' + Team.staminaGauge(p) + '</span></span>' +
        '<span class="luapts lupitch">' + Player.pitchesInOrder(p).map((q) =>
          '<span class="luball">' + esc(q.name) + '<b>' + q.level + '</b></span>').join('') + '</span>' +
        '<span class="luarrow">' +
          '<button type="button" class="btn btn--tiny pup" data-i="' + i + '">▲</button>' +
          '<button type="button" class="btn btn--tiny pdown" data-i="' + i + '">▼</button>' +
        '</span>' +
      '</li>';
    }

    function render() {
      const ids = batterIds();
      const prob = problems();
      const msgs = [];
      if (prob.dup.length) msgs.push('守備位置が重なっています（' + prob.dup.map(posName).join('・') + '）');
      if (prob.missing.length) msgs.push('守る人がいません（' + prob.missing.map(posName).join('・') + '）');
      const warn = (showBad && msgs.length)
        ? '<p class="luwarn">' + msgs.join('。') + '。直してから決定してください。</p>' : '';
      const lockNote = lockMsg ? '<p class="luwarn">' + esc(lockMsg) + '</p>' : '';
      const hint = tab === 'bat'
        ? (picked
          ? '<b>入れ替える相手の番号をタップ</b>してください（もう一度同じ番号をタップすると取り消し）。スタメンと控えを選べば、その打順にそのまま入ります。'
          : '<b>番号をタップして、別の番号をタップすると入れ替え</b>。左の取っ手をつまんで上下に動かすと打順を変えられます。守備位置の欄で「控」を選べば外れます。')
        : '左はしの取っ手をつまんで、投げる順番を並べ替えられます。先発は試合前の画面で選べます。';
      let no = 0, headed = false;
      const startCount = ids.filter((pid) => posOf[pid] !== BENCH).length;
      const list = tab === 'bat'
        ? '<ul class="lulist" id="lu-bat"><li class="luhead">スタメン（打順）</li>' + ids.map((pid, i) => {
            let head = '';
            if (posOf[pid] !== BENCH) no++;
            else if (!headed) { headed = true; head = '<li class="luhead luhead--bench">控え</li>'; }
            return head + batRow(pid, no, prob, i);
          }).join('') + (!headed && startCount ? '' : '') + '</ul>'
        : '<ul class="lulist" id="lu-pit">' + pitOrderOf(team).map(pitRow).join('') + '</ul>';
      return '<div class="lineup-edit">' +
        '<h3 class="modal__title">オーダー変更</h3>' +
        '<div class="lutabs">' +
          '<button type="button" class="lutab' + (tab === 'bat' ? ' is-on' : '') + '" data-tab="bat">打線</button>' +
          '<button type="button" class="lutab' + (tab === 'pit' ? ' is-on' : '') + '" data-tab="pit">投手</button>' +
        '</div>' +
        /* おまかせと決定は、打線・投手の切り替えのすぐ下に（長い一覧の下まで行かなくても押せるように） */
        '<div class="actions actions--modal lu-actions">' +
        '<button type="button" class="btn" id="lu-auto">' +
          (tab === 'bat' ? '野手をおまかせ' : '投手をおまかせ') + '</button>' +
        '<button type="button" class="btn btn--primary" id="lu-done">決定</button>' +
        '</div>' +
        warn + lockNote +
        '<p class="note lineup-hint">' + hint + '</p>' +
        list + '</div>';
    }

    /* 動かしているあいだ、打順の番号だけ付け替える。
       控えかどうかは守備位置で決まるので、動かしても変わらない */
    function relabel(list) {
      let n = 0;
      Array.from(list.children).forEach((li, i) => {
        const no = li.querySelector('.luno');
        if (!no) return;
        if (list.id === 'lu-pit') {
          no.innerHTML = (i + 1) + '番手' + (team.rotation[0] === li.dataset.pid ? '<br><small>先発</small>' : '');
          return;
        }
        if (posOf[li.dataset.pid] !== BENCH) { n++; no.textContent = n; }
        else no.textContent = '控';
      });
    }

    /** 並びを覚えて、チームに書き戻す（画面は描き直さない） */
    function commit(next) {
      if (next) order = next.slice();
      team.lineup = starters().map((pid) => ({ pid, pos: posOf[pid] }));
      /* 名簿の並びも、画面の並びに合わせておく */
      const byId = {};
      team.batters.forEach((p) => { byId[p.id] = p; });
      team.batters = batterIds().map((pid) => byId[pid]).filter(Boolean);
    }

    function applyBatters(next) { commit(next); refresh(); }

    function refresh() {
      closeModal.back = null;
      html('modal-body', render());
      wire(el('modal-body'));
    }

    /** 選手の詳細は、このふきだしの中で見せる（閉じてもオーダーに戻る） */
    function openDetail(pid) {
      const p = Team.find(team, pid);
      if (!p) return;
      /* 戻ったときに、オーダー画面の見ていた位置（スクロール）をそのまま戻す */
      const panel = document.querySelector('.modal__body');
      const top = panel ? panel.scrollTop : 0;
      const back = () => {
        refresh();
        const pn = document.querySelector('.modal__body');
        if (pn) pn.scrollTop = top;
      };
      html('modal-body', playerDetail(p, {}) +
        '<div class="actions actions--modal"><button type="button" class="btn" id="pd-back">オーダーに戻る</button></div>');
      const body = el('modal-body');
      wireRename(body, p, () => {});
      body.querySelector('#pd-back').addEventListener('click', back);
      closeModal.back = back;
      if (panel) panel.scrollTop = 0;
    }

    function wire(body) {
      body.querySelectorAll('.lutab').forEach((b) => b.addEventListener('click', () => {
        tab = b.dataset.tab; refresh();
      }));
      const bat = body.querySelector('#lu-bat');
      if (bat) makeSortable(bat, { onMove: relabel, onDone: applyBatters });
      const pit = body.querySelector('#lu-pit');
      if (pit) makeSortable(pit, {
        onMove: relabel,
        onDone: (order) => { setPitOrder(team, order); refresh(); },
      });

      const move = (list, i, d) => {
        const j = i + d;
        if (j < 0 || j >= list.length) return null;
        /* 野手は、スタメンと控えの境目をまたいでは動かさない（入れ替えは番号のタップで） */
        if (list === order && (posOf[list[i]] === BENCH) !== (posOf[list[j]] === BENCH)) return null;
        const next = list.slice();
        [next[i], next[j]] = [next[j], next[i]];
        return next;
      };
      /* ▲▼。同じグループ（スタメンどうし・控えどうし）の中では1つ動かす。
         スタメンの最後の人の▼と、控えの先頭の人の▲は、そのまま入れ替え
         （控えがその打順と守備位置に入る） */
      const nudge = (i, d) => {
        const ids = batterIds().slice();
        const j = i + d;
        if (j < 0 || j >= ids.length) return;
        const a = posOf[ids[i]], b2 = posOf[ids[j]];
        guarded(() => {
          if ((a === BENCH) !== (b2 === BENCH)) { posOf[ids[i]] = b2; posOf[ids[j]] = a; }
        });
        if (!lockMsg) { [ids[i], ids[j]] = [ids[j], ids[i]]; } else { ids.splice(0, ids.length, ...batterIds()); }
        showBad = false;
        applyBatters(ids);
      };
      body.querySelectorAll('.up').forEach((b) => b.addEventListener('click', () => nudge(+b.dataset.i, -1)));
      body.querySelectorAll('.down').forEach((b) => b.addEventListener('click', () => nudge(+b.dataset.i, 1)));
      body.querySelectorAll('.pup').forEach((b) => b.addEventListener('click', () => {
        const next = move(pitOrderOf(team), +b.dataset.i, -1);
        if (next) { setPitOrder(team, next); refresh(); }
      }));
      body.querySelectorAll('.pdown').forEach((b) => b.addEventListener('click', () => {
        const next = move(pitOrderOf(team), +b.dataset.i, 1);
        if (next) { setPitOrder(team, next); refresh(); }
      }));

      /* 守備位置を変えるのは、その選手だけ。
         「控」を選べば外れ、守備位置を選べばスタメンに入る。
         重なりや不足は、決定を押したときにまとめて知らせる */
      body.querySelectorAll('.possel').forEach((sel) => sel.addEventListener('change', () => {
        guarded(() => { posOf[sel.dataset.pid] = sel.value; });
        showBad = false;
        applyBatters();
      }));

      /* 番号をタップして入れ替え。スタメンどうし・控えどうしは並びを、
         スタメンと控えの組なら、控えがその打順と守備位置にそのまま入る */
      body.querySelectorAll('.luno--swap').forEach((n) => {
        const act = () => {
          const pid = n.closest('.lurow').dataset.pid;
          if (!picked) { picked = pid; refresh(); return; }
          if (picked === pid) { picked = null; refresh(); return; }
          const ids = batterIds().slice();
          const i = ids.indexOf(picked), j = ids.indexOf(pid);
          const a = posOf[picked], b = posOf[pid];
          guarded(() => {
            if ((a === BENCH) !== (b === BENCH)) { posOf[picked] = b; posOf[pid] = a; }
          });
          if (!lockMsg) { [ids[i], ids[j]] = [ids[j], ids[i]]; } else { ids.splice(0, ids.length, ...batterIds()); }
          picked = null;
          showBad = false;
          applyBatters(ids);
        };
        n.addEventListener('click', act);
        n.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); act(); } });
      });

      body.querySelectorAll('.pname').forEach((b) =>
        b.addEventListener('click', () => openDetail(b.dataset.pid)));

      /* 鍵。付けた選手は、「野手をおまかせ」でも必ずスタメンに入る（スタメンは9人までなので、鍵も9人まで） */
      body.querySelectorAll('.lupin').forEach((b) => b.addEventListener('click', () => {
        const p = Team.find(team, b.dataset.pid);
        if (!p) return;
        if (p.regularLock) {
          lockMsg = p.name + 'は、1年生からのレギュラー確約を約束した選手です。3年生が引退するまで、鍵は外せません。';
        } else if (!p.pinned && team.batters.filter((x) => x.regularLock || x.pinned).length >= 9) {
          lockMsg = 'スタメンは9人なので、鍵を付けられるのは9人までです。';
        } else {
          p.pinned = !p.pinned;
          lockMsg = '';
        }
        refresh();
      }));

      /* おまかせは、いま開いている面だけを組み直す。
         打線を直したいのに投げる順番まで変わってしまうと、
         せっかく決めた継投が消えてしまうため */
      const auto = body.querySelector('#lu-auto');
      if (auto) auto.addEventListener('click', () => {
        if (tab === 'pit') {
          Team.autoRotation(team);
          team.pitcherOrder = null;
        } else {
          /* autoLineup は投げる順番まで組み直すので、そこは戻しておく */
          const keep = (team.rotation || []).slice();
          const keepOrder = team.pitcherOrder ? team.pitcherOrder.slice() : null;
          lockMsg = '';
          Team.autoLineup(team);
          if (keep.length) team.rotation = keep;
          team.pitcherOrder = keepOrder;
          team.batters.forEach((p) => { posOf[p.id] = BENCH; });
          team.lineup.forEach((sl) => { posOf[sl.pid] = sl.pos; });
          order = team.lineup.map((sl) => sl.pid)
            .concat(team.batters.map((p) => p.id).filter((id) => posOf[id] === BENCH));
          showBad = false;
        }
        refresh();
      });
      const done = body.querySelector('#lu-done');
      if (done) done.addEventListener('click', () => {
        /* 重なりと不足は、決定を押したときにはじめて知らせる */
        const prob = problems();
        if (prob.dup.length || prob.missing.length || prob.count !== 9) {
          showBad = true; tab = 'bat'; refresh(); scrollTop(); return;
        }
        /* 決定は「ここまでの並びを確定する」だけで、画面は閉じない。
           打線を決めてから投手タブも見たい、ということがあるため。
           実際に閉じる（×・枠の外をタップ）ときに onDone を呼ぶ */
        showBad = false;
        commit();
        refresh();
        scrollTop();
      });
    }

    /* 決定（並びの確定、不備があるときの警告表示も含む）を押したら、
       一覧の下のほうを見ていても画面の先頭へ戻す */
    function scrollTop() {
      const panel = document.querySelector('.modal__body');
      if (panel) panel.scrollTop = 0;
    }

    closeModal.back = null;
    closeModal.after = () => { if (onDone) onDone(); };
    modal(render(), { kind: 'lineup', onOpen(body) { wire(body); } });
  }

  /** プロでの成績の表。新しい年が上、点線を挟んで最後に通算。タイトル級の数字は太字 */
  /* ---------- プロチーム（卒業生で作るチーム） ---------- */

  const PRO_POS_ORDER = ['P', 'C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF', 'DH'];
  const PRO_SORTS = [
    ['new', 'ドラフトの新しい順'],
    ['round', '指名順位（上位から）'],
    ['pos', 'ポジション'],
    ['titles', '獲得タイトル（多い順）'],
    ['war', 'プロでの通算WAR（高い順）'],
  ];
  let proSortKey = 'new';
  const f1 = (v) => (Math.abs(v) < 0.05 ? '0.0' : (v < 0 ? '−' : '') + Math.abs(v).toFixed(1));
  const td = (v) => '<td>' + v + '</td>';

  /** 打者の成績の列（1行ぶん）。old（以前の版の記録）に無い数字は「-」 */
  function batCells(s) {
    const c = Pro.batCalc(s), dash = (v) => (s.old && v == null ? '-' : (v || 0));
    const w = Pro.wrcPlus(s);
    return td(s.g || 0) + td(s.pa || 0) + td(c.has ? Pro.f3(c.avg) : '-') + td(s.h || 0) + td(s.hr || 0) + td(s.rbi || 0) +
      td(dash(s.r)) + td(s.sb || 0) + td(s.bb || 0) + td(dash(s.so)) + td(c.has ? Pro.f3(c.ops) : '-') + td(w == null || s.old ? '-' : w) + td(f1(s.war || 0));
  }
  const BAT_HEAD = ['試合', '打席', '打率', '安打', '本塁打', '打点', '得点', '盗塁', '四球', '三振', 'OPS', 'wRC+', 'WAR'];
  function pitCells(s) {
    const era = Pro.eraOf(s), wh = Pro.whipOf(s), dash = (v) => (s.old && !v ? '-' : (v || 0));
    return td(s.g || 0) + td(dash(s.gs)) + td(dash(s.cg)) + td(s.w || 0) + td(s.l || 0) + td(dash(s.sv)) + td(dash(s.hld)) +
      td(ipText(s.outs || 0)) + td(s.so || 0) + td(dash(s.bb)) + td(era == null ? '-' : era.toFixed(2)) + td(wh == null || s.old ? '-' : wh.toFixed(2)) + td(f1(s.war || 0));
  }
  const PIT_HEAD = ['登板', '先発', '完投', '勝', '敗', 'S', 'H', '投球回', '奪三振', '四球', '防御率', 'WHIP', 'WAR'];
  const th = (l) => l.map((x) => '<th>' + x + '</th>').join('');

  /** 選手1人の、プロでの成績 */
  function proSection(x, ctx) {
    const isPit = Pro.isPit(x);
    const first = Pro.draftCal(x) + 1;
    const ss = x.seasons || [];
    const status = x.status === '引退' ? (x.retireYear ? x.retireYear + '年限りで引退' : '引退') : (x.status === '育成' ? '育成選手' : '現役');
    const head = '<h4 class="sub">プロでの成績<span class="sub__note">' + first + '年が1年目　' + esc(status) + '</span></h4>';
    if (!ss.length) {
      const note = ctx && ctx.formed === false
        ? '野手が' + Pro.MIN_BAT + '人以上・投手が' + Pro.MIN_PIT + '人以上そろって、チームができると、成績がつきます。'
        : 'まだプロでの試合に出ていません。毎年、秋の大会が終わると1年ぶん進みます。';
      return head + '<p class="note">' + note + '</p>';
    }
    const titles = Pro.titlesOf(x);
    const titleLine = '<p class="pro__titles"><b>個人タイトル</b>　' +
      (titles.length ? titles.map((t) => esc(t.name) + '（' + t.years.join('・') + '）').join('　') : 'なし') + '</p>';
    const rows = ss.slice().reverse().map((s) => '<tr><th scope="row">' + s.y + '</th>' + td(s.age) + td(s.old ? '―' : (Pro.roleText(s) || '－')) +
      (isPit ? pitCells(s) : batCells(s)) + '<td class="l">' + esc((s.titles || []).join('・')) + '</td></tr>').join('');
    const tot = isPit ? Pro.pitTotals(ss) : Pro.batTotals(ss);
    if (ss.some((s) => s.old)) tot.old = true;
    const total = '<tr class="pro__total"><th scope="row">通算</th><td></td>' + td(Pro.mainRole(x) || '') + (isPit ? pitCells(tot) : batCells(tot)) + '<td></td></tr>';
    const oldNote = ss.some((s) => s.old) ? '<p class="tiny">「出場」が ― の年は、チームができる前の記録です。</p>' : '';
    return head + titleLine + '<div class="protable-wrap"><table class="protable"><thead><tr><th>年</th><th>年齢</th><th>出場</th>' +
      th(isPit ? PIT_HEAD : BAT_HEAD) + '<th class="l">タイトル</th></tr></thead><tbody>' + rows + total + '</tbody></table></div>' + oldNote +
      '<p class="tiny">「出場」は打順と守備位置（例：3遊＝3番・遊撃、控＝控え）、投手は先発・抑え・中継ぎ。毎年、秋の大会が終わると1年ぶん増えます。</p>';
  }

  /**
   * プロチームの画面（info から）。list はそのデータのプロ入りした選手、state はいまのゲーム（無ければ一覧だけ）
   */
  function prosList(list, state, opts) {
    const st = state && (state.team || state.mode === 'soccer') && state.gid ? state : null;
    const gid = st ? st.gid : null;
    list.forEach((x) => Pro.ensure(x, gid));
    /* 以前のゲームでプロ入りした選手も、いまのゲームのプロチームに加える（加えたら保存しておく） */
    if (st && Pro.adopt(st, list)) Storage.savePros(list);
    const L = st ? Pro.league(st) : null;
    const nowYear = st ? Body.START_YEAR + st.year - 1 : 0;
    const mine = list.filter((x) => gid != null && x.gid === gid);
    const others = list.filter((x) => !(gid != null && x.gid === gid));
    const act = mine.filter((x) => x.status === '現役');
    const nb = act.filter((x) => !Pro.isPit(x)).length, np = act.filter(Pro.isPit).length;
    const formed = !!(L && L.hist.length);
    const draftYear = (x) => Pro.draftCal(x) + '年ドラフト';
    /* 年齢：ドラフトの年に18歳、毎年1歳ずつ（秋の大会が終わるたび）。引退したあとも年は進む */
    const proAge = (x) => 18 + Math.max(0, (x.lastReveal != null ? x.lastReveal : x.year) - x.year);
    const titleN = (x) => Pro.titlesOf(x).reduce((n, t) => n + t.years.length, 0);
    const posIdx = (x) => { const k = Pro.isPit(x) ? 'P' : x.player.pos; const i = PRO_POS_ORDER.indexOf(k); return i < 0 ? 99 : i; };
    const sortList = (l) => {
      const base = (a, b) => (b.year - a.year) || (a.round - b.round);
      const cmp = {
        new: base,
        round: (a, b) => (a.round - b.round) || base(a, b),
        pos: (a, b) => (posIdx(a) - posIdx(b)) || base(a, b),
        titles: (a, b) => (titleN(b) - titleN(a)) || base(a, b),
        war: (a, b) => (Pro.warOf(b) - Pro.warOf(a)) || base(a, b),
      }[proSortKey] || base;
      return l.slice().sort(cmp);
    };
    const panel = () => document.querySelector('.modal__body');
    let topPos = 0;
    const keep = () => { const p = panel(); topPos = p ? p.scrollTop : 0; };
    const totalLine = (x) => {
      const ss = x.seasons || [];
      if (!ss.length) return '';
      if (Pro.isPit(x)) { const t = Pro.pitTotals(ss), e = Pro.eraOf(t); return '　' + t.w + '勝' + t.l + '敗' + (t.sv ? t.sv + 'S' : '') + (e == null ? '' : '　防御率' + e.toFixed(2)); }
      const t = Pro.batTotals(ss), c = Pro.batCalc(t); return c.has ? '　打率' + Pro.f3(c.avg) + '　' + t.hr + '本' : '';
    };
    /* ---------- プロチームの画面（打つだけ高校野球と同じ並び） ---------- */
    const draftShort = (x) => (x.round === 6 ? '育成' : String(x.text || '').replace('ドラフト', ''));
    const ageNow = (x) => (x.status === '引退' && x.retireYear ? Pro.ageIn(x, x.retireYear) : proAge(x));
    const roleOf = (x) => (Pro.isPit(x) ? (Pro.mainRole(x) || '投') : posShort(x.player.pos));
    const ROLE_ORDER = ['先発', '抑え', '中継ぎ', '救援', '投'];
    const sorter = (a, b) => {
      if (Pro.isPit(a) !== Pro.isPit(b)) return Pro.isPit(a) ? 1 : -1;
      const ka = Pro.isPit(a) ? ROLE_ORDER.indexOf(roleOf(a)) : posIdx(a), kb = Pro.isPit(b) ? ROLE_ORDER.indexOf(roleOf(b)) : posIdx(b);
      return (ka - kb) || (a.year - b.year) || (a.round - b.round);
    };
    const proLine = (x) => {
      const ss = x.seasons || [];
      if (Pro.isPit(x)) {
        const t = Pro.pitTotals(ss), e = Pro.eraOf(t);
        if (!t.g) return '－';
        return '<span class="nw">' + (t.sv >= t.w && t.sv > 0 ? t.sv + 'S' : t.w + '勝' + t.l + '敗') + '</span> <span class="nw">防' + (e == null ? '-' : e.toFixed(2)) + '</span>';
      }
      const t = Pro.batTotals(ss), c = Pro.batCalc(t);
      return c.has ? '<span class="nw">' + Pro.f3(c.avg) + '</span> <span class="nw">' + t.hr + '本</span>' : '－';
    };
    let all = [];
    const rosterTable = (ttl, list, pit) => {
      if (!list.length) return '';
      return '<h4 class="sub">' + ttl + '（' + list.length + '人）</h4><div class="protable-wrap"><table class="protable pro__roster"><thead><tr>' +
        '<th class="l">選手名</th><th>' + (pit ? '役割' : '守') + '</th><th>年齢</th><th class="l">指名</th><th class="l">プロ通算' + (pit ? '' : '<small>（打率・本塁打）</small>') + '</th></tr></thead><tbody>' +
        list.slice().sort(sorter).map((x) => {
          const i = all.indexOf(x);
          return '<tr><td class="l"><button type="button" class="linkbtn pname" data-i="' + i + '">' + esc(x.player.name) + '</button>' +
            (x.player.genius ? '<span class="gen-mark">★</span>' : '') +
            (x.promotedYear ? '<span class="pro__sub">支配下' + x.promotedYear + '</span>' : '') + '</td>' +
            td(roleOf(x)) + td(ageNow(x)) + '<td class="l">' + esc(draftShort(x)) + '</td><td class="l">' + proLine(x) + '</td></tr>';
        }).join('') + '</tbody></table></div>';
    };

    const showTop = (restore) => {
      closeModal.back = null;
      let h = '<h3 class="modal__title">プロチーム</h3>';
      if (L) {
        h += '<details class="pro__rename"><summary>✎ チーム名・リーグ名を設定する</summary>' +
          '<label class="field"><span class="field__label">チーム名</span><input type="text" class="field__input" id="pro-us" maxlength="12" value="' + esc(L.us) + '"></label>' +
          '<label class="field"><span class="field__label">自チームのリーグ</span><input type="text" class="field__input" id="pro-lg0" maxlength="12" value="' + esc(Pro.lgName(L, 0)) + '"></label>' +
          '<label class="field"><span class="field__label">もう一方のリーグ</span><input type="text" class="field__input" id="pro-lg1" maxlength="12" value="' + esc(Pro.lgName(L, 1)) + '"></label>' +
          '<button type="button" class="btn" id="pro-rename">変更する</button> <span class="tiny" id="pro-rename-msg"></span></details>';
        const nIk = mine.filter((x) => x.status === '育成').length, nRet = mine.filter((x) => x.status === '引退').length;
        h += '<dl class="kv pro__kv"><dt>チーム名</dt><dd>' + esc(L.us) + '</dd>' +
          '<dt>所属リーグ</dt><dd>' + esc(Pro.lgName(L, 0)) + '（6チーム）</dd>' +
          '<dt>選手</dt><dd>現役 ' + act.length + '人（野手' + nb + '・投手' + np + '）' + (nIk ? '／育成 ' + nIk + '人' : '') + (nRet ? '／引退 ' + nRet + '人' : '') + '</dd>';
        if (formed) {
          const pens = L.hist.filter((y) => y.pennant).length, ch = L.hist.filter((y) => y.champion).length;
          const tn = L.hist.reduce((a, y) => a + y.titles.length, 0);
          h += '<dt>通算</dt><dd>' + L.hist.length + '年　優勝 ' + pens + '回　日本一 ' + ch + '回　タイトル ' + tn + '個</dd>';
        }
        h += '</dl>';
        if (!formed) {
          h += '<p class="note">卒業生が、野手' + Pro.MIN_BAT + '人以上・投手' + Pro.MIN_PIT + '人以上プロ入りして（いま現役 野手' + nb + '人・投手' + np + '人）チームが作れるようになると、143試合のシーズンが始まります。' +
            'そろうまでは、プロでの成績は表示されません。投手が6人のときは全員が先発で毎試合完投し、7人目からは抑え・中継ぎが加わります。</p>';
        } else {
          h += '<h4 class="sub">年度別成績</h4><div class="protable-wrap"><table class="protable pro__years"><thead><tr><th>年</th><th>勝</th><th>敗</th><th>勝率</th><th class="l">結果</th></tr></thead><tbody>' +
            L.hist.slice().reverse().map((y) => '<tr' + (y.champion ? ' class="is-champ"' : '') + '><td><button type="button" class="pyear-pill pyear" data-y="' + y.year + '">' + y.year + '</button></td>' +
              td(y.w) + td(y.l) + td(Pro.f3(y.w / (y.w + y.l))) + '<td class="l">' + (y.pennant ? '<b class="pro__win">優勝</b> ' : '<span class="pro__rk">' + y.rank + '位</span> ') +
              esc(y.champion ? '日本一' : y.post.replace('クライマックスシリーズ・ファースト', 'CS1st').replace('クライマックスシリーズ・ファイナル', 'CSファイナル').replace('ステージ', '')) + '</td></tr>').join('') +
            '</tbody></table></div>';
        }
      }
      const ret = mine.filter((x) => x.status === '引退'), ik = mine.filter((x) => x.status === '育成');
      const actB = act.filter((x) => !Pro.isPit(x)), actP = act.filter(Pro.isPit);
      all = mine.concat(others);
      h += rosterTable('現役の野手', actB, false) + rosterTable('現役の投手', actP, true) + rosterTable('育成選手', ik, false) +
        rosterTable('引退した選手', ret, false) + rosterTable('以前のゲームでプロ入りした選手', others, false);
      if (!list.length) h += '<p class="note">まだプロ入りした選手はいません。引退する3年生が、ドラフトで指名されると、ここに入ります。</p>';
      h += '<p class="tiny">選手名を押すと、個人の詳細を表示します。年を押すと、その年の順位表と選手の成績を表示します。他球団の成績は、チームの強さの目安から作っています。引退した選手の年齢は、引退したときの年齢です。</p>';
      html('modal-body', h);
      const body = el('modal-body');
      body.querySelectorAll('.pname').forEach((b) => b.addEventListener('click', () => { keep(); showPlayer(all[+b.dataset.i]); }));
      body.querySelectorAll('.pyear').forEach((b) => b.addEventListener('click', () => { keep(); showYear(+b.dataset.y); }));
      const rb = body.querySelector('#pro-rename');
      if (rb) rb.addEventListener('click', () => {
        const msg = Pro.rename(st, list, body.querySelector('#pro-us').value, body.querySelector('#pro-lg0').value, body.querySelector('#pro-lg1').value);
        if (msg) { body.querySelector('#pro-rename-msg').textContent = msg; return; }
        if (opts && opts.onChange) opts.onChange();
        toast('変更しました');
        showTop(true);
      });
      const pn = panel(); if (pn) pn.scrollTop = restore ? topPos : 0;
    };

    /* 能力の欄（バーつき）。base を渡すと、そこからの増減も出す */
    const abBar = (label, v, base, max, unit, min) => {
      const lo = min || 0, w = Math.max(0, Math.min(100, (v - lo) / ((max || 100) - lo) * 100));
      const d = base == null ? 0 : v - base;
      const r = unit ? '' : '<span class="rank rank-' + rankOf(v) + '">' + rankOf(v) + '</span>';
      return '<div class="pab"><div class="pab__top"><span class="pab__l">' + label + '</span>' + r + '<b class="pab__v">' + v + (unit || '') + '</b>' +
        (d ? '<span class="pab__d ' + (d > 0 ? 'is-up' : 'is-down') + '">' + (d > 0 ? '+' : '−') + Math.abs(d) + '</span>' : '') + '</div>' +
        '<i class="pab__bar"><i style="width:' + w + '%"></i></i></div>';
    };
    const abBlock = (a, base) => {
      if (a.velo != null) {
        const pbase = base ? Object.fromEntries((base.pitches || []).map((q) => [q.name, q.level])) : {};
        return '<div class="pab-grid">' + abBar('球速', a.velo, base && base.velo, 165, 'km/h', 110) + abBar('制球', a.control, base && base.control) + abBar('スタミナ', a.stamina, base && base.stamina) + '</div>' +
          '<p class="pab-pitches">' + (a.pitches || []).map((q) => {
            const b = pbase[q.name], d = b == null ? null : q.level - b;
            return '<span class="pyr-chip">' + esc(q.name) + ' <b>' + q.level + '</b>' + (b == null && base ? '<em class="pab__d is-up">新</em>' : (d ? '<em class="pab__d ' + (d > 0 ? 'is-up' : 'is-down') + '">' + (d > 0 ? '+' : '−') + Math.abs(d) + '</em>' : '')) + '</span>';
          }).join('') + '</p>';
      }
      return '<div class="pab-grid"><div class="pab"><div class="pab__top"><span class="pab__l">弾道</span>' + trajIcon(a.traj) + (base && a.traj !== base.traj ? '<span class="pab__d ' + (a.traj > base.traj ? 'is-up' : 'is-down') + '">' + (a.traj > base.traj ? '+' : '−') + Math.abs(a.traj - base.traj) + '</span>' : '') + '</div></div>' +
        [['ミート', 'meet'], ['パワー', 'power'], ['走力', 'speed'], ['肩力', 'arm'], ['守備力', 'field'], ['捕球', 'catch']].map((k) => abBar(k[0], a[k[1]], base && base[k[1]])).join('') + '</div>';
    };

    const showPlayer = (x, back) => {
      Body.ensure(x.player);
      const p = x.player, isPit = Pro.isPit(x);
      const base = Pro._entryAbility(p);
      const role = Pro.mainRole(x);
      const status = x.status === '引退' ? '引退' : (x.status === '育成' ? '育成' : '現役');
      const ss = x.seasons || [];
      const hs = (p.hl || []).filter((h) => !/打数0安打$/.test(h.line)).sort((a, b) => b.score - a.score).slice(0, 3);
      const team = L && x.gid === gid ? esc(L.us) + '（' + esc(Pro.lgName(L, 0)) + '）' : '―';
      html('modal-body',
        '<h3 class="modal__title pro__ptitle">' + esc(p.name) + (p.genius ? '<span class="gen-mark">★</span>' : '') + '<small>' + status + '</small></h3>' +
        '<dl class="kv pro__kv">' +
          '<dt>出身高校</dt><dd>' + esc(x.school || '') + '（' + Pro.draftCal(x) + '年卒）</dd>' +
          '<dt>守備位置</dt><dd>' + (isPit ? '投手' : posName(p.pos)) + '　' + handMark(p) + '</dd>' +
          '<dt>年齢</dt><dd>' + (x.status === '引退' ? '引退時 ' : '') + ageNow(x) + '歳</dd>' +
          (p.ht ? '<dt>身長・体重</dt><dd>' + Math.round(p.ht) + 'cm　' + Math.round(p.wt) + 'kg</dd>' : '') +
          (role ? '<dt>主な出場</dt><dd>' + esc(role) + '<span class="tiny">（通算でいちばん多く出場）</span></dd>' : '') +
          '<dt>ドラフト</dt><dd>' + Pro.draftCal(x) + '年 ' + esc(x.text || '') + (x.promotedYear ? '（' + x.promotedYear + '年に支配下登録）' : '') + '</dd>' +
          '<dt>所属</dt><dd>' + team + (x.status === '引退' && x.retireYear ? '　' + x.retireYear + '年に引退' : '') + '</dd>' +
        '</dl>' +
        (!isPit ? '<div class="aptrow pro__apt"><span class="pro__aptt">守備適性</span>' + FIELD_POSITIONS.map((k) => '<span class="apt"><i>' + posShort(k) + '</i>' + aptSpan((x.ab.apt || p.apt || {})[k]) + '</span>').join('') + '</div>' : '') +
        '<div class="pab-wrap"><div class="pab-box"><h5>プロ入り時の能力</h5>' + abBlock(base) + '</div>' +
        '<div class="pab-box"><h5>' + (x.status === '引退' ? '引退時の能力' : '現在の能力') + '</h5>' + abBlock(x.ab, base) + '</div></div>' +
        '<h4 class="sub">高校通算成績<span class="sub__note">練習試合を含む</span></h4>' + (isPit ? careerPitLine(p.career) : careerBatLine(p.career)) +
        (hs.length ? '<h4 class="sub">活躍シーン</h4><ol class="hllist">' + hs.map((h) => '<li><span class="hl__where">' + esc(h.where) + '</span><span class="hl__line">' + esc(h.line) + '</span></li>').join('') + '</ol>' : '') +
        proSection(x, { formed }) +
        '<div class="actions actions--modal"><button type="button" class="btn" id="pl-back">一覧に戻る</button></div>');
      const go = back || (() => showTop(true));
      el('modal-body').querySelector('#pl-back').addEventListener('click', go);
      closeModal.back = go;
      const pn = panel(); if (pn) pn.scrollTop = 0;
    };

    const showYear = (year) => {
      const y = L.hist.find((v) => v.year === year);
      if (!y) { showTop(true); return; }
      const res = y.res;
      const rowsOf = (pit) => {
        const o = [];
        mine.forEach((x) => (x.seasons || []).forEach((s) => { if (s.y === year && !s.old && Pro.isPit(x) === pit && (pit || s.g > 0)) o.push({ x, s }); }));
        return o;
      };
      const nm = (r, i) => '<button type="button" class="linkbtn yname" data-k="' + i + '">' + esc(r.x.player.name) + '</button>';
      const bt = rowsOf(false).sort((a, b) => (a.s.ord ? 0 : 1) - (b.s.ord ? 0 : 1) || (a.s.ord || 0) - (b.s.ord || 0) || b.s.g - a.s.g);
      const pt = rowsOf(true).sort((a, b) => ['先発', '抑え', '中継ぎ'].indexOf(a.s.pr) - ['先発', '抑え', '中継ぎ'].indexOf(b.s.pr) || (b.s.outs - a.s.outs));
      const ppl = bt.concat(pt);
      const tt = Pro.batTotals(bt.map((r) => r.s)), pq = Pro.pitTotals(pt.map((r) => r.s));
      const tc = Pro.batCalc(tt), te = Pro.eraOf(pq);
      const ttl = (s) => '<td class="l">' + esc((s.titles || []).join('・')) + '</td>';
      const bat = '<h4 class="sub">打撃成績<span class="sub__note">スタメン（打順）→控え</span></h4><div class="protable-wrap"><table class="protable"><thead><tr><th>出場</th><th class="l">選手</th><th>年齢</th>' + th(BAT_HEAD) + '<th class="l">タイトル</th></tr></thead><tbody>' +
        bt.map((r) => '<tr><td>' + esc(Pro.roleText(r.s)) + '</td><td class="l">' + nm(r, ppl.indexOf(r)) + '</td>' + td(r.s.age) + batCells(r.s) + ttl(r.s) + '</tr>').join('') +
        '<tr class="pro__total"><td>計</td><td></td><td></td>' + batCells(Object.assign({ war: 0 }, tt)) + '<td></td></tr></tbody></table></div>';
      const pit = '<h4 class="sub">投手成績<span class="sub__note">先発→抑え→中継ぎ</span></h4><div class="protable-wrap"><table class="protable"><thead><tr><th>役割</th><th class="l">選手</th><th>年齢</th>' + th(PIT_HEAD) + '<th class="l">タイトル</th></tr></thead><tbody>' +
        pt.map((r) => '<tr><td>' + esc(r.s.pr) + '</td><td class="l">' + nm(r, ppl.indexOf(r)) + '</td>' + td(r.s.age) + pitCells(r.s) + ttl(r.s) + '</tr>').join('') +
        '<tr class="pro__total"><td>計</td><td></td><td></td>' + pitCells(Object.assign({}, pq, { war: 0 })) + '<td></td></tr></tbody></table></div>';
      /* 個人タイトル：カードで並べる */
      const titles = y.titles.length
        ? '<div class="pyr-titles">' + y.titles.map((t) => '<div class="pyr-title"><span>' + esc(t.title) + '</span><b>' + esc(t.name) + '</b>' + (t.v ? '<i>' + esc(t.v) + '</i>' : '') + '</div>').join('') + '</div>'
        : '<p class="note">この年は、タイトルを取った選手はいませんでした。</p>';
      /* ポストシーズン：1シリーズ1行（勝ったほうを太字、自チームに色） */
      const tm = (n, win) => '<span class="pyr-tm' + (n === L.us ? ' is-us' : '') + (win ? ' is-win' : '') + '">' + esc(n) + '</span>';
      const series = (stage, hi, a, bb, lo, win, note) => '<div class="pyr-ser">' +
        (stage ? '<div class="pyr-stage">' + stage + (note ? '<i>' + note + '</i>' : '') + '</div>' : '') +
        '<div class="pyr-row' + (win === hi ? ' is-win' : '') + '">' + tm(hi, win === hi) + '<b>' + a + '</b></div>' +
        '<div class="pyr-row' + (win === lo ? ' is-win' : '') + '">' + tm(lo, win === lo) + '<b>' + bb + '</b></div></div>';
      const post = res.lg.map((r) => '<div class="pyr-lg"><h5>' + esc(Pro.lgName(L, r.lg)) + '</h5>' +
        series('CS ファーストステージ', r.first.hi, r.first.a, r.first.b, r.first.lo, r.first.win, '2位と3位') +
        series('CS ファイナルステージ', r.final.hi, r.final.a, r.final.b, r.final.lo, r.final.win, '1位は1勝からスタート') + '</div>').join('') +
        '<div class="pyr-lg pyr-lg--js"><h5>日本シリーズ</h5>' + series('', res.js.e, res.js.a, res.js.b, res.js.w, res.js.win, '') +
        '<p class="pyr-champ">日本一　' + tm(res.js.win, true) + '</p></div>';
      /* 順位表 */
      const stand = '<div class="pyr-stand">' + res.lg.map((r) => {
        const top = r.order[0];
        return '<div class="pyr-lgtab"><h5>' + esc(Pro.lgName(L, r.lg)) + '</h5><table class="protable pyr-st"><thead><tr><th></th><th class="l">チーム</th><th>勝</th><th>敗</th><th>勝率</th><th>差</th></tr></thead><tbody>' +
          r.order.map((t, i) => '<tr' + (t.us ? ' class="is-us"' : '') + '>' + td(i + 1) + '<td class="l">' + esc(t.name) + '</td>' + td(t.w) + td(t.l) + td(Pro.f3(t.w / (t.w + t.l))) + td(i ? ((top.w - t.w + t.l - top.l) / 2).toFixed(1) : '－') + '</tr>').join('') +
          '</tbody></table></div>';
      }).join('') + '</div>';
      /* いちばん上：順位・勝敗・ポストシーズンの結果 */
      const short = y.champion ? '日本一' : (y.post || '').replace('クライマックスシリーズ・ファーストステージ', 'CS 1stで敗退').replace('クライマックスシリーズ・ファイナルステージ', 'CSファイナルで敗退').replace('日本シリーズ敗退', '日本シリーズで敗退').replace('敗退敗退', '敗退');
      const hero = '<div class="pyr-hero' + (y.champion ? ' is-champ' : (y.pennant ? ' is-pennant' : '')) + '">' +
        '<div class="pyr-rank"><span>' + esc(Pro.lgName(L, y.lg)) + '</span><b>' + y.rank + '<small>位</small></b>' + (y.pennant ? '<em>リーグ優勝</em>' : '') + '</div>' +
        '<div class="pyr-rec"><b>' + y.w + '勝 ' + y.l + '敗</b><span>勝率 ' + Pro.f3(y.w / (y.w + y.l)) + '</span><span class="pyr-postchip">' + esc(short) + '</span></div></div>';
      const tile = (label, v) => '<div class="pyr-tile"><span>' + label + '</span><b>' + v + '</b></div>';
      const tiles = '<div class="pyr-tiles"><h5>チーム打撃</h5>' +
        tile('打率', tc.has ? Pro.f3(tc.avg) : '-') + tile('本塁打', tt.hr) + tile('盗塁', tt.sb) + tile('OPS', tc.has ? Pro.f3(tc.ops) : '-') + '</div>' +
        '<div class="pyr-tiles"><h5>チーム投手</h5>' +
        tile('防御率', te == null ? '-' : te.toFixed(2)) + tile('奪三振', pq.so) + tile('セーブ', pq.sv) + tile('完投', pq.cg) + '</div>';
      const roles = y.rp ? '先発' + y.sp + '・救援' + y.rp : '全員が先発・完投';
      const info = '<p class="pyr-info">選手　野手' + y.nb + '人・投手' + y.np + '人（' + roles + '）</p>' +
        (y.retired && y.retired.length ? '<p class="pyr-info">この年で引退　' + y.retired.map((n) => '<span class="pyr-chip">' + esc(n) + '</span>').join('') + '</p>' : '');
      html('modal-body',
        '<h3 class="modal__title">' + year + '年　' + esc(L.us) + '</h3>' +
        hero + tiles + info +
        '<h4 class="sub">個人タイトル</h4>' + titles +
        '<h4 class="sub">順位表</h4>' + stand +
        '<h4 class="sub">ポストシーズン</h4>' + post +
        bat + pit +
        '<p class="tiny">表は横にスクロールできます。wRC+ は打撃で点を生む力（リーグ平均＝100）、WAR は控え選手に比べて何勝ぶん上積みしたかの目安（どちらも推定値）。選手の名前を押すと、その選手のプロでの成績を見られます。</p>' +
        '<div class="actions actions--modal"><button type="button" class="btn" id="py-back">プロチームに戻る</button></div>');
      const body = el('modal-body');
      const back = () => showTop(true);
      body.querySelector('#py-back').addEventListener('click', back);
      closeModal.back = back;
      body.querySelectorAll('.yname').forEach((b) => b.addEventListener('click', () => showPlayer(ppl[+b.dataset.k].x, () => showYear(year))));
      const pn = panel(); if (pn) pn.scrollTop = 0;
    };

    modal('', { kind: 'pros', onOpen() { if (opts && opts.year) showYear(opts.year); else showTop(false); } });
  }

  /** プロチームのその年の結果（秋の大会のあと、シーズンを戦った年だけ） */
  function proNews(rep, state, list, onChange) {
    const y = rep.h, L = Pro.league(state);
    const first = L.hist.length === 1;
    modal('<h3 class="modal__title">プロチーム ' + y.year + '年</h3>' +
      (first ? '<p class="note">卒業生の野手が' + Pro.MIN_BAT + '人・投手が' + Pro.MIN_PIT + '人そろい、プロチーム「' + esc(L.us) + '」ができました。今年から143試合のシーズンを戦います。</p>' : '') +
      '<p class="pro__news"><b>' + esc(L.us) + '</b><br>' + esc(Pro.lgName(L, y.lg)) + ' ' + y.rank + '位（' + y.w + '勝' + y.l + '敗）' +
      (y.pennant ? '　<b>リーグ優勝</b>' : '') + '<br>' + esc(y.post) + '</p>' +
      (y.titles.length ? '<p class="pro__titles"><b>個人タイトル</b>　' + y.titles.map((t) => esc(t.title) + ' ' + esc(t.name)).join('、') + '</p>' : '') +
      (y.retired && y.retired.length ? '<p class="tiny">引退：' + y.retired.map(esc).join('、') + '</p>' : '') +
      '<div class="actions actions--modal"><button type="button" class="btn btn--primary" id="pn-more">この年の詳細</button><button type="button" class="btn" id="pn-close">閉じる</button></div>',
    { kind: 'pros', onOpen(body) {
      body.querySelector('#pn-close').addEventListener('click', () => closeModal());
      body.querySelector('#pn-more').addEventListener('click', () => prosList(list, state, { year: y.year, onChange }));
    } });
  }

  /* ---------- 共通の初期化 ---------- */

  function init() {
    document.querySelectorAll('[data-close]').forEach((n) =>
      n.addEventListener('click', () => closeModal()));
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !el('modal').hidden) closeModal();
    });
  }


  /* ---------- キャプテン ----------
     部を束ねる1人を決める。特訓に進む前に必ず決めてもらう。
     3年生が引退すると空くので、代替わりのたびに選び直すことになる。 */

  /** 名前の文字そのものを押したか（「先発」「主将」の札や、名前の右の余白は含めない） */
  function hitName(ev, span) {
    const t = span && span.firstChild;
    if (!t || t.nodeType !== 3) return false;
    const r = document.createRange();
    r.selectNodeContents(t);
    return Array.from(r.getClientRects()).some((b) =>
      ev.clientX >= b.left - 3 && ev.clientX <= b.right + 3 && ev.clientY >= b.top - 3 && ev.clientY <= b.bottom + 3);
  }

  function captainPicker(team, onDone, opts) {
    opts = opts || {};
    /* オフシーズンでは、これから引退する3年生を候補から外す。
       選んでも次の画面で居なくなってしまうため */
    const skip = new Set(opts.exclude || []);
    const cap = Team.captain(team);
    /* 学年の高い順。同じ学年なら打順・起用順の早い順 */
    const order = {};
    team.lineup.forEach((s, i) => { order[s.pid] = i; });
    (team.rotation || []).forEach((id, i) => { if (order[id] == null) order[id] = 20 + i; });
    const list = Team.all(team).filter((p) => !skip.has(p.id)).sort((a, b) =>
      (b.grade - a.grade) ||
      ((order[a.id] == null ? 99 : order[a.id]) - (order[b.id] == null ? 99 : order[b.id])));

    const row = (p) => {
      const isPit = p.kind === 'pitcher';
      const meta = isPit
        ? (p.throws === 'L' ? '左' : '右') + '・' + p.velo + 'km/h　制球 ' + rankNum(p.control) +
          '　スタミナ ' + rankNum(p.stamina)
        : roleText(team, p) + '　ミート ' + rankNum(p.meet) + '　パワー ' + rankNum(p.power) +
          '　走力 ' + rankNum(p.speed);
      return '<button type="button" class="spick__item' +
        (cap && cap.id === p.id ? ' is-on' : '') + '" data-pid="' + p.id + '">' +
        '<span class="spick__nm" data-detail="' + p.id + '">' + esc(p.name) + '</span>' +
        '<span class="spick__fat">' + p.grade + '年</span>' +
        '<span class="spick__meta">' + meta + '</span>' +
      '</button>';
    };

    modal(
      '<h3 class="modal__title">キャプテンを決める</h3>' +
      '<div class="spick__list capsel">' + list.map(row).join('') + '</div>',
      {
        kind: 'captain',
        onOpen(body) {
          /* 名前を押すと、その選手の個人画面を見られる（閉じると、この一覧に戻る） */
          body.querySelectorAll('.spick__nm[data-detail]').forEach((n) =>
            n.addEventListener('click', (e) => {
              if (!hitName(e, n)) return;       // 名前以外（札など）は、ふつうに選ぶ扱い
              e.stopPropagation();
              const p = list.find((x) => x.id === n.dataset.detail);
              if (!p) return;
              closeModal.back = () => { closeModal.back = null; captainPicker(team, onDone, opts); };
              openPlayer(p, { team, rename: false });
            }));
          body.querySelectorAll('.spick__item').forEach((b) =>
            b.addEventListener('click', () => {
              team.captainId = b.dataset.pid;
              closeModal.back = null; closeModal.after = null;
              closeModal();
              if (onDone) onDone();
            }));
        },
      }
    );
  }

  return {
    pitOrderOf,
    lockIcon,
    el, esc, html, show, setClockGetter, refreshClock, currentScreen, curtain, modal, closeModal, confirmBox, toast, prosList, proNews, decisionLines,
    avg, era, ipText, trajIcon, stat, rankSpan, rankNum, aptSpan, pullText, handMark, fromText,
    playerRow, rosterTable, rosterPanel, sortPlayers, playerDetail, openPlayer,
    lineupEditor, roleText, makeSortable, wireRename, captainPicker, hitName,
    careerBatLine, careerPitLine, init,
  };
})();
