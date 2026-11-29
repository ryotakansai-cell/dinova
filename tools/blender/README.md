# Blender のスクリプト（画面なしで動かす）

Blender 5.2（`C:\Program Files\Blender Foundation\Blender 5.2\blender.exe`）に `-b -P <スクリプト> -- <引数>` で渡す。
結果の記録は `C:\dev\dinova\CLAUDE.md` の「進める順番 0.」。

| スクリプト | 何をするか |
| --- | --- |
| `decimate_glb.py` | GLB の面を減らし、絵を縮め、足の裏を高さ 0 にそろえる。面を減らす前に重なった頂点をまとめる（しないと、すき間だらけになる）。最後の引数で真上から見て回せる（ステゴサウルスは TRELLIS.2 が頭を +X に作ったので -90） |
| `rig_quadruped.py` | 四足の恐竜に骨を入れ、動きを付けて GLB に書き出す。最初の引数で種を選ぶ（`species/<種>.py` に骨の位置と動き）。確認用の横からの連番画像も出せる |
| `species/triceratops.py`・`edmontosaurus.py`・`maiasaura.py`・`einiosaurus.py`・`stegosaurus.py`・`ankylosaurus.py`（四足）、`trex.py`・`allosaurus.py`・`plateosaurus.py`・`coelophysis.py`・`ornithomimus.py`・`effigia.py`・`dakotaraptor.py`（二足）、`hesperosuchus.py`（四足。ステゴサウルスと同じ hadrosaur_motions） | 種ごとの骨の位置（輪切りで測った数字）。別の恐竜の数字で上書きしないよう分けた。マイアサウラとエイニオサウルスは `hadrosaur_motions.py` の数字（歩幅・1周期・食べる角度・寝る形）も種のファイルで書き換える（記録は `docs/two-medicine.md`） |
| `hadrosaur_motions.py` | カモノハシ竜の動き（Walk・Idle・Eat・Drink・LieDown・Sleep・GetUp）。足先の位置から関節の角度を計算するので、足がすべらない。記録は `docs/edmontosaurus.md`。角竜のエイニオサウルスにも使う。種ごとの数字を書き換えたら `motions()` で動きの一覧を作り直す |
| `quadruped_motions.py` | 四足の動きの数式（骨ごとの回転）。新しい動きは、ここに関数を足して `MOTIONS` に入れる |
| `rig_biped.py` | 二足の恐竜に骨を入れ、動き（Walk・Idle・Drink・LieDown・Sleep・GetUp）を付ける。最初の引数で種を選ぶ（`species/trex.py`・`allosaurus.py`。2026-10-22 までティラノの数字をこのファイルに直接書いていた） |
| `biped_motions.py` | 二足の動きの数式。足の角度は、骨の長さから左右それぞれ計算する。種ごとの数字（`WALK_FRAMES`・`SLEEP_DROP`・`SLEEP_ARM`・`SLEEP_ANKLE_Z`・`STAND_RAISE`・`DRINK`）を種のファイルで書き換えたら `motions()` で作り直す |
| `rig_pterosaur.py` | 翼竜（プテラノドン）に骨を入れ、飛ぶ動き（Glide・Flap・TurnL・TurnR）を付ける。ぶら下がった形を起こして、首・頭・翼を直した姿勢を休みの姿勢に焼き込む。膜の辺の伸び縮みを数字で出す。記録は `docs/pteranodon.md` |
| `pterosaur_motions.py` | 翼竜の飛ぶ動きの数式。翼の骨は X の + で「翼の先が上がる」（左右同じ） |
| `rig_common.py` | 四足・二足・翼竜に共通の手順（読み込み・自動のウェイト・動きの焼き込み・地面のチェック・確認画像・書き出し）。`render_views` で横・上・前など何方向からも撮れる |

## 動かし方（PowerShell）

```powershell
cd C:\dev\dinova
$B = "C:\Program Files\Blender Foundation\Blender 5.2\blender.exe"
# 2万面・絵 1024px に軽くする（最後の 1 にすると Draco 圧縮）
& $B -b -P tools\blender\decimate_glb.py -- models\trellis2\triceratops-trellis2-raw.glb models\trellis2\light\triceratops-trellis2-f20k-t1024.glb 20000 1024 0
# 骨入れと歩く動き。3つ目は確認用の画像のフォルダ（省略可）
& $B -b -P tools\blender\rig_quadruped.py -- triceratops models\trellis2\light\triceratops-trellis2-f20k-t1024.glb models\trellis2\rigged\triceratops-trellis2-anim.glb models\trellis2\rigged\preview
# 二足も最初の引数が種
& $B -b -P tools\blender\rig_biped.py -- allosaurus models\trellis2\allosaurus\allosaurus-trellis2-f20k-t1024.glb models\trellis2\allosaurus\rigged\allosaurus-trellis2-anim.glb models\trellis2\allosaurus\preview
```

自動のウェイトが「Bone Heat Weighting: failed」で全部の頂点に失敗したときは、種のファイルに `HEAT_SCALE = 100.0` を書く。
それでも全部失敗するとき（オルニトミムスの羽毛のように、離れた小さな塊が多いとき）は、種のファイルに `PROXY_VOXEL = 0.005` を書く。
メッシュをすき間の無い形に作り直した「代わりの形」で重みを計算し、元のメッシュへ写す（`rig_common._bind_by_proxy`。今は `rig_biped.py` だけが読む）
（計算のときに拡大する倍率。初めは 10。アロサウルスは爪などの小さな部品が55個に分かれていて、10 倍では全部失敗し、100 倍で 77個だけになった）。
首の長い二足で、首の付け根の皮ふが腕の骨に付いたときは、種のファイルに `ARM_ABOVE_SHOULDER = 0.03` を書く（肩より上の頂点を腕から外す。`docs/triassic.md`）。

翼竜（3つ目のフォルダに `<動き>_<向き>_<フレーム>.png` が出る）と、確認の GIF（横・上・前を並べる。Pillow が要るので Anaconda の Python）:

```powershell
& $B -b -P tools\blender\rig_pterosaur.py -- models\trellis2\pteranodon\pteranodon-trellis2-f20k-t1024.glb models\trellis2\pteranodon\rigged\pteranodon-trellis2-anim.glb models\trellis2\pteranodon\preview
py -3.13 tools\frames_to_gif.py models\trellis2\pteranodon\preview flap 1.0 models\trellis2\pteranodon\rigged\flap-side-top-front.gif side top front
```

ブラウザで見るときは、`tools/viewer/index.html` を手元のサーバー（`.claude/launch.json` の dinova-static。
`python -m http.server 8123`）で開く。`?m=5` が動き付きの版（`&clip=Eat` などで最初に再生する動きを選べる）。

## 別の恐竜に使うとき

`species/` に種のファイルを足す（`bones(verts)` と `MOTIONS` を持つ）。骨の位置は輪切りで測り直す。
色の絵が暗いときは `tools/glb/texture_brightness.py`（Anaconda の Python。Pillow）で参考画像と比べて明るくする。
