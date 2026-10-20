"""エイニオサウルスの骨の位置（rig_quadruped.py が読む、種ごとの設定）。

前提のモデル: models/trellis2/einiosaurus/einiosaurus-trellis2-f20k-t1024.glb（2万面の版）。

動きの数式は、トリケラトプスの quadruped_motions.py ではなく、カモノハシ竜と同じ hadrosaur_motions.py を使う。
同じ角竜だが、こちらを選んだ理由:
- 足先をどこに置くかから関節の角度を計算するので、歩くときに足が地面ですべらない（quadruped_motions.py は角度を直接書くので、すべりを抑えていない）
- 参考画像が歩きかけの姿で、後ろ足が前後に 0.07 ずれている（左が後ろ）。hadrosaur_motions.py は立ち姿で左右の足先を真ん中にそろえる。
  角度で書く方は、歩くときもずれたまま動く
- 水を飲む動き（Drink）がある
骨の名前と本数（前足3本・後ろ足4本・しっぽ5本）は hadrosaur_motions.py に合わせた。

骨の位置は、このモデルを輪切りにして測った（2026-10-21）。トリケラトプスと体の高さが近い（腹の下 z 0.12・背中 z 0.40。
トリケラトプスは 0.10・0.38）。頭が大きく、くちばしの先 y −0.43・えりかざりの後ろ y −0.20 まで。鼻の角の先は y −0.50。
前足は左右とも y −0.12 の同じ位置（そろっている）、後ろ足は左が y +0.15・右が y +0.08。
"""

import hadrosaur_motions

deg = hadrosaur_motions.deg

# --- 体の大きさに合わせた動きの数字（エドモントサウルスの数字を上書きする）
# 前足（手の先まで 0.22）と肩の高さ（0.21）の比がエドモントサウルス（0.226・0.225）に近いので、歩幅はやや狭い ±0.065。
# 1周期の長さは、Alexander 1976 の式で、ゲームの体長 5m のときに合わせた（体長は Paul 2010 の 4.5m と、
# ロンドン自然史博物館の 6m の間）:
#   腰の高さ 0.22 × 5m = 1.1m、ストライド 2×0.065÷0.65 = 0.20（1.0m）、ストライド÷腰の高さ 0.91
#   → 速さ 0.25 × √(9.81×1.1) × 0.91^1.67 ≈ 0.70m/秒、1周期 1.0÷0.70 ≈ 1.43秒 ≈ 43フレーム
hadrosaur_motions.STRIDE_HALF = 0.065
hadrosaur_motions.WALK_FRAMES = 43
hadrosaur_motions.SLEEP_DROP = 0.07
# 寝そべるときの首と頭。エドモントサウルスの角度（首26°・頭10°）だと、くちばしが地面に 0.027 入った
hadrosaur_motions.SLEEP_HEAD = {"neck": deg(3), "head": deg(3)}
# 足の甲を寝かせる角度。エドモントサウルスの角度（地面から 16°）だと、左の後ろ足の甲の肉が地面に 0.020 入った
hadrosaur_motions.SLEEP_FOOT = {"hind": -hadrosaur_motions.math.pi / 2 + deg(34),
                                "front": hadrosaur_motions.SLEEP_FOOT["front"]}
# 頭が低い（くちばしの先 z 0.14。エドモントサウルスは 0.31）ので、食べる・飲むときの角度はずっと小さくてよい
hadrosaur_motions.EAT = {"chest": deg(6), "neck": deg(14), "head": deg(16)}
hadrosaur_motions.DRINK = {"chest": deg(7), "neck": deg(16), "head": deg(18)}
MOTIONS = hadrosaur_motions.motions()

# 体の中心線（Blender 座標。y は前が -、z は高さ）。輪切りの測定から:
# くちばしの先 y −0.43（z 0.14〜0.17）、えりかざりの付け根 y −0.24（z 0.19〜0.34）、胴 y −0.18〜+0.20（腹の下 z≈0.12、背中 z≈0.40）、
# しっぽの先 y +0.50（z≈0.21。先が少し上を向く）
BODY = {
    "hips": ((0, 0.17, 0.26), (0, 0.0, 0.26)),
    "chest": ((0, 0.0, 0.26), (0, -0.17, 0.25)),
    "neck": ((0, -0.17, 0.25), (0, -0.25, 0.27)),
    "head": ((0, -0.25, 0.27), (0, -0.43, 0.17)),
}
TAIL = [(0, 0.17, 0.26), (0, 0.24, 0.248), (0, 0.31, 0.21), (0, 0.37, 0.188), (0, 0.43, 0.183), (0, 0.50, 0.207)]

# 足: (x, y, z)。前足は 肩 → ひじ → 手首 → 手の先、後ろ足は 股 → ひざ → かかと → 指の付け根 → 指先。恐竜の左は +X。
# 骨の長さは左右でそろえた（後ろ足: 太もも 0.095・すね 0.100・足の甲 0.048・指 0.026、前足: 0.086・0.086・0.052）。
# 後ろ足は、かかとと足先を左右それぞれ測り、ひざはその長さで余弦定理から計算した（左 (0.099, 0.125)、右 (0.059, 0.134)。
# 輪切りの z 0.12 の足のまん中 左 0.103・右 0.060 と合う）。
# 前足は肩の真下に手がつき、手の先（指）は前へ向く（研究のチェック: 横へ張り出さず、柱のようにまっすぐでもない）
LEGS = {
    "front.L": [(0.075, -0.11, 0.21), (0.09, -0.095, 0.125), (0.09, -0.105, 0.04), (0.09, -0.145, 0.006)],
    "front.R": [(-0.075, -0.11, 0.21), (-0.09, -0.095, 0.125), (-0.09, -0.105, 0.04), (-0.09, -0.145, 0.006)],
    "hind.L": [(0.075, 0.10, 0.22), (0.082, 0.099, 0.125), (0.085, 0.165, 0.05), (0.085, 0.135, 0.012), (0.085, 0.11, 0.004)],
    "hind.R": [(-0.075, 0.10, 0.22), (-0.078, 0.059, 0.134), (-0.078, 0.105, 0.045), (-0.078, 0.07, 0.012), (-0.078, 0.045, 0.004)],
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


hadrosaur_motions.configure({k: [(p[1], p[2]) for p in v] for k, v in LEGS.items()}, BODY["chest"][0][1:])
print(f"[rig] walk speed {hadrosaur_motions.walk_speed():.4f} body lengths/s")
