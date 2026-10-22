"""四足の恐竜に骨を入れ、動き（歩く・休む・食べる・寝る など）を付けて GLB で書き出す。

使い方（Blender を画面なしで動かす）:
  "C:\Program Files\Blender Foundation\Blender 5.2\blender.exe" -b -P rig_quadruped.py -- <種> <入力.glb> <出力.glb> [確認画像のフォルダ]
  <種> は species/ の下のファイルの名前（triceratops・edmontosaurus）

前提: decimate_glb.py で軽くしたモデル（頭が GLB の +Z ＝ Blender の -Y、足の裏が高さ 0、体長およそ 1）。

骨の位置と、どの動きを付けるかは、種ごとのファイル（species/<種>.py）に分けた。恐竜ごとに体の形が違い、
骨の位置は輪切りで測り直すので、1つのファイルに書くと、別の恐竜の数字で上書きしてしまうため。
種のファイルは bones(verts)（骨の一覧を返す）と MOTIONS（動きの一覧）を持つ。

骨入れの方法: Blender の「自動のウェイト」（骨からの熱の伝わり方で、どの頂点をどの骨で動かすかを決める）。
共通の手順は rig_common.py。
"""

import importlib
import sys
from pathlib import Path

# 同じフォルダと species/ のスクリプトを読めるようにする（Blender は -P のスクリプトの場所を探さないため）
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(HERE / "species"))
import rig_common  # noqa: E402

species_name = sys.argv[sys.argv.index("--") + 1]
species = importlib.import_module(species_name)
# 自動のウェイトのときに拡大する倍率。種のファイルに HEAT_SCALE があればそれを使う（rig_common.S の説明）
rig_common.S = getattr(species, "HEAT_SCALE", rig_common.S)
src, dst, preview_dir = rig_common.parse_args(skip=1)
mesh_obj, verts = rig_common.load_mesh(src)
rig_common.run(src, dst, preview_dir, mesh_obj, verts, species.bones(verts), species.MOTIONS)
