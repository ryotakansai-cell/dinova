# モリソン層の2種: ステゴサウルスとアロサウルス（2026-10-22〜）

*Stegosaurus*（草食の剣竜）と *Allosaurus*（肉食の獣脚類）。どちらもアメリカ西部のモリソン層（ジュラ紀後期）から出る。
**DINOVA で初めてのジュラ紀**（それまでの種は全部白亜紀）。

選んだ理由（2026-10-22 オーナーと決めた）: 子どもがよく知っている・図鑑の時代分けが生きる・同じ地層で一緒に暮らした証拠がある
（アロサウルスのしっぽの骨に、ステゴサウルスのしっぽのトゲが刺さって一部が治った跡。Carpenter ら 2005）・
四足と二足の骨入れ（`rig_quadruped.py`・`rig_biped.py`）を使い回せる。

## 参考画像の頼み方（Gemini）

前の種と同じ形: 真横・頭は画面の左・無地の明るい灰色の背景・全身が入る・脚を少し開いて立つ。
まず色違いを 2×2 で4つ作ってもらって選び、そのあと1枚で作り直す。直すところは1つずつ頼む（いくつも一度に頼むと無視されることがあったため）。

### 見た目のチェック（2026-10-22 に調べた。出典はこのあと「研究と出典」にまとめる）

ステゴサウルス
- 背中の板は **2列で、左右が互い違い**（左右でペアにしない）。いちばん大きい板は腰としっぽの付け根の上。板は薄い
  （ほぼ全身がつながった骨格から。Gilmore の並べ方が今の定説）
- しっぽの先のトゲは **4本（2対）で、上ではなく横向き・少し後ろへ傾く**（Garden Park の Small Quarry の骨格）
- しっぽは地面につけない。腰が体でいちばん高く、頭は小さく低い。口先はくちばし
- 後ろ足は前足よりずっと長い。前足は柱のようにまっすぐで、横へ張り出さない
- 皮膚は鱗。羽毛は無い

アロサウルス
- 背中はほぼ水平、しっぽは地面につけず後ろへまっすぐ
- 目の前に小さな角（涙骨の出っぱり）、鼻の上に低い2本の稜線
- ティラノより細身で、頭も細長い
- 前足は指3本で大きなかぎ爪。手のひらは内側（向かい合う）で、下向きのバニーハンドにしない
- 後ろ足は地面につく指3本、つま先で立つ
- 皮膚は小さな粒のような鱗（胸のあたりの皮膚の跡。Hendrickx ら 2022）。羽毛は確かめられていない
- 口は閉じ、唇で歯が隠れる（ティラノと同じ方針。Cullen ら 2023 はアロサウルスを含む獣脚類について書いているかを確かめる）

### 1回目の色違い（2026-10-22。`references/candidates/`）

- 両方とも **輪郭線のあるイラスト** になった。前の種の参考画像は写実的な3DCG風で、TRELLIS.2 は絵の色をそのまま写すので、
  黒い輪郭線が模様として貼られるおそれがある。選んだ色で「写実的・輪郭線なし」に作り直してもらう
- アロサウルス: 4つとも歯が見えている。目の前の角・細身の体・3本の指はよい
- ステゴサウルス: 板は2列の互い違いに見える。**しっぽのトゲが4つとも斜め上を向いている**（研究では横向き・少し後ろ）

### 選んだ色（2026-10-22 オーナー）と作り直しの頼み方

- ステゴサウルス: 1回目の **右上**（黄土色の体に濃い茶のまだら、板に輪の模様）→ `references/candidates/stegosaurus-pick-tr.jpg`
- アロサウルス: 2回目の **左上**（オリーブ色に濃いまだら、目の前の角が赤）→ `references/candidates/allosaurus-pick-tl.jpg`
- 2回目もアロサウルスは 2×2 で返ってきた。同じ会話の中で前の頼み（2×2）を引きずっていると思われる。
  **新しい会話を開き、切り出した1枚を添付して、英語で頼む**（英語の方が、画像の AI が学んだ文が多い）

ステゴサウルス（`stegosaurus-pick-tr.jpg` を添付）:
> Recreate this exact Stegosaurus as ONE single image (not a grid). Keep the same colors and pattern: ochre body with dark brown mottling, plates with ring patterns. Photorealistic 3D render style like a museum scientific model, NO outlines, NO ink lines, soft studio lighting. Exact side view, head on the left, full body visible, plain light grey background. Change only one thing: the four tail spikes must point sideways and slightly backward, nearly horizontal, NOT upward.

アロサウルス（`allosaurus-pick-tl.jpg` を添付）:
> Recreate this exact Allosaurus as ONE single image (not a grid). Keep the same olive green color with dark mottling and the red crests in front of the eyes. Photorealistic 3D render style like a museum scientific model, NO outlines, NO ink lines, soft studio lighting. Exact side view, head on the left, full body visible, plain light grey background. The mouth is closed and lips cover all the teeth, so no teeth are visible.

色: 分かっていない。モリソン層は季節で乾く平原で、川沿いに針葉樹の林。草も花の咲く植物もまだ無い時代。
ヘル・クリーク層（湿った森）より開けて乾いているので、黄土色や砂色は、ここでは理にかなう。背中が濃くお腹が淡い形にする。
