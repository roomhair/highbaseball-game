# 強奪高校野球 iOSアプリ（Capacitor）

ブラウザ版（`../highschool`）を**コピーして**同梱する iOS アプリ。ブラウザ版のファイルは書き換えない。
資料は `../docs/ios/`（まず `USER-TASKS.md`）。

## 構成
| 場所 | 役割 |
|---|---|
| `scripts/build-www.mjs` | `highschool/` → `www/` に組み立て（AdSense・楽天・「← 部屋」を外し、外部リンクを絶対 URL に、bridge・CSS を差し込む）。`HS_ADS_MODE=prod` で本番広告 |
| `native/bridge.js` | 広告（AdMob）・同意（UMP）・ATT・スプラッシュ・外部リンク・中断復帰。ゲームには `window.HSNative.adBreak()` だけを見せる |
| `native/ads-config.js` | **広告の設定（場所・頻度・テスト/本番）** |
| `native/app.css` | Safe Area・拡大防止・バナーの余白 |
| `scripts/patch-ios.mjs` | `Info.plist` 等に、広告・ATT・向き・暗号化の設定を入れる（何度実行しても同じ） |
| `scripts/make-assets.mjs` | アイコン（1024・透過なし）とスプラッシュ |
| `scripts/make-screenshots.mjs` | App Store 用スクリーンショット |
| `scripts/test-bridge.mjs` | 橋渡しの自動テスト（モック） |
| `ios/` | `cap add ios` で生成した Xcode プロジェクト（Swift Package Manager） |

## よく使うコマンド
```bash
cd app
npm ci
npm run build:www       # www/ を作る
npm run test:bridge     # 橋渡しの自動テスト
npm run sync            # www → ios に反映し、Info.plist を整える（Mac なしでも動く）
npm run assets          # アイコン・スプラッシュを作り直す
npm run screenshots     # App Store 用スクリーンショット
```
ビルド・署名・TestFlight は、GitHub Actions の「iOS TestFlight」（Mac は不要）。

## 守ること
* 開発中・TestFlight は**テスト広告のまま**（`useTestAds: true`）。本番は、CI の `production = true` のときだけ。
* 本番広告は、自分でタップしない。
* 広告の場所・頻度を変えるときは `native/ads-config.js` だけを触る。
