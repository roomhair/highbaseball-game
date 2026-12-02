// アイコン案を描いて、1024px の PNG と、並べた見本を作る
// 使い方: node make-ideas.cjs <NotoSansJP.ttf> <NotoSerifJP.ttf> <出力フォルダ>
const { chromium } = require('/opt/node22/lib/node_modules/playwright');
const fs = require('fs'); const path = require('path');
const [sansF, serifF, out] = process.argv.slice(2);
const sans = fs.readFileSync(sansF).toString('base64'), serif = fs.readFileSync(serifF).toString('base64');
const FONTS = `@font-face{font-family:S;src:url(data:font/ttf;base64,${sans})}@font-face{font-family:M;src:url(data:font/ttf;base64,${serif})}`;

// 野球のボール（中心 cx,cy・半径 r）
const ball = (cx, cy, r, rot = 0, opt = {}) => {
  const st = opt.stitch || '#d62828', w = r * 0.045;
  const arc = (s) => `M ${cx + s * r * 0.62} ${cy - r * 0.78} Q ${cx + s * r * 0.18} ${cy} ${cx + s * r * 0.62} ${cy + r * 0.78}`;
  return `<g transform="rotate(${rot} ${cx} ${cy})">
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="${opt.fill || '#fbfaf6'}" stroke="${opt.edge || 'rgba(0,0,0,.18)'}" stroke-width="${r * 0.03}"/>
    ${[-1, 1].map((s) => `<path d="${arc(s)}" fill="none" stroke="${st}" stroke-width="${w * 0.7}"/>
      <path d="${arc(s)}" fill="none" stroke="${st}" stroke-width="${w * 3.2}" stroke-dasharray="${w * 0.9} ${w * 2.4}" stroke-linecap="round"/>`).join('')}
  </g>`;
};
const svg = (inner, defs = '') => `<svg width="1024" height="1024" viewBox="0 0 1024 1024" xmlns="http://www.w3.org/2000/svg"><defs>${defs}</defs>${inner}</svg>`;

const ideas = [
  { id: '01', name: '「奪」一文字', note: 'ゲームの核の「強奪」を、1文字で強く。小さくても遠くからでも分かる', html: svg(`
    <rect width="1024" height="1024" fill="url(#g)"/>
    ${[...Array(9)].map((_, i) => `<rect x="${-200 + i * 150}" y="-100" width="40" height="1300" fill="rgba(255,255,255,.06)" transform="rotate(25 512 512)"/>`).join('')}
    <text x="500" y="735" text-anchor="middle" font-family="S" font-weight="900" font-size="640" fill="#fff" style="paint-order:stroke" stroke="#7a0000" stroke-width="18">奪</text>
    ${ball(800, 790, 125, -20)}`,
    `<linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e53935"/><stop offset="1" stop-color="#8e0000"/></linearGradient>`) },

  { id: '02', name: '強奪の判子', note: '強奪に成功したときの演出（判子）をそのままアイコンに。和の雰囲気', html: svg(`
    <rect width="1024" height="1024" fill="#f3ead6"/>
    ${[...Array(30)].map((_, i) => `<line x1="0" y1="${i * 36}" x2="1024" y2="${i * 36 + 12}" stroke="rgba(120,90,40,.05)" stroke-width="6"/>`).join('')}
    <g transform="rotate(-12 512 512)" opacity=".93">
      <circle cx="512" cy="512" r="380" fill="none" stroke="#c62828" stroke-width="34"/>
      <circle cx="512" cy="512" r="330" fill="none" stroke="#c62828" stroke-width="12"/>
      <text x="512" y="610" text-anchor="middle" font-family="M" font-weight="900" font-size="300" fill="#c62828" letter-spacing="-10">強奪</text>
      <text x="512" y="760" text-anchor="middle" font-family="M" font-weight="900" font-size="78" fill="#c62828" letter-spacing="20">高校野球</text>
      <text x="512" y="360" text-anchor="middle" font-family="M" font-weight="900" font-size="70" fill="#c62828">★</text>
    </g>`) },

  { id: '03', name: '野球帽', note: '高校球児の帽子。紺に黄色の「強」で、校章のように', html: svg(`
    <rect width="1024" height="1024" fill="url(#sky)"/>
    <ellipse cx="512" cy="880" rx="430" ry="70" fill="rgba(0,0,0,.15)"/>
    <path d="M 200 640 Q 200 240 512 230 Q 824 240 824 640 Z" fill="url(#cap)"/>
    <path d="M 512 232 L 512 640" stroke="rgba(255,255,255,.12)" stroke-width="10"/>
    <path d="M 340 260 Q 300 450 296 640 M 684 260 Q 724 450 728 640" stroke="rgba(255,255,255,.1)" stroke-width="8" fill="none"/>
    <circle cx="512" cy="236" r="26" fill="#14285e"/>
    <path d="M 150 640 Q 512 600 874 640 Q 960 700 900 760 Q 512 690 124 760 Q 70 700 150 640 Z" fill="#0d1d4a"/>
    <text x="512" y="545" text-anchor="middle" font-family="S" font-weight="900" font-size="260" fill="#ffd54a" stroke="#fff" stroke-width="10" style="paint-order:stroke">強</text>`,
    `<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7cc4ff"/><stop offset="1" stop-color="#2f86e0"/></linearGradient>
     <linearGradient id="cap" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2a4596"/><stop offset="1" stop-color="#13265c"/></linearGradient>`) },

  { id: '04', name: '背番号1', note: 'エースの背番号。ユニフォームの背中で「チームの主役」を表す', html: svg(`
    <rect width="1024" height="1024" fill="url(#fld)"/>
    ${[...Array(8)].map((_, i) => `<rect x="0" y="${i * 128}" width="1024" height="64" fill="rgba(255,255,255,.04)"/>`).join('')}
    <path d="M 300 150 L 420 120 Q 512 175 604 120 L 724 150 L 900 300 L 810 410 L 730 360 L 730 900 L 294 900 L 294 360 L 214 410 L 124 300 Z" fill="#fbfbf7" stroke="#0b1d46" stroke-width="16"/>
    ${[...Array(9)].map((_, i) => `<line x1="${330 + i * 45}" y1="160" x2="${330 + i * 45}" y2="895" stroke="rgba(11,29,70,.12)" stroke-width="6"/>`).join('')}
    <text x="512" y="380" text-anchor="middle" font-family="S" font-weight="900" font-size="64" fill="#0b1d46" letter-spacing="4">GODATSU</text>
    <text x="512" y="800" text-anchor="middle" font-family="S" font-weight="900" font-size="440" fill="#0b1d46" stroke="#f2b705" stroke-width="18" style="paint-order:stroke">1</text>`,
    `<linearGradient id="fld" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2e9e57"/><stop offset="1" stop-color="#14632f"/></linearGradient>`) },

  { id: '05', name: 'ランクS', note: 'ゲームの能力の評価（F〜S）から。最高の「S」で、育成の目標を表す', html: svg(`
    <rect width="1024" height="1024" fill="url(#bg5)"/>
    ${[...Array(12)].map((_, i) => `<path d="M512 512 L ${512 + 900 * Math.cos(i * Math.PI / 6)} ${512 + 900 * Math.sin(i * Math.PI / 6)} L ${512 + 900 * Math.cos(i * Math.PI / 6 + .18)} ${512 + 900 * Math.sin(i * Math.PI / 6 + .18)} Z" fill="rgba(255,215,90,.07)"/>`).join('')}
    <g transform="rotate(-6 512 512)">
      <rect x="250" y="150" width="524" height="724" rx="56" fill="#0e1a3d" stroke="url(#gold)" stroke-width="26"/>
      <text x="512" y="660" text-anchor="middle" font-family="S" font-weight="900" font-size="520" fill="url(#gold)">S</text>
      <text x="512" y="800" text-anchor="middle" font-family="S" font-weight="900" font-size="76" fill="#fff" letter-spacing="6">強奪高校野球</text>
      ${ball(700, 250, 62, 15)}
    </g>`,
    `<linearGradient id="bg5" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3b1e7a"/><stop offset="1" stop-color="#120a33"/></linearGradient>
     <linearGradient id="gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff2a8"/><stop offset=".5" stop-color="#f6c33c"/><stop offset="1" stop-color="#b9780a"/></linearGradient>`) },

  { id: '06', name: '奪い取る矢印', note: 'ボール（選手）を、ぐるっと回る矢印が引き寄せる。「引き抜き」を形で', html: svg(`
    <rect width="1024" height="1024" fill="url(#bg6)"/>
    <path d="M 512 150 A 362 362 0 1 1 170 400" fill="none" stroke="#ffd54a" stroke-width="80" stroke-linecap="round"/>
    <path d="M 95 330 L 250 300 L 200 470 Z" fill="#ffd54a"/>
    ${ball(512, 512, 230, 25)}`,
    `<radialGradient id="bg6" cx=".5" cy=".45" r=".7"><stop offset="0" stop-color="#1f5fbf"/><stop offset="1" stop-color="#0a1f4d"/></radialGradient>`) },

  { id: '07', name: 'スコアボード', note: '球場の電光掲示板。「強奪」の文字が光る、大会の高揚感', html: svg(`
    <rect width="1024" height="1024" fill="#0c3b1f"/>
    <rect x="70" y="150" width="884" height="724" rx="36" fill="#111" stroke="#3b3b3b" stroke-width="16"/>
    ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n, i) => `<text x="${150 + i * 90}" y="250" text-anchor="middle" font-family="S" font-weight="700" font-size="48" fill="#9a9a9a">${n}</text>`).join('')}
    ${['0', '1', '0', '0', '3', '0', '2', '', ''].map((n, i) => `<text x="${150 + i * 90}" y="330" text-anchor="middle" font-family="S" font-weight="900" font-size="60" fill="#ffd400">${n}</text>`).join('')}
    <line x1="100" y1="370" x2="924" y2="370" stroke="#333" stroke-width="6"/>
    <text x="512" y="700" text-anchor="middle" font-family="S" font-weight="900" font-size="300" fill="#ffe34d" filter="url(#glow)">強奪</text>
    <text x="512" y="820" text-anchor="middle" font-family="S" font-weight="900" font-size="70" fill="#fff" letter-spacing="14">高校野球</text>`,
    `<filter id="glow"><feGaussianBlur stdDeviation="10" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>`) },

  { id: '08', name: 'ダイヤモンド', note: '上から見た野球場。文字なしで、どの大きさでもすっきり見える', html: svg(`
    <rect width="1024" height="1024" fill="url(#gr)"/>
    ${[...Array(8)].map((_, i) => `<path d="M ${-300 + i * 220} 1100 L ${200 + i * 220} -100" stroke="rgba(255,255,255,.05)" stroke-width="80"/>`).join('')}
    <path d="M 512 980 L 140 608 A 526 526 0 0 1 884 608 Z" fill="none"/>
    <g transform="translate(512 660) rotate(45)">
      <rect x="-250" y="-250" width="500" height="500" fill="#c98a4b"/>
      <rect x="-190" y="-190" width="380" height="380" fill="#3aa65a"/>
      ${[[-250, -250], [250, -250], [250, 250]].map(([x, y]) => `<rect x="${x - 28}" y="${y - 28}" width="56" height="56" fill="#fff"/>`).join('')}
      <circle cx="0" cy="0" r="48" fill="#c98a4b"/>
    </g>
    <path d="M 512 1010 L 482 980 L 512 950 L 542 980 Z" fill="#fff"/>
    <path d="M 512 900 Q 700 300 860 210" fill="none" stroke="#ffd54a" stroke-width="16" stroke-dasharray="4 26" stroke-linecap="round"/>
    ${ball(860, 200, 95, 20)}`,
    `<linearGradient id="gr" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2fae5c"/><stop offset="1" stop-color="#18753a"/></linearGradient>`) },

  { id: '09', name: '筆文字「強奪」', note: '縦書きの力強い文字と朱の印。部活の熱さと和の重み', html: svg(`
    <rect width="1024" height="1024" fill="url(#wa)"/>
    <text x="560" y="470" text-anchor="middle" font-family="M" font-weight="900" font-size="400" fill="#111">強</text>
    <text x="560" y="880" text-anchor="middle" font-family="M" font-weight="900" font-size="400" fill="#111">奪</text>
    <rect x="130" y="700" width="160" height="210" rx="14" fill="#c62828"/>
    <text x="210" y="790" text-anchor="middle" font-family="M" font-weight="900" font-size="78" fill="#fbe9d0">野</text>
    <text x="210" y="880" text-anchor="middle" font-family="M" font-weight="900" font-size="78" fill="#fbe9d0">球</text>
    ${ball(210, 250, 90, -15, { fill: '#fffaf0' })}`,
    `<linearGradient id="wa" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f7e7b8"/><stop offset="1" stop-color="#e6c983"/></linearGradient>`) },

  { id: '10', name: 'ボールに「強」', note: '大きなボールに一文字。黄色の放射線で明るく、目に飛び込む', html: svg(`
    <rect width="1024" height="1024" fill="#ffcf33"/>
    ${[...Array(16)].map((_, i) => `<path d="M512 512 L ${512 + 1000 * Math.cos(i * Math.PI / 8)} ${512 + 1000 * Math.sin(i * Math.PI / 8)} L ${512 + 1000 * Math.cos(i * Math.PI / 8 + .2)} ${512 + 1000 * Math.sin(i * Math.PI / 8 + .2)} Z" fill="rgba(255,140,0,.25)"/>`).join('')}
    ${ball(512, 512, 380, 0)}
    <circle cx="512" cy="512" r="215" fill="#fbfaf6"/>
    <text x="512" y="628" text-anchor="middle" font-family="S" font-weight="900" font-size="320" fill="#0b1d46">強</text>`) },
];

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1024, height: 1024 } });
  for (const it of ideas) {
    await p.setContent(`<style>${FONTS}body{margin:0}</style>${it.html}`);
    await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(150);
    await p.screenshot({ path: path.join(out, `idea-${it.id}.png`), clip: { x: 0, y: 0, width: 1024, height: 1024 } });
  }
  // 見本：ホーム画面の形（角丸）で、大・中・小
  const cells = ideas.map((it) => {
    const d = fs.readFileSync(path.join(out, `idea-${it.id}.png`)).toString('base64');
    return `<div class="c"><div class="row"><img src="data:image/png;base64,${d}" style="width:220px;height:220px">
      <div class="small"><img src="data:image/png;base64,${d}" style="width:120px;height:120px"><img src="data:image/png;base64,${d}" style="width:60px;height:60px"></div></div>
      <b>${it.id}. ${it.name}</b><p>${it.note}</p></div>`;
  }).join('');
  const sheet = await b.newPage({ viewport: { width: 1180, height: 400 } });
  await sheet.setContent(`<style>${FONTS}body{margin:0;padding:30px;background:#e9edf3;font-family:S}
    .g{display:grid;grid-template-columns:1fr 1fr;gap:28px}.c{background:#fff;border-radius:20px;padding:22px}
    .row{display:flex;gap:22px;align-items:flex-end}.small{display:flex;flex-direction:column;gap:14px;align-items:flex-start;padding:14px;background:#1c2233;border-radius:16px}
    img{border-radius:22.37%;display:block}b{display:block;margin-top:14px;font-size:26px;color:#0b1d46}p{margin:6px 0 0;font-size:19px;color:#445;line-height:1.5}</style>
    <div class="g">${cells}</div>`);
  await sheet.evaluate(() => document.fonts.ready); await sheet.waitForTimeout(300);
  await sheet.screenshot({ path: path.join(out, 'ideas-sheet.png'), fullPage: true });
  await b.close(); console.log('ok');
})();
