/* ==================================================
   高校野球  body.js

   身長・体重・身体能力による、選手の能力の補正。

   選手の強さに効くものを、次の3つに分けて持つ。
     ① 身長・体重（公開）… 選手詳細に出る。ht（cm・小数）、wt（kg・小数）
     ② 身体能力（非公開）… phys。画面には出さない。選手ごとの内部の個性
     ③ 既存の基礎能力・技術・成長 … このファイルの外（player.js・growth.js・training.js）

   ・身長と身体能力は、別々の値として持つ（身長から身体能力を推し量ったり、
     同じ値で代用したりしない）。
   ・どちらも「標準化した値」にして、同じ係数で能力に効かせる。
       身長 hz = (身長 − 同じ学年・同じ区分の平均) ÷ 5.5cm
       身体能力 pz = phys（平均0・標準偏差1）
     能力ごとの効き  idx(能力) = hz × 身長の向き(能力) + pz × 1
     「身長が+1標準偏差」と「身体能力が+1標準偏差」は、向きが±1の能力では
     まったく同じ大きさで効く（bodyTest で確かめられる）。
     身体能力の向きはすべての能力でプラス。身長の向きは下の DIR_H のとおり
     能力ごとに決めてある（根拠なくぜんぶプラスにはしていない）。
   ・効き方は3か所:
       a. 入部時の能力に足す（offset）。一度だけ。身長・体重が変わったときは、
          「新しい補正 − すでに足した補正」だけを足す（二重に足さない）
       b. 試合・特訓での伸びやすさ（gm）… 1 + 0.10 × idx（0.6〜1.5倍）
       c. 能力の上限（ceil）… 98 + 3.5 × idx（80〜100）
   ・身長は1cm単位で連続的に効く（段階にしていない）。
   ・体重は、身長・学年に対する標準（BMI）からの差で見る。入部時点の差を
     基準にして、「その後の増減」が能力の変化に出る。個人差は2つ:
       wtTrend … 体重の増えやすさ（年ごとの増減に出る）
       wtResp  … 増量が能力に結びつく度合い（0に近いと増えても伸びない）
   ================================================== */
'use strict';

const Body = (() => {

  /* ---------- 基準値・係数 ---------- */

  /* このゲームの平均の身長・体重は、日本の高校男子の平均のおよそ1.02倍。
     日本の平均（学年ごと。文部科学省の学校保健統計のおよその値）に SCALE をかけた
     ものを、学年ごとの基準にしている。基準のほかの値（ばらつき・伸び・体重の増減）も
     同じ倍率にそろえてあるので、能力への効き方（標準化した値）は倍率に左右されない */
  const SCALE = 1.02;
  const JP_HT = { 1: 168.0, 2: 169.8, 3: 170.6, 4: 170.9 };    // 日本の高校男子の平均身長（cm）
  /* 同・平均体重（kg）。1年生はやや軽く（-1.8kg）、2年生はわずかに軽く（-0.7kg）してある。
     3年生以降は日本の平均のまま。以前の値は JP_WT_PREV（保存データの選手を移すときに使う） */
  const JP_WT = { 1: 58.2, 2: 61.8, 3: 63.5, 4: 64.0 };
  const JP_WT_PREV = { 1: 60.0, 2: 62.5, 3: 63.5, 4: 64.0 };
  /* これまでの版の基準（保存データの選手を、いまの基準へ移すときだけ使う）。
       版1 … 日本の平均の倍率をかける前（身長169.8cmなどの固定の表）
       版2 … 日本の平均の1.1倍 */
  const OLD_REFS = {
    1: {
      scale: 1,
      ht: {
        batter:  { 1: 169.8, 2: 172.4, 3: 173.7, 4: 174.1 },
        pitcher: { 1: 171.8, 2: 174.4, 3: 175.7, 4: 176.1 },
      },
      bmi: { 1: 21.2, 2: 21.8, 3: 22.3, 4: 22.5 },
      htSd: 5.5, bmiSd: 2.1,
    },
    5: {
      scale: 1.02,
      ht: { batter: {}, pitcher: {} }, bmi: {}, htSd: 8.0, bmiSd: 2.1 / 1.02,
    },
    4: {
      scale: 1.02,
      ht: { batter: {}, pitcher: {} }, bmi: {}, htSd: 6.7, bmiSd: 2.1 / 1.02,
    },
    3: {
      scale: 1.02,
      ht: { batter: {}, pitcher: {} }, bmi: {}, htSd: 5.5 * 1.02, bmiSd: 2.1 / 1.02,
    },
    2: {
      scale: 1.1,
      ht: { batter: {}, pitcher: {} }, bmi: {}, htSd: 5.5 * 1.1, bmiSd: 2.1 / 1.1,
    },
  };
  [2, 3, 4, 5].forEach((v) => {
    const sc = OLD_REFS[v].scale;
    [1, 2, 3, 4].forEach((g) => {
      OLD_REFS[v].ht.batter[g] = JP_HT[g] * sc;
      OLD_REFS[v].ht.pitcher[g] = JP_HT[g] * sc + 2.0 * sc;
      OLD_REFS[v].bmi[g] = JP_WT_PREV[g] * sc / Math.pow(JP_HT[g] * sc / 100, 2);
    });
  });
  const HT_MIN = 160;           // 身長の下限（cm）。作るときの上限は HT_PROFILE_DEFAULT（自校・新入生190cm）、絶対の上限は HT_HARD_CAP（200cm）
  const BODY_VER = 6;           // 体格の基準の版（日本の平均の倍率を変えたら上げる）。これより前の選手は ensure で直す
  const HT_SD = 6.9;            // 身長の標準偏差の目安（cm）。能力への効きを標準化するときの単位
  /* 選手を作るときの身長のばらつき（cm）。高い側と低い側で幅を変えてある。
     高い側をやや広くして（190cm以上が170人に1人ほど出る）、
     低い側は狭くして（下限155cmに貼りつく選手が増えすぎないようにする）。
     平均は変えないよう、山の位置を HT_SHIFT だけ下げてある */
  /* 高い側は、ふつうの幅（HT_UP_SD）に、まれに大きく外れる幅（HT_UP_WIDE_SD）を混ぜてある。
     こうすると、185〜190cmの選手を増やさずに、190cm以上の選手の割合を保てる */
  const HT_UP_SD = 4.8, HT_UP_WIDE_SD = 10.5, HT_UP_WIDE_P = 0.065, HT_DOWN_SD = 4.8;
  const HT_UP_MEAN_SD = HT_UP_WIDE_P * HT_UP_WIDE_SD + (1 - HT_UP_WIDE_P) * HT_UP_SD;
  const HT_SHIFT = 0.3989 * (HT_UP_MEAN_SD - HT_DOWN_SD);     // 高い側と低い側を半々で引くときの、平均のずれ
  /* 身長の上限と、ばらつきの倍率。自校・新入生は上限190cm。対戦相手は上限200cm で、
     ばらつきを少しだけ小さくしてある（tournament.makeTeam が、相手を作るあいだだけ切り替える） */
  const HT_PROFILE_DEFAULT = { cap: 190, sd: 1 };
  let htProfile = HT_PROFILE_DEFAULT;
  function setHtProfile(pr) { htProfile = pr || HT_PROFILE_DEFAULT; }
  const HT_HARD_CAP = 200;      // これを超える身長は、保存データの選手でも直す
  /* 身長の伸びやすさ。190cmまではそのまま。超えると少しずつ伸びにくくなり、193cmで半分ほど、
     195cmで2割ほど。そこから先も0にはせず、200cm（絶対の上限）に向けて3%まで下げる */
  const HT_EASE_SD = 3.8;
  function htGrowEase(h) {
    if (h <= 190) return 1;
    const at195 = Math.exp(-Math.pow(5 / HT_EASE_SD, 2));
    if (h <= 195) { const x = (h - 190) / HT_EASE_SD; return Math.exp(-x * x); }
    return Math.max(0.03, at195 - (h - 195) * (at195 - 0.03) / 5);
  }
  const PHYS_SD = 1.0;          // 身体能力の標準偏差
  const OFF_K = 3.2;            // idx 1 あたりに足す能力値（1〜100の能力）
  const VELO_K = 2.0;           // idx 1 あたりに足す球速（km/h）
  /* 月ごとの体格の変化が、能力とその上限に効く強さ（入部時の体格による補正には掛けない） */
  const BODY_GAIN = 3.5, BODY_GAIN_PIT = 5.5;
  const GM_K = 0.10;            // idx 1 あたりの伸びやすさの変化
  const CEIL_BASE = 98, CEIL_K = 3.5, CEIL_MIN = 80;
  const OFF_CAP = 20, VELO_CAP = 14;    // 補正の合計の上限

  /* 同じ学年・同じ区分の平均身長（cm）。投手はやや高い */
  const refOf = (extra) => { const o = {}; [1, 2, 3, 4].forEach((g) => { o[g] = JP_HT[g] * SCALE + extra; }); return o; };
  /* 投手も野手も、まったく同じ基準（身長・体重の平均とばらつき）。
     以前は投手だけ2cm高く作っていたが、そろえた。すでにいる投手は、
     作られたときの基準のまま（refAdj）にして、身長も能力も動かさない */
  const REF_ADJ_OLD_PITCHER = 2.0 * SCALE;
  /* 投手と野手の「間くらい」にそろえた。従来（野手の基準を0、投手を+2cm）から、
     野手は+1cm、投手は-1cm（＝どちらも +1cm）。すでにいる選手は、作られたときの基準のまま（refAdj） */
  const HT_SHIFT_NEW = 1.0;
  const HT_REF = {
    batter:  refOf(HT_SHIFT_NEW),
    pitcher: refOf(HT_SHIFT_NEW),
  };
  /* 標準的な体格（BMI）。学年が上がると少し増える */
  const BMI_REF = {};
  [1, 2, 3, 4].forEach((g) => { BMI_REF[g] = JP_WT[g] * SCALE / Math.pow(JP_HT[g] * SCALE / 100, 2); });
  /* 体重の基準を軽くする前の標準（BMI）。すでにいる選手の「入部時からの変化」を、基準の変更で動かさないために使う */
  const BMI_REF_PREV = {};
  [1, 2, 3, 4].forEach((g) => { BMI_REF_PREV[g] = JP_WT_PREV[g] * SCALE / Math.pow(JP_HT[g] * SCALE / 100, 2); });
  const BMI_SD = 2.1 / SCALE;
  /* 守る場所による体格の違い（BMI）。生成のときだけ使う */
  /* 守る場所による体格の違い（わずかな差）。捕手・一塁手・外野手は大きめ、
     遊撃・二塁手は小さめ。投手・三塁手・指名打者は差をつけない */
  const POS_BMI = { C: 0.4, '1B': 0.5, '2B': -0.2, SS: -0.2 };
  const POS_HT = { C: 0.6, '1B': 0.8, LF: 0.5, CF: 0.5, RF: 0.5, '2B': -0.7, SS: -0.7 };
  const posHt = (k) => (POS_HT[k] || 0) * SCALE;
  const posBmi = (k) => (POS_BMI[k] || 0) / SCALE;

  /* 身長の向き（身長が高いほど +、低いほど −）。能力ごとに決めてある。
     球速・パワー … 体の大きさがそのまま出る（+1）
     肩力         … 腕が長い・体が大きい（+1）
     守備・捕球   … 重心が高く、低い打球・捕球の動作で不利（−1）
     制球         … 長い手足は、動作のばらつきが出やすい（−1）
     走力         … 小回り・敏捷性ではやや不利（−0.4）
     弾道         … 長いリーチで打球が上がりやすい（+0.4）
     ミート・スタミナ・変化球 … 身長とは結びつけない（0） */
  const DIR_H = {   // 新しい選手（dv 2）の向き
    velo: 0.7, power: 0.40, arm: 1.0,      // パワー：身長4割・体重6割の影響力（入部時・育ちやすさ・上限のそれぞれで、測って合わせてある）
    field: -0.31, catch: -0.29, control: -0.8,
    speed: 0, traj: 0.4,         // 走力は身長ではなく体重（体格の標準との差）で決まる
    meet: -0.26, stamina: 0.4, pitch: -0.8,
  };
  /* これまでの選手（dv 1）の向き。体格の効き方を調整する前に作られた選手は、これのまま */
  const DIR_H_OLD = {
    velo: 0.7, power: 1.2, arm: 1.0,
    field: -0.9, catch: -0.9, control: -0.8,
    speed: -0.7, traj: 0.4,
    meet: -0.8, stamina: 0.4, pitch: -0.8,
  };

  /* 入部後に身長が伸びたとき（標準より伸びたぶん）の、能力への効き方 */
  const DIR_G = {
    velo: 0.7, power: 1.2, arm: 1.0, stamina: 0.5,
    field: -0.12, catch: -0.12, control: -0.08, speed: -0.1,
    meet: 0, traj: 0.3, pitch: 0,
  };

  /* 身長の伸び（cm）。1→2年、2→3年。早熟は小さく、晩成は大きい */
  const HT_GROW = { 1: 2.6 * SCALE, 2: 1.3 * SCALE, 3: 0.4 * SCALE };
  const HT_TYPE_FACTOR = { '-1': 0.5, '0': 1.0, '1': 1.6 };
  /* 能力ごとの伸びの倍率（日々の練習・試合・特訓の伸びに掛ける。体格による伸びには掛けない）。
     体格で伸びるぶん（パワー・肩・スタミナなど）が多い能力は、ほかの伸びを小さくして、
     1年あたりの平均の伸びが、どの能力も同じくらいになるようにしてある（2026-12）。
     体格のよい選手ほどパワーなどが伸びやすい、という差はそのまま残る */
  const STAT_RATE = { meet: 1.16, power: 0.47, speed: 1.28, arm: 0.83, field: 1.19, catch: 1.22, control: 0.95, stamina: 0.58, velo: 1 };
  const TRAJ_RATE = { c0: 0.035, k: 0.6 };      // 弾道：1か月の確率 = c0 × e^(k × パワーと身長の高さ)
  function statRate(key) { return STAT_RATE[key] != null ? STAT_RATE[key] : 1; }
  /* ごくまれな急成長（新しく作る選手）。高校のあいだのどこか1年間で、ふだんの伸びとは別に何cmか伸びる。
     この伸びは、190cmを超えたときの伸びにくさを受けない（200cmが絶対の上限）。
     目安：新入生を50年ぶん（約430人）3年間育てると、200cmに届く選手が1人出るくらい */
  const HT_SPURT = { p: 0.01, min: 15, max: 25, len: 12 };      // 100人に1人、1年間で15〜25cm

  /** その選手の能力として画面に出るもの（投手は球速・制球・スタミナだけ。守備や打撃は体格では動かさない） */
  function statKeysOf(p) {
    return p.kind === 'pitcher' ? ['velo', 'control', 'stamina'] : ['meet', 'power', 'speed', 'arm', 'field', 'catch'];
  }
  const STAT_KEYS = ['meet', 'power', 'speed', 'arm', 'field', 'catch', 'control', 'stamina', 'velo'];

  /* ---------- 天才 ----------
     ごく稀に、1つの能力（または部屋さんのように「すべて」）に天才的な才能を持つ選手がいる。
     p.genius に、能力の key か 'all' が入る。天才の能力は、
       ・上限が100ではなくなる（101以上はSS。上限なく伸ばせる）
       ・伸びやすい（gm が大きい）
     ことが普通の選手と違う。 */
  const GENIUS_LABEL = {
    meet: 'ミート', power: 'パワー', speed: '走力', arm: '肩力', field: '守備', catch: '捕球',
    control: '制球', stamina: 'スタミナ', velo: '球速', all: 'すべて',
  };
  const GENIUS_GM = 5;
  const HARD_MAX = 999, VELO_GENIUS_MAX = 178;
  /* 球速の上限。160km/h を超えられるのは、球速の天才だけ */
  const VELO_MAX = 159;

  function isGenius(p, key) {
    if (!p || !p.genius) return false;
    return p.genius === 'all' ? key !== 'traj' && key !== 'pitch' : p.genius === key;
  }
  function geniusLabel(p) { return p && p.genius ? (GENIUS_LABEL[p.genius] || '') : ''; }

  /** 体格から決まる、球速の目安の上限（km/h）。小柄・細身の投手は、速い球を投げにくい。
      身長165cmで140、1cmにつき0.7ずつ上がる。BMIが20.5を下回ると、1につき1.2ずつ下がる */
  function veloCap(p) {
    const bmi = p.wt / Math.pow(p.ht / 100, 2);
    return 140 + 0.7 * (p.ht - 165) - 1.2 * Math.max(0, 20.5 - bmi);
  }
  /** 球速を体格に合わせる。目安の上限を超えたぶんは、3割だけ残す（上限の数字に団子にならないように）。
      天才の球速・体格が変わらない選手（熊）・投手以外はそのまま */
  function veloLimit(p, v) {
    if (!p || p.kind !== 'pitcher' || p.fixedBody || p.animal || p.ht == null || isGenius(p, 'velo')) return v;
    const cap = veloCap(p);
    return v <= cap ? v : Math.round(cap + (v - cap) * 0.3);
  }

  /** 体格に合わない能力を、なだらかに寄せる。
      体が大きく重い選手のパワーが低すぎない／体が重い選手の走力が高すぎない。
      （はみ出したぶんを3〜4割だけ残す。極端な選手は、まれに残る） */
  function bodyFit(p, key, v) {
    if (!p || p.ht == null || p.animal || isGenius(p, key)) return v;
    if (key === 'power' && p.kind !== 'pitcher') {
      const floor = 18 + 7.5 * Math.max(0, hz(p)) + 5 * Math.max(0, zS(p) - 0.3);
      if (v < floor) return floor - (floor - v) * 0.4;
    } else if (key === 'speed') {
      const top = 95 - 14 * Math.max(0, zS(p) - 0.4) - (p.dv === 1 ? 5 * Math.max(0, hz(p) - 1.0) : 0);
      if (v > top) return top + (v - top) * 0.35;
    }
    return v;
  }

  /** 能力 key の値を、その選手の上限に収めて整数にする（天才の能力は100を超えられる） */
  function stat(p, key, v) {
    v = bodyFit(p, key, v);
    if (key === 'velo') return RNG.clamp(Math.round(veloLimit(p, v)), 100, isGenius(p, 'velo') ? VELO_GENIUS_MAX : VELO_MAX);
    return Math.max(1, Math.min(isGenius(p, key) ? HARD_MAX : 100, Math.round(v)));
  }

  /* ---------- 基本 ---------- */

  function kindOf(p) { return p.kind === 'pitcher' ? 'pitcher' : 'batter'; }

  /* ---------- 時計（月） ----------
     ゲームの中の「いま」を、年×12+(月−1) の通し番号で持つ。
     4月に学年が替わる。ゲームは1年目の4月（2026年）から始まる。
     main.js が大会や新年度のたびに進め、選手は自分の bodyT（最後に
     身体を更新した月）から、その月まで1か月ずつ追いつく。 */
  const START_YEAR = 2026;               // ゲーム1年目の年（プロ1年目はその翌年の2027年）
  const APRIL = 3;                       // 4月の (月−1)
  let NOW = START_YEAR * 12 + APRIL;
  function monthIdx(year, month) { return year * 12 + (month - 1); }
  function setNow(m) { if (typeof m === 'number' && isFinite(m)) NOW = m; }
  function now() { return NOW; }
  function monthOf(idx) { return idx % 12 + 1; }
  function yearOf(idx) { return Math.floor(idx / 12); }
  /** 4月を0とした、その年度の何か月目か（0〜11） */
  function monthsFromApril(idx) { return ((idx % 12) - APRIL + 12) % 12; }
  /** 学年と月から、基準表の上での位置（0＝1年の4月、3＝3年の翌4月） */
  function posOf(grade, idx) {
    return Math.min(3, Math.max(0, (Math.min(3, Math.max(1, grade || 1)) - 1) + monthsFromApril(idx) / 12));
  }
  function interp(table, pos) {
    const lo = Math.min(3, Math.floor(pos)), f = pos - lo;
    return table[lo + 1] + (table[Math.min(4, lo + 2)] - table[lo + 1]) * f;
  }
  function refHtAt(kind, grade, idx) { return interp(HT_REF[kind === 'pitcher' ? 'pitcher' : 'batter'], posOf(grade, idx)); }
  function bmiRefAt(grade, idx) { return interp(BMI_REF, posOf(grade, idx)); }
  function tOf(p) { return p.bodyT == null ? NOW : p.bodyT; }
  function refHt(p) { return refHtAt(kindOf(p), p.grade, tOf(p)) + (p.refAdj || 0); }
  function hz(p) { return (p.ht - refHt(p)) / HT_SD; }
  function pz(p) { return (p.phys || 0) / PHYS_SD; }

  /** 能力 key への効き。身長と身体能力は同じ係数で足し合わせる */
  /** その選手に使う、身長の向きの表。dv 1（調整前に作られた選手）は古い表、それ以外は新しい表 */
  function dirTable(p) { return p && p.dv === 1 ? DIR_H_OLD : DIR_H; }
  function idxOf(p, key) {
    return hz(p) * (dirTable(p)[key] || 0) + pz(p) * 1;
  }
  /** 身長だけ・身体能力だけの効き（テスト用） */
  function idxHeight(p, key) { return hz(p) * (dirTable(p)[key] || 0); }
  function idxPhys(p) { return pz(p); }

  /* ---------- 体重 ---------- */

  function bmiOf(p) { const h = p.ht / 100; return p.wt / (h * h); }
  function zW(p) { return (bmiOf(p) - bmiRefAt(p.grade, tOf(p))) / BMI_SD; }
  /** 体重の標準との差を、少しなだらかにした値（月ごとの体重のぶれで、能力が大きく上下しないように）。能力への効きにはこちらを使う */
  function zS(p) { return p.zWs != null ? p.zWs : zW(p); }

  /* 体重の効き方（標準からの差 z について）。入部時の z0 を基準に、
     「そこからの変化」だけが能力に出る */
  /* 投手の球速: 軽い・標準のうちは、増量で上がる。標準を少し超えると頭打ち、そこから下がる */
  function gPitch(z) { return z <= 0.9 ? z : 0.9 - 0.5 * (z - 0.9); }
  /* 野手のパワー: 標準を超えるあたりまで増量で上がる。そのあとは伸びにくい */
  function gBat(z) { return z <= 1.0 ? z : 1.0 - 0.3 * (z - 1.0); }
  /* 走力・敏捷性: 標準より重くなると下がる */
  function penSpeed(z) { return Math.max(0, z - 1.0); }
  function penField(z) { return Math.max(0, z - 0.9); }

  function clampAbs(v, cap) { return Math.max(-cap, Math.min(cap, v)); }

  /** 伸びしろの倍率。もとの値（獲得時）が低いほど大きい（真ん中より上は1倍、いちばん低いと2倍） */
  function roomFactor(p, key) {
    const base = p.initial && p.initial[key] != null ? p.initial[key] : p[key];
    if (base == null) return 1;
    const norm = key === 'velo' ? (base - 108) / 52 : base / 100;
    return 1 + Math.max(0, Math.min(1, (0.5 - norm) / 0.5));
  }

  /** 体重による補正（入部時の体重からの変化ぶん）。上限つき */
  function weightOffset(p, key) {
    const z = zS(p), z0 = p.zW0 == null ? z : p.zW0;
    const resp = p.wtResp == null ? 0.8 : p.wtResp;
    /* 体重が標準より増えたときは能力に効くが、減ったときの下がり方はずっと小さい */
    const soft = (d) => (d < 0 ? d * 0.3 : d);
    const dP = soft(gPitch(z) - gPitch(z0)), dB = soft(gBat(z) - gBat(z0));
    let v = 0;
    if (key === 'velo' && p.kind === 'pitcher') v = clampAbs(resp * 13.0 * dP, 14);
    else if (key === 'stamina' && p.kind === 'pitcher') v = clampAbs(resp * 6.0 * dP, 9);
    else if (key === 'power' && p.kind !== 'pitcher') v = clampAbs(resp * 14.0 * dB, 18);
    else if (key === 'arm') v = clampAbs(resp * 5.0 * dB, 9);
    else if (key === 'speed') {
      /* 調整後の選手は、標準より重いぶんだけ遅くなる。標準まで戻れば元に戻り、それより軽くなっても速くはならない */
      const pen = p.dv === 1 ? penSpeed : (zz) => Math.max(0, zz);
      v = clampAbs(-1.5 * (pen(z) - pen(z0)), 6);
    }
    else if (key === 'field') v = clampAbs(-0.6 * (penField(z) - penField(z0)), 3);
    /* もとの球速・パワーが低い選手ほど、体が大きくなったときに伸びやすい（伸びしろが大きい） */
    if (v > 0 && (key === 'velo' || key === 'power')) v *= roomFactor(p, key);
    return v;
  }

  /* ---------- 補正の計算 ---------- */

  /** 身長と身体能力による補正（能力値の単位。球速は km/h） */
  function heightPhysOffset(p, key) {
    const k = key === 'velo' ? VELO_K : OFF_K;
    /* 入部時の身長の高さ（hz0）は DIR_H で、そのあとの身長の伸びは DIR_G で効く。
       伸びたときは、力のいる能力（球速・パワー・肩力・スタミナ）が上がりやすく、
       守備・捕球・走力などが下がる効き方はごく小さい */
    const h = hz(p), h0 = p.hz0 == null ? h : p.hz0;
    /* 走力は身長ではなく体重で決まる（調整後の選手）。入部時の体重が標準より重いほど遅い。標準より軽くても、それ以上は速くならない */
    const v1 = p.dv === 1;
    const g = (key === 'speed' && !v1) ? 0 : (DIR_G[key] || 0);
    const zInit = p.zW0 == null ? zS(p) : p.zW0;
    let wInit = 0;
    if (key === 'speed' && !v1) wInit = -0.45 * Math.min(2, Math.max(0, zInit));
    /* パワーは、身長4割・体重6割の影響力（調整後の選手）。入部時の体重が標準より重いほど強く、軽いほど弱い。
       重すぎるときの伸びは頭打ち（gBat） */
    else if (key === 'power' && p.kind !== 'pitcher' && !v1) wInit = 1.2 * Math.max(-2, gBat(zInit));
    return k * (h0 * (dirTable(p)[key] || 0) + (h - h0) * g + pz(p) + wInit);
  }

  /** 能力 key に足す補正の合計。上限を超えないようにしてある */
  function offset(p, key) {
    const cap = key === 'velo' ? VELO_CAP : OFF_CAP;
    /* 体格の変化が能力に効く強さは、その能力の個体差（ind）で選手ごとに変わる */
    return clampAbs((heightPhysOffset(p, key) + weightOffset(p, key)) * indF(p, key), cap) + ((p.tilt && p.tilt[key]) || 0) + surgeOffset(p, key);
  }

  /* ---------- 個体差・伸びやすさ・上限 ----------
     各選手は、各能力ごとに「内部の個体差（ind）」を持つ。
     ・伸びやすさ（ease）… 体格と個体差から決まる。特訓・試合後の伸び方に効く
     ・上限（cap）…… ランダムに決まる頭打ち。体格（身長・体重）で上下する。
                       天才の能力以外は100まで。ほとんどの選手のほとんどの能力は100未満で止まる
     ・体格の変化が能力に効く強さにも、個体差（indF）が掛かる */

  function rollInd(kind) {
    const o = {};
    statKeysOf({ kind }).forEach((k) => {
      /* ふつうは標準偏差1。まれに大きく外れる（極端に伸びやすい・伸びにくい能力） */
      o[k] = RNG.clamp(RNG.gauss() * (RNG.rand() < 0.06 ? 2.2 : 1), -3.2, 3.2);
    });
    return o;
  }

  /** 古い保存データを含め、個体差を付ける（すでにあれば何もしない） */
  function giveTraits(p) {
    if (!p.ind) p.ind = rollInd(p.kind);
  }

  /** 体格の変化が能力に効く強さ（個体差による倍率） */
  function indF(p, key) {
    const z = (p && p.ind && p.ind[key]) || 0;
    return RNG.clamp(1 + 0.2 * z, 0.7, 1.45);
  }

  /** 体重が身長に見合っていない度合い（0なら十分。軽すぎるほど大きい） */
  function underweight(p) { return Math.max(0, -0.3 - zS(p)); }

  /** 体格が上限に効く分（その能力の単位）。身長が高いほどパワー・肩力・スタミナの上限が上がり、
      体重が足りないとその分だけ下がる。適切な体重のときに、身長に見合った上限になる */
  /* 背が高いことによる「育ちにくさ」（ミート・走力・守備・捕球）は、背が低い側の「育ちやすさ」の
     半分にしてある（背の高い野手が、小柄な野手よりずっと伸びにくくならないように） */
  const TALL_PEN = 0.5;
  const tallEase = (h) => (h > 0 ? TALL_PEN * h : h);
  function capBody(p, key) {
    const h = hz(p), z = zS(p), under = underweight(p);
    const v1 = !!(p && p.dv === 1);        // 体格の効き方を調整する前に作られた選手
    switch (key) {
      case 'power':   return (v1 ? 6 * h + 4 * Math.max(0, Math.min(z, 1.5)) : 5.0 * h + 6.0 * RNG.clamp(gBat(z), -1.5, 1.2)) - 8 * under;
      case 'arm':     return 7 * h + 2 * Math.max(0, Math.min(z, 1.5)) - 6 * under;
      case 'meet':    return v1 ? -3 * tallEase(h) : -1.27 * h;
      case 'speed':   return (v1 ? -3 * tallEase(h) : -2.5 * Math.min(1.5, Math.max(0, z))) - 5 * Math.max(0, z - 0.6);
      case 'field':
      case 'catch':   return -3 * tallEase(h);
      case 'control': return -3 * h;
      case 'stamina': return 2 * h - 2 * under;
      case 'velo':    return veloCap(p);
      default:        return 0;
    }
  }
  const CAP_BASE = { meet: 78, power: 82, speed: 78, arm: 80, field: 76, catch: 76, control: 78, stamina: 78, velo: 0 };

  /** 能力の上限を決める（選手を作ったあと、能力がそろってから一度だけ）。
      体格と個体差とランダムから決まり、いまの値より低くなることはない（すでに上限ぎりぎりの選手もいる） */
  function makeCaps(p) {
    if (!p || p.ht == null) return p;
    giveTraits(p);
    p.cap0 = {}; p.capBT = {}; p.capUp = p.capUp || {};
    statKeysOf(p).forEach((k) => {
      if (p[k] == null || isGenius(p, k)) return;
      const ind = (p.ind && p.ind[k]) || 0;
      const bt = capBody(p, k);
      let raw = k === 'velo' ? bt + 4 * ind + RNG.norm(0, 3) : CAP_BASE[k] + bt + 9 * ind + RNG.norm(0, 4);
      const r = RNG.rand();
      if (r < 0.05) raw += k === 'velo' ? 6 : 20;           // まれに、大きく伸びる素質
      else if (r < 0.08) raw -= k === 'velo' ? 6 : 15;      // まれに、早く頭打ちになる
      const cur = p[k];
      p.cap0[k] = Math.min(k === 'velo' ? VELO_MAX : 108, Math.max(raw, cur + RNG.range(0, k === 'velo' ? 2 : 3)));
      p.capBT[k] = bt;
    });
    return p;
  }

  /** いまの上限（その能力の単位）。天才の能力は上限なし */
  function capOf(p, key) {
    if (isGenius(p, key)) return key === 'velo' ? VELO_GENIUS_MAX : HARD_MAX;
    if (!p.cap0 || p.cap0[key] == null) return key === 'velo' ? VELO_MAX : 100;
    const v = p.cap0[key] + (capBody(p, key) - p.capBT[key]) * (p.kind === 'pitcher' ? BODY_GAIN_PIT : BODY_GAIN) + ((p.capUp && p.capUp[key]) || 0);
    return Math.min(key === 'velo' ? VELO_MAX : 100, v);
  }

  /** あと何伸びられるか（0以上の整数） */
  function room(p, key) {
    if (p[key] == null) return 0;
    return Math.max(0, Math.floor(capOf(p, key)) - p[key]);
  }

  /** 覚醒などで能力が上がったぶん、その能力の上限も上げる */
  function capUp(p, key, amount) {
    if (!p || !(amount > 0) || isGenius(p, key)) return;
    if (!p.capUp) p.capUp = {};
    p.capUp[key] = (p.capUp[key] || 0) + amount;
  }

  /** 伸びやすさ（倍率）。体格と個体差から決まる。特訓の選ばれやすさ・上がり幅、試合後の伸びに効く */
  function ease(p, key) {
    const z = (p && p.ind && p.ind[key]) || 0;
    const h = hz(p), zw = zS(p), under = underweight(p);
    const v1 = !!(p && p.dv === 1);        // 体格の効き方を調整する前に作られた選手
    let b = 1;
    switch (key) {
      case 'power':   b = 1 + (v1 ? 0.12 * h : 0.12 * h + 0.085 * RNG.clamp(gBat(zw), -1.5, 1.2)) - 0.3 * under; break;
      case 'arm':     b = 1 + (v1 ? 0.14 : 0.10) * h - 0.25 * under; break;
      case 'velo':    b = 1 + 0.07 * h - 0.25 * under; break;
      case 'stamina': b = 1 + (v1 ? 0.06 : 0.032) * h; break;
      case 'speed':   b = 1 - (v1 ? 0.1 * tallEase(h) : 0.08 * Math.min(1.5, Math.max(0, zw))) - 0.25 * Math.max(0, zw - 0.6); break;
      case 'meet':    b = 1 - (v1 ? 0.07 * tallEase(h) : 0.039 * h); break;
      case 'control': b = 1 - 0.07 * h; break;
      case 'field':
      case 'catch':   b = 1 - (v1 ? 0.1 * tallEase(h) : 0.06 * h); break;
      default: break;
    }
    let g = Math.exp(0.32 * z) * b;
    if (isGenius(p, key)) g *= GENIUS_GM;
    return RNG.clamp(g, 0.3, isGenius(p, key) ? 9.5 : 2.6);
  }
  /** 以前の呼び名（伸びやすさ）。ease と同じ */
  function gm(p, key) { return ease(p, key); }

  /** 能力の上限（0〜100の目盛り。球速は 108〜160km/h を0〜100に直した値）。変化球・弾道は100 */
  function ceil(p, key) {
    if (key === 'pitch' || key === 'traj') return 100;
    const c = capOf(p, key);
    return key === 'velo' ? RNG.clamp((c - 108) / 52 * 100, 0, 200) : c;
  }

  /* ---------- 生成 ---------- */

  /* 背の高い野手の、パワーとミートの偏り（入部時に一度だけ決まる確率表）。
     背が高い（hz が正）ほど、パワーが高め・ミートが低めに寄る。背が低いと逆。
     どちらか一方しか補正が掛からない選手や、ほとんど掛からない選手も出る。
       型            高い選手のとき              低い選手のとき
       偏る         パワー＋・ミート−           ミート＋・パワー−
       片側(強)     パワー＋のみ                ミート＋のみ
       片側(弱)     ミート−のみ                 パワー−のみ
       ほぼ無し     どちらもほぼ掛からない      同左
     確率は |hz| が大きいほど「偏る」が増え、「ほぼ無し」が減る。 */
  const TILT_TABLE = [
    /* |hz| の下限, [偏る, パワー側のみ, ミート側のみ, ほぼ無し] */
    { min: 0.4, p: [0.30, 0.17, 0.13, 0.40] },
    { min: 1.0, p: [0.42, 0.20, 0.14, 0.24] },
    { min: 1.8, p: [0.55, 0.20, 0.13, 0.12] },
  ];
  const TILT_PW = [1.0, 2.2];     // パワー側の大きさ（|hz| 1あたり）
  const TILT_MT = [1.2, 2.8];     // ミート側の大きさ（|hz| 1あたり）
  const TILT_CAP = 9;

  function rollTilt(kind, z) {
    if (kind === 'pitcher') return null;
    const a = Math.abs(z);
    let row = null;
    TILT_TABLE.forEach((r) => { if (a >= r.min) row = r; });
    if (!row) return null;
    const r = RNG.rand();
    let type = 3, acc = 0;
    for (let i = 0; i < 4; i++) { acc += row.p[i]; if (r < acc) { type = i; break; } }
    const pw = RNG.rand() * (TILT_PW[1] - TILT_PW[0]) + TILT_PW[0];
    const mt = RNG.rand() * (TILT_MT[1] - TILT_MT[0]) + TILT_MT[0];
    const sgn = z > 0 ? 1 : -1;       // 高い: パワー＋・ミート−、低い: パワー−・ミート＋
    const cap = (v) => Math.max(-TILT_CAP, Math.min(TILT_CAP, v));
    const out = { power: 0, meet: 0 };
    if (type === 0) { out.power = cap(sgn * a * pw); out.meet = cap(-sgn * a * mt); }
    else if (type === 1) out.power = cap(sgn * a * pw);
    else if (type === 2) out.meet = cap(-sgn * a * mt);
    return out;
  }

  /* 体づくりの型。冬に体が大きく変わる選手（2割）、ふつうの選手（5割）、あまり変わらない選手（3割）。
     大きく変わる選手には、身長がぐんと伸びる型・体重がぐんと増える型・どちらも大きく伸びる型がある。
     大きく変わる選手のうち4分の1は、一度能力が落ちたあとで大きく伸びる（体が変わる途中でバランスを崩す）。
       bh … 身長の伸びの倍率　bw … 体重の増減（体づくり）の倍率 */
  function rollGrowth(kind, hzNow) {
    /* 大きく変わる選手は、背が高いほど多く、低いほど少ない。あまり変わらない選手はその逆 */
    const hzc = RNG.clamp(hzNow || 0, -2, 2);
    const pBig = RNG.clamp(0.20 + 0.10 * hzc, 0.03, 0.42);
    const pSmall = RNG.clamp(0.30 - 0.06 * hzc, 0.18, 0.45);
    const r = RNG.rand();
    if (r >= 1 - pSmall) return { bh: 0.8, bw: 0.4 };
    if (r >= pBig) return { bh: 1.1, bw: 1.2 };
    const t = RNG.rand();
    if (t < 0.25) {
      /* 一度落ちて、そのあと大きく伸びる。2つの能力に起こる */
      const pool = kind === 'pitcher' ? ['velo', 'control', 'stamina'] : ['meet', 'power', 'speed', 'arm', 'field', 'catch'];
      const keys = RNG.shuffle(pool.slice()).slice(0, 2);
      return {
        bh: 1.6, bw: 1.8,
        surge: { keys, after: RNG.range(1, 9), dip: 3, dipAmt: RNG.range(2, 3), gain: RNG.range(4, 7) },
      };
    }
    if (t < 0.5) return { bh: 2.4, bw: 1.0 };       // 身長がぐんと伸びる
    if (t < 0.75) return { bh: 1.0, bw: 3.4 };      // 体重がぐんと増える
    return { bh: 2.0, bw: 2.6 };                    // どちらも大きく伸びる
  }

  /** 一度落ちて、そのあと大きく伸びる選手の、いまの補正。落ちている間はマイナス、そのあと3か月かけてプラスへ */
  function surgeOffset(p, key) {
    const g = p.surge;
    if (!g || g.keys.indexOf(key) < 0) return 0;
    const t = tOf(p) - g.t0;
    if (t < 0) return 0;
    if (t < g.dip) return -g.dipAmt;
    return g.gain * Math.min(1, (t - g.dip + 1) / 3);
  }

  /** 古い保存データを含め、体づくりの型を付ける（すでにあれば何もしない） */
  function giveGrowth(p, parts) {
    if (p.bw != null) return;
    const g = parts || rollGrowth(p.kind, hz(p));
    p.bh = g.bh; p.bw = g.bw;
    p.surge = g.surge ? Object.assign({}, g.surge, { t0: tOf(p) + g.surge.after }) : null;
  }

  /** 新しい選手の身体（身長・体重・身体能力・個人差）を引く */
  function roll(kind, pos, grade) {
    const g = Math.min(3, Math.max(1, grade || 1));
    const kk = kind === 'pitcher' ? 'pitcher' : 'batter';
    const posKey = kk === 'pitcher' ? 'P' : (pos || 'LF');
    const refH = refHtAt(kk, g, NOW), refB = bmiRefAt(g, NOW);
    /* 身長は、端が切れない正規分布から引く。上限は設けない（2mを超える選手も、
       きわめて小さい確率で出うる）。下限は160cm（下回ったぶんは、下限のすぐ上にばらけさせる） */
    const zt = Math.sqrt(-2 * Math.log(1 - RNG.rand())) * Math.cos(2 * Math.PI * RNG.rand());
    const cap = htProfile.cap;
    let ht = refH + posHt(posKey) - HT_SHIFT + zt * htProfile.sd * (zt > 0 ? (RNG.rand() < HT_UP_WIDE_P ? HT_UP_WIDE_SD : HT_UP_SD) : HT_DOWN_SD);
    if (ht < HT_MIN) ht = HT_MIN + RNG.rand() * 2;     // 下限を下回ったぶんは、下限のすぐ上にばらけさせる
    if (ht > cap) ht = cap - RNG.rand() * 3;          // 上限をこえたぶんは、上限のすぐ下にばらけさせる
    const bmi = refB + posBmi(posKey) + RNG.norm(0, 2.0 / SCALE);
    const wt = bmi * Math.pow(ht / 100, 2);
    const r = RNG.rand();
    return {
      ht: Math.round(ht * 10) / 10,
      htCap: cap,
      wt: Math.round(wt * 10) / 10,
      phys: RNG.clamp(RNG.gauss() * PHYS_SD, -2.6, 2.6),
      htType: r < 0.25 ? -1 : (r < 0.75 ? 0 : 1),
      htSpurt: RNG.rand() < HT_SPURT.p
        ? { after: Math.floor(RNG.rand() * ((3 - g) * 12 + 13)), amt: HT_SPURT.min + RNG.rand() * (HT_SPURT.max - HT_SPURT.min) } : null,
      wtTrend: RNG.clamp(0.3 + RNG.gauss() * 0.8, -1.5, 1.8),
      wtResp: RNG.clamp(0.8 + RNG.gauss() * 0.5, -0.2, 1.4),
      growth: rollGrowth(kk, (ht - refH) / HT_SD),
      tilt: rollTilt(kk, (ht - refH) / HT_SD),
    };
  }

  function setParts(p, parts) {
    p.ht = parts.ht; p.wt = parts.wt; p.phys = parts.phys;
    p.hv = 3; p.refAdj = 0; p.dv = 2;
    p.htCap = parts.htCap || HT_HARD_CAP;
    p.htType = parts.htType; p.wtTrend = parts.wtTrend; p.wtResp = parts.wtResp;
    p.tilt = parts.tilt || null;
    p.bodyT = NOW; p.bodyLog = []; p.bodyV = BODY_VER;
    p.hz0 = hz(p); p.wref = 2;
    p.htSpurt = parts.htSpurt ? { t0: p.bodyT + parts.htSpurt.after, len: HT_SPURT.len, per: parts.htSpurt.amt / HT_SPURT.len } : null;
    p.bw = null; giveGrowth(p, parts.growth);
    p.ind = null; p.cap0 = null; p.capBT = null; p.capUp = {}; giveTraits(p);
    p.zW0 = zW(p); p.zWs = p.zW0;
  }

  /** 選手に身体をつけて、入部時の補正を能力に足す */
  function attach(p, parts) {
    setParts(p, parts);
    p.bodyOff = {}; p.bodyAcc = {};
    applyChange(p);
    if (p.kind === 'pitcher' && p.velo != null) p.velo = stat(p, 'velo', p.velo);   // 体格に合わない球速は、ここで抑える
    return p;
  }

  /** 身体の効きを、能力にそろえる。「新しい補正 − すでに足した補正」だけを足す
      （同じ補正を二重に足さない）。端数は選手ごとに溜めておく。
      戻り値は、このとき実際に変わった能力 { key: 増減 } */
  function applyChange(p, mult) {
    const gain = mult == null ? 1 : mult;
    if (!p.bodyOff) { p.bodyOff = {}; p.bodyAcc = {}; }
    const changed = {};
    if (p.fixedBody) return changed;           // 体格が変わらない選手（熊）は、体格による補正を受けない
    statKeysOf(p).forEach((key) => {
      if (p[key] == null) return;
      const target = offset(p, key);
      const done = p.bodyOff[key] || 0;
      let d = (target - done) * gain;
      if (gain > 1) {
        /* 月ごとの体格の変化は、1か月に上がるのは多くて4、下がるのは多くて2まで。
           残りは次の月以降に持ち越す（体重のぶれで能力が急に大きく動かないように）。
           背が低い選手は体格での伸びが小さく、背が高い選手は大きい（入部時の身長の高さで決まる） */
        const hf = RNG.clamp(1 + 0.15 * (p.hz0 == null ? 0 : p.hz0), 0.7, 1.3);
        const sc = d > 0 ? hf : 1;
        let step = Math.max(-1, Math.min(4 * sc, d * sc));
        /* 下がる月は、毎月は下がらない（球速は下がりにくい）。下がる分は持ち越され、
           次の月に体重が戻れば、そのまま消える。ずっと下がり続けることは少ない */
        if (step < 0) {
          if (!p.bodyDown) p.bodyDown = {};
          /* 前の月に下がっていたら、続けて下がることはまれ（上がったり下がったりに見えるように） */
          const base = key === 'velo' ? 0.3 : 0.5;
          if (RNG.chance(p.bodyDown[key] ? base * 0.35 : base)) p.bodyDown[key] = true;
          else { step = 0; p.bodyDown[key] = false; }
        } else if (p.bodyDown) p.bodyDown[key] = false;
        p.bodyOff[key] = done + step / (gain * sc);
        d = step;
      } else p.bodyOff[key] = target;
      p.bodyAcc[key] = (p.bodyAcc[key] || 0) + d;
      const whole = Math.round(p.bodyAcc[key]);
      if (whole === 0) return;
      p.bodyAcc[key] -= whole;
      const before = p[key];
      p[key] = stat(p, key, p[key] + whole);
      /* 体格で上がっても、その能力の上限は超えない（すでに上限を超えているぶんは動かさない） */
      if (whole > 0 && p.cap0) p[key] = Math.max(before, Math.min(p[key], Math.floor(capOf(p, key))));
      if (p[key] !== before) changed[key] = p[key] - before;
    });
    return changed;
  }

  /** 古い保存データの選手に、身体を補う。能力は変えない
      （いまの能力にはすでに補正が入っていることにする）。 */
  function ensure(p) {
    if (!p) return p;
    /* 以前は体格が変わらなかった熊も、ほかの選手と同じように体格が変わるようにした。
       古い保存データの熊は、いまの体格からの変化だけが能力に効くよう、ここで直す */
    if (p.fixedBody) {
      delete p.fixedBody;
      p.bodyV = BODY_VER;
      if (p.bodyT == null) p.bodyT = NOW;
      p.zW0 = zW(p); p.zWs = p.zW0;
      p.bodyOff = {}; p.bodyAcc = {};
      STAT_KEYS.forEach((key) => { if (p[key] != null) p.bodyOff[key] = offset(p, key); });
    }
    /* 古い基準の選手は、基準との差（標準化した値）をそのまま新しい基準に移して、
       身長・体重を直す。能力は動かさない */
    let migrated = false;
    if (p.ht != null && p.bodyV !== BODY_VER) {
      migrated = true;
      if (!p.fixedBody) {
        const old = OLD_REFS[p.bodyV || 1] || OLD_REFS[1];
        const k = SCALE / old.scale;
        const pos = posOf(p.grade, tOf(p));
        const kind = kindOf(p);
        const z = (p.ht - interp(old.ht[kind], pos)) / old.htSd;
        const bmiOld = p.wt / Math.pow(p.ht / 100, 2);
        const zb = (bmiOld - interp(old.bmi, pos)) / old.bmiSd;
        const ht0 = p.ht, wt0 = p.wt;
        p.ht = Math.round((interp(HT_REF[kind], pos) + z * HT_SD) * 10) / 10;
        p.wt = Math.round((interp(BMI_REF, pos) + zb * BMI_SD) * Math.pow(p.ht / 100, 2) * 10) / 10;
        if (p.initial && p.initial.ht != null) {
          p.initial.ht = Math.round((p.ht - (ht0 - p.initial.ht) * k) * 10) / 10;
          p.initial.wt = Math.round((p.wt - (wt0 - p.initial.wt) * k) * 10) / 10;
        }
        (p.bodyLog || []).forEach((e) => { e.dh = Math.round(e.dh * k * 10) / 10; e.dw = Math.round(e.dw * k * 10) / 10; });
        p.zW0 = zW(p); p.zWs = p.zW0;
      }
      p.bodyV = BODY_VER;
    }
    /* 投手と野手の身長の基準をそろえた（hv 2）。それ以前に作られた投手は、
       以前の基準（2cm高い）のまま評価する。移行（上の migrated）した選手は、基準ごと直してあるので不要 */
    if (p.ht != null && p.dv == null) p.dv = 1;      // 体格の効き方を調整する前に作られた選手は、これまでの効き方のまま
    if (p.ht != null && p.hv !== 3) {
      if (migrated) p.refAdj = 0;
      else if (p.hv === 2) p.refAdj = -HT_SHIFT_NEW;       // 投手も野手も同じ基準だったころ
      else p.refAdj = (p.kind === 'pitcher' ? REF_ADJ_OLD_PITCHER : 0) - HT_SHIFT_NEW;
      p.hv = 3;
    }
    /* 体重の基準を軽くした（wref 2）。それ以前に作られた選手は、基準が動いたぶんだけ
       入部時の標準との差（zW0）をずらして、能力が勝手に動かないようにする */
    if (p.ht != null && p.wref !== 2) {
      if (!migrated && p.wref == null && p.zW0 != null) {
        const posNow = posOf(p.grade, tOf(p));
        const zOld = (bmiOf(p) - interp(BMI_REF_PREV, posNow)) / BMI_SD;
        p.zW0 += zW(p) - zOld; p.zWs = zW(p);
      }
      p.wref = 2;
    }
    if (p.ht != null && p.ht > HT_HARD_CAP) { p.ht = HT_HARD_CAP; p.htCap = HT_HARD_CAP; }     // 古い保存データの、並外れて高い選手
    if (p.fixedBody && p.bodyT == null) p.bodyT = NOW;
    if (p.ht == null) {
      setParts(p, roll(p.kind, p.pos, p.grade));
      p.bodyOff = {}; p.bodyAcc = {};
      STAT_KEYS.forEach((key) => { if (p[key] != null) p.bodyOff[key] = offset(p, key); });
    }
    if (p.bodyT == null) p.bodyT = NOW;
    if (!p.bodyLog) p.bodyLog = [];
    if (p.bw == null && !p.fixedBody) giveGrowth(p);     // 古い保存データの選手にも体づくりの型を付ける
    if (p.ht != null) { giveTraits(p); if (!p.cap0) makeCaps(p); }     // 古い保存データの選手にも、個体差と上限を付ける
    return p;
  }

  /* ---------- 月が進む ---------- */

  /* 体重の季節の動き（その月に入るときの増減の平均 kg）。
     冬（12〜3月）は体づくりの時期で増えやすく、個人差も大きい。夏（7・8月）は落ちやすい */
  const WT_SEASON = { 12: 0.30, 1: 0.30, 2: 0.30, 3: 0.25, 7: -0.35, 8: -0.35 };
  const WINTER = { 12: 1, 1: 1, 2: 1, 3: 1 };

  const r1 = (v) => Math.round(v * 10) / 10;

  /** 体格はそのままで、身のこなしがよくなって能力が上がる（体格のわりに能力が低い選手だけ）。
      身長・体重・身体能力のどれかが平均より良いのに、能力が低めの選手に、ときどき起こる。
      戻り値は { key, d }（起きなかったときは null） */
  function bodyKnack(p) {
    if (p.fixedBody || p.kind == null) return null;
    const good = pz(p) + 0.5 * Math.max(0, hz(p)) + 0.3 * Math.max(0, zW(p));
    if (good < 0.6 || !RNG.chance(Math.min(0.12, 0.03 + 0.04 * (good - 0.6)))) return null;
    const keys = p.kind === 'pitcher' ? ['velo', 'control', 'stamina'] : ['meet', 'power', 'speed', 'arm', 'field', 'catch'];
    const low = keys.filter((k) => p[k] != null && (k === 'velo' ? p[k] < 130 : p[k] < 45));
    if (!low.length) return null;
    const key = RNG.pick(low);
    const before = p[key];
    p[key] = stat(p, key, before + (key === 'velo' ? RNG.range(2, 4) : RNG.range(1, 3)));
    return p[key] === before ? null : { key, d: p[key] - before };
  }

  /** 毎月の練習で、体格が変わらなくても少しずつ上がる技術の伸び。
      ひとつの能力が1か月に上がるのは+1まで。伸びやすい能力ほど上がりやすく、上限は超えない */
  const PRACTICE_RATE = 0.1;
  function practiceGrowth(p, changed) {
    statKeysOf(p).forEach((key) => {
      if (p[key] == null) return;
      const rate = key === 'velo' ? PRACTICE_RATE * 0.7 : PRACTICE_RATE;
      const gen = isGenius(p, key);     // 天才の能力は、日々の伸びも起きやすい（ふつうの頭打ちを超える）
      if (!RNG.chance(Math.min(gen ? 0.55 : 0.3, rate * statRate(key) * RNG.clamp(ease(p, key), 0.6, gen ? 5 : 2)))) return;
      if (p.cap0 && p[key] >= Math.floor(capOf(p, key))) return;
      const before = p[key];
      p[key] = stat(p, key, before + 1);
      if (p[key] !== before) changed[key] = (changed[key] || 0) + (p[key] - before);
    });
    /* 投手は、低い確率で変化球も1つ上がる（1か月あたり1.5%。2026-12 に少しだけ足した） */
    if (p.kind === 'pitcher' && Array.isArray(p.pitches) && RNG.chance(0.015)) {
      const rm = p.pitches.filter((q) => q.level < 7);
      if (rm.length) {
        const q = RNG.pick(rm);
        q.level += 1;
        changed['pitch:' + q.name] = (changed['pitch:' + q.name] || 0) + 1;
      }
    }
    /* 野手は、日々の成長で弾道も上がることがある。パワーが高いほど、背が高いほど上がりやすい
       （目安：ふつうの選手で1年に0.4ほど、パワーA・185cmくらいの選手で1年に1ほど） */
    if (p.kind !== 'pitcher' && p.traj != null && p.traj < 4) {
      const sc = 0.6 * ((p.power || 0) - 50) / 30 + 0.4 * ((p.ht || 172) - 172) / 8;
      if (RNG.chance(Math.min(0.2, TRAJ_RATE.c0 * Math.exp(TRAJ_RATE.k * sc)))) {
        p.traj += 1;
        changed.traj = (changed.traj || 0) + 1;
      }
    }
  }

  /** 1か月進める（その月に入るときの変化）。4月に入るときは、学年が上がった
      あとで呼ぶ（その前の学年ぶんの伸びを数える）。履歴に1件残す */
  function stepMonth(p) {
    ensure(p);
    if (p.fixedBody) { p.bodyT += 1; return p; }
    const to = p.bodyT + 1, mo = monthOf(to);
    const g = Math.min(3, Math.max(1, p.grade || 1));
    const gEff = mo === 4 ? Math.max(1, g - 1) : g;
    const bw = p.bw != null ? p.bw : 1, bh = p.bh != null ? p.bh : 1;     // 体づくりの型
    const grow = Math.max(0, (HT_GROW[gEff] != null ? HT_GROW[gEff] : 0.3) * HT_TYPE_FACTOR[String(p.htType || 0)] * bh / 12 + RNG.norm(0, 0.05));
    const htOld = p.ht, wtOld = p.wt;
    const h0 = htOld / 100;
    const sp = p.htSpurt, spurt = sp && to > sp.t0 && to <= sp.t0 + sp.len ? sp.per : 0;     // ごくまれな急成長の1年間
    p.ht = Math.min(htOld + grow * htGrowEase(htOld) + spurt, Math.max(htOld, HT_HARD_CAP));     // 190cmを超えると伸びにくい（195cmでほぼ止まる）
    const h1 = p.ht / 100;
    /* 標準の体格の変化（学年が上がるぶん＋身長が伸びたぶん） */
    const posNew = posOf(g, to);
    const oldExp = interp(BMI_REF, Math.max(0, posNew - 1 / 12)) * h0 * h0;
    const expNow = interp(BMI_REF, posNew) * h1 * h1;
    const winter = WINTER[mo] ? 1 : 0;
    const dw = (expNow - oldExp) * 0.9 + SCALE * bw * (0.10 * (p.wtTrend || 0) * (1 + winter * 1.5) +
      (WT_SEASON[mo] || 0) + RNG.norm(0, winter ? 0.75 : 0.35) * (1 + winter * 0.25 * Math.abs(p.wtTrend || 0)));
    p.wt = RNG.clamp(wtOld + dw, 48 * SCALE, Math.max(125 * SCALE, wtOld));      // 熊のように125kgを超える選手は、そこから下限だけ守る
    p.bodyT = to;
    p.zWs = p.zWs == null ? zW(p) : 0.75 * p.zWs + 0.25 * zW(p);
    const changed = applyChange(p, p.kind === 'pitcher' ? BODY_GAIN_PIT : BODY_GAIN);
    const knack = bodyKnack(p);
    if (knack) changed[knack.key] = (changed[knack.key] || 0) + knack.d;
    practiceGrowth(p, changed);
    /* 特訓で伸びた分は、特訓から次の大会までの月に、均等にばらけさせて履歴に載せる */
    if (p.gainPlan && p.gainPlan[to]) {
      Object.keys(p.gainPlan[to]).forEach((k) => { changed[k] = (changed[k] || 0) + p.gainPlan[to][k]; });
      delete p.gainPlan[to];
    }
    /* 月が変わるときの変化は、いま終わった月（to - 1）の行に載せる。
       「9月の成果」の変化は、履歴でも9月の行に出る（10月の行ではない）。
       その月に試合などの行がすでにあれば、同じ行にまとめる */
    const ended = to - 1;
    const logDh = r1(r1(p.ht) - r1(htOld)), logDw = r1(r1(p.wt) - r1(wtOld));
    const last = p.bodyLog.length ? p.bodyLog[p.bodyLog.length - 1] : null;
    if (last && last.t === ended) {
      last.dh = r1((last.dh || 0) + logDh); last.dw = r1((last.dw || 0) + logDw);
      if (!last.s) last.s = {};
      Object.keys(changed).forEach((k) => { last.s[k] = (last.s[k] || 0) + changed[k]; });
    } else {
      p.bodyLog.push({ t: ended, dh: logDh, dw: logDw, s: changed });
    }
    return p;
  }

  /* ---------- 成長履歴に載せる、体格以外の成長 ---------- */

  /** 成長の種類を、履歴の見出しにするためのキーにする（変化球は「pitch:名前」） */
  function logKey(key, label) { return key === 'pitch' || key === 'newpitch' ? 'pitch:' + label : key; }

  /** その月（いまの月）の履歴の行に、成長を足す（試合での成長・覚醒など） */
  function noteGrowth(p, ups) {
    if (!p) return;
    ensure(p);
    const list = (ups || []).filter((u) => u.amount && u.key !== 'apt');
    if (!list.length) return;
    let e = p.bodyLog.length ? p.bodyLog[p.bodyLog.length - 1] : null;
    if (!e || e.t !== p.bodyT) { e = { t: p.bodyT, dh: 0, dw: 0, s: {} }; p.bodyLog.push(e); }
    if (!e.s) e.s = {};
    list.forEach((u) => { const k = logKey(u.key, u.label); e.s[k] = (e.s[k] || 0) + u.amount; });
  }

  /** 特訓での成長を預かる。次に月が進むとき、その期間に均等にばらけさせて履歴へ載せる */
  function noteTraining(p, key, label, amount) {
    if (!p || !amount) return;
    if (!p.gainQueue) p.gainQueue = [];
    p.gainQueue.push({ k: logKey(key, label), a: amount });
  }

  /** 預かった特訓の成長を、これから進む月（bodyT+1〜target）に1ずつ順番に配る */
  function planGains(p, target) {
    if (!p.gainQueue || !p.gainQueue.length) return;
    const n = target - p.bodyT;
    if (n <= 0) {
      /* 月が進まないときは、いまの月に載せる */
      noteGrowth(p, p.gainQueue.map((g) => ({ key: g.k, label: '', amount: g.a })));
      p.gainQueue = [];
      return;
    }
    if (!p.gainPlan) p.gainPlan = {};
    p.gainQueue.forEach((g) => {
      const months = RNG.shuffle(Array.from({ length: n }, (_, i) => p.bodyT + 1 + i));
      const unit = g.a > 0 ? 1 : -1;
      for (let i = 0; i < Math.abs(g.a); i++) {
        const m = months[i % n];
        const row = p.gainPlan[m] || (p.gainPlan[m] = {});
        row[g.k] = (row[g.k] || 0) + unit;
      }
    });
    p.gainQueue = [];
  }

  /** 選手たちを、target の月まで1か月ずつ進める（すでに過ぎていれば何もしない） */
  function advanceTo(players, target) {
    players.forEach((p) => {
      if (!p) return;
      ensure(p);
      planGains(p, target);
      let guard = 0;
      while (p.bodyT < target && guard++ < 60) stepMonth(p);
    });
    if (target > NOW) NOW = target;
  }

  /** 体重を直接変える（テスト・将来の「増量」練習用） */
  function setWeight(p, kg) {
    ensure(p);
    p.wt = Math.round(RNG.clamp(kg, 40, 140) * 10) / 10;
    applyChange(p);
    return p;
  }

  /** 画面に出す文字（公開情報だけ） */
  function label(p) {
    if (!p || p.ht == null) return '';
    return '身長 ' + Math.round(p.ht) + 'cm　体重 ' + Math.round(p.wt) + 'kg';
  }

  return {
    statRate, _statRate: STAT_RATE, _trajRate: TRAJ_RATE,
    _htSpurt: HT_SPURT,    // 調整・確認用（ゲームの中では使わない）
    STAT_KEYS, DIR_H, HT_SD, OFF_K, VELO_K, GM_K,
    roll, attach, applyChange, ensure, stepMonth, advanceTo, setWeight, label,
    noteGrowth, noteTraining, setNow, now, monthIdx, monthOf, yearOf, START_YEAR, rollTilt,
    idxOf, idxHeight, idxPhys, offset, heightPhysOffset, weightOffset, gm, ceil,
    hz, pz, zW, bmiOf, refHt,
    setHtProfile, isGenius, geniusLabel, stat, GENIUS_LABEL, veloCap, veloLimit, VELO_MAX,
    ease, capOf, room, capUp, makeCaps, giveTraits, indF,
  };
})();
