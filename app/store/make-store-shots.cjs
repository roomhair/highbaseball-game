// App Store 用の「見せる」スクリーンショット（見出し・端末の枠・背景つき）を作る。
// 使い方: node app/store/make-store-shots.cjs <フォント.ttf> <出力フォルダ>
// フォントは Noto Sans JP（SIL OFL）。https://raw.githubusercontent.com/google/fonts/main/ofl/notosansjp/NotoSansJP%5Bwght%5D.ttf から取る（大きいのでリポジトリには入れない）
const { chromium } = require('/opt/node22/lib/node_modules/playwright');
const fs = require('fs'); const path = require('path');
const root = path.resolve(__dirname, '..', '..');
const [fontPath, outDir] = process.argv.slice(2);
const b64 = (f) => fs.readFileSync(f).toString('base64');
const font = b64(fontPath);
const icon = b64(path.join(root, 'app/assets/icon-1024.png'));
const shots = JSON.parse(fs.readFileSync(path.join(__dirname, 'shots.json'), 'utf8'));
const css = `
@font-face{font-family:J;src:url(data:font/ttf;base64,${font})}
*{box-sizing:border-box;margin:0}
body{width:1320px;height:2868px;overflow:hidden;font-family:J;position:relative;
 background:radial-gradient(1200px 700px at 50% 2600px,#1f7a3d 0%,#0f4a26 40%,transparent 70%),
            radial-gradient(900px 600px at 50% 900px,#1c3f9a 0%,transparent 70%),
            linear-gradient(180deg,#0a1a45 0%,#0b1d46 55%,#071233 100%)}
.light{position:absolute;width:520px;height:520px;border-radius:50%;background:radial-gradient(circle,rgba(255,255,255,.35),rgba(255,255,255,0) 65%)}
.diamond{position:absolute;left:50%;top:2150px;width:1100px;height:1100px;transform:translateX(-50%) rotate(45deg);border:6px solid rgba(255,255,255,.18)}
.head{position:absolute;top:120px;left:0;right:0;text-align:center;padding:0 70px}
.brand{display:inline-flex;align-items:center;gap:22px;margin-bottom:40px}
.brand img{width:96px;height:96px;border-radius:22px;box-shadow:0 6px 20px rgba(0,0,0,.4)}
.brand span{color:#fff;font-weight:900;font-size:54px;letter-spacing:.06em}
.tag{display:inline-block;background:#f8ce62;color:#0b1d46;font-weight:900;font-size:50px;padding:10px 34px;border-radius:12px;margin-bottom:34px;transform:rotate(-2deg)}
h1{color:#fff;font-weight:900;font-size:112px;line-height:1.25;letter-spacing:.02em;text-shadow:0 8px 24px rgba(0,0,0,.45)}
h1 em{font-style:normal;color:#f8ce62}
.phone{position:absolute;left:50%;top:860px;width:940px;height:2040px;transform:translateX(-50%) rotate(-3deg);
 background:#05080f;border-radius:120px;padding:30px;box-shadow:0 50px 120px rgba(0,0,0,.6),0 0 0 6px #2a3350 inset}
.phone .scr{width:100%;height:100%;border-radius:94px;overflow:hidden;background:#fff}
.phone img{width:100%;display:block}
.callout{position:absolute;right:50px;top:1420px;white-space:nowrap;transform:rotate(3deg);background:#fff;border:8px solid #f8ce62;border-radius:34px;
 padding:34px 44px;box-shadow:0 30px 70px rgba(0,0,0,.5);}
.callout b{display:block;color:#c62828;font-weight:900;font-size:62px;line-height:1.2}
.callout small{display:block;color:#0b1d46;font-weight:700;font-size:40px;margin-top:10px;line-height:1.4}
`;
(async () => {
  fs.mkdirSync(outDir, { recursive: true });
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1320, height: 2868 }, deviceScaleFactor: 1 });
  for (const s of shots) {
    const scr = b64(path.join(root, 'docs/ios/screenshots', s.screen));
    const html = `<style>${css}</style>
      <div class="light" style="left:-160px;top:420px"></div><div class="light" style="right:-160px;top:420px"></div>
      <div class="diamond"></div>
      <div class="head"><div class="brand"><img src="data:image/png;base64,${icon}"><span>強奪高校野球</span></div><br>
        ${s.tag ? `<div class="tag">${s.tag}</div>` : ''}<h1>${s.title}</h1></div>
      <div class="phone"><div class="scr"><img src="data:image/png;base64,${scr}" style="margin-top:${s.offset || 0}px"></div></div>
      ${s.callout ? `<div class="callout"><b>${s.callout[0]}</b><small>${s.callout[1]}</small></div>` : ''}`;
    await p.setContent(html); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(200);
    await p.screenshot({ path: path.join(outDir, s.out), type: 'png' });
    console.log('wrote', s.out);
  }
  await b.close();
})();
