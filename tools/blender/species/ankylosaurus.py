"""アンキロサウルスの骨の位置（rig_quadruped.py が読む、種ごとの設定）。

前提のモデル: models/trellis2/ankylosaurus/ankylosaurus-trellis2-f20k-t1024.glb（2万面の版。頭は -Y で、回していない）。

動きの数式は、ステゴサウルスと同じ hadrosaur_motions.py（足先の位置から関節の角度を計算するので、足がすべらない）。
骨の名前と本数（前足3本・後ろ足4本・しっぽ5本）もそれに合わせた。よろいの骨としっぽのこぶには骨を入れず、胴としっぽの骨と一緒に動かす。

骨の位置は、このモデルを輪切りにして測った（2026-10-25）。
頭 y −0.50〜−0.30（z 0.13〜0.27）、首は短く y −0.30〜−0.27、胴 y −0.28〜+0.06（腹の下 z≈0.10・背中 z≈0.34）、
しっぽ y +0.06〜+0.50（真ん中の高さ z≈0.20 で、ほぼ水平。こぶは y +0.40〜+0.50）。
足は4本とも左右で同じ前後の位置にあった（TRELLIS.2 が左右そろえて作った）。前足の足先 y −0.24・x ±0.08、後ろ足 y +0.01・x ±0.095。
"""

import hadrosaur_motions

deg = hadrosaur_motions.deg

# --- 体の大きさに合わせた動きの数字（エドモントサウルスの数字を上書きする）
# 前足（肩の高さ 0.17）はステゴサウルス（0.21）より短いので、歩幅も短く ±0.05、足の上げ方も少し低くした。
# 1周期の長さは、ほかの種と同じく Alexander 1976 の式で、ゲームの体長 7m（Arbour & Mallon 2017 の 6〜8m の真ん中）のときに合わせた:
#   腰の高さ 0.20 × 7m = 1.40m、ストライド 2×0.05÷0.65 = 0.154（1.08m）、ストライド÷腰の高さ 0.77
#   → 速さ 0.25 × √(9.81×1.40) × 0.77^1.67 ≈ 0.60m/秒、1周期 1.08÷0.60 ≈ 1.80秒 ≈ 54フレーム
hadrosaur_motions.STRIDE_HALF = 0.05
hadrosaur_motions.WALK_FRAMES = 54
hadrosaur_motions.LIFT = {"front": 0.015, "hind": 0.018}
# 腹の下が z 0.10 と低いので、寝そべるときに下げる量を減らす（ステゴサウルスの 0.07 より少なく）
hadrosaur_motions.SLEEP_DROP = 0.06
# 最初は寝る姿で 0.0076（7m で約5cm）沈んだ。下げる量を 0.05 にしても、前足の手を浮かせても変わらず、
# 後ろ足の甲を 0.008 浮かせたら +0.0005 になった（寝かせた足の甲の、太い肉が地面に入っていた）
hadrosaur_motions.SLEEP_LIFT = {"hind": 0.008, "front": 0.012}
hadrosaur_motions.SLEEP_HEAD = {"neck": deg(2), "head": deg(2)}
hadrosaur_motions.SLEEP_FOOT = {"hind": -hadrosaur_motions.math.pi / 2 + deg(34),
                                "front": hadrosaur_motions.SLEEP_FOOT["front"]}
# 頭がとても低い（口先 z 0.14）ので、首と頭は少しだけ下げる
hadrosaur_motions.EAT = {"chest": deg(5), "neck": deg(14), "head": deg(14)}
hadrosaur_motions.DRINK = {"chest": deg(6), "neck": deg(17), "head": deg(16)}
# 走る（2026-11-15）。四本足でしか歩けないので、斜めの足どうしを同時に出す速歩（trot）にする。重い体なので、足が浮く時はほんの少し。
# 1周期で 2×0.056÷0.44 = 0.255（体長 7m で 1.8m）進み、16コマ（0.53秒）で 3.3m/秒。ゲームの走る速さ 4m/秒（目安）では 1.2倍で再生する。
# よろい竜がどのくらい速く走れたかは、研究で決まっていない（重い体と短い足から、速くはなかったと考えられている）
hadrosaur_motions.RUN.update({
    "gait": "trot", "frames": 16, "duty": 0.44, "stride": 0.056, "forward": 0.0,
    "lift": {"front": 0.022, "hind": 0.026}, "crouch": 0.02, "bob": 0.004,
    "land": deg(-4), "push": deg(14), "flex": deg(18), "toe": deg(20),
})

# しっぽの先の半分（こぶの柄）は、骨が組み合わさって固く、曲がらなかった（Arbour & Mallon 2017 の「stiff distal tail」）。
# そこで tail3〜5 は、親の骨に対して曲げない（柄とこぶが1本の棒として、付け根の曲がりに合わせて動く）
_tail = hadrosaur_motions._tail


def _stiff_tail(pose, *args, **kwargs):
    _tail(pose, *args, **kwargs)
    for i in (3, 4, 5):
        pose[f"tail{i}"] = (0, 0, 0)


hadrosaur_motions._tail = _stiff_tail
MOTIONS = hadrosaur_motions.motions()

# 体の中心線（Blender 座標。y は前が -、z は高さ）
BODY = {
    "hips": ((0, 0.06, 0.24), (0, -0.10, 0.25)),
    "chest": ((0, -0.10, 0.25), (0, -0.27, 0.22)),
    "neck": ((0, -0.27, 0.22), (0, -0.33, 0.20)),
    "head": ((0, -0.33, 0.20), (0, -0.49, 0.175)),
}
TAIL = [(0, 0.06, 0.24), (0, 0.15, 0.215), (0, 0.24, 0.205), (0, 0.33, 0.202), (0, 0.41, 0.21), (0, 0.50, 0.21)]

# 足: (x, y, z)。前足は 肩 → ひじ → 手首 → 手の先、後ろ足は 股 → ひざ → かかと → 指の付け根 → 指先。恐竜の左は +X。
# 左右が同じ形なので、右は左の x を反対にしただけ
_FRONT = [(0.08, -0.215, 0.175), (0.086, -0.205, 0.10), (0.086, -0.215, 0.035), (0.084, -0.245, 0.006)]
_HIND = [(0.09, 0.03, 0.20), (0.095, 0.01, 0.12), (0.095, 0.04, 0.045), (0.095, 0.02, 0.012), (0.095, -0.012, 0.004)]
LEGS = {
    "front.L": _FRONT,
    "front.R": [(-x, y, z) for x, y, z in _FRONT],
    "hind.L": _HIND,
    "hind.R": [(-x, y, z) for x, y, z in _HIND],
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
