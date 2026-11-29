# AdMob の ID（秘密ではない。GitHub の Secrets に入れる値の控え）

| 項目 | 値 | Secrets の名前 |
|---|---|---|
| パブリッシャー ID | `pub-1646091398696967`（AdSense と同じアカウント） | — |
| アプリ ID | `ca-app-pub-1646091398696967~8067721849` | `ADMOB_APP_ID` |
| バナー | `ca-app-pub-1646091398696967/4037364539` | `ADMOB_BANNER_ID` |
| インタースティシャル | `ca-app-pub-1646091398696967/1427833860` | `ADMOB_INTERSTITIAL_ID` |

* 本番の広告ユニット ID は、`production` をオンにしたビルドでだけ使う。TestFlight の確認はテスト広告。
* AdMob 上のアプリは「要審査」。App Store 公開後に、AdMob でストア情報を追加すると審査が進む。
