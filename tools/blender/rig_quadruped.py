"""四足の恐竜（トリケラトプス）に骨を入れ、動き（歩く・休む・食べる・寝る）を付けて GLB で書き出す。

使い方（Blender を画面なしで動かす）:
  "C:\\Program Files\\Blender Foundation\\Blender 5.2\\blender.exe" -b -P rig_quadruped.py -- <入力.glb> <出力.glb> [確認画像のフォルダ]

前提: decimate_glb.py で軽くしたモデル（頭が GLB の +Z ＝ Blender の -Y、足の裏が高さ 0、体長およそ 1）。
骨の位置は、このトリケラトプスを輪切りにして測った値をもとに決めた（足の位置だけはメッシュから自動で探す）。
別の恐竜に使うときは BODY と TAIL を測り直す。

骨入れの方法: Blender の「自動のウェイト」（骨からの熱の伝わり方で、どの頂点をどの骨で動かすかを決める）。
共通の手順は rig_common.py、動きの数式は quadruped_motions.py（骨の名前が同じなら、ほかの四足の恐竜にも使い回せる）。
"""

import sys
from pathlib import Path

import numpy as np

# 同じフォルダのスクリプトを読めるようにする（Blender は -P のスクリプトの場所を探さないため）
sys.path.insert(0, str(Path(__file__).resolve().parent))
import rig_common  # noqa: E402
from quadruped_motions import MOTIONS  # noqa: E402

# 体の中心線（Blender 座標。y は前が -、z は高さ）。輪切りの測定（2026-10-18）から:
# 腹の下 z≈0.10、背中 z≈0.38、えりかざりの付け根 y≈-0.25、くちばし y≈-0.43、しっぽの先 y≈0.50
BODY = {
    "hips": ((0, 0.08, 0.255), (0, -0.05, 0.27)),
    "chest": ((0, -0.05, 0.27), (0, -0.15, 0.245)),
    "neck": ((0, -0.15, 0.245), (0, -0.235, 0.27)),
    "head": ((0, -0.235, 0.27), (0, -0.43, 0.19)),
}
TAIL = [(0, 0.12, 0.245), (0, 0.20, 0.225), (0, 0.29, 0.195), (0, 0.38, 0.168), (0, 0.495, 0.158)]

src, dst, preview_dir = rig_common.parse_args()
mesh_obj, verts = rig_common.load_mesh(src)

# --- 足の位置をメッシュから探す: 地面すれすれの点を、前後（y の大きなすき間）と左右（x の符号）で4つに分ける
low = verts[verts[:, 2] < 0.03]
ys = np.sort(low[:, 1])
split = ys[np.argmax(np.diff(ys))] + np.max(np.diff(ys)) / 2
feet = {}
for side, sx in (("L", 1), ("R", -1)):  # 頭が -Y を向くので、恐竜の左は +X
    for part, cond in (("front", low[:, 1] < split), ("hind", low[:, 1] >= split)):
        feet[(part, side)] = low[cond & (np.sign(low[:, 0]) == sx)].mean(axis=0)
print("[rig] feet", {f"{k[0]}{k[1]}": v.round(3).tolist() for k, v in feet.items()})

# --- 骨の一覧: (名前, 根元, 先, 親, 親とつなぐか, 形を動かすか)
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
for (part, side), f in feet.items():
    fx, fy = float(f[0]), float(f[1])
    if part == "front":
        # 前足は肩の真下に手がつく（研究のチェックどおり）。肘は少しだけ後ろ
        joints = [(fx * 0.95, fy, 0.20), (fx, fy + 0.015, 0.115), (fx, fy, 0.035), (fx, fy - 0.045, 0.005)]
        parent = "chest"
    else:
        # 後ろ足は膝が前、かかとが後ろ（鳥やワニと同じ向きの関節）
        joints = [(fx * 0.9, fy, 0.215), (fx, fy - 0.03, 0.125), (fx, fy + 0.02, 0.04), (fx, fy - 0.04, 0.005)]
        parent = "hips"
    names = [f"{part}_upper.{side}", f"{part}_lower.{side}", f"{part}_toe.{side}"]
    for j, name in enumerate(names):
        bones.append((name, joints[j], joints[j + 1], parent if j == 0 else names[j - 1], j > 0, True))

rig_common.run(src, dst, preview_dir, mesh_obj, verts, bones, MOTIONS)
