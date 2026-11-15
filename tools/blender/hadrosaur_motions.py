"""カモノハシ恐竜（エドモントサウルスなど）の動き（歩く・休む・食べる・飲む・寝そべる・眠る・起き上がる）。

species/edmontosaurus.py が作る骨の名前を前提にしている:
  root, hips, chest, neck, head, tail1〜5,
  前足 front_upper / front_lower / front_hand（.L と .R）、
  後ろ足 hind_thigh / hind_shin / hind_foot / hind_toe（.L と .R）
決まりは quadruped_motions.py と同じ（X の回転は前後の振り。前を向く骨では + が下向き、下を向く骨では + が後ろ向き）。
全部の骨のローカルの X 軸が体の左右にそろっているので、横から見た平面の中では「X の回転 ＝ 世界での角度の変化」になる。

quadruped_motions.py（トリケラトプス）と違うところ:
- 足は「足先をどこに置くか」から、関節の角度を逆に計算する（2本の骨の三角形を、余弦定理で解く）。
  歩くときは、地面についている間の足先を体の進む速さとちょうど同じ速さで後ろへ動かすので、足が地面ですべらない。
  体を上下させたり胸を傾けたりしても、足先は地面の同じ所に残る
- 参考画像が歩きかけの姿で、左右の足が前後にずれた形でモデルができている。立ち姿では、左右の足先を同じ前後の位置
  （左右の真ん中）へ置き直す。足の骨の長さは左右それぞれの値を使う
- 後ろ足は4本の骨（太もも・すね・足の甲・指）。カモノハシ恐竜の後ろ足は、つま先で立ち、かかとが上がっている
- 食べる・飲むときは、胸を前へ傾けて肩を下げる（前足はひじを曲げて足先を地面に残す）。
  首と頭を下げるだけでは、口先が地面まで届かなかったため（下の EAT のコメント）
"""

import math

import gait_ik

TAIL_BONES = 5
HIND_FORWARD = -0.02
FPS = 30
_g = {}


def deg(d):
    return math.radians(d)


def smooth(q):
    q = min(1.0, max(0.0, q))
    return q * q * (3 - 2 * q)


def _angle(a, b):
    """a→b の向きが、真下から何度後ろへ傾いているか（後ろが +）。a, b は横から見た (y, z)。"""
    return math.atan2(b[0] - a[0], -(b[1] - a[1]))


def _dir(a):
    """真下から a だけ後ろへ傾いた向きの、長さ 1 の (y, z)。"""
    return (math.sin(a), -math.cos(a))


def _length(a, b):
    return math.hypot(b[0] - a[0], b[1] - a[1])


def _rot(p, pivot, a):
    """p を pivot のまわりに a だけ回す（+ は前が下がる向き。骨の X の回転と同じ）。"""
    dy, dz = p[0] - pivot[0], p[1] - pivot[1]
    return (pivot[0] + dy * math.cos(a) - dz * math.sin(a), pivot[1] + dy * math.sin(a) + dz * math.cos(a))


def configure(legs, chest_pivot):
    """species/edmontosaurus.py から、足の関節の位置（横から見た (y, z)）と、胸の骨の根元を受け取る。
    legs: {"front.L": [肩, ひじ, 手首, 手の先], "hind.L": [股, ひざ, かかと, 指の付け根, 指先], ...}"""
    _g.clear()
    _g["chest_pivot"] = chest_pivot
    for key, joints in legs.items():
        _g[key] = {
            "joints": joints,
            "len": [_length(joints[i], joints[i + 1]) for i in range(len(joints) - 1)],
            "rest": [_angle(joints[i], joints[i + 1]) for i in range(len(joints) - 1)],
        }
    # 立ち姿: 左右の足先を、左右の真ん中の前後の位置にそろえる。足先の高さは、左右それぞれ今の高さのまま
    # （高さを変えると、足の裏の肉が地面に沈むか浮くため）。足の甲・手の傾きは左右の平均にする
    for part, end, foot in (("front", 3, 2), ("hind", 3, 2)):
        L, R = _g[f"{part}.L"], _g[f"{part}.R"]
        _g[f"{part}.mid"] = (L["joints"][end][0] + R["joints"][end][0]) / 2
        _g[f"{part}.foot"] = (L["rest"][foot] + R["rest"][foot]) / 2
    # 後ろ足の立ち位置は、左右の真ん中より HIND_FORWARD だけ前（股の関節の真下に近づける）。
    # モデルのままの真ん中（股の関節より 0.026 後ろ）だと、歩くときに後ろへけり終わる所で右の後ろ足が届かず、足先が 0.004 浮いた
    _g["hind.mid"] += HIND_FORWARD


def _two_bone(root, target, l1, l2, bend):
    """根元 root から2本の骨（長さ l1, l2）で target に届く角度を、余弦定理で解く。
    bend: -1 ならまん中の関節が前（ひざ）、+1 なら後ろ（ひじ）に出る。届かないときは、まっすぐ伸ばして target の方を向く"""
    d = max(abs(l1 - l2) + 1e-5, min(_length(root, target), l1 + l2 - 1e-5))
    line = _angle(root, target)
    at_root = math.acos(max(-1.0, min(1.0, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d))))
    a1 = line + bend * at_root
    mid = (root[0] + l1 * _dir(a1)[0], root[1] + l1 * _dir(a1)[1])
    return a1, _angle(mid, target)


def _leg(part, side, end_y, lift=0.0, foot=0.0, toe=0.0, drop=0.0, pitch=0.0, roll=False):
    """1本の足の、骨ごとの回転を返す。
    end_y: 足先（前足は手の先、後ろ足は指の付け根）の前後の位置。lift: 足先を持ち上げる高さ
    foot: 足の甲（前足は手）の傾きを、立ち姿から何度変えるか（+ は後ろへ。かかとが上がる）
    toe: 後ろ足の指を、地面と平らな向きから何度下へ向けるか
    drop: 体を下げる量。pitch: 胸の傾き（前足だけ。胸に付いているため）
    roll: 前足の手を、足全体の振りと同じだけ傾ける（歩くとき。手首を固めたまま柱のように振る）"""
    g = _g[f"{part}.{side}"]
    j, ln, rest = g["joints"], g["len"], g["rest"]
    root = j[0]
    if part == "front":
        root = _rot(root, _g["chest_pivot"], pitch)
    root = (root[0], root[1] - drop)
    foot_a = _g[f"{part}.foot"] + foot
    end = (end_y, j[3][1] + lift)
    if roll:
        # 前足は短く、立ち姿でほぼまっすぐなので、手の傾きを変えないと、前後に大きく踏み出したときに手首が肩から届かない
        r = _angle(root, end) - _angle(j[0], (_g[f"{part}.mid"], j[3][1]))
        foot_a += r
        # 手を前へ傾けると（r がマイナス）、ひづめの前の縁が地面に入る（左の前足で 0.0056 沈んだ）ので、その分だけ手の先を上げる
        end = (end[0], end[1] + 0.022 * max(0.0, -r))
    # 足の甲（手）の根元の関節（かかと・手首）の位置。足先から、足の甲の向きと逆へたどる
    d = _dir(foot_a)
    mid_joint = (end[0] - ln[2] * d[0], end[1] - ln[2] * d[1])
    a1, a2 = _two_bone(root, mid_joint, ln[0], ln[1], -1 if part == "hind" else 1)
    world = [a1, a2, foot_a]
    if part == "hind":
        world.append(rest[3] + toe)  # 指は立ち姿の向き（地面と平ら）のまま。上げている間だけ少し下へ向ける
    names = (["front_upper", "front_lower", "front_hand"] if part == "front"
             else ["hind_thigh", "hind_shin", "hind_foot", "hind_toe"])
    # 骨の回転は親からの差なので、世界での角度の変化を順に引き算する。前足のいちばん上の親は胸（pitch だけ傾いている）
    pose, acc = {}, (pitch if part == "front" else 0.0)
    for name, w, r in zip(names, world, rest):
        change = w - r
        pose[f"{name}.{side}"] = (change - acc, 0, 0)
        acc = change
    return pose


def _stand(pose, drop=0.0, pitch=0.0):
    """4本とも、立ち姿の足先の位置に置く。"""
    for part in ("front", "hind"):
        for side in ("L", "R"):
            pose.update(_leg(part, side, _g[f"{part}.mid"], drop=drop, pitch=pitch))


def _tail(pose, t, base, step, speed=1.0, lag=0.5, lift=0.0):
    # カモノハシ恐竜は、背骨にそって骨になった腱（けん）が格子のように並び、しっぽが曲がりにくかったと考えられているので、
    # 左右の揺れは小さめにする
    for i in range(TAIL_BONES):
        pose[f"tail{i + 1}"] = (lift, 0, deg(base + step * i) * math.sin(2 * math.pi * speed * t - lag * i))


# --- 歩く。左後ろ → 左前 → 右後ろ → 右前 の順（ゾウや馬の並足と同じ。トリケラトプスとも同じ）
# 足先は、地面についている間（1周期の 65%）に、前 −STRIDE_HALF から後ろ +STRIDE_HALF まで一定の速さで動く。
# 体はその間に 2×STRIDE_HALF 進むので、1周期で進む距離（ストライド）は 2×STRIDE_HALF ÷ 0.65。
# 速さと1周期の時間は、大きさの違う動物の歩き方の決まり（Alexander 1976 の式: 速さ = 0.25 × √(g×腰の高さ) × (ストライド÷腰の高さ)^1.67）
# で、ゲームの体長 11m（腰の高さ 0.27 × 11 ＝ 2.97m）のときに合うようにした:
#   STRIDE_HALF 0.07 → ストライド 0.215（2.37m）、ストライド ÷ 腰の高さ 0.80 → 速さ 0.93m/秒、1周期 2.56秒 ≈ 77フレーム
# （ゲームの速さは walk_speed() × 体長。動きから計算するので、体長を変えても足はすべらない。式に合うのが 11m のときだけ）
# 歩幅を決めているのは前足の短さ。肩の高さ 0.225 に対して前足（手の先まで）は 0.226 しかなく、立ち姿でほぼまっすぐ伸びている。
# 最初は STRIDE_HALF 0.079 で作ったが、前後の端で手首が肩から届かず、前足が地面についているはずの間の7割で浮いた。
# そこで、歩く間は体を WALK_CROUCH だけ低くして足に曲がる余裕を作り、手を足の振りに合わせて傾け（roll）、歩幅を少し狭めた
WALK_FRAMES = 77
DUTY = 0.65
STRIDE_HALF = 0.07
WALK_CROUCH = 0.015
_PHASE = {("hind", "L"): 0.0, ("front", "L"): 0.25, ("hind", "R"): 0.5, ("front", "R"): 0.75}
LIFT = {"front": 0.022, "hind": 0.028}


def walk(t):
    pose = {}
    up = 0.003 * math.cos(4 * math.pi * t) - WALK_CROUCH  # 1周期に2回、体が少し上下する
    for (part, side), ph in _PHASE.items():
        p = (t + ph) % 1.0
        if p < DUTY:
            off, lift, flex = -STRIDE_HALF + 2 * STRIDE_HALF * (p / DUTY), 0.0, 0.0
        else:
            q = (p - DUTY) / (1 - DUTY)
            off, lift, flex = STRIDE_HALF - 2 * STRIDE_HALF * smooth(q), LIFT[part] * math.sin(math.pi * q), math.sin(math.pi * q)
        # 足を上げている間は、かかと（手首）を後ろへ曲げ、指を下へ向ける（つま先を引きずらないように）。
        # 地面についている間の終わりにかかとを上げる（けり出す）形も試したが、右の後ろ足のかかとの肉が 0.008 地面に入ったのでやめた
        pose.update(_leg(part, side, _g[f"{part}.mid"] + off, lift=lift, foot=deg(25) * flex,
                         toe=deg(25) * flex, drop=-up, roll=part == "front"))
    pose["neck"] = (deg(1.5) * math.sin(4 * math.pi * t), 0, deg(1.5) * math.sin(2 * math.pi * t))
    pose["head"] = (deg(1.5) * math.sin(4 * math.pi * t + 0.8), 0, -deg(1.5) * math.sin(2 * math.pi * t))
    _tail(pose, t, 2, 0.5)
    return pose, up


# --- 休む（立ったまま 4 秒）。ゆっくり息をして、首を左右に向けてあたりを見る
IDLE_FRAMES = 120


def idle(t):
    pose = {}
    _stand(pose)
    s = math.sin(2 * math.pi * t)
    look = deg(14) * s
    pose["neck"] = (deg(2) * math.sin(4 * math.pi * t), 0, look * 0.5)
    pose["head"] = (deg(2) * math.sin(4 * math.pi * t + 1), 0, look * 0.5)
    pose["chest"] = (deg(0.6) * math.sin(4 * math.pi * t), 0, 0)  # 息。胸の傾きが小さいので、前足は直さない
    _tail(pose, t, 1.5, 0.4)
    return pose, 0.0


# --- 食べる（4 秒）。地面の近くの低い植物（シダなど）を、平たいくちばしでつまみ取るように5回うなずく。
# 首と頭だけを下げると、首の付け根を中心に回るだけなので、口先は地面から 0.06（体長12mで約0.7m）より下へ届かなかった。
# 胸を前へ傾けて肩を下げ（前足はひじを曲げて、足先を地面に残す）、首と頭も下げる。
# 角度は、骨の位置から口先（頭の骨の先）の高さを計算して決めた: 胸15°・首40°・頭20°で、口先は地面から約 0.04。
# 首だけを大きく曲げる（45°より上）と、首の上側の皮膚が折れ目のようにつぶれたので、胸を多めに傾けた
EAT_FRAMES = 120
EAT = {"chest": deg(15), "neck": deg(40), "head": deg(20)}


def eat(t):
    pose = {}
    # 0〜0.2 で下げる、0.2〜0.85 で食べる、0.85〜1.0 で上げる
    down = smooth(t / 0.2) * (1 - smooth((t - 0.85) / 0.15))
    bite_t = min(1.0, max(0.0, (t - 0.25) / 0.55))
    bite = math.sin(math.pi * 5 * bite_t) if 0.25 <= t <= 0.8 else 0.0
    pitch = EAT["chest"] * down
    _stand(pose, pitch=pitch)
    pose["chest"] = (pitch, 0, 0)
    pose["neck"] = (EAT["neck"] * down, 0, deg(3) * bite * down)
    # うなずく: 頭だけを少し上げ下げする（くちばしで引きちぎる）
    pose["head"] = (EAT["head"] * down - deg(5) * max(0.0, bite) * down, 0, 0)
    # 前が重くなる分、しっぽを少し上げてつり合いを取る（後ろを向く骨は + が上向き）
    _tail(pose, t, 1.5, 0.4, lift=deg(1.5) * down)
    return pose, 0.0


# --- 水を飲む（5 秒）。食べる姿勢と同じように頭を下げ、口先を水面の近くで止めて、ゆっくり3回すくう。
# エドモントサウルスがどう水を飲んだかは、化石では分かっていない（想像）
DRINK_FRAMES = 150
DRINK = {"chest": deg(16), "neck": deg(43), "head": deg(22)}


def drink(t):
    pose = {}
    down = smooth(t / 0.25) * (1 - smooth((t - 0.82) / 0.18))
    sip_t = min(1.0, max(0.0, (t - 0.3) / 0.45))
    sip = max(0.0, math.sin(math.pi * 3 * sip_t)) if 0.3 <= t <= 0.75 else 0.0
    pitch = DRINK["chest"] * down
    _stand(pose, pitch=pitch)
    pose["chest"] = (pitch, 0, 0)
    pose["neck"] = (DRINK["neck"] * down, 0, 0)
    pose["head"] = (DRINK["head"] * down - deg(6) * sip * down, 0, 0)
    _tail(pose, t, 1.5, 0.4, lift=deg(1.5) * down)
    return pose, 0.0


# --- 寝そべる・眠る・起き上がる
# 大きな恐竜がどう寝たかは、化石では分かっていない。恐竜にいちばん近い生き物（鳥・ワニ）にそろえて
# 「お腹を地面に近づけ、4本の足を体の下に折りたたむ」形にした（トリケラトプス・ティラノと同じ考え方）。
# 後ろ足: 足の甲を地面に寝かせ（鳥がしゃがむ形）、ひざを前へ折る。前足: 手を前へ寝かせ、ひじを後ろへ折る。
# 足先（指の付け根・手の先）は立っていた所に残し、そこを支点に足の甲と手を寝かせる
SLEEP_DROP = 0.11  # 腹（地面から約 0.17）を地面すれすれまで下げる量。地面のチェックの数字を見て決める
SLEEP_FOOT = {"hind": -math.pi / 2 + deg(16), "front": -math.pi / 2 + deg(35)}  # 寝かせた足の甲・手の向き（前向きに少し下がる）
# 手の先を少し浮かせる量。手を前へ寝かせると、ひづめの厚み（手首のあたりで左右に 0.1 ほど広がっている）が地面に入ったため
# （手を 70° 寝かせて浮かせないと、左の手が 0.022 沈んだ）
SLEEP_LIFT = {"hind": 0.0, "front": 0.012}
# 寝そべったときの首と頭の下げ方。頭の低い種（エイニオサウルス）では、このままだとくちばしが地面に入る
SLEEP_HEAD = {"neck": deg(26), "head": deg(10)}
LIE_FRAMES = 90
SLEEP_FRAMES = 150
GETUP_FRAMES = 90


def _rest_pose(k, breath=0.0):
    pose = {}
    drop = SLEEP_DROP * k
    for part in ("front", "hind"):
        bend = (SLEEP_FOOT[part] - _g[f"{part}.foot"]) * k
        for side in ("L", "R"):
            pose.update(_leg(part, side, _g[f"{part}.mid"], lift=SLEEP_LIFT[part] * k, foot=bend, drop=drop))
    # 頭と首を下げ、あごを地面の近くに置く。しっぽは少しだけ下げる（曲がりにくいしっぽなので、地面に沿わせない）
    pose["neck"] = (SLEEP_HEAD["neck"] * k, 0, 0)
    pose["head"] = (SLEEP_HEAD["head"] * k, 0, 0)
    pose["chest"] = (deg(0.6) * breath, 0, 0)
    for i in range(TAIL_BONES):
        pose[f"tail{i + 1}"] = (deg(-1.5) * k, 0, 0)
    return pose, -drop


def lie_down(t):
    return _rest_pose(smooth(t))


def sleep(t):
    return _rest_pose(1.0, math.sin(2 * math.pi * t))


def get_up(t):
    return _rest_pose(1 - smooth(t))


# --- 走る（2026-11-15）。恐竜を自分で動かす試作（game/src/life）で、歩く動きを速く再生すると足がすべって見えたので足した。
# 走り方は2通りで、種のファイルが RUN["gait"] で選ぶ:
#   "biped": 後ろ足だけで走る。前足は地面につけず、胸の下にたたむ。エドモントサウルスの初めの数字。
#     Sellers ら 2009（Palaeontologia Electronica 12(3)）の模型では、エドモントサウルスのいちばん速い走り方の1つが二本足
#     （約 14m/秒。四本足の駆け足は 16、跳ぶのは 17 だが骨への負担が大きい）。筋肉と骨の模型からの見積もりで、測った値ではない
#   "trot": 斜めの足どうし（左後ろと右前、右後ろと左前）を同時に出す速歩。よろい竜・角竜など、四本足でしか歩けない種
# 足先は歩く動きと同じく、地面についている間、体の進む速さと同じ速さで後ろへ動かす（足がすべらない）。
# 着地では足の甲を前へ倒し、けり出すときにかかとを上げる（鳥の走り方。足が届く範囲も広がる）。
# 1周期で進む距離（体長 1 の単位）は 2×stride ÷ duty。duty が 0.5 より小さいと、どの足も地面についていない時ができる
RUN = {
    "gait": "biped",
    "frames": 20,
    "duty": 0.38,
    "stride": 0.12,  # 足先を前後に動かす幅の半分
    "forward": 0.03,  # 走る間、後ろ足を置く真ん中を、立ち姿よりどれだけ前にするか（股の関節の真下に近づける）
    "lift": {"front": 0.03, "hind": 0.06},
    "crouch": 0.03,  # 腰を落とす量
    "bob": 0.008,  # 体の上下
    # 最初は 着地 −10°・けり出し 38° で、足の裏の肉が 0.0115（11m で 13cm）沈んだので、傾きを小さくした
    "land": deg(-5), "push": deg(28), "flex": deg(38), "toe": deg(30),
    "pitch": deg(-4),  # 胸の傾き（− は前が上がる）。biped で前足を地面から離す
    "tuck": 0.045,  # biped で、前足の先を地面から上げておく高さ
}


def run(t):
    pose = {}
    r = RUN
    duty = r["duty"]
    # 体の上下: 足が地面についている真ん中でいちばん低く、けり出したあとでいちばん高い（1周期に2回）
    wave = math.cos(4 * math.pi * (t - duty / 2))
    up = -r["crouch"] - r["bob"] * wave
    s = math.sin(2 * math.pi * (t - duty / 2))
    if r["gait"] == "biped":
        pitch = r["pitch"]
        for side, ph in (("L", 0.0), ("R", 0.5)):
            off, lift, foot, swing = gait_ik.run_foot((t + ph) % 1.0, duty, r["stride"], r["lift"]["hind"], r["land"], r["push"], r["flex"])
            pose.update(_leg("hind", side, _g["hind.mid"] - r["forward"] + off, lift=lift, foot=foot, toe=r["toe"] * swing, drop=-up))
            # 前足: 地面につけず、同じ側の後ろ足と逆に小さく振る
            sg = 1 if side == "L" else -1
            pose.update(_leg("front", side, _g["front.mid"] + 0.02 + 0.012 * sg * s, lift=r["tuck"] + 0.006 * wave,
                             foot=deg(35), drop=-up, pitch=pitch))
        pose["chest"] = (pitch, 0, 0)
        # 胸を起こした分、首と頭を前へ倒して、頭を前へ向けたままにする。体の上下に合わせて小さくうなずく
        pose["neck"] = (-pitch * 0.7 + deg(2) * wave, 0, deg(1.2) * s)
        pose["head"] = (-pitch * 0.3 + deg(1.5) * math.cos(4 * math.pi * (t - duty / 2) + 0.6), 0, -deg(1.2) * s)
    else:
        for (part, side), ph in {("hind", "L"): 0.0, ("front", "R"): 0.0, ("hind", "R"): 0.5, ("front", "L"): 0.5}.items():
            off, lift, foot, swing = gait_ik.run_foot((t + ph) % 1.0, duty, r["stride"], r["lift"][part], r["land"], r["push"], r["flex"])
            if part == "hind":
                pose.update(_leg(part, side, _g["hind.mid"] - r["forward"] + off, lift=lift, foot=foot, toe=r["toe"] * swing, drop=-up))
            else:
                # 前足は短いので、歩く動きと同じく、手を足全体の振りに合わせて傾ける（roll）。上げている間だけ手首を曲げる
                pose.update(_leg(part, side, _g["front.mid"] + off, lift=lift, foot=deg(30) * swing, drop=-up, roll=True))
        pose["neck"] = (deg(1.5) * wave, 0, deg(1.5) * s)
        pose["head"] = (deg(1.5) * math.cos(4 * math.pi * (t - duty / 2) + 0.6), 0, -deg(1.5) * s)
    # しっぽ: 体の上下に少し遅れて上下し、左右にも歩くときより大きく揺れる（_tail を通すので、固いしっぽの種は種のファイルの決まりに従う）
    _tail(pose, t - duty / 2, 2.5, 0.7, lift=deg(1.0) * wave)
    return pose, up


def run_speed():
    """走る動きで、体が1秒に進む距離（体長 1 の単位）。ゲーム（game/src/game/gaits.ts）は、進む速さ ÷ これ で再生の速さを決める。"""
    return 2 * RUN["stride"] / (RUN["duty"] * RUN["frames"] / FPS)


def motions():
    """動きの一覧を、今の数字（WALK_FRAMES など）で作り直す。
    体の大きさが違う種（マイアサウラなど）は、species/<種>.py でこのモジュールの数字を書き換えてから呼ぶ。
    MOTIONS は読み込んだときの数字で固まってしまうため。"""
    return [
        ("Walk", WALK_FRAMES, walk), ("Run", RUN["frames"], run), ("Idle", IDLE_FRAMES, idle), ("Eat", EAT_FRAMES, eat), ("Drink", DRINK_FRAMES, drink),
        ("LieDown", LIE_FRAMES, lie_down), ("Sleep", SLEEP_FRAMES, sleep), ("GetUp", GETUP_FRAMES, get_up),
    ]


MOTIONS = motions()


def walk_speed():
    """歩く動きで、体が1秒に進む距離（体長 1 の単位）。ゲームの速さ（dinos.ts）は、これに体長を掛けた値にする。"""
    return 2 * STRIDE_HALF / (DUTY * WALK_FRAMES / FPS)
