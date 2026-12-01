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
### A〜D（承認後。2026-12-01 に手順を簡単にした）
1. App Store Connect の API キーを作る（https://appstoreconnect.apple.com/access/integrations/api 、アクセスは「Admin」）。Issuer ID・キー ID・.p8 を控える。
2. Team ID を控える（https://developer.apple.com/account の「メンバーシップの詳細」）。
3. GitHub の Secrets に4つ入れる：`APPLE_TEAM_ID`・`ASC_KEY_ID`・`ASC_ISSUER_ID`・`ASC_KEY_P8`。
   AdMob の ID は秘密ではないので `app/admob-ids.json` に置いた（Secrets に入れなくてよい）。
4. 私が「iOS setup check」を動かす → API キーの確認と、Bundle ID `com.roomhaird.godatsukoukou` の登録を自動でやる。
5. あなたが App Store Connect で「新規 App」を作る（API では作れない）。
6. 私が TestFlight のビルドを動かす。

### E. 確認とテスト
1. Actions → iOS TestFlight → Run workflow（production **オフ**）。失敗したらログを私に。
2. App Store Connect の TestFlight に出たら、自分を内部テスターに追加し、iPhone の TestFlight アプリで入れる。
3. `TEST-REPORT.md` の「実機で確認する項目」を確認し、結果を私に。**本番広告は絶対に自分でタップしない**（アカウント停止の恐れ）。

### F. 提出
1. App Store Connect に `APP-STORE-LISTING.md` の内容を貼る。
2. 「App のプライバシー」と年齢制限に回答。**私はこの回答を Google・Apple の最新の公式ページと照合できていません**。画面の質問と `00-investigation.md` の表を見比べ、迷う項目は私に聞いてください。
3. プライバシーポリシーの更新：**済み**（2026-11-30 に公開。roomhair/baseball-statsquiz#40）。**提出前に必須**。
4. Actions → iOS TestFlight → Run workflow（production **オン**、バージョン `1.0`（App Store Connect の「バージョン」欄と同じ））→ Actions の実行結果の「まとめ」に出る**ビルド番号**と同じビルドを選んで「審査に提出」（テスト広告のビルドを選ばないこと）。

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
