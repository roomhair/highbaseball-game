// 角の白を塗りつぶし、正方形にして、1024px・透過なしの PNG にする
// 使い方: node scripts/prepare-icon.cjs assets/icon-source.jpg assets/icon-prepared.png 1.04 → node scripts/make-assets.mjs --from assets/icon-prepared.png
const { chromium } = require('/opt/node22/lib/node_modules/playwright');
const fs = require('fs');
(async () => {
  const [src, out, scaleArg] = process.argv.slice(2);
  const b = await chromium.launch(); const p = await b.newPage();
  const data = fs.readFileSync(src).toString('base64');
  const png = await p.evaluate(async ({ d, scale }) => {
    const img = new Image(); img.src = 'data:image/jpeg;base64,' + d; await img.decode();
    const W = img.width, H = img.height;
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d'); x.drawImage(img, 0, 0);
    const id = x.getImageData(0, 0, W, H), D = id.data;
    const TOP = [248, 206, 98], BOT = [18, 27, 68];
    const light = (k) => Math.min(D[k], D[k + 1], D[k + 2]) > 200 && (Math.max(D[k], D[k + 1], D[k + 2]) - Math.min(D[k], D[k + 1], D[k + 2])) < 40;
    // 四隅から、白っぽい画素をたどって塗る（中のキラキラの白には届かない）
    const seen = new Uint8Array(W * H);
    for (const [sx, sy] of [[0, 0], [W - 1, 0], [0, H - 1], [W - 1, H - 1]]) {
      const st = [[sx, sy]];
      while (st.length) {
        const [i, j] = st.pop();
        if (i < 0 || j < 0 || i >= W || j >= H) continue;
        const n = j * W + i; if (seen[n]) continue; seen[n] = 1;
        const k = n * 4; if (!light(k)) continue;
        // 角の近く（各辺から 160px 以内）だけ
        if (Math.min(i, W - 1 - i) > 160 && Math.min(j, H - 1 - j) > 160) continue;
        const col = j < H / 2 ? TOP : BOT; D[k] = col[0]; D[k + 1] = col[1]; D[k + 2] = col[2];
        st.push([i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]);
      }
    }
    x.putImageData(id, 0, 0);
    // 正方形（縦の余りは上下から半分ずつ）にして、少し拡大して縁の残りを外す
    const S = Math.min(W, H), oy = (H - S) / 2, ox = (W - S) / 2;
    const o = document.createElement('canvas'); o.width = 1024; o.height = 1024;
    const y = o.getContext('2d');
    y.fillStyle = 'rgb(' + TOP + ')'; y.fillRect(0, 0, 1024, 512); y.fillStyle = 'rgb(' + BOT + ')'; y.fillRect(0, 512, 1024, 512);
    const z = 1024 * scale, off = (1024 - z) / 2;
    y.imageSmoothingQuality = 'high';
    y.drawImage(c, ox, oy, S, S, off, off, z, z);
    return o.toDataURL('image/png').split(',')[1];
  }, { d: data, scale: Number(scaleArg || 1.04) });
  fs.writeFileSync(out, Buffer.from(png, 'base64')); await b.close(); console.log('wrote', out);
})();
