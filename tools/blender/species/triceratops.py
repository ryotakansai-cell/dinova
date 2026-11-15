"""トリケラトプスの骨の位置（rig_quadruped.py が読む、種ごとの設定）。

前提のモデル: models/trellis2/light/triceratops-trellis2-f20k-t1024.glb（2万面の版）。
骨の位置は、このトリケラトプスを輪切りにして測った値をもとに決めた（足の位置だけはメッシュから自動で探す）。
動きの数式は quadruped_motions.py。
"""

import numpy as np

import quadruped_motions
from quadruped_motions import MOTIONS  # noqa: F401  rig_quadruped.py が使う

# 体の中心線（Blender 座標。y は前が -、z は高さ）。輪切りの測定（2026-10-18）から:
# 腹の下 z≈0.10、背中 z≈0.38、えりかざりの付け根 y≈-0.25、くちばし y≈-0.43、しっぽの先 y≈0.50
BODY = {
    "hips": ((0, 0.08, 0.255), (0, -0.05, 0.27)),
    "chest": ((0, -0.05, 0.27), (0, -0.15, 0.245)),
    "neck": ((0, -0.15, 0.245), (0, -0.235, 0.27)),
    "head": ((0, -0.235, 0.27), (0, -0.43, 0.19)),
}
TAIL = [(0, 0.12, 0.245), (0, 0.20, 0.225), (0, 0.29, 0.195), (0, 0.38, 0.168), (0, 0.495, 0.158)]


def bones(verts):
    """骨の一覧: (名前, 根元, 先, 親, 親とつなぐか, 形を動かすか)。"""
    # 足の位置をメッシュから探す: 地面すれすれの点を、前後（y の大きなすき間）と左右（x の符号）で4つに分ける
    low = verts[verts[:, 2] < 0.03]
    ys = np.sort(low[:, 1])
    split = ys[np.argmax(np.diff(ys))] + np.max(np.diff(ys)) / 2
    feet = {}
    for side, sx in (("L", 1), ("R", -1)):  # 頭が -Y を向くので、恐竜の左は +X
        for part, cond in (("front", low[:, 1] < split), ("hind", low[:, 1] >= split)):
            feet[(part, side)] = low[cond & (np.sign(low[:, 0]) == sx)].mean(axis=0)
    print("[rig] feet", {f"{k[0]}{k[1]}": v.round(3).tolist() for k, v in feet.items()})

    out = [
        ("root", (0, 0, 0), (0, -0.15, 0), None, False, False),
        ("hips", *BODY["hips"], "root", False, True),
        ("chest", *BODY["chest"], "hips", True, True),
        ("neck", *BODY["neck"], "chest", True, True),
        ("head", *BODY["head"], "neck", True, True),
    ]
    prev = "hips"
    for i in range(len(TAIL) - 1):
        out.append((f"tail{i + 1}", TAIL[i], TAIL[i + 1], prev, i > 0, True))
        prev = f"tail{i + 1}"
    legs = {}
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
            out.append((name, joints[j], joints[j + 1], parent if j == 0 else names[j - 1], j > 0, True))
        legs[(part, side)] = [(p[1], p[2]) for p in joints]
    # 走る動き（quadruped_motions.run）に、足の関節の位置を渡す（足先の位置から関節の角度を計算するため）
    quadruped_motions.configure(legs)
    print(f"[rig] run speed {quadruped_motions.run_speed():.4f} body lengths/s")
    return out
