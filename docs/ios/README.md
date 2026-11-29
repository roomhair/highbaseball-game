# 強奪高校野球 iOSアプリ化（資料）

ブラウザ版（`highschool/`）を維持したまま、iPhone アプリ版（`app/`）を足す取り組みの資料です。

| ファイル | 内容 |
|---|---|
| `00-investigation.md` | 調査結果（構造・iOS の問題・方式の比較・審査のリスク・費用・セーブの共有） |
| `USER-TASKS.md` | **あなたが行う作業**（Apple・AdMob・GitHub の設定）と、公開までの順番 |
| `APP-STORE-LISTING.md` | App Store Connect に入れる文章・審査メモ・年齢制限・プライバシーの確認項目 |
| `PRIVACY-POLICY-DRAFT.md` | プライバシーポリシーの更新案 |
| `PROMOTION.md` | 告知（X の投稿案・ブラウザ版の案内・動画の構成） |
| `TEST-REPORT.md` | テスト結果（やったこと・やっていないこと・実機で確認する項目） |
| `screenshots/` | App Store 用スクリーンショット（1320×2868） |

コードは、リポジトリの `app/`（Capacitor の iOS プロジェクト・広告の橋渡し・ビルドの手順）、`.github/workflows/ios-testflight.yml`（TestFlight へのビルドとアップロード）にあります。`app/README.md` に、コマンドの一覧があります。
