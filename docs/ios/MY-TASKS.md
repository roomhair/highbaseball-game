# 僕のタスク（これだけやれば進みます）

**済み（2026-11-30）**：AdMob のアプリ・広告ユニット作成（`ADMOB-IDS.md`）／GitHub の既定のブランチ変更／iOS のコンパイル確認（署名なし）成功／プライバシーポリシーの追記と app-ads.txt を本番に公開（roomhair/baseball-statsquiz#40）。
AdMob の同意メッセージ公開／SKAdNetwork の一覧（50件）／総点検（`TEST-REPORT.md` の末尾）。
**残り（払う前）**：なし。

私（Claude）の側の準備は終わっています。**Apple にお金を払う前に、先に知っておいてほしいこと**を最初に書きます。

## 先に正直に
* **iOS のビルドは、一度も動かしていません。** Mac がないので、GitHub の macOS 上で初めて動かします。最初は失敗する可能性が高いです（署名・設定まわり）。その場合、ログを私に見せてもらえれば直します。**ビルドに失敗しても、お金は追加でかかりません**（リポジトリは公開なので、macOS の実行時間は無料枠）。
* **審査に通る保証はありません。** 通らなければ、理由の文面をもらって直します。
* 本番（`baseball-statsquiz`）には、**まだ何も反映していません**。ブラウザ版の「データの引き継ぎ」は、本番サイトが開発ブランチを毎朝自動で取り込む仕組みのため、いったん外しました（部品は `app/web-addons/` にあります）。**アプリが公開されたら、許可を待たずに私が足します**（アプリの案内と一緒に）。
* ブラウザ版＝楽天アフィリエイト、アプリ版＝AdMob、の棲み分けで進めています（アプリには楽天・AdSense は入りません。ビルド時に残っていると失敗する仕組みにしてあります）。

## 費用
| 項目 | 金額 | 備考 |
|---|---|---|
| Apple Developer Program | 年 99 米ドル | 必須。更新も毎年 |
| GitHub Actions（macOS） | 0 円 | 公開リポジトリなので無料 |
| AdMob | 0 円 | 収益から Google が取り分を引く |

## 順番（上から）
### A. Apple（お金を払う）
1. Apple Account の二要素認証を有効にする。
2. https://developer.apple.com/programs/enroll/ から**個人**で加入（本人確認・99 米ドル）。承認まで数日かかることがある。**ここが一番待ち時間が長いので最初に。**
3. 承認後、App Store Connect →「契約、税金、および銀行業務」→ **無料アプリ**の契約に同意（有料アプリ契約は不要）。
4. 「証明書、ID、プロファイル」→ Identifiers で Bundle ID `com.roomhaird.kyodatsukoukou` を登録（変えたいなら今）。
5. App Store Connect →「新規 App」：iOS／名前「強奪高校野球」／日本語／上の Bundle ID／SKU は何でも。
6. 「ユーザーとアクセス」→「統合」→ API キーを作る（アクセス権は **「Admin（管理）」**。「App 管理」だと、ビルド時の自動署名で証明書を作れず失敗することがある）。**Key ID・Issuer ID・.p8**（1回しか落とせない）と、**Team ID** を控える。

### B. AdMob
1. https://admob.google.com → アプリを追加（iOS／未掲載）→ **アプリ ID**。
2. 広告ユニット2つ（バナー・インタースティシャル）→ **広告ユニット ID**。
3. 「プライバシーとメッセージ」で **EU・英国の同意メッセージを作って公開**（しないと該当地域で広告が出ない）。
4. 支払い情報の入力。
5. app-ads.txt の中身（`google.com, pub-…`）をコピー。

### C. GitHub の Secrets（7個）
`roomhair/highbaseball-game` → Settings → Secrets and variables → Actions に、`APPLE_TEAM_ID`・`ASC_KEY_ID`・`ASC_ISSUER_ID`・`ASC_KEY_P8`・`ADMOB_APP_ID`・`ADMOB_BANNER_ID`・`ADMOB_INTERSTITIAL_ID`。
**値をチャットに貼らないでください**（貼るのは Secrets の画面だけ）。

### D. 私に伝えること（チャットで）
* 「Secrets 入れた」
* AdMob の **パブリッシャー ID**（`pub-…`。秘密ではありません）→ app-ads.txt を用意します
* 本番反映の許可（引き継ぎの同期、プライバシーポリシー、app-ads.txt）。**許可を出すまで私は何も本番に出しません**

### E. 確認とテスト
1. Actions → iOS TestFlight → Run workflow（production **オフ**）。失敗したらログを私に。
2. App Store Connect の TestFlight に出たら、自分を内部テスターに追加し、iPhone の TestFlight アプリで入れる。
3. `TEST-REPORT.md` の「実機で確認する項目」を確認し、結果を私に。**本番広告は絶対に自分でタップしない**（アカウント停止の恐れ）。

### F. 提出
1. App Store Connect に `APP-STORE-LISTING.md` の内容を貼る。
2. 「App のプライバシー」と年齢制限に回答。**私はこの回答を Google・Apple の最新の公式ページと照合できていません**。画面の質問と `00-investigation.md` の表を見比べ、迷う項目は私に聞いてください。
3. プライバシーポリシーの更新：**済み**（2026-11-30 に公開。roomhair/baseball-statsquiz#40）。**提出前に必須**。
4. Actions → iOS TestFlight → Run workflow（production **オン**、バージョン `1.0.0`）→ Actions の実行結果の「まとめ」に出る**ビルド番号**と同じビルドを選んで「審査に提出」（テスト広告のビルドを選ばないこと）。

### G. 公開後
App Store の URL を私に伝えるだけ。私が（許可を待たずに）次をやる：
* `app/web-addons/app-promo.js` の `APP_STORE_URL` に URL を入れ、`node app/scripts/apply-web-addons.mjs --target highschool` で、ブラウザ版に「データの引き継ぎ」と「アプリ版の案内」を足す
* 更新履歴（`highschool/guide/changelog/`）に1行足す
* 本番への同期（毎朝の自動同期を待たずに、すぐ反映）
* AdMob で「アプリストアにリンク」（これはあなたの操作。案内する）

告知は `PROMOTION.md` の文案で。

## 私が用意済みのもの
アプリ本体と CI／広告（テスト広告）／同意・ATT／引き継ぎ／アイコン／スクリーンショット7枚（実機ではなくブラウザ上の描画）／掲載文／審査メモ／プライバシーポリシー追記案（`privacy-section.html`）／告知文案／テスト報告。
**未確認**：実機動作、署名・ビルド、実際の広告・同意画面、プライバシー回答の正確さ。
