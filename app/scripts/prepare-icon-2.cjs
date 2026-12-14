// スクリーンショットのアイコン（角丸のカードの上に絵）から、絵の部分だけを切り出し、
// カードと同じ地の色の 1024px 正方形の中央に置く（角の丸めは iOS がやるので、四角のまま）
// 使い方: node scripts/prepare-icon-2.cjs assets/icon-source-2.jpg assets/icon-prepared.png [占める割合 0.82]
const { chromium } = require('/opt/node22/lib/node_modules/playwright');
const fs = require('fs');
(async () => {
  const [src, out, fillArg] = process.argv.slice(2);
  const b = await chromium.launch(); const p = await b.newPage();
  const res = await p.evaluate(async ({ d, fill }) => {
    const img = new Image(); img.src = 'data:image/jpeg;base64,' + d; await img.decode();
    const W = img.width, H = img.height;
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d'); x.drawImage(img, 0, 0);
    const D = x.getImageData(0, 0, W, H).data;
    // カード：中央の行・列で、地の灰色（245）より明るい範囲
    const bright = (i, j) => { const k = (j * W + i) * 4; return D[k] + D[k + 1] + D[k + 2] > 744; };
    const cy = Math.round(H / 2), cx = Math.round(W / 2);
    let L = 0; while (!bright(L, cy)) L++; let R = W - 1; while (!bright(R, cy)) R--;
    let T = 0; while (!bright(cx, T)) T++; let B = H - 1; while (!bright(cx, B)) B--;
    // カードの地の色（左上の内側の平均）
    let s = [0, 0, 0], n = 0;
    for (let j = T + 120; j < T + 160; j++) for (let i = L + 120; i < L + 160; i++) { const k = (j * W + i) * 4; s[0] += D[k]; s[1] += D[k + 1]; s[2] += D[k + 2]; n++; }
    const bg = s.map((v) => Math.round(v / n));
    // 絵の範囲：カードの内側（角丸を避けて 40px 内）で、地の色と違う画素
    let x0 = W, y0 = H, x1 = 0, y1 = 0;
    for (let j = T + 40; j < B - 40; j++) for (let i = L + 40; i < R - 40; i++) {
      const k = (j * W + i) * 4;
      if (Math.abs(D[k] - bg[0]) + Math.abs(D[k + 1] - bg[1]) + Math.abs(D[k + 2] - bg[2]) > 60) { if (i < x0) x0 = i; if (i > x1) x1 = i; if (j < y0) y0 = j; if (j > y1) y1 = j; }
    }
    const pad = 6; x0 -= pad; y0 -= pad; x1 += pad; y1 += pad;
    const w = x1 - x0, h = y1 - y0, sc = 1024 * fill / Math.max(w, h);
    const o = document.createElement('canvas'); o.width = 1024; o.height = 1024;
    const y = o.getContext('2d'); y.fillStyle = 'rgb(' + bg + ')'; y.fillRect(0, 0, 1024, 1024);
    y.imageSmoothingQuality = 'high';
    y.drawImage(c, x0, y0, w, h, (1024 - w * sc) / 2, (1024 - h * sc) / 2, w * sc, h * sc);
    return { card: [L, T, R, B], art: [x0, y0, x1, y1], bg, png: o.toDataURL('image/png').split(',')[1] };
  }, { d: fs.readFileSync(src).toString('base64'), fill: Number(fillArg || 0.82) });
  fs.writeFileSync(out, Buffer.from(res.png, 'base64')); await b.close();
  console.log('card', res.card, 'art', res.art, 'bg', res.bg, '→', out);
})();
