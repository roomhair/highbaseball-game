/* ==================================================
   高校野球  app-promo.js  ── iPhoneアプリ版の案内（ブラウザ版にだけ出す、小さな案内）

   ・APP_STORE_URL が空のあいだは、何もしない（画面にも、動きにも、まったく影響しない）。
     アプリが App Store で公開されて、正式なURL（https://apps.apple.com/…）が分かってから、
     下の APP_STORE_URL に入れる。公開前に入れない。
   ・ブラウザ版のトップ画面に、全員向けの小さな案内（App Store と、引き継ぎ方法のページへのリンク）を出す。
   ・フッターには、全員向けに、小さな「iPhoneアプリ版」のリンクを足す。
   ・アプリの中では、何も出さない。
   ================================================== */
'use strict';

(function () {
  /* ★ App Store 公開後に、正式なURLを入れる。例: 'https://apps.apple.com/jp/app/id0000000000' */
  var APP_STORE_URL = 'https://apps.apple.com/jp/app/id6841415099';

  if (!/^https:\/\/apps\.apple\.com\//.test(APP_STORE_URL)) return;            // 未設定・形が違うなら、何もしない
  if (window.Capacitor || document.documentElement.classList.contains('is-app')) return;

  var GUIDE_URL = 'guide/transfer/';

  function addFooterLink() {
    var nav = document.querySelector('.footer-nav');
    if (!nav || nav.querySelector('.app-promo__link')) return;
    var a = document.createElement('a');
    a.className = 'app-promo__link'; a.href = APP_STORE_URL; a.rel = 'noopener'; a.textContent = 'iPhoneアプリ版';
    nav.appendChild(a);
  }

  function addCard() {
    var list = document.getElementById('slot-list');
    if (!list || document.getElementById('app-promo')) return;
    var after = document.querySelector('.slots-tools') || list;
    var box = document.createElement('aside');
    box.id = 'app-promo'; box.className = 'app-promo'; box.setAttribute('role', 'note');
    box.innerHTML =
      '<p class="app-promo__text"><b>アプリ版もあります（iOSのみ）</b><br>iPhoneのホーム画面から、すぐに遊べます。</p>' +
      '<div class="app-promo__actions"><a class="btn btn--small btn--primary" href="' + APP_STORE_URL + '" rel="noopener">App Storeで見る</a>' +
      '<a class="btn btn--small" href="' + GUIDE_URL + '">引き継ぎ方法</a></div>';
    after.parentNode.insertBefore(box, after.nextSibling);
  }

  function init() {
    addFooterLink();
    addCard();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
