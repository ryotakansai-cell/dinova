"""二足の恐竜（ティラノ・アロサウルス）に骨を入れ、動き（歩く・休む・飲む・伏せる・眠る・起き上がる）を付けて GLB で書き出す。

使い方（Blender を画面なしで動かす）:
  "C:\\Program Files\\Blender Foundation\\Blender 5.2\\blender.exe" -b -P rig_biped.py -- <種> <入力.glb> <出力.glb> [確認画像のフォルダ]
  <種> は species/ の下のファイルの名前（trex・allosaurus）

前提: decimate_glb.py で軽くしたモデル（頭が GLB の +Z ＝ Blender の -Y、足の裏が高さ 0、体長およそ 1）。
骨の位置（BODY・TAIL・ARM・LEGS）と動き（MOTIONS）は、種ごとのファイル（species/<種>.py）に分けた。
2026-10-22 にアロサウルスを足すまでは、ティラノの数字をここに直接書いていた（rig_quadruped.py と同じ形にそろえた）。
動きの数式は biped_motions.py。
"""

import importlib
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(HERE / "species"))
import biped_motions  # noqa: E402
import rig_common  # noqa: E402

species = importlib.import_module(sys.argv[sys.argv.index("--") + 1])
# 自動のウェイトのときに拡大する倍率。種のファイルに HEAT_SCALE があればそれを使う（rig_common.S の説明）
rig_common.S = getattr(species, "HEAT_SCALE", rig_common.S)
# 腕の骨が肩より上の頂点を持たないようにする（rig_common.bind の説明。首の長い種だけ）
rig_common.ARM_ABOVE_SHOULDER = getattr(species, "ARM_ABOVE_SHOULDER", None)
# 重みを「代わりの形」で計算する（rig_common._bind_by_proxy の説明。羽毛のかけらが多い種だけ）
rig_common.PROXY_VOXEL = getattr(species, "PROXY_VOXEL", None)
src, dst, preview_dir = rig_common.parse_args(skip=1)
mesh_obj, verts = rig_common.load_mesh(src)
BODY, TAIL, ARM, LEGS = species.BODY, species.TAIL, species.ARM, species.LEGS

bones = [
    ("root", (0, 0, 0), (0, -0.15, 0), None, False, False),
    ("hips", *BODY["hips"], "root", False, True),
    ("chest", *BODY["chest"], "hips", True, True),
    ("neck", *BODY["neck"], "chest", True, True),
    ("head", *BODY["head"], "neck", True, True),
]
prev = "hips"
for i in range(len(TAIL) - 1):
    bones.append((f"tail{i + 1}", TAIL[i], TAIL[i + 1], prev, i > 0, True))
    prev = f"tail{i + 1}"
for side, sx in (("L", 1), ("R", -1)):
    a = [(p[0] * sx, p[1], p[2]) for p in ARM]
    bones.append((f"arm_upper.{side}", a[0], a[1], "chest", False, True))
    bones.append((f"arm_lower.{side}", a[1], a[2], f"arm_upper.{side}", True, True))
    j = LEGS[side]
    names = [f"thigh.{side}", f"shin.{side}", f"foot.{side}", f"toe.{side}"]
    for k, name in enumerate(names):
        bones.append((name, j[k], j[k + 1], "hips" if k == 0 else names[k - 1], k > 0, True))

# 動きの数式に、骨の位置（横から見た y と z）を渡す。足の角度を左右それぞれ計算するため
biped_motions.configure({
    side: dict(zip(("hip", "knee", "ankle", "ball", "toe"), [(p[1], p[2]) for p in LEGS[side]]))
    for side in ("L", "R")
})
rig_common.run(src, dst, preview_dir, mesh_obj, verts, bones, species.MOTIONS)
# 走る動きの速さ（体長 1 の単位。ゲームの game/src/game/gaits.ts に書く）と、足が届かなかった長さ（0 なら足先は決めた所に届いている）
print(f"[rig] run speed {biped_motions.run_speed():.4f} body lengths/s, short {biped_motions.run_short():.4f}")
