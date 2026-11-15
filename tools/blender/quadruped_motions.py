"""四足の恐竜の動き（歩く・休む・食べる）を、骨ごとの回転の数式として書いたもの。

rig_quadruped.py が作る骨の名前（root, hips, chest, neck, head, tail1〜4,
front_upper.L など）を前提にしている。骨の位置は恐竜ごとに違ってよく、動きはそのまま使い回せる。

決まり（rig_quadruped.py で、全部の骨のローカルの X 軸を体の左右にそろえてある）:
- X の回転: 前後の振り。前を向く骨（首・頭・胸）では + が下向き、下を向く骨（足）では + が後ろ向き
- Y の回転: 骨の向きを軸にしたひねり
- Z の回転: 左右の振り（しっぽ・首の左右）
各関数は t（0 以上 1 未満。1周期の中のどこか）を受け取り、
({骨の名前: (X, Y, Z) の回転（ラジアン）}, 体の上下（上が +）) を返す。書いていない骨は 0（休めの姿勢）。
"""

import math

import gait_ik

TAIL_BONES = 4
_legs = {}


def configure(legs):
    """種のファイル（species/triceratops.py の bones）から、足の関節の位置（横から見た (y, z)）を受け取る。走る動きで使う。
    legs: {("front", "L"): [付け根, ひじ・ひざ, 手首・かかと, 足先], ...}"""
    _legs.clear()
    for (part, side), joints in legs.items():
        names = [f"{part}_upper.{side}", f"{part}_lower.{side}", f"{part}_toe.{side}"]
        # 前足はひじが後ろ、後ろ足はひざが前へ折れる
        _legs[(part, side)] = gait_ik.Leg(names, joints, 1 if part == "front" else -1)

LEGS = [(part, side) for part in ("front", "hind") for side in ("L", "R")]


def smooth(q):
    """0→1 を、始めと終わりがゆっくりな曲線でつなぐ（急に動き出さないように）。"""
    q = min(1.0, max(0.0, q))
    return q * q * (3 - 2 * q)


def deg(d):
    return math.radians(d)


def _tail(pose, t, base, step, speed=1.0, lag=0.6):
    # しっぽ: 付け根から先へ、少しずつ遅れて左右に揺れる（波が伝わるように）
    for i in range(TAIL_BONES):
        pose[f"tail{i + 1}"] = (0, 0, deg(base + step * i) * math.sin(2 * math.pi * speed * t - lag * i))


# --- 歩く（1.2 秒）。左後ろ → 左前 → 右後ろ → 右前 の順。ゾウや馬の並足と同じ
WALK_FRAMES = 36
_PHASE = {("hind", "L"): 0.0, ("front", "L"): 0.25, ("hind", "R"): 0.5, ("front", "R"): 0.75}
_DUTY = 0.65  # 1周期のうち足が地面についている割合。ゆっくり歩く大型の動物は長い
_SWING = {"front": deg(16), "hind": deg(18)}
_LIFT = deg(40)


def walk(t):
    pose = {}
    for (part, side), ph in _PHASE.items():
        p = (t + ph) % 1.0
        a = _SWING[part]
        if p < _DUTY:
            # 地面についている間: 足は前（-）から後ろ（+）へ。体が前に進むのと同じ速さで後ろへ動く
            upper, bend = -a + 2 * a * (p / _DUTY), 0.0
        else:
            # 足を上げて前へ戻す間: 関節を曲げて足先を持ち上げる
            q = (p - _DUTY) / (1 - _DUTY)
            upper, bend = a - 2 * a * smooth(q), _LIFT * math.sin(math.pi * q)
        pose[f"{part}_upper.{side}"] = (upper, 0, 0)
        pose[f"{part}_lower.{side}"] = (bend, 0, 0)
        # 足先は地面と平らに保つ（上の2つの骨の傾きを打ち消す）。上げている間は少し下を向ける
        pose[f"{part}_toe.{side}"] = (-(upper + bend) * 0.8 - 0.3 * bend, 0, 0)
    # 体: 1周期に2回、少し上下する。胸と腰は左右に少しひねる
    pose["hips"] = (0, deg(2) * math.sin(2 * math.pi * t), 0)
    pose["chest"] = (0, -deg(2) * math.sin(2 * math.pi * t), 0)
    pose["head"] = (deg(2) * math.sin(4 * math.pi * t), 0, 0)
    _tail(pose, t, 4, 1)
    return pose, 0.004 * math.cos(4 * math.pi * t)


# --- 休む（立ったまま 4 秒）。ゆっくり息をして、首を左右に向けてあたりを見る
IDLE_FRAMES = 120


def idle(t):
    pose = {}
    s = math.sin(2 * math.pi * t)
    # 首と頭を合わせて左右に最大 12 度。首だけで向くと付け根が不自然に曲がるので、2つの骨に分ける
    look = deg(12) * s
    pose["neck"] = (deg(1.5) * math.sin(4 * math.pi * t), 0, look * 0.5)
    pose["head"] = (deg(2) * math.sin(4 * math.pi * t + 1), 0, look * 0.5)
    # 体重を少し左右にかけ替える。腰と胸には足がつながっているので、足が浮き沈みしないよう小さく
    pose["hips"] = (0, deg(1) * s, 0)
    # 呼吸: 1周期で2回、胸がわずかに上下する（体全体を動かすと4本の足が地面から浮くため、胸だけ）
    pose["chest"] = (deg(0.8) * math.sin(4 * math.pi * t), -deg(1) * s, 0)
    _tail(pose, t, 3, 0.7)
    return pose, 0.0


# --- 食べる（4 秒）。頭を地面近くまで下げ、低い草（シダやソテツ）を
# くちばしで引きちぎるように 4 回うなずき、また頭を上げる。
# 口を開ける骨は入れていない（TRELLIS.2 の形は口が閉じた一体のものなので、開けると裂ける）
EAT_FRAMES = 120


def eat(t):
    pose = {}
    # 0〜0.2 で下げる、0.2〜0.8 で食べる、0.8〜1.0 で上げる
    down = smooth(t / 0.2) * (1 - smooth((t - 0.8) / 0.2))
    bite_t = min(1.0, max(0.0, (t - 0.25) / 0.5))
    bite = math.sin(math.pi * 4 * bite_t) if 0.25 <= t <= 0.75 else 0.0
    # 首と頭の2つで下げる（合計 約 40 度で、くちばしが地面の近くに届く）。1つの骨だけで曲げると、つなぎ目の形が崩れやすい。
    # 胸や腰は傾けない（前足は胸、後ろ足は腰の骨につながっているので、傾けると足が地面に沈む）
    pose["neck"] = (deg(18) * down, 0, deg(3) * bite * down)
    pose["head"] = (deg(22) * down + deg(4) * max(0.0, bite) * down, 0, deg(4) * bite * down)
    _tail(pose, t, 2, 0.5)
    return pose, 0.0


# --- 寝そべる・眠る・起き上がる
# 大きな四足の恐竜がどう寝たかは、化石では分かっていない（2026-10 に調べた範囲）。小型の獣脚類 Mei long は、
# 鳥と同じく足を体の下に折りたたみ、頭を前足の下に入れた姿で見つかっている（Xu & Norell 2004、Nature）。
# 恐竜にいちばん近い生き物（鳥・ワニ）にそろえて、「お腹を地面につけ、4本の足を体の下に折りたたむ」形にした。
# 横に倒れて寝る形は、根拠が無いので作らない。
# 角度は、トリケラトプスの骨の長さから、足先の骨が地面に来るように計算した。
# 最初は体を 0.09 下げたが、足の裏の肉とくちばしが 2.4cm 地面に沈んだので 0.07 にした。
# お腹は足の骨にも引っ張られるため、思ったほど下がらない（腹がぺたりと地面につく形にはならず、しゃがんだ形に近い）
SLEEP_DROP = 0.07
_SLEEP_POSE = {
    # 後ろ足: 太ももを前へ、すねを後ろへ折り、足の甲を地面に寝かせる（鳥がしゃがむ形）
    "hind_upper": deg(-40), "hind_lower": deg(62), "hind_toe": deg(-42),
    # 前足: 上腕を後ろへ引き、前腕を前へ折って地面に置く（牛が前足を折って伏せる形に近い）
    "front_upper": deg(35), "front_lower": deg(-93), "front_toe": deg(37),
}
LIE_FRAMES = 75
SLEEP_FRAMES = 150
GETUP_FRAMES = 75


def _sleep_pose(k, breath=0.0):
    """k: 0（立つ）〜 1（寝そべる）。途中は角度をなめらかに混ぜる。"""
    pose = {}
    for part in ("front", "hind"):
        for side in ("L", "R"):
            for seg in ("upper", "lower", "toe"):
                pose[f"{part}_{seg}.{side}"] = (_SLEEP_POSE[f"{part}_{seg}"] * k, 0, 0)
    # 頭と首を少し下げる（下げすぎると、くちばしが地面に沈んだ）
    pose["neck"] = (deg(5) * k, 0, 0)
    pose["head"] = (deg(6) * k, 0, 0)
    pose["chest"] = (deg(0.8) * breath, 0, 0)
    # しっぽは地面に沿わせる（後ろを向く骨は - が下向き）
    for i in range(TAIL_BONES):
        pose[f"tail{i + 1}"] = (deg(-2.5) * k, 0, 0)
    return pose, -SLEEP_DROP * k


def lie_down(t):
    return _sleep_pose(smooth(t))


def sleep(t):
    # 5秒（150フレーム）で1回、ゆっくり息をする
    return _sleep_pose(1.0, math.sin(2 * math.pi * t))


def get_up(t):
    return _sleep_pose(1 - smooth(t))


# --- 走る（2026-11-15）。恐竜を自分で動かす試作（game/src/life）で、歩く動きを速く再生すると足がすべって見えたので足した。
# 斜めの足どうし（左後ろと右前、右後ろと左前）を同時に出す速歩（trot）。足が地面についている割合を 0.5 より小さくして、4本とも浮く時を作る。
# トリケラトプスがどう走ったか（速歩か、サイのような駆け足か）は、化石では分かっていない。ゲームの走る速さ 7m/秒も、ゾウやサイを参考にした目安。
# 歩く動き（上の walk）は足を振る角度で書いてあるが、走る動きは足先を置く位置から関節の角度を計算する（gait_ik.py）。
# 足を大きく前後に出しても、足先は地面の同じ所に残る。
# 1周期で 2×0.075÷0.36 = 0.417（体長 8m で 3.3m）進む。18コマ（0.6秒）で 5.6m/秒ぶん。ゲームは進む速さに合わせて再生の速さを変える
RUN_FRAMES = 18
RUN_DUTY = 0.36
RUN_STRIDE_HALF = 0.075
RUN_LIFT = {"front": 0.035, "hind": 0.04}
RUN_CROUCH = 0.035  # 腰と肩を落とす量。立ち姿では足がほぼ伸びきっているので、落とさないと前後に足が届かない
RUN_BOB = 0.007
# 足先の傾き: ゾウのように厚い足なので、着地は傾けず、けり出しも小さく。最初は 着地 −6°・けり出し 20° で、足の裏の肉が 0.0125（8m で 10cm）沈んだ
RUN_LAND = deg(0)
RUN_PUSH = deg(10)
RUN_FLEX = deg(28)
_RUN_PHASE = {("hind", "L"): 0.0, ("front", "R"): 0.0, ("hind", "R"): 0.5, ("front", "L"): 0.5}


def run(t):
    pose = {}
    wave = math.cos(4 * math.pi * (t - RUN_DUTY / 2))
    up = -RUN_CROUCH - RUN_BOB * wave
    for (part, side), ph in _RUN_PHASE.items():
        leg = _legs[(part, side)]
        off, lift, foot, _ = gait_ik.run_foot((t + ph) % 1.0, RUN_DUTY, RUN_STRIDE_HALF, RUN_LIFT[part], RUN_LAND, RUN_PUSH, RUN_FLEX)
        end = leg.joints[3]
        pose.update(leg.solve((end[0] + off, end[1] + lift), leg.rest[2] + foot, up=up))
    s = math.sin(2 * math.pi * (t - RUN_DUTY / 2))
    # 胸と腰はひねらない（足が付いているので、ひねると足先が左右にずれる）。重い頭は、体の上下に少し遅れてうなずく
    pose["neck"] = (deg(2) * wave, 0, deg(1) * s)
    pose["head"] = (deg(2.5) * math.cos(4 * math.pi * (t - RUN_DUTY / 2) + 0.7), 0, 0)
    for i in range(TAIL_BONES):
        pose[f"tail{i + 1}"] = (deg(1.5) * math.cos(4 * math.pi * (t - RUN_DUTY / 2) - 0.7 * (i + 1)), 0,
                                deg(3 + i) * math.sin(2 * math.pi * (t - RUN_DUTY / 2) - 0.6 * i))
    return pose, up


def run_speed(fps=30):
    """走る動きで、体が1秒に進む距離（体長 1 の単位）。"""
    return 2 * RUN_STRIDE_HALF / (RUN_DUTY * RUN_FRAMES / fps)


def run_short():
    """走る動きを焼いたあとで、足が届かなかった長さのいちばん大きな値。"""
    return max(leg.short for leg in _legs.values())


MOTIONS = [
    ("Walk", WALK_FRAMES, walk), ("Run", RUN_FRAMES, run), ("Idle", IDLE_FRAMES, idle), ("Eat", EAT_FRAMES, eat),
    ("LieDown", LIE_FRAMES, lie_down), ("Sleep", SLEEP_FRAMES, sleep), ("GetUp", GETUP_FRAMES, get_up),
]
