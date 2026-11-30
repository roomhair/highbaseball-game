# あなたが行う作業（Apple・AdMob 側）と順番

勝手に契約・支払い・本人確認・本番広告のタップなどはしません。以下は、**あなたにしかできない作業**です。
上から順に進めます。**★ は、先に私に確認が要る・費用がかかるもの**です。

## ブラウザ版・本番について（重要）
* **ブラウザ版のコードは、アプリ化の前から変えていません。本番（`roomhair/baseball-statsquiz`）への同期・マージ・PR は、あなたが許可するまでしません。**
* 「データの引き継ぎ」は、ブラウザ版には**まだ入れていません**。本番サイトは開発ブランチを毎朝自動で取り込むため、ブランチに入れた時点で本番に出てしまうからです。**アプリが App Store で公開されたら、許可を待たずに**、`node app/scripts/apply-web-addons.mjs --target highschool` で引き継ぎとアプリの案内を足す（ユーザーの指示、2026-11-30）。
* アプリ版の案内（`app-promo.js`）は、App Store の URL が決まり、許可をもらってから足します。それまでブラウザ版には何も出ません。

**最新の手順は `MY-TASKS.md` にまとめています。**

## 0. 先に決めること
1. ★ **Apple Developer Program（年 99 米ドル）に加入してよいか。** App Store に出すには必須です（代替はありません）。
2. アプリ名。既定は「強奪高校野球」（`app/capacitor.config.json`）。App Store で同名のアプリがあると使えないので、取れなければ「強奪高校野球 – 育成シミュレーション」のように足します。
3. Bundle ID。既定は `com.roomhaird.kyodatsukoukou`（あとから変えられません。変えたいなら、最初のビルドの前に）。

## 1. Apple（個人で登録する場合）
1. Apple Account（Apple ID）を用意し、**二要素認証**を有効にする。
2. 「Apple Developer」アプリ（iPhone）か、https://developer.apple.com/programs/enroll/ から、Apple Developer Program に**個人**で登録。氏名・住所の確認、本人確認（身分証）、年会費の支払い。承認まで数日かかることがある。
3. 承認後、App Store Connect（https://appstoreconnect.apple.com）で「契約、税金、および銀行業務」→ **無料アプリの契約**（Free Apps）に同意。広告収益は AdMob が払うので、Apple から売上を受け取る契約（有料アプリ契約）は、**今回は不要**。
4. 「証明書、ID、プロファイル」→ **Identifiers** で、Bundle ID（上の値）を登録。
5. App Store Connect → 「マイ App」→ **新規 App**：プラットフォーム iOS、名前、主言語＝日本語、Bundle ID、SKU（なんでもよい。例 `kyodatsu-ios`）。
6. App Store Connect → 「ユーザーとアクセス」→ 「統合」→ **App Store Connect API**：キーを1つ作る（アクセス権は **「Admin（管理）」**。「App 管理」だと、ビルド時の自動署名で証明書を作れず失敗することがある）。**Key ID・Issuer ID・.p8 ファイル**を控える（.p8 は1回しかダウンロードできない）。
7. Team ID（Developer サイトの「メンバーシップの詳細」）を控える。

## 2. AdMob（Google）
1. https://admob.google.com にログイン（AdSense と同じ Google アカウントでよい）。
2. 「アプリ」→ アプリを追加 → iOS → 「App Store に掲載済みですか？」は**いいえ**（あとで連携できる）。アプリ名を入れる。→ **アプリ ID**（`ca-app-pub-…~…`）を控える。
3. そのアプリに、広告ユニットを2つ作る：**バナー**、**インタースティシャル**。**広告ユニット ID**（`ca-app-pub-…/…`）を控える。
4. 「お支払い」：住所・支払い先の情報を入力。収益が一定額になると、住所確認の PIN がはがきで届く（AdSense と同じ仕組み）。
5. 「プライバシーとメッセージ」：
   * **EU・英国などの同意メッセージ（GDPR）を作成して公開**する（これを公開しないと、その地域で同意の画面が出ず、広告が出なくなる）。
   * （任意）IDFA の説明メッセージ。作って公開した場合、ATT の確認を Google の画面が出すようになる。**作る場合は、`app/native/ads-config.js` の `askTracking` を `false` にする**（二重に出さないため）。
6. **app-ads.txt**：AdMob の指示に従い、開発者のウェブサイトのルート（`https://roomhaird.com/app-ads.txt`）に置く。内容は AdMob の画面に出る（`google.com, pub-…, DIRECT, f08c47fec0942fa0`）。置き場所は `roomhair/baseball-statsquiz`（ルートの `ads.txt` の隣）。**私に「置いて」と言ってください**（PR を作ります）。
7. **SKAdNetwork の ID 一覧**：Google の「iOS セットアップ」ページの一覧を、`app/ios/skadnetwork-extra.txt` に**1行1ID**で貼る（私は公式ページに接続できず、一覧を確認できませんでした。1件（Google 自身の `cstr6suwn9.skadnetwork`）だけは入っています）。貼らなくても動きますが、入札する広告会社が減り、収益が下がる可能性があります。

## 3. GitHub の設定（ビルドを動かす）
リポジトリ `roomhair/highbaseball-game` → Settings → Secrets and variables → Actions → New repository secret：

| 名前 | 値 |
|---|---|
| `APPLE_TEAM_ID` | Team ID |
| `ASC_KEY_ID` | API キーの Key ID |
| `ASC_ISSUER_ID` | Issuer ID |
| `ASC_KEY_P8` | .p8 ファイルの中身を、そのまま貼る |
| `ADMOB_APP_ID` | AdMob のアプリ ID |
| `ADMOB_BANNER_ID` | バナーの広告ユニット ID（**本番ビルドのときだけ使う**） |
| `ADMOB_INTERSTITIAL_ID` | インタースティシャルの広告ユニット ID（同上） |

## 4. TestFlight で実機確認（テスト広告）
1. Actions → **iOS TestFlight** → Run workflow：`production` は**オフ**（テスト広告）。
2. 成功すると、App Store Connect の「TestFlight」にビルドが出る（処理に10〜30分）。
3. 自分を「内部テスター」に追加 → iPhone に **TestFlight アプリ**を入れて、ビルドをインストール。
4. `TEST-REPORT.md` の「実機で確認する項目」を、上から確認。ダメなところは、ログ（Actions のログ、または画面の様子）を私に見せてください。直します。
5. **テスト広告は、タップしても課金されません。本番広告は、絶対に自分でタップしないでください**（アカウントが止められる）。

## 5. App Store に提出
1. App Store Connect の「App Store」タブに、`APP-STORE-LISTING.md` の内容を貼る（名前・サブタイトル・説明・キーワード・カテゴリ・サポート URL・プライバシーポリシー URL）。
2. スクリーンショットを上げる（`docs/ios/screenshots/`。できれば TestFlight の実機で撮ったものに差し替える）。
3. 「App のプライバシー」と「年齢制限」に回答（**回答は、Google の「Apple のデータ開示」ページと照合して**。私は照合できませんでした）。
4. **プライバシーポリシーの更新を公開**（`PRIVACY-POLICY-DRAFT.md`。私に「公開して」と言ってください。`roomhair/baseball-statsquiz` の `privacy.html` に PR を作ります）。**提出前に必須**。
5. **本番広告のビルド**：Actions → iOS TestFlight → Run workflow：`production` を**オン**、バージョンを入力（例 `1.0.0`）。アップロードされたビルドを、App Store Connect の「バージョン」に選ぶ。
6. 審査メモに `APP-STORE-LISTING.md` の「審査担当者向けメモ」を貼る。
7. 「審査に提出」。審査は、通常1〜3日ほど。

## 6. 公開後
1. App Store の URL（`https://apps.apple.com/jp/app/…`）が決まったら、私に伝えてください。**ブラウザ版に案内を出してよいか、許可をください。** 許可をもらってから、`app/web-addons/app-promo.js` を足して `APP_STORE_URL` に入れます（それまで、ブラウザ版には何も出ません）。
2. `PROMOTION.md` の投稿案で、X に告知。
3. 審査で拒否されたら、拒否理由の文面を私に貼ってください。根本原因から直します。
