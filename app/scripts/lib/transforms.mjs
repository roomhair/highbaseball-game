/**
 * ブラウザ版（highschool/）のファイルに、アプリ用・引き継ぎ用の「足す部品」を当てる変換。
 *
 * ・ブラウザ版のファイルそのものには当てない。アプリ用に組み立てる www/ のコピーにだけ当てる（build-www.mjs）。
 * ・ブラウザ版に当てるのは、あなたが許可したときだけ（apply-web-addons.mjs・手動）。
 * ・どの変換も、探している箇所が見つからなければ、黙って進まずにエラーで止まる（ブラウザ版の構造が変わったとき、気づけるように）。
 * ・どの変換も、何度当てても同じ結果になる（すでに入っていれば何もしない）。
 */

const need = (cond, msg) => { if (!cond) throw new Error('transforms: ' + msg); };
const swap = (text, from, to, what) => {
  if (text.includes(to)) return text;              // もう入っている
  need(text.includes(from), what + ' の差し込み位置が見つかりません');
  return text.replace(from, to);
};

/** main.js：アプリ版だけ、区切りで広告を挟む入口（adBreak）。ブラウザ版（HSNative が無い）では何もせず続きへ進む */
export function addAdBreak(js) {
  const def = `  /** iOSアプリ版だけ、プレイヤーが操作を終えた区切り（試合の結果で「次へ」を押した直後など）で広告を挟む。
      ブラウザ版には HSNative が無いので、何もせず、すぐ続きへ進む。広告の中身・頻度は app/native 側が決める */
  function adBreak(kind, cont) {
    const n = window.HSNative;
    if (n && typeof n.adBreak === 'function') {
      try { n.adBreak(kind, cont); return; } catch (e) { /* 広告で失敗しても、ゲームは続ける */ }
    }
    cont();
  }

`;
  js = swap(js, '  /* いま遊んでいるデータの番号（1〜3）。まだ決まっていなければ null（保存しない） */', def + '  /* いま遊んでいるデータの番号（1〜3）。まだ決まっていなければ null（保存しない） */', 'adBreak の定義');
  js = swap(js, "    on('btn-result-next', () => (state.mode === 'soccer' ? soccerAfterResult() : afterResult()));",
    "    on('btn-result-next', () => adBreak('game', () => (state.mode === 'soccer' ? soccerAfterResult() : afterResult())));", '試合の結果の「次へ」');
  js = swap(js, "    on('btn-champion-next', () => (state.mode === 'soccer' ? toSoccerOffseason() : toOffseason()));",
    "    on('btn-champion-next', () => adBreak('season', () => (state.mode === 'soccer' ? toSoccerOffseason() : toOffseason())));", '優勝画面の「次へ」');
  return js;
}

/** main.js：データの引き継ぎ（トップのリンクから開く） */
export function addTransferHandler(js) {
  const a = "    on('btn-home', () => { save(); showTopButtons(); UI.show('screen-top'); });";
  return swap(js, a, a + "\n    on('btn-transfer', () => Transfer.open({ refresh: showTopButtons }));", '引き継ぎのボタンの結び付け');
}

/** index.html：データの引き継ぎのリンクと、スクリプトの読み込み */
export function addTransferHtml(html) {
  html = swap(html, '<div class="slots" id="slot-list"></div>',
    '<div class="slots" id="slot-list"></div>\n      <p class="slots-tools"><button type="button" class="linkbtn" id="btn-transfer">データの引き継ぎ（ブラウザ版⇔アプリ版・バックアップ）</button></p>', '引き継ぎのリンク');
  html = swap(html, '<script src="js/share.js"></script>', '<script src="js/transfer.js"></script>\n<script src="js/share.js"></script>', 'transfer.js の読み込み');
  return html;
}

/** index.html：アプリ版の案内（ブラウザ版にだけ。URL を入れるまで何も出ない） */
export function addPromoHtml(html) {
  return swap(html, '<script src="js/main.js"></script>', '<script src="js/app-promo.js"></script>\n<script src="js/main.js"></script>', 'app-promo.js の読み込み');
}
