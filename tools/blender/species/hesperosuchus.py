"""ヘスペロスクス（Hesperosuchus agilis）の骨の位置（rig_quadruped.py が読む、種ごとの設定）。

前提のモデル: models/trellis2/hesperosuchus/hesperosuchus-trellis2-f20k-t1024.glb（2万面の版）。
ワニの遠い親せき（初期のワニ形類）。足を体の真下に立てて歩く四足なので、ステゴサウルスと同じく
hadrosaur_motions.py（足先の位置から関節の角度を計算するので、足がすべらない）と、同じ骨の名前と本数（前足3本・後ろ足4本・しっぽ5本）を使う。
背中の骨の板には骨を入れず、胴としっぽの骨と一緒に動かす。

骨の位置は、このモデルを輪切りにして測った（2026-11-04）。
頭 y −0.50〜−0.35（z 0.29〜0.375）、首 y −0.35〜−0.27（短い）、胴 y −0.27〜+0.10（腹の下 z≈0.19・背中 z≈0.33）、しっぽ y +0.10〜+0.50。
前足は左右とも y −0.27〜−0.22 にまっすぐ立つ（研究のチェックどおり、横へ張り出さない）。
後ろ足は、すねが長く前へ伸び、足の甲はほぼ縦（つま先で立つ）。参考画像が歩きかけの姿で、左（+X）が後ろ・右（-X）が前。
"""

import hadrosaur_motions

deg = hadrosaur_motions.deg

# --- 体の大きさに合わせた動きの数字（エドモントサウルスの数字を上書きする）
# 前足（肩の高さ 0.245）がステゴサウルス（0.21）より少し高いので、歩幅は少し広く ±0.07。
# 1周期の長さは、ほかの種と同じく Alexander 1976 の式で、ゲームの体長 1.2m（ジャッカルくらい。体長の数字は確かめられていない）のときに合わせた:
#   腰の高さ 0.25 × 1.2m = 0.30m、ストライド 2×0.07÷0.65 = 0.215（0.26m）、ストライド÷腰の高さ 0.86
#   → 速さ 0.25 × √(9.81×0.30) × 0.86^1.67 ≈ 0.33m/秒、1周期 0.26÷0.33 ≈ 0.77秒 ≈ 23フレーム
# 体が小さいので、足をせわしなく動かす
hadrosaur_motions.STRIDE_HALF = 0.07
hadrosaur_motions.WALK_FRAMES = 23
hadrosaur_motions.LIFT = {"front": 0.022, "hind": 0.026}
# 腹の下が z 0.19。寝そべるときに下げる量（数字は地面のチェックで決める）
# 眠るときに 0.0095 沈む（地面のチェックの Sleep）。0.09 にしても変わらなかったので、沈むのは体ではなく、たたんだ足の先。
# 体長 1.2m で約1cm なので、このままにした
hadrosaur_motions.SLEEP_DROP = 0.10
hadrosaur_motions.SLEEP_HEAD = {"neck": deg(4), "head": deg(4)}
# 頭が高め（口先 z 0.32。ステゴサウルスは 0.19）なので、大きめの角度から始める（数字は地面のチェックで決める）。
# 肉食なので、食べる動きはゲームでは使わない（休むときは Idle。dinos.ts の restClips）が、骨の動きの一覧はそろえておく
hadrosaur_motions.EAT = {"chest": deg(12), "neck": deg(32), "head": deg(28)}
hadrosaur_motions.DRINK = {"chest": deg(13), "neck": deg(36), "head": deg(30)}
MOTIONS = hadrosaur_motions.motions()

# 体の中心線（Blender 座標。y は前が -、z は高さ）
BODY = {
    "hips": ((0, 0.10, 0.29), (0, -0.02, 0.27)),
    "chest": ((0, -0.02, 0.27), (0, -0.27, 0.255)),
    "neck": ((0, -0.27, 0.255), (0, -0.35, 0.31)),
    "head": ((0, -0.35, 0.315), (0, -0.50, 0.32)),
}
TAIL = [(0, 0.10, 0.29), (0, 0.18, 0.31), (0, 0.26, 0.327), (0, 0.34, 0.332), (0, 0.42, 0.315), (0, 0.50, 0.285)]

# 足: (x, y, z)。前足は 肩 → ひじ → 手首 → 手の先、後ろ足は 股 → ひざ → かかと → 指の付け根 → 指先。恐竜の左は +X。
# 後ろ足の骨の長さは左右でそろえた（太もも 0.095・すね 0.102）。かかと（足の甲の上の端。z 0.10 で、すねが前へ曲がり始める所）を
# 左右それぞれ測り、ひざは股とかかとから余弦定理で、ひざが前に出る方の解にした
# （左 (0.004, 0.161)・右 (−0.053, 0.195) は、輪切りの足のまとまりの真ん中（左 −0.013・右 −0.05、z 0.175）と 0.02 ほどで合う）
LEGS = {
    "front.L": [(0.065, -0.245, 0.245), (0.064, -0.228, 0.14), (0.065, -0.236, 0.035), (0.07, -0.268, 0.005)],
    "front.R": [(-0.065, -0.245, 0.245), (-0.064, -0.228, 0.14), (-0.065, -0.236, 0.035), (-0.07, -0.268, 0.005)],
    "hind.L": [(0.07, 0.02, 0.255), (0.066, 0.0036, 0.1614), (0.06, 0.085, 0.10), (0.06, 0.06, 0.015), (0.065, 0.022, 0.004)],
    "hind.R": [(-0.07, 0.02, 0.255), (-0.066, -0.0533, 0.1945), (-0.062, -0.015, 0.10), (-0.065, -0.045, 0.015), (-0.07, -0.105, 0.004)],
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
