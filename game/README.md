# DINOVA のゲーム本体

Three.js ＋ TypeScript ＋ Vite。方針と記録は `C:\dev\dinova\CLAUDE.md` の「ゲームの枠」。

## 動かし方（PowerShell）

```powershell
cd C:\dev\dinova\game
npm install      # 最初の1回だけ
npm run dev      # http://localhost:5173 で開く。ファイルを保存すると自動で画面が更新される
npm run build    # 公開用のファイルを dist/ に作る（型のチェックもする）
npm run deploy   # ビルドして Cloudflare に送る（https://dinova.sukinote.com で公開。手元で wrangler にログインしていること）
```

## ファイルの役割

| ファイル | 役割 |
| --- | --- |
| `src/main.ts` | 画面・カメラ・光・地面の準備、マウスとキーの操作、毎フレームの処理 |
| `src/grid.ts` | マス目（1マス4m・256×256＝1km 四方が遊べる範囲）と、位置とマスの変換 |
| `src/fences.ts` | 柵を置く・壊す、区画の判定（塗りつぶし）、区画の中の道のり（幅優先探索） |
| `src/dinos.ts` | 恐竜の種類（大きさ・歩く速さ・動き）、区画の中を歩き回る動き方 |
| `src/ui.ts` | 画面下の道具のボタンと、左上の状態・右上のヒント |
| `src/world/land.ts`・`noise.ts` | 大地の数式（平原の高さ・大きな川・小川・沼・池・森の濃さ・地面の色）。どこを聞かれても同じ答えを返すので、どこまでも続く世界を、必要な所だけ作れる（`docs/field.md` の「地続きの世界」） |
| `src/terrain.ts`・`terrain-worker.ts` | 地形の描画。カメラのまわりを、近くは細かく・遠くは粗い塊に分け、塊の中身は Web Worker で作る |
| `src/water.ts` | 水面（カメラについて動く板1枚）と、水のマスの表。くわしくは `docs/water.md` |
| `src/flora.ts` | 白亜紀の植物（針葉樹・シダ・ソテツ・岩）。64m の塊ごとにその場で作る。葉の絵を canvas で描いて板に貼り、近い・遠いで形を変え、遠くの針葉樹は1枚の絵にする。柵のまわりを片付ける・植える（詳しくは `docs/plants.md`・`docs/field.md`・`docs/genki.md`） |
| `src/genki.ts`・`genki-view.ts` | 恐竜の元気（区画の水と食べる植物）と、その見せ方（様子のカード・植える植物を選ぶ列）。`docs/genki.md` |
| `src/shadow.ts` | 太陽の影を描く範囲を、カメラに映っている所に毎フレーム合わせる（`docs/performance.md`） |
| `src/quality.ts` | 画質の自動調整（重いときだけ影と画面の細かさを下げる）と、重さの表示（URL に `?fps`）。`docs/performance.md` |
| `src/main.ts`・`src/game/` | 恐竜として生きるゲーム（入口。2026-11-15。`docs/game.md`） |
| `sandbox.html`・`src/sandbox-main.ts` | 前の入口（見下ろしの「自由に作る」）。開発のときだけ `http://localhost:5173/sandbox.html` で開く |
| `public/models/` | 恐竜の GLB（`models/trellis2/` の動き付きの版をコピーしたもの） |

恐竜のモデルを作り直したら、`public/models/` にコピーし直す。

## 重さを確かめる

URL の最後に `?fps` を付けて開くと（例: `https://dinova.sukinote.com/?fps`）、左下に FPS・1フレームの時間・今の画質・描画命令の回数が出る。
ほかのパソコンで重いと感じたら、これを見て数字を記録する。測り方と今までの結果は `docs/performance.md`

## 公開（Cloudflare Workers）

- 設定は `wrangler.jsonc`。`dist/` の静的ファイルをそのまま配るだけで、サーバーのプログラムは無い。静的ファイルへのリクエストは無料・無制限
- URL は `dinova.sukinote.com` だけ（`*.workers.dev` はアカウントの名前が出るので作らない）
- **作りかけの間は検索エンジンに載せない**: `index.html` の `<meta name="robots">` と、`public/_headers` の `X-Robots-Tag`。
  検索に載せるときは両方を消す
- 公開する前に手元で同じ形を確かめるなら `npm run build` のあと `npx wrangler dev`（http://localhost:8787）
- クレジット（TRELLIS.2・DINOv3・three.js）は `src/credits.ts`。three.js の著作権表示は、`vite.config.ts` の設定でビルドした JS にも残している
