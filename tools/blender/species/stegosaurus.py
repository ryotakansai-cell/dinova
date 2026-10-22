"""ステゴサウルスの骨の位置（rig_quadruped.py が読む、種ごとの設定）。

前提のモデル: models/trellis2/stegosaurus/stegosaurus-trellis2-f20k-t1024.glb（2万面の版）。
TRELLIS.2 がこのモデルだけ頭を +X に作ったので、decimate_glb.py の最後の引数 -90 で回して、ほかの種と同じ「頭が -Y」にしてある。

動きの数式は、マイアサウラ・エイニオサウルスと同じ hadrosaur_motions.py（足先の位置から関節の角度を計算するので、足がすべらない）。
骨の名前と本数（前足3本・後ろ足4本・しっぽ5本）もそれに合わせた。背中の板としっぽのトゲは骨を入れず、胴としっぽの骨と一緒に動かす。

骨の位置は、このモデルを輪切りにして測った（2026-10-22）。板が背中の真ん中に並ぶので、背中の高さは真ん中を除いた側面で見た。
頭 y −0.52〜−0.42（z 0.17〜0.27。小さく低い）、首 y −0.42〜−0.30、胴 y −0.30〜+0.04（腹の下 z≈0.10）、
しっぽ y +0.06〜+0.50（胴と同じくらい長い。先のトゲは z 0.30 まで上がる）。
足は高さごとの断面のまん中を左右別々にたどった。前足は柱のようにほぼまっすぐ立つ（研究のチェックどおり）。
参考画像が歩きかけの姿で、後ろ足は左が後ろ（足先 y −0.01）・右が前（−0.07）、前足は右が前（−0.30。左 −0.25）。
"""

import hadrosaur_motions

deg = hadrosaur_motions.deg

# --- 体の大きさに合わせた動きの数字（エドモントサウルスの数字を上書きする）
# 前足（肩の高さ 0.21）がエイニオサウルス（0.21）と同じくらいなので、歩幅も同じ ±0.065、足の上げ方はマイアサウラと同じ。
# 1周期の長さは、ほかの種と同じく Alexander 1976 の式で、ゲームの体長 9m（ロンドン自然史博物館の図鑑のページ）のときに合わせた:
#   腰の高さ 0.24 × 9m = 2.16m、ストライド 2×0.065÷0.65 = 0.20（1.80m）、ストライド÷腰の高さ 0.83
#   → 速さ 0.25 × √(9.81×2.16) × 0.83^1.67 ≈ 0.85m/秒、1周期 1.80÷0.85 ≈ 2.12秒 ≈ 64フレーム
hadrosaur_motions.STRIDE_HALF = 0.065
hadrosaur_motions.WALK_FRAMES = 64
hadrosaur_motions.LIFT = {"front": 0.019, "hind": 0.024}
# 腹の下が z 0.10 と低いので、寝そべるときに下げる量を減らす（エイニオサウルスと同じ）
hadrosaur_motions.SLEEP_DROP = 0.07
hadrosaur_motions.SLEEP_HEAD = {"neck": deg(3), "head": deg(3)}
hadrosaur_motions.SLEEP_FOOT = {"hind": -hadrosaur_motions.math.pi / 2 + deg(34),
                                "front": hadrosaur_motions.SLEEP_FOOT["front"]}
# 頭が低い（口先 z 0.19）ので、角度は小さめ。最初の 胸7°・首18°・頭18° では口先が地面から 0.061（食べる）・0.048（飲む）と高く、
# 低い草を食べる姿に見えなかったので、マイアサウラ（0.030・0.013）に近づくまで下げた
hadrosaur_motions.EAT = {"chest": deg(8), "neck": deg(22), "head": deg(22)}
hadrosaur_motions.DRINK = {"chest": deg(9), "neck": deg(26), "head": deg(24)}
MOTIONS = hadrosaur_motions.motions()

# 体の中心線（Blender 座標。y は前が -、z は高さ）
BODY = {
    "hips": ((0, 0.06, 0.27), (0, -0.10, 0.28)),
    "chest": ((0, -0.10, 0.28), (0, -0.30, 0.24)),
    "neck": ((0, -0.30, 0.24), (0, -0.42, 0.22)),
    "head": ((0, -0.42, 0.22), (0, -0.52, 0.195)),
}
TAIL = [(0, 0.06, 0.27), (0, 0.15, 0.26), (0, 0.24, 0.245), (0, 0.33, 0.235), (0, 0.42, 0.23), (0, 0.51, 0.235)]

# 足: (x, y, z)。前足は 肩 → ひじ → 手首 → 手の先、後ろ足は 股 → ひざ → かかと → 指の付け根 → 指先。恐竜の左は +X。
# 骨の長さは左右でそろえた（後ろ足: 太もも 0.108・すね 0.103・足の甲 0.039・指 0.026、前足: 0.087・0.085・0.044）。
# 左を測った形から長さを決め、右のひざ・ひじは余弦定理で計算した（右のひざ (−0.095, 0.138) は、測った (−0.09, 0.14) と合う）
LEGS = {
    "front.L": [(0.06, -0.255, 0.21), (0.058, -0.235, 0.125), (0.06, -0.24, 0.04), (0.064, -0.268, 0.006)],
    "front.R": [(-0.065, -0.26, 0.21), (-0.065, -0.268, 0.123), (-0.069, -0.287, 0.04), (-0.068, -0.315, 0.006)],
    "hind.L": [(0.075, -0.02, 0.24), (0.076, -0.045, 0.135), (0.08, 0.005, 0.045), (0.088, -0.015, 0.012), (0.09, -0.04, 0.004)],
    "hind.R": [(-0.075, -0.06, 0.24), (-0.077, -0.095, 0.138), (-0.077, -0.05, 0.045), (-0.085, -0.07, 0.012), (-0.09, -0.095, 0.004)],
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
