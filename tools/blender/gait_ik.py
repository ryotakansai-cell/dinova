"""足先を置く位置から、足の関節の角度を逆に計算する道具（IK）。走る動き（Run）で使う（2026-11-15）。

歩く動きは、二足（biped_motions.py）とトリケラトプス（quadruped_motions.py）では「太ももを何度振るか」で書いてある。
走る動きを同じ書き方にすると、足を大きく振ったときに足先が地面から浮き、体を上下させると足が地面にもぐる。
そこで走る動きは、エドモントサウルス（hadrosaur_motions.py の _leg）と同じく、
「足先を地面のどこに置くか」を先に決めて、関節の角度をそこから計算する。体をどう上下させても、足先は地面の同じ所に残る。

決まりは、ほかの動きのファイルと同じ: 横から見た (y, z)。y は前が −、z は高さ。
角度は「真下から何度後ろへ傾いているか（後ろが +）」。骨の回転は親からの差（X の回転）。
"""

import math


def smooth(q):
    q = min(1.0, max(0.0, q))
    return q * q * (3 - 2 * q)


def angle(a, b):
    """a→b の向きが、真下から何度後ろへ傾いているか（後ろが +）。"""
    return math.atan2(b[0] - a[0], -(b[1] - a[1]))


def direction(a):
    """真下から a だけ後ろへ傾いた向きの、長さ 1 の (y, z)。"""
    return (math.sin(a), -math.cos(a))


def length(a, b):
    return math.hypot(b[0] - a[0], b[1] - a[1])


def two_bone(root, target, l1, l2, bend):
    """根元 root から2本の骨（長さ l1, l2）で target に届く角度を、余弦定理で解く。
    bend: -1 ならまん中の関節が前（ひざ）、+1 なら後ろ（ひじ）に出る。
    戻り値は (1本目の角度, 2本目の角度, 届かなかった長さ)。届かないときは、まっすぐ伸ばして target の方を向く"""
    dist = length(root, target)
    d = max(abs(l1 - l2) + 1e-5, min(dist, l1 + l2 - 1e-5))
    line = angle(root, target)
    at_root = math.acos(max(-1.0, min(1.0, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d))))
    a1 = line + bend * at_root
    mid = (root[0] + l1 * direction(a1)[0], root[1] + l1 * direction(a1)[1])
    return a1, angle(mid, target), max(0.0, dist - (l1 + l2))


class Leg:
    """1本の足。joints は根元から足先までの関節（横から見た (y, z)）、names は骨の名前（根元から）。
    骨が3本（太もも・すね・足先）なら関節は4つ、4本（太もも・すね・足の甲・指）なら5つ。
    足先を置く点は、どちらも joints[3]（3本なら足先の骨の先、4本なら指の付け根）"""

    def __init__(self, names, joints, bend):
        self.names = names
        self.joints = joints
        self.bend = bend
        self.len = [length(joints[i], joints[i + 1]) for i in range(len(joints) - 1)]
        self.rest = [angle(joints[i], joints[i + 1]) for i in range(len(joints) - 1)]
        self.short = 0.0  # 届かなかった長さの、いちばん大きかった値（動きを焼いたあとで見る）

    def solve(self, end, foot_abs, toe=0.0, up=0.0, parent=0.0):
        """足先を end (y, z) に置いたときの、骨ごとの回転を返す。
        foot_abs: 3本目の骨（足の甲・足先）の向き（世界での角度）。toe: 4本目の骨（指）を休めの向きから何ラジアン下へ向けるか
        up: 体（根元の関節）を上げる量。parent: 親の骨が世界で何ラジアン傾いているか"""
        j = self.joints
        root = (j[0][0], j[0][1] + up)
        d = direction(foot_abs)
        mid_joint = (end[0] - self.len[2] * d[0], end[1] - self.len[2] * d[1])
        a1, a2, short = two_bone(root, mid_joint, self.len[0], self.len[1], self.bend)
        self.short = max(self.short, short)
        world = [a1, a2, foot_abs]
        if len(self.names) == 4:
            world.append(self.rest[3] + toe)
        pose, acc = {}, parent
        for name, w, r in zip(self.names, world, self.rest):
            change = w - r
            pose[name] = (change - acc, 0, 0)
            acc = change
        return pose


def run_foot(p, duty, stride_half, lift, land, push, flex):
    """走る1周期の中の、足先の動き。p は その足の周期の中の位置（0 以上 1 未満。0 で着地）。
    戻り値は (前後のずれ（後ろが +）, 持ち上げる高さ, 足の甲の傾きの変化, 指を下へ向ける割合 0〜1)。
    - 地面についている間（p < duty）: 足先は前 −stride_half から後ろ +stride_half へ、一定の速さで動く（体が進む速さと同じ。足がすべらない）。
      足の甲は、着地のとき前へ倒れ（land。マイナス）、けり出すときにかかとが上がる（push。プラス）。鳥やダチョウの走り方と同じ
    - 上げている間: かかとをさらに引き上げて（flex）足をたたみ、前へ振り出す"""
    if p < duty:
        s = p / duty
        return -stride_half + 2 * stride_half * s, 0.0, land + (push - land) * smooth((s - 0.25) / 0.75), 0.0
    q = (p - duty) / (1 - duty)
    swing = math.sin(math.pi * q)
    off = stride_half - 2 * stride_half * smooth(q)
    return off, lift * swing ** 0.8, push + (land - push) * smooth(q) + flex * swing, swing
