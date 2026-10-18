# DINOVA のゲーム本体

Three.js ＋ TypeScript ＋ Vite。方針と記録は `C:\dev\dinova\CLAUDE.md` の「ゲームの枠」。

## 動かし方（PowerShell）

```powershell
cd C:\dev\dinova\game
npm install      # 最初の1回だけ
npm run dev      # http://localhost:5173 で開く。ファイルを保存すると自動で画面が更新される
npm run build    # 公開用のファイルを dist/ に作る（型のチェックもする）
```

## ファイルの役割

| ファイル | 役割 |
| --- | --- |
| `src/main.ts` | 画面・カメラ・光・地面の準備、マウスとキーの操作、毎フレームの処理 |
| `src/grid.ts` | マス目（1マス4m・40×40）と、位置とマスの変換 |
| `src/fences.ts` | 柵を置く・壊す、区画の判定（塗りつぶし）、区画の中の道のり（幅優先探索） |
| `src/dinos.ts` | 恐竜の種類（大きさ・歩く速さ・動き）、区画の中を歩き回る動き方 |
| `src/ui.ts` | 画面下の道具のボタンと、左上の状態・右上のヒント |
| `src/terrain.ts` | 丘のある地形（高さの数式と、地面のメッシュ・色） |
| `src/water.ts` | 川と池（地形のくぼみ・水面・水のマス・岸の湿り気）。くわしくは `docs/water.md` |
| `src/flora.ts` | 白亜紀の植物（針葉樹・シダ・ソテツ・岩）。葉の絵を canvas で描いて板に貼り、近い・遠いで形を変える。柵のまわりを片付ける（詳しくは `docs/plants.md`） |
| `public/models/` | 恐竜の GLB（`models/trellis2/` の動き付きの版をコピーしたもの） |

恐竜のモデルを作り直したら、`public/models/` にコピーし直す。
