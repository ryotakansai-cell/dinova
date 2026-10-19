"""翼竜（プテラノドン）の飛ぶ動き（滑空・羽ばたき・左右の旋回）を、骨ごとの回転の数式として書いたもの。

rig_pterosaur.py が作る骨の名前（root, body, neck, head, crest, tail, wing_upper.L, wing_fore.L, wing_hand.L,
finger1.L〜finger3.L, thigh.L, shin.L, foot.L と .R）を前提にしている。

回転の決まり（rig_pterosaur.py で骨の向きをそろえてある）:
- 体・首・頭（前を向く骨）: X の + は下向き（うなずく）、Z の + は右を向く、Y の + は右へ傾く（左の翼が上がる）
- 足・しっぽ（後ろを向く骨）: X の + は先が上がる
- 翼の骨: X の + は翼の先が上がる（左右とも同じ）。Z と Y は左右で向きが逆になるので、下の _wing() で左右の符号を掛ける
  - 後ろへ流す（Z）: 翼の先が後ろへ動く
  - ひねる（Y）: 翼の後ろの縁が上がる（前の縁が下がる＝前へ倒す）

動きの関数は t（0 以上 1 未満）を受け取り、({骨の名前: (X, Y, Z) の回転}, 体の上下) を返す（rig_common.bake が焼き込む）。
体全体を大きく傾ける旋回の「バンク」は、ゲーム（game/src/flyers.ts）で体ごと回す。ここで作るのは、
その上に重ねる首と翼の小さな動きだけ（動きの中で体を回すと、ゲームの傾きと二重になるため）。
"""

import math

SIDES = (("L", 1), ("R", -1))
FINGERS = ("finger1", "finger2", "finger3")


def deg(d):
    return math.radians(d)


def _wing(pose, side, s, bone, up=0.0, back=0.0, twist=0.0):
    """翼の骨1本の回転を、左右で同じ意味の数（上げる・後ろへ流す・前へ倒す、度）から作る。"""
    pose[f"{bone}.{side}"] = (deg(up), deg(twist) * s, deg(back) * s)


# --- 滑空（4 秒）。翼はほぼ止めたまま、風に合わせて体を小さく傾け、頭であたりを見る
GLIDE_FRAMES = 120


def glide(t):
    pose = {}
    w = 2 * math.pi * t
    # 体の小さな傾き（左右 ±3°、前後 ±1.5°）。ゲームの旋回の傾きとは別の、空気のゆれに合わせた細かい動き
    pose["body"] = (deg(1.5) * math.sin(2 * w + 0.7), deg(3) * math.sin(w), 0)
    # 頭は体の傾きを少し打ち消して、水平を保ちながら左右を見る（鳥も飛びながら頭をあまり動かさない）
    pose["neck"] = (0, -deg(1.5) * math.sin(w), deg(4) * math.sin(w + 1.2))
    pose["head"] = (deg(1.5) * math.sin(2 * w), -deg(1.5) * math.sin(w), deg(6) * math.sin(w + 1.2))
    for side, s in SIDES:
        # 体が右へ傾いたら左の翼をわずかに上げて戻す、という小さな調整。翼の先は空気の力でわずかにしなる
        trim = 2.0 * math.sin(w) * s
        _wing(pose, side, s, "wing_upper", up=trim)
        for i, f in enumerate(FINGERS):
            _wing(pose, side, s, f, up=1.0 * math.sin(2 * w - 0.6 * i))
        pose[f"thigh.{side}"] = (deg(1.5) * math.sin(w + 0.5 * s), 0, 0)
    pose["tail"] = (deg(2) * math.sin(2 * w), 0, 0)
    return pose, 0.0


# --- 羽ばたき（1 秒＝1 回）。周期の決め方は docs/pteranodon.md:
# 鳥・虫・コウモリ・クジラに共通の式 f = 0.88 × √(体重) ÷ (翼の面積)（Jensen ら 2024）に、プテラノドンの体重 20〜35kg
# （Witton & Habib 2010）と、このモデルの翼の面積を翼幅 6m に直した値を入れると、約 0.8〜1.1 回/秒になった。そのまん中の 1 回/秒
FLAP_FRAMES = 30
_FLAP_UP = 28  # 打ち上げのいちばん上（滑空の姿勢からの角度、度）
_FLAP_DOWN = 22  # 打ち下ろしのいちばん下


def flap(t):
    pose = {}
    w = 2 * math.pi * t
    for side, s in SIDES:
        # 肩: t=0 でいちばん上、t=0.5 でいちばん下。打ち下ろし（力を出す方）を少し速くするため、時間を少しゆがめる
        tt = t + 0.06 * math.sin(w)
        shoulder = (_FLAP_UP - _FLAP_DOWN) / 2 + (_FLAP_UP + _FLAP_DOWN) / 2 * math.cos(2 * math.pi * tt)
        down = math.sin(2 * math.pi * tt)  # + の間が打ち下ろし
        # 打ち上げでは手首を少し曲げて翼を後ろへ流し、空気の抵抗を減らす（鳥と同じ考え方。翼竜の手首もある程度曲がる）
        flex = max(0.0, -down)
        _wing(pose, side, s, "wing_upper", up=shoulder, back=4 * flex, twist=4 * down)
        _wing(pose, side, s, "wing_fore", up=-6 * flex, back=-4 * flex)
        _wing(pose, side, s, "wing_hand", up=-4 * flex, back=8 * flex)
        # 翼の指は肩より少し遅れて動き、先までしなる波になる（大きな膜の翼が、根元から先へ力を伝える形）
        for i, f in enumerate(FINGERS):
            lag = 0.35 * (i + 1)
            _wing(pose, side, s, f, up=6 * math.cos(2 * math.pi * tt - lag) * (0.6 + 0.2 * i), twist=3 * down)
        pose[f"thigh.{side}"] = (deg(3) * math.cos(w - 0.8), 0, 0)
    # 打ち下ろしで体がわずかに持ち上がる。首と頭はそれを打ち消して、目の高さを保つ
    lift = math.sin(w)
    pose["body"] = (-deg(2) * lift, 0, 0)
    pose["neck"] = (deg(3) * lift, 0, 0)
    pose["head"] = (deg(1.5) * lift, 0, 0)
    pose["tail"] = (deg(3) * math.cos(w), 0, 0)
    return pose, 0.004 * lift


# --- 旋回（2 秒のくり返し）。左（TurnL）と右（TurnR）。体を傾けるのはゲームの側で、ここでは
# 曲がる方へ首と頭を向け、内側の翼を少し後ろへ流して下げ、外側の翼を伸ばす（鳥が曲がるときの翼の形）
TURN_FRAMES = 60


def _turn(t, dir_):
    """dir_: 左 +1、右 -1"""
    pose = {}
    w = 2 * math.pi * t
    look = deg(14) * dir_
    pose["neck"] = (0, 0, -look * 0.5)  # Z の + は右向きなので、左へ向けるときは -
    # 体は曲がる側へ傾く（ゲームの側）ので、頭は反対へ少し傾けて水平に近づける（鳥も旋回中に頭を水平に保つ）
    pose["head"] = (0, deg(6) * dir_, -look * 0.5 + deg(2) * math.sin(w))
    for side, s in SIDES:
        inner = 1.0 if (side == "L") == (dir_ > 0) else -1.0  # 曲がる側の翼なら 1
        _wing(pose, side, s, "wing_upper", up=-2 * inner, back=4 * inner)
        _wing(pose, side, s, "wing_hand", back=3 * inner)
        for i, f in enumerate(FINGERS):
            _wing(pose, side, s, f, up=-2 * inner + 1.0 * math.sin(2 * w - 0.6 * i), twist=1.5 * inner)
        # 後ろ足の先を少し曲がる側へ振る（船のかじと同じで、後ろの先を左へ振ると頭が左を向く）。
        # 足と足の間の膜をかじのように使ったという考えはあるが、確かめられてはいない。Z の + は先が右へ動く
        pose[f"thigh.{side}"] = (deg(2), 0, -deg(4) * dir_)
    pose["tail"] = (0, 0, -deg(5) * dir_)
    return pose, 0.0


def turn_left(t):
    return _turn(t, 1)


def turn_right(t):
    return _turn(t, -1)


MOTIONS = [
    ("Glide", GLIDE_FRAMES, glide),
    ("Flap", FLAP_FRAMES, flap),
    ("TurnL", TURN_FRAMES, turn_left),
    ("TurnR", TURN_FRAMES, turn_right),
]
