/* ==================================================
   高校野球  app-promo.js  ── iPhoneアプリ版の案内（ブラウザ版にだけ出す、小さな案内）

   ・APP_STORE_URL が空のあいだは、何もしない（画面にも、動きにも、まったく影響しない）。
     アプリが App Store で公開されて、正式なURL（https://apps.apple.com/…）が分かってから、
     下の APP_STORE_URL に入れる。公開前に入れない。
   ・iPhone・iPad のブラウザで、トップ画面にだけ、閉じられる小さな案内を出す。
     閉じたら30日間は出さない（閉じた日付だけをブラウザに残す。個人を特定する情報は残さない）。
   ・端末の判定は、案内を出すかどうかだけに使う。遊べなくすることは、いっさいない。
   ・フッターには、全員向けに、小さな「iPhoneアプリ版」のリンクを足す。
   ・アプリの中では、何も出さない。
   ================================================== */
'use strict';

(function () {
  /* ★ App Store 公開後に、正式なURLを入れる。例: 'https://apps.apple.com/jp/app/id0000000000' */
  var APP_STORE_URL = 'https://apps.apple.com/jp/app/id6841415099';

  if (!/^https:\/\/apps\.apple\.com\//.test(APP_STORE_URL)) return;            // 未設定・形が違うなら、何もしない
  if (window.Capacitor || document.documentElement.classList.contains('is-app')) return;

  var KEY = 'hsbaseball.promo.closedAt';
  var DAYS = 30;

  function isIOS() {
    var ua = navigator.userAgent || '';
    return /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);   // iPadOS は Mac と名乗る
  }
  function recentlyClosed() {
    try { var t = +localStorage.getItem(KEY) || 0; return t && (Date.now() - t) < DAYS * 86400000; } catch (e) { return false; }
  }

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
    var box = document.createElement('aside');
    box.id = 'app-promo'; box.className = 'app-promo'; box.setAttribute('role', 'note');
    box.innerHTML =
      '<p class="app-promo__text"><b>iPhoneアプリ版を公開しました。</b><br>ホーム画面からいつでも遊べます。</p>' +
      '<div class="app-promo__actions"><a class="btn btn--small btn--primary" href="' + APP_STORE_URL + '" rel="noopener">App Storeで見る</a>' +
      '<button type="button" class="btn btn--small" id="app-promo-close" aria-label="この案内を閉じる">閉じる</button></div>';
    list.parentNode.insertBefore(box, list.nextSibling);
    box.querySelector('#app-promo-close').addEventListener('click', function () {
      try { localStorage.setItem(KEY, String(Date.now())); } catch (e) { /* 残せなくても閉じる */ }
      box.remove();
    });
  }

  function init() {
    addFooterLink();
    if (isIOS() && !recentlyClosed()) addCard();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
