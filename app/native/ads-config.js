/* ==================================================
   強奪高校野球 iOSアプリ  広告の設定（ここだけ見れば、広告の出し方を変えられる）

   ・ブラウザ版には読み込まれない（アプリ用の www/ にだけ入る）。
   ・このファイルは、リポジトリではいつもテスト広告のまま（useTestAds: true、prod は空）。
     本番広告のビルドは、GitHub Actions の「iOS TestFlight」を production オンで動かすと、
     build-www.mjs が、Secrets の広告ユニットIDを入れて useTestAds: false にした写しを作る。
     prod が空のまま本番にしても、広告は出ない（誤って空のIDで動かさないため）。
   ・テスト広告（Google が用意した、押しても課金されない広告）と本番広告は、useTestAds の1つだけで切り替わる。
   ・自分で本番広告をタップしない（アカウントが止められる）。
   ================================================== */
window.HS_ADS_CONFIG = {

  /* true … テスト広告だけ。開発・TestFlight 用。
     false … 本番広告。App Store に出すビルドの直前に false にする。 */
  useTestAds: true,

  ids: {
    /* Google 公式のテスト用ID（iOS）。どのアプリでも使える */
    test: {
      banner: 'ca-app-pub-3940256099942544/2934735716',
      interstitial: 'ca-app-pub-3940256099942544/4411468910',
    },
    /* 本番。AdMob で「iOSアプリ」を登録し、広告ユニットを作って、ca-app-pub-XXXX/YYYY を入れる */
    prod: {
      banner: '',
      interstitial: '',
    },
  },

  /* ---------- バナー広告 ----------
     画面の下に出す。操作の邪魔にならない画面だけ。
     試合中（screen-game）・特訓カードの選択・オーダー変更・ダイアログが開いているあいだは出さない。 */
  banner: {
    enabled: true,
    screens: [
      'screen-top',            // データ選択（トップ）
      'screen-info',           // info
      'screen-teaminfo',       // チーム情報
      'screen-settings',       // 設定
      'screen-month',          // 月の成果
      'screen-result',         // 試合の結果
      'screen-verdict',        // 試合の勝敗
      'screen-growth',         // 試合後の成長
      'screen-offseason',      // オフシーズン
      'screen-spring-result',  // 春の大会の発表
    ],
  },

  /* ---------- インタースティシャル広告（全画面） ----------
     ゲームが adBreak(kind, 続き) を呼んだ「区切り」でだけ出す。
     プレイ中・操作の途中には出ない（呼ばれる場所が、試合の結果で「次へ」を押した直後など、
     プレイヤーが操作を終えたところだけ）。出さない場合は、すぐに続きへ進む。 */
  interstitial: {
    /* 全画面広告は出さない（2026-12 決定：操作を止める広告は入れない）。バナーだけにする */
    enabled: false,
    /* 起動してから、最初の広告までに空ける時間（秒） */
    minSessionSeconds: 150,
    /* 広告と広告のあいだに空ける最短の時間（秒） */
    minIntervalSeconds: 300,
    /* 区切りの「重み」がこの値になったら出す（game=1, season=3。試合3回ぶん、または大会の終わり1回ぶん） */
    threshold: 3,
    weights: { game: 1, season: 3 },
    /* 1回の起動（セッション）で出す上限 */
    maxPerSession: 6,
    /* 広告の表示が戻ってこないときに、ゲームを先へ進める待ち時間（秒） */
    watchdogSeconds: 120,
  },

  /* iOS 14.5 以降の追跡の確認（ATT）を出すか。UMP（同意）のあとに、1回だけ */
  askTracking: true,
};
