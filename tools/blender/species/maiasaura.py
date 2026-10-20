"""マイアサウラの骨の位置（rig_quadruped.py が読む、種ごとの設定）。

前提のモデル: models/trellis2/maiasaura/maiasaura-trellis2-f20k-t1024.glb（2万面の版）。
動きの数式は hadrosaur_motions.py（エドモントサウルスと同じカモノハシ竜の動き）。体の大きさに合わせて、歩幅などの数字だけ書き換える。

骨の位置は、このモデルを輪切りにして測った（2026-10-21）。体は y ごとの高さの範囲のまん中、足は高さごとの足の断面のまん中を、
左右別々にたどった。頭の先 y −0.50・首のいちばん細い所 y −0.32〜−0.36 はエドモントサウルスとほぼ同じだが、
体が低い（背中 z 0.33・腹の下 z 0.12。エドモントサウルスは 0.40・0.17）ので、足の骨は短い。
参考画像が歩きかけの姿で、左の後ろ足が後ろ・右の後ろ足が前、右の前足が前へ踏み出している。
"""

import hadrosaur_motions

# --- 体の大きさに合わせた動きの数字（エドモントサウルスの数字を上書きする）
# 前足（手の先まで 0.193）がエドモントサウルス（0.226）の約 0.86 倍なので、歩幅と足の上げ方も 0.86 倍にした。
# 1周期の長さは、エドモントサウルスと同じく Alexander 1976 の式で、ゲームの体長 9m のときに合わせた:
#   腰の高さ 0.22 × 9m = 1.98m、ストライド 2×0.06÷0.65 = 0.185（1.66m）、ストライド÷腰の高さ 0.84
#   → 速さ 0.25 × √(9.81×1.98) × 0.84^1.67 ≈ 0.82m/秒、1周期 1.66÷0.82 ≈ 2.0秒 ≈ 61フレーム
hadrosaur_motions.STRIDE_HALF = 0.06
hadrosaur_motions.WALK_FRAMES = 61
hadrosaur_motions.LIFT = {"front": 0.019, "hind": 0.024}
# 腹の下が z 0.12 と低いので、寝そべるときに下げる量を減らす（エドモントサウルスは 0.11）
hadrosaur_motions.SLEEP_DROP = 0.07
# エドモントサウルスの角度（地面から 16°）で足の甲を寝かせると、左の後ろ足の甲の肉が地面に 0.015 沈んだので、少し立てる
hadrosaur_motions.SLEEP_FOOT = {"hind": -hadrosaur_motions.math.pi / 2 + hadrosaur_motions.deg(26),
                                "front": hadrosaur_motions.SLEEP_FOOT["front"]}
# 頭が低い（口先 z 0.25。エドモントサウルスは 0.31）ので、エドモントサウルスの角度のままだと
# 口先が地面に 0.009（食べる）・0.022（飲む）沈んだ。角度を浅くした
deg = hadrosaur_motions.deg
hadrosaur_motions.EAT = {"chest": deg(12), "neck": deg(33), "head": deg(17)}
hadrosaur_motions.DRINK = {"chest": deg(13), "neck": deg(36), "head": deg(19)}
MOTIONS = hadrosaur_motions.motions()

# 体の中心線（Blender 座標。y は前が -、z は高さ）。輪切りの測定から:
# くちばしの先 y −0.50（z 0.25〜0.29）、とさか y −0.42〜−0.40（上の端 z 0.33）、首のいちばん細い所 y −0.32（z 0.17〜0.29）、
# 胴 y −0.28〜+0.06（腹の下 z≈0.12、背中 z≈0.33）、しっぽの先 y +0.50（z≈0.24）
BODY = {
    "hips": ((0, 0.07, 0.25), (0, -0.08, 0.235)),
    "chest": ((0, -0.08, 0.235), (0, -0.28, 0.215)),
    "neck": ((0, -0.28, 0.215), (0, -0.37, 0.255)),
    "head": ((0, -0.37, 0.255), (0, -0.50, 0.268)),
}
TAIL = [(0, 0.07, 0.25), (0, 0.16, 0.268), (0, 0.25, 0.268), (0, 0.34, 0.262), (0, 0.42, 0.255), (0, 0.50, 0.24)]

# 足: (x, y, z)。前足は 肩 → ひじ → 手首 → 手の先、後ろ足は 股 → ひざ → かかと → 指の付け根 → 指先。
# 恐竜の左は +X（頭が -Y を向くため）。左右で骨の長さをそろえた（後ろ足: 太もも 0.090・すね 0.117・足の甲 0.045・指 0.026、
# 前足: 0.071・0.081・0.042）。エドモントサウルスで、見えない側（右）をそのまま測ると骨が短くなり、立ち姿で左右がずれたため。
# 右の足は、足先（地面の断面）と足首の位置を測り、ひざ・ひじはその長さで余弦定理から計算した
# （右の後ろ足のひざ (−0.0945, 0.145)、右の前足のひじ (−0.237, 0.124)）。
# 右の前足は前へ踏み出していて、測った手首の位置（y −0.271, z 0.045）だと肩から届かないので、手首を少し上げた
LEGS = {
    "front.L": [(0.045, -0.235, 0.195), (0.048, -0.225, 0.125), (0.05, -0.215, 0.045), (0.052, -0.222, 0.004)],
    "front.R": [(-0.045, -0.235, 0.195), (-0.048, -0.237, 0.124), (-0.05, -0.268, 0.05), (-0.052, -0.279, 0.01)],
    "hind.L": [(0.057, -0.045, 0.22), (0.058, -0.045, 0.13), (0.056, 0.035, 0.045), (0.058, 0.005, 0.012), (0.058, -0.02, 0.004)],
    "hind.R": [(-0.057, -0.045, 0.22), (-0.058, -0.0945, 0.145), (-0.056, -0.055, 0.035), (-0.058, -0.095, 0.015), (-0.058, -0.12, 0.007)],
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
