"""エドモントサウルスの骨の位置（rig_quadruped.py が読む、種ごとの設定）。

前提のモデル: models/trellis2/edmontosaurus/edmontosaurus-trellis2-f20k-t1024.glb（2万面の版）。
動きの数式は hadrosaur_motions.py（足先の位置から関節の角度を計算する）。

骨の位置は、このモデルを輪切りにして測った（2026-10-19）。体は y ごとの高さの範囲のまん中、
足は高さごとの足の断面のまん中を、左右別々にたどった。測り方と数字は docs/edmontosaurus.md。
参考画像が歩きかけの姿なので、左右の足は前後にずれている（左の前足と後ろ足が後ろ、右が前）。
左右で同じ数字を使うと、骨が足の肉から外れるので、左右それぞれ測った位置にした。

トリケラトプス（species/triceratops.py）と比べた違い（体長 1 の単位）:
- 肩の高さ 0.225（トリケラトプス 0.20）、腰の関節 0.27（同 0.215）。後ろ足が前足よりずっと長い
- 前足は細い（前後の太さ 0.03〜0.04。トリケラトプスの前足は 0.06 ほど）
- 後ろ足は骨が4本（太もも・すね・足の甲・指）。つま先で立ち、かかとが地面から 0.05 上がっている
"""

import hadrosaur_motions
from hadrosaur_motions import MOTIONS  # noqa: F401  rig_quadruped.py が使う

# 体の中心線（Blender 座標。y は前が -、z は高さ）。輪切りの測定から:
# くちばしの先 y −0.50（z 0.29〜0.33）、頭の後ろ y −0.38〜−0.40（z 0.28〜0.37）、首のいちばん細い所 y −0.32〜−0.36、
# 胴 y −0.30〜+0.06（腹の下 z≈0.17、背中 z≈0.40）、しっぽの先 y +0.50（z≈0.27）
BODY = {
    "hips": ((0, 0.07, 0.305), (0, -0.08, 0.29)),
    "chest": ((0, -0.08, 0.29), (0, -0.27, 0.27)),
    "neck": ((0, -0.27, 0.27), (0, -0.38, 0.31)),
    "head": ((0, -0.38, 0.31), (0, -0.50, 0.31)),
}
TAIL = [(0, 0.07, 0.305), (0, 0.16, 0.318), (0, 0.25, 0.315), (0, 0.34, 0.308), (0, 0.42, 0.293), (0, 0.50, 0.268)]

# 足: (x, y, z)。前足は 肩 → ひじ → 手首 → 手の先、後ろ足は 股 → ひざ → かかと → 指の付け根 → 指先。
# 恐竜の左は +X（頭が -Y を向くため）。参考画像は左側から描いてあるので、左の足の形の方が確か。
# 右の足は、骨の長さを左と同じにして（後ろ足: 太もも 0.116・すね 0.137・足の甲 0.050・指 0.036、前足: 0.086・0.092・0.048）、
# 右の足の肉の中心線にそって置いた。右の足をそのまま測ると、すねが左より1割あまり短く（見えない側を TRELLIS.2 が推測した形のため）、
# 立ち姿で左右のひざの位置が 0.06 ずれた
LEGS = {
    "front.L": [(0.05, -0.235, 0.225), (0.055, -0.222, 0.14), (0.06, -0.205, 0.05), (0.06, -0.215, 0.004)],
    "front.R": [(-0.05, -0.235, 0.225), (-0.055, -0.232, 0.14), (-0.06, -0.258, 0.05), (-0.06, -0.278, 0.005)],
    "hind.L": [(0.07, -0.055, 0.27), (0.075, -0.04, 0.155), (0.065, 0.045, 0.048), (0.07, 0.01, 0.012), (0.075, -0.025, 0.004)],
    "hind.R": [(-0.07, -0.055, 0.27), (-0.075, -0.068, 0.155), (-0.065, -0.022, 0.026), (-0.07, -0.068, 0.006), (-0.075, -0.104, 0.002)],
}
NAMES = {"front": ["front_upper", "front_lower", "front_hand"], "hind": ["hind_thigh", "hind_shin", "hind_foot", "hind_toe"]}


def bones(verts):
    """骨の一覧: (名前, 根元, 先, 親, 親とつなぐか, 形を動かすか)。verts は使わない（足の位置も測って書いたため）。"""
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
    for key, joints in LEGS.items():
        part, side = key.split(".")
        names = [f"{n}.{side}" for n in NAMES[part]]
        parent = "chest" if part == "front" else "hips"
        for j, name in enumerate(names):
            out.append((name, joints[j], joints[j + 1], parent if j == 0 else names[j - 1], j > 0, True))
    return out


# 動きの数式に、横から見た関節の位置 (y, z) と、胸の骨の根元を渡す
hadrosaur_motions.configure({k: [(p[1], p[2]) for p in v] for k, v in LEGS.items()}, BODY["chest"][0][1:])
print(f"[rig] walk speed {hadrosaur_motions.walk_speed():.4f} body lengths/s")
