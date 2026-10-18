"""二足の恐竜（ティラノサウルス）に骨を入れ、動き（歩く・休む・伏せる・眠る・起き上がる）を付けて GLB で書き出す。

使い方（Blender を画面なしで動かす）:
  "C:\\Program Files\\Blender Foundation\\Blender 5.2\\blender.exe" -b -P rig_biped.py -- <入力.glb> <出力.glb> [確認画像のフォルダ]

前提: decimate_glb.py で軽くしたモデル（頭が GLB の +Z ＝ Blender の -Y、足の裏が高さ 0、体長およそ 1）。
骨の位置は、models/trellis2/trex の 2万面の版を、輪切りと高さごとの足の中心線で測って決めた（2026-10-18）。
別の二足の恐竜（ラプトルなど）に使うときは、下の数字を測り直す。動きの数式は biped_motions.py。
"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import biped_motions  # noqa: E402
import rig_common  # noqa: E402

# 体の中心線（Blender 座標。y は前が -、z は高さ）。測った値:
# 頭 y -0.50〜-0.29（あごの下 z≈0.28、頭のてっぺん z≈0.43）、首 y -0.29〜-0.20、腹の下 z≈0.20、
# しっぽは y 0.08〜0.50 で z≈0.32。参考画像が少し斜めからだったので、しっぽの先は +X（左）へ 0.1 曲がっている
BODY = {
    "hips": ((0, 0.03, 0.30), (0, -0.08, 0.30)),
    "chest": ((0, -0.08, 0.30), (0, -0.20, 0.31)),
    "neck": ((0, -0.20, 0.31), (0, -0.29, 0.33)),
    "head": ((0, -0.29, 0.33), (0, -0.49, 0.33)),
}
TAIL = [(0, 0.03, 0.30), (0, 0.12, 0.326), (0.003, 0.21, 0.328), (0.015, 0.30, 0.33), (0.045, 0.39, 0.32), (0.10, 0.49, 0.272)]
# 腕: 肩 → ひじ → 手の先。y -0.30〜-0.19、z 0.17〜0.26 の所にぶら下がっている
ARM = [(0.045, -0.21, 0.25), (0.05, -0.245, 0.21), (0.05, -0.27, 0.17)]
# 足: 腰の関節 → ひざ → かかと → 指の付け根 → 指先。高さごとの足の中心線から。
# 右足（-X）が前、左足（+X）が後ろに出た立ち姿
LEGS = {
    "L": [(0.05, -0.01, 0.29), (0.055, -0.065, 0.19), (0.045, 0.02, 0.08), (0.045, 0.0, 0.02), (0.05, -0.075, 0.008)],
    "R": [(-0.06, -0.03, 0.29), (-0.07, -0.09, 0.20), (-0.058, -0.045, 0.08), (-0.06, -0.07, 0.02), (-0.065, -0.165, 0.008)],
}

src, dst, preview_dir = rig_common.parse_args()
mesh_obj, verts = rig_common.load_mesh(src)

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
rig_common.run(src, dst, preview_dir, mesh_obj, verts, bones, biped_motions.MOTIONS)
