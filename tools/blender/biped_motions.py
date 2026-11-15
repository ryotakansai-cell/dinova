"""二足の恐竜（ティラノなどの獣脚類）の動き（歩く・休む・伏せる・眠る・起き上がる）を、骨ごとの回転の数式として書いたもの。

rig_biped.py が作る骨の名前（root, hips, chest, neck, head, tail1〜5, arm_upper.L, arm_lower.L,
thigh.L, shin.L, foot.L, toe.L と .R）を前提にしている。決まりは quadruped_motions.py と同じ:
X の回転は前後の振り（下を向く骨では + が後ろ向き、前を向く骨では + が下向き）、Z は左右の振り。

四足と違うところ:
- 足の骨が4本（太もも・すね・足の甲・指）。鳥と同じく、ひざは前、かかとは後ろに折れる
- 立ち姿で左右の足が前後にずれている（参考画像が歩きかけの姿のため）。なので、足の角度は configure() で
  骨の長さを受け取り、左右それぞれ計算する（三角形の辺の長さから角度を出す余弦定理）
"""

import math

import gait_ik

TAIL_BONES = 5
_geom = {}
_legs = {}
# 立っている動き（歩く・休む・飲む）で体を上げる量。立ち姿で左右の足先を真ん中へそろえると、足先が少し下がって地面に沈む種がある。
# ティラノは 0（沈みは 0.5cm ほど）。伏せる動きは、上げた分から滑らかに下げる
STAND_RAISE = 0.0


def deg(d):
    return math.radians(d)


def smooth(q):
    q = min(1.0, max(0.0, q))
    return q * q * (3 - 2 * q)


def configure(geom):
    """geom: {"L"/"R": {"hip", "knee", "ankle", "ball", "toe"}: (y, z)}。rig_biped.py から骨の位置を受け取る。"""
    _geom.clear()
    _geom.update(geom)
    # 走る動き用: 足先（指の付け根）の位置から関節の角度を計算する足（gait_ik.py）。ひざは前へ折れる
    _legs.clear()
    for side in ("L", "R"):
        g = geom[side]
        _legs[side] = gait_ik.Leg(
            [f"thigh.{side}", f"shin.{side}", f"foot.{side}", f"toe.{side}"],
            [g["hip"], g["knee"], g["ankle"], g["ball"], g["toe"]], -1)


def _down_angle(a, b):
    """a→b の向きが、真下から何度後ろへ傾いているか（後ろが +）。"""
    return math.atan2(b[0] - a[0], -(b[1] - a[1]))


def _length(a, b):
    return math.hypot(b[0] - a[0], b[1] - a[1])


def _neutral(side):
    """左右の足先が同じ前後の位置に来るよう、太ももを回す角度。立ち姿の前後のずれを打ち消す。"""
    g = _geom[side]
    mid = (_geom["L"]["ball"][0] + _geom["R"]["ball"][0]) / 2
    reach = _length(g["hip"], g["ball"])
    return math.asin(max(-1.0, min(1.0, (mid - g["ball"][0]) / reach)))


def _crouch(side, drop, ankle_back=0.05):
    """体を drop 下げたとき、足の甲を地面に寝かせて伏せる角度（太もも・すね・足の甲・指）を計算する。
    獣脚類がしゃがんで休んだ跡の化石は、足の甲と腰が地面についた形（Milner ら 2009）。"""
    g = _geom[side]
    hip = (g["hip"][0], g["hip"][1] - drop)
    ankle = (hip[0] + ankle_back, SLEEP_ANKLE_Z)
    l1, l2 = _length(g["hip"], g["knee"]), _length(g["knee"], g["ankle"])
    d = min(_length(hip, ankle), l1 + l2 - 1e-4)
    # 余弦定理: 太ももと「腰→かかと」の線がなす角
    at_hip = math.acos(max(-1.0, min(1.0, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d))))
    thigh_dir = _down_angle(hip, ankle) - at_hip  # ひざは前（-）へ
    knee = (hip[0] + l1 * math.sin(thigh_dir), hip[1] - l1 * math.cos(thigh_dir))
    shin_dir = _down_angle(knee, ankle)
    foot_dir = -math.pi / 2  # 足の甲は前向きに寝かせる
    toe_dir = -math.pi / 2 + deg(5)
    rest = [_down_angle(g["hip"], g["knee"]), _down_angle(g["knee"], g["ankle"]),
            _down_angle(g["ankle"], g["ball"]), _down_angle(g["ball"], g["toe"])]
    world = [thigh_dir, shin_dir, foot_dir, toe_dir]
    # 骨の回転は親からの差なので、世界での角度の変化を順に引き算する
    local, acc = [], 0.0
    for r, w in zip(rest, world):
        change = w - r
        local.append(change - acc)
        acc = change
    return local


def _tail(pose, t, base, step, speed=1.0, lag=0.6, offset=0.0):
    for i in range(TAIL_BONES):
        pose[f"tail{i + 1}"] = (0, 0, deg(base + step * i) * math.sin(2 * math.pi * speed * t - lag * i) + offset)


# --- 歩く（1.4 秒）。左右の足を交互に出す
WALK_FRAMES = 42
_DUTY = 0.6
_SWING = deg(18)
_LIFT = deg(45)


def walk(t):
    pose = {}
    for side, ph in (("L", 0.0), ("R", 0.5)):
        p = (t + ph) % 1.0
        if p < _DUTY:
            upper, bend = -_SWING + 2 * _SWING * (p / _DUTY), 0.0
        else:
            q = (p - _DUTY) / (1 - _DUTY)
            upper, bend = _SWING - 2 * _SWING * smooth(q), _LIFT * math.sin(math.pi * q)
        upper += _neutral(side)
        # 鳥と同じ折れ方: ひざを曲げると（すねが後ろへ）、足の甲は前へ折れる
        pose[f"thigh.{side}"] = (upper, 0, 0)
        pose[f"shin.{side}"] = (bend, 0, 0)
        pose[f"foot.{side}"] = (-bend * 1.2, 0, 0)
        # 指は地面と平らに保つ（上の3つの骨の傾きを打ち消す）。上げている間は少し下を向ける
        pose[f"toe.{side}"] = (-(upper - bend * 0.2) * 0.9 + 0.3 * bend, 0, 0)
    s = math.sin(2 * math.pi * t)
    # 体: 体重がかかる足の側へ少し傾き、腰を少しひねる。頭はひねりを打ち消して前を向いたままにする
    pose["hips"] = (0, deg(3) * s, deg(3) * s)
    pose["chest"] = (0, -deg(1.5) * s, -deg(1.5) * s)
    pose["neck"] = (deg(1.5) * math.sin(4 * math.pi * t), 0, -deg(1.5) * s)
    pose["head"] = (deg(1.5) * math.sin(4 * math.pi * t + 0.5), 0, 0)
    for side in ("L", "R"):
        pose[f"arm_upper.{side}"] = (deg(4) * math.sin(4 * math.pi * t), 0, 0)
    # しっぽは腰のひねりと反対へ揺れて、体のつり合いを取る
    _tail(pose, t, 2, 0.8, offset=-deg(3) * s)
    return pose, 0.006 * math.cos(4 * math.pi * t) + STAND_RAISE


# --- 休む（立ったまま 4 秒）
IDLE_FRAMES = 120


def idle(t):
    pose = {}
    s = math.sin(2 * math.pi * t)
    for side in ("L", "R"):
        pose[f"thigh.{side}"] = (_neutral(side), 0, 0)
        pose[f"toe.{side}"] = (-_neutral(side) * 0.9, 0, 0)
    look = deg(10) * s
    pose["neck"] = (deg(1.5) * math.sin(4 * math.pi * t), 0, look * 0.5)
    pose["head"] = (deg(2) * math.sin(4 * math.pi * t + 1), 0, look * 0.5)
    pose["chest"] = (deg(0.8) * math.sin(4 * math.pi * t), 0, 0)  # 息
    _tail(pose, t, 2, 0.6)
    return pose, STAND_RAISE


# --- 伏せる・眠る・起き上がる。小型の獣脚類 Mei long は、鳥と同じく足を体の下に折りたたみ、
# 頭を前足の下に入れた姿の化石がある（Xu & Norell 2004）。獣脚類がしゃがんで休んだ跡の化石もある（Milner ら 2009）
SLEEP_DROP = 0.15  # 腹（地面から約 0.20）が地面すれすれに来る量。0.17 では 2.2cm 沈んだ
SLEEP_ARM = deg(-20)  # 伏せたときの腕の振り（- が前）。腕の長い種は、手が地面に刺さらないよう種のファイルで大きくする
# 伏せたときに、かかと（足の甲の付け根）を置く高さ。かかとの肉が厚い種（プラテオサウルス）は、0.02 だとかかとが地面に沈む
SLEEP_ANKLE_Z = 0.02
LIE_FRAMES = 90
SLEEP_FRAMES = 150
GETUP_FRAMES = 90


def _rest_pose(k, breath=0.0):
    pose = {}
    for side in ("L", "R"):
        names = (f"thigh.{side}", f"shin.{side}", f"foot.{side}", f"toe.{side}")
        for name, a in zip(names, _crouch(side, SLEEP_DROP)):
            pose[name] = (a * k, 0, 0)
    # 頭を下げ、あごを地面の近くに置く。しっぽは地面に沿わせる（後ろを向く骨は - が下向き）
    pose["neck"] = (deg(12) * k, 0, 0)
    pose["head"] = (deg(10) * k, 0, 0)
    pose["chest"] = (deg(0.8) * breath, 0, 0)
    for i in range(TAIL_BONES):
        pose[f"tail{i + 1}"] = (deg(-4) * k, 0, 0)
    for side in ("L", "R"):
        pose[f"arm_upper.{side}"] = (SLEEP_ARM * k, 0, 0)  # 腕は前へ寄せて、地面に刺さらないように
    return pose, -SLEEP_DROP * k + STAND_RAISE * (1 - k)


def lie_down(t):
    return _rest_pose(smooth(t))


def sleep(t):
    return _rest_pose(1.0, math.sin(2 * math.pi * t))


def get_up(t):
    return _rest_pose(1 - smooth(t))


# --- 水を飲む（5 秒）。立ったまま胸・首・頭を前へ下げ、口先を水面の近くまで下ろして、小さく3回すくい、また上げる。
# ティラノがどう水を飲んだかは化石では分かっていない。近い仲間の鳥の多くは、くちばしで水をすくって頭を上げて飲み込む。
# 足は曲げない: 足の骨は腰につながっているので、胸から前だけを傾ければ足が地面に沈んだり浮いたりしない（四足の Eat と同じ考え方）。
# 角度は、骨の位置から口先の高さを計算して決めた: 胸15°・首25°・頭22°で、口先が地面から約 0.035（体長12mで約0.4m）、
# 体の中心から約 0.33（約4m）前。ゲームでは水辺のマスの中心（水のマスとの境目から2m）に立つので、口が水の上に届く
DRINK_FRAMES = 150
DRINK = {"chest": deg(15), "neck": deg(25), "head": deg(22)}


def drink(t):
    pose = {}
    # 0〜0.25 で下げる、0.25〜0.8 で飲む、0.8〜1.0 で上げる（重い頭なので、下げるのは食べる動きよりゆっくり）
    down = smooth(t / 0.25) * (1 - smooth((t - 0.8) / 0.2))
    sip_t = min(1.0, max(0.0, (t - 0.3) / 0.45))
    # すくう: 頭だけを少し上げ下げする（首まで動かすと口先が大きく動きすぎる）
    sip = max(0.0, math.sin(math.pi * 3 * sip_t)) if 0.3 <= t <= 0.75 else 0.0
    for side in ("L", "R"):
        pose[f"thigh.{side}"] = (_neutral(side), 0, 0)
        pose[f"toe.{side}"] = (-_neutral(side) * 0.9, 0, 0)
    pose["chest"] = (DRINK["chest"] * down, 0, 0)
    pose["neck"] = (DRINK["neck"] * down, 0, 0)
    pose["head"] = (DRINK["head"] * down - deg(6) * sip * down, 0, 0)
    # 前が重くなる分、しっぽを少し上げてつり合いを取る（後ろを向く骨は + が上向き）。左右にもゆっくり揺らす
    for i in range(TAIL_BONES):
        pose[f"tail{i + 1}"] = (deg(2) * down, 0, deg(1.5 + 0.6 * i) * math.sin(2 * math.pi * t - 0.6 * i))
    for side in ("L", "R"):
        pose[f"arm_upper.{side}"] = (deg(-15) * down, 0, 0)  # 胸が前へ傾く分、腕を体に寄せる
    return pose, STAND_RAISE


# --- 走る（2026-11-15）。恐竜を自分で動かす試作（game/src/life）で、歩く動きを速く再生すると足がすべって見えたので足した。
# 足先を置く位置から関節の角度を計算する（gait_ik.py）ので、体を上下させても、足は地面の同じ所に残る。
# 初めの数字はティラノ: Sellers ら 2017（PeerJ 5: e3420）は、大人のティラノは走る（両足が浮く）と骨が持たず、
# 速歩きが限界（約 5.4m/秒）と見積もった。そこで RUN_DUTY を 0.5 より大きくして、いつもどちらかの足が地面についている形にする。
# 速く走れる種（オルニトミムスなど）は、種のファイルで RUN_DUTY を 0.5 より小さくして、両足が浮く時を作る。
# 1周期で進む距離（体長 1 の単位）は 2×RUN_STRIDE_HALF ÷ RUN_DUTY。ゲームは、進む速さに合わせて再生の速さを変える（run_speed()）
RUN_FRAMES = 28
RUN_DUTY = 0.54
RUN_STRIDE_HALF = 0.11
RUN_LIFT = 0.06  # 足を上げる高さ
RUN_CROUCH = 0.012  # 走る間、腰を落とす量（足に曲がる余裕を作る）
RUN_BOB = 0.007  # 体の上下。足が地面についている真ん中でいちばん低く、けり出したあとでいちばん高い
RUN_LAND = deg(-8)  # 着地のときの足の甲の傾き（前へ倒す）
RUN_PUSH = deg(26)  # けり出すときの足の甲の傾き（かかとが上がる）
RUN_FLEX = deg(30)  # 足を上げている間、かかとをさらに引き上げる
RUN_TOE = deg(35)  # 足を上げている間、指を下へ向ける
RUN_LEAN = deg(3)  # 胸を前へ倒す（頭は首で起こして、前を向いたままにする）
RUN_TAIL = 3.5  # しっぽの左右の揺れ（度。先へ行くほど大きい）


def run(t):
    pose = {}
    mid = (_geom["L"]["ball"][0] + _geom["R"]["ball"][0]) / 2
    foot_rest = (_legs["L"].rest[2] + _legs["R"].rest[2]) / 2
    # 体の上下: 左足が地面についている真ん中（t = RUN_DUTY/2）と、右足のそれ（半周期あと）で、いちばん低くなる
    bob = -RUN_BOB * math.cos(4 * math.pi * (t - RUN_DUTY / 2))
    up = bob - RUN_CROUCH + STAND_RAISE
    for side, ph in (("L", 0.0), ("R", 0.5)):
        leg = _legs[side]
        off, lift, foot, swing = gait_ik.run_foot((t + ph) % 1.0, RUN_DUTY, RUN_STRIDE_HALF, RUN_LIFT, RUN_LAND, RUN_PUSH, RUN_FLEX)
        ground = leg.joints[3][1] + STAND_RAISE  # 立ち姿と同じ高さに足先を置く（STAND_RAISE は体ごと上げる量なので、足先にも足す）
        pose.update(leg.solve((mid + off, ground + lift), foot_rest + foot, toe=RUN_TOE * swing, up=up))
    s = math.sin(2 * math.pi * (t - RUN_DUTY / 2))
    c = math.cos(2 * math.pi * (t - RUN_DUTY / 2))
    # 体: 腰を少しひねり、胸は反対へひねって打ち消す。頭はゆれを打ち消して前を向いたまま（鳥が走るときと同じ）
    pose["hips"] = (0, deg(2.5) * s, deg(2) * c)
    pose["chest"] = (RUN_LEAN, -deg(2) * s, -deg(1.5) * c)
    pose["neck"] = (-RUN_LEAN * 0.6 + deg(2) * math.cos(4 * math.pi * (t - RUN_DUTY / 2)), 0, -deg(1) * c)
    pose["head"] = (-RUN_LEAN * 0.4 + deg(1.5) * math.cos(4 * math.pi * (t - RUN_DUTY / 2) + 0.6), 0, 0)
    for side, sg in (("L", 1), ("R", -1)):
        pose[f"arm_upper.{side}"] = (deg(-10) + deg(5) * sg * s, 0, 0)
    # しっぽ: 腰のひねりと反対へ大きく揺れてつり合いを取り、体の上下に少し遅れて上下する
    for i in range(TAIL_BONES):
        pose[f"tail{i + 1}"] = (
            deg(1.2) * math.cos(4 * math.pi * (t - RUN_DUTY / 2) - 0.7 * (i + 1)),
            0,
            -deg(RUN_TAIL + 0.9 * i) * math.sin(2 * math.pi * (t - RUN_DUTY / 2) - 0.5 * i) / TAIL_BONES * 2,
        )
    return pose, up


def run_speed(fps=30):
    """走る動きで、体が1秒に進む距離（体長 1 の単位）。ゲーム（game/src/game/gaits.ts）は、進む速さ ÷ これ で再生の速さを決める。"""
    return 2 * RUN_STRIDE_HALF / (RUN_DUTY * RUN_FRAMES / fps)


def run_short():
    """走る動きを焼いたあとで、足が届かなかった長さのいちばん大きな値（0 なら、足先はいつも決めた所に届いている）。"""
    return max(leg.short for leg in _legs.values())


def motions():
    """動きの一覧。種のファイルで WALK_FRAMES などを書き換えたあとに呼び直す（hadrosaur_motions.py と同じ形）。"""
    return [
        ("Walk", WALK_FRAMES, walk), ("Run", RUN_FRAMES, run), ("Idle", IDLE_FRAMES, idle), ("Drink", DRINK_FRAMES, drink),
        ("LieDown", LIE_FRAMES, lie_down), ("Sleep", SLEEP_FRAMES, sleep), ("GetUp", GETUP_FRAMES, get_up),
    ]


MOTIONS = motions()
