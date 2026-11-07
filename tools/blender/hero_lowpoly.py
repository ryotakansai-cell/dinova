"""角ばった主人公の部品を作って GLB に書き出す（2026-11-07。docs/hero.md の「角ばった主人公を作り直す」）。

使い方（Blender を画面なしで動かす）:
  "C:\\Program Files\\Blender Foundation\\Blender 5.2\\blender.exe" -b -P hero_lowpoly.py -- <Quaternius の動きの GLB> <出力.glb>

なぜこの作り方か:
- 恐竜と並べて、本物そっくり（MakeHuman・TRELLIS.2）は不気味、ポップな2〜3頭身（KayKit）は浮いた。
  なじんだのは今のアバター（src/avatar.ts。7頭身・角ばった形・自然な色）なので、その絵柄のまま作りを良くする
- 動きは Quaternius の Universal Animation Library（CC0。43種類）を使う。その骨（65本）の、立った姿勢（T ポーズ）の
  関節の位置に合わせて部品を作る。骨の位置は、動きの GLB を読んで、その場で測る（数字を写さない）
- 部品は骨に「くっつける」だけにする（体を曲げても部品の形は変わらない）。角ばった絵柄なので、関節で部品が重なっても目立たない。
  Blender で骨を書き出し直すと、骨の向きが変わって動きとずれることがあるので、骨は書き出さない。
  どの骨に付けるかは、部品の extras（three.js では userData）の bone に書く。ゲームが動きの GLB の骨に付ける
- 色はゲームで塗り替えるので、素材は役目の名前（skin・hair・shirt・pants・vest・boots・hat・pack など）にする
- 髪型・帽子・リュックは何種類も入れて、ゲームで見せる・隠すを切り替える（名前が hair_* ・hat_* ・pack）

向き: Blender で前が -Y、上が +Z、左手が +X（動きの GLB の骨のまま）。
"""

import math
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Matrix, Vector

argv = sys.argv[sys.argv.index("--") + 1:]
rig_src, dst = Path(argv[0]), Path(argv[1])

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(rig_src))
arm = next(o for o in bpy.context.scene.objects if o.type == "ARMATURE")
B = {b.name: (arm.matrix_world @ b.head_local, arm.matrix_world @ b.tail_local) for b in arm.data.bones}
# 骨の読み込みに使ったものは消す（書き出すのは部品だけ）
for o in list(bpy.context.scene.objects):
    bpy.data.objects.remove(o, do_unlink=True)


def head(name):
    return B[name][0].copy()


def tail(name):
    return B[name][1].copy()


# --- 素材。色はゲームで変えるので、ここの色は「はじめの姿」（今のアバターの初めの色に近く）
COLORS = {
    "skin": (0.87, 0.62, 0.45), "hair": (0.24, 0.15, 0.09), "shirt": (0.36, 0.48, 0.24), "pants": (0.55, 0.47, 0.33),
    "vest": (0.62, 0.55, 0.40), "boots": (0.28, 0.18, 0.12), "hat": (0.70, 0.62, 0.45), "pack": (0.80, 0.42, 0.16),
    "belt": (0.25, 0.17, 0.11), "eye_white": (0.97, 0.96, 0.93), "eye_dark": (0.10, 0.08, 0.07),
    "cheek": (0.93, 0.55, 0.50), "mouth": (0.55, 0.25, 0.22), "notebook": (0.55, 0.20, 0.15), "paper": (0.95, 0.92, 0.82),
    "brush_handle": (0.75, 0.55, 0.30), "brush_hair": (0.30, 0.25, 0.20), "glasses": (0.12, 0.10, 0.09),
}
MATS = {}
for name, c in COLORS.items():
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*[x ** 2.2 for x in c], 1)  # 色は見た目の値で書き、計算用の値に直す
    bsdf.inputs["Roughness"].default_value = 0.85 if name not in ("eye_dark", "eye_white") else 0.35
    MATS[name] = m


# --- 形を作る道具（どれも bmesh で作って、最後に1つの部品にまとめる）
def bm_box(bm, center, size, taper=(1.0, 1.0)):
    """箱。taper は上の面の幅と奥行きの倍率（肩の広い胴などに使う）"""
    r = bmesh.ops.create_cube(bm, size=1.0)
    verts = r["verts"]
    for v in verts:
        if v.co.z > 0:
            v.co.x *= taper[0]
            v.co.y *= taper[1]
        v.co.x *= size[0]
        v.co.y *= size[1]
        v.co.z *= size[2]
        v.co += Vector(center)
    return verts


def bm_seg(bm, a, b, r1, r2, sides=7):
    """a から b へ向かう、太さが r1 から r2 に変わる多角柱（腕・脚に使う）"""
    a, b = Vector(a), Vector(b)
    d = b - a
    r = bmesh.ops.create_cone(bm, cap_ends=True, segments=sides, radius1=r1, radius2=r2, depth=d.length)
    rot = d.normalized().to_track_quat("Z", "Y").to_matrix().to_4x4()
    bmesh.ops.transform(bm, matrix=Matrix.Translation((a + b) / 2) @ rot, verts=r["verts"])
    return r["verts"]


def bm_ball(bm, center, radii, seg=8, rings=6):
    r = bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings, radius=1.0)
    for v in r["verts"]:
        v.co = Vector((v.co.x * radii[0], v.co.y * radii[1], v.co.z * radii[2])) + Vector(center)
    return r["verts"]


def bm_disk(bm, center, r, depth=0.004, sides=10, squash=1.0, facing=Vector((0, -1, 0))):
    """顔に貼る平たい円（目・ほお）。facing の向きに面を向ける"""
    res = bmesh.ops.create_cone(bm, cap_ends=True, segments=sides, radius1=r, radius2=r, depth=depth)
    for v in res["verts"]:
        v.co.y *= squash  # 縦長・横長にする（create_cone の円は XY 面）
    rot = facing.to_track_quat("Z", "Y").to_matrix().to_4x4()
    bmesh.ops.transform(bm, matrix=Matrix.Translation(Vector(center)) @ rot, verts=res["verts"])
    return res["verts"]


def part(name, bone, mat, build):
    """部品を1つ作る。build(bm) で形を作り、mat の素材を付け、どの骨に付けるかを extras に書く。
    mat が dict のときは、形を作る関数ごとに素材を分ける（[(素材, build), ...]）"""
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    pieces = build if isinstance(build, list) else [(mat, build)]
    slots = []
    for m, fn in pieces:
        before = set(bm.faces)
        fn(bm)
        if m not in slots:
            slots.append(m)
        for f in bm.faces:
            if f not in before:
                f.material_index = slots.index(m)
    for f in bm.faces:
        f.smooth = False  # 角ばった見た目（面ごとに陰を付ける）
    bm.to_mesh(me)
    bm.free()
    for m in slots:
        me.materials.append(MATS[m])
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    ob["bone"] = bone
    return ob


# --- 体の寸法（骨から測る）
pelvis_z = head("pelvis").z
neck_top = tail("neck_01").z
head_c = Vector((0, -0.01, neck_top + 0.12))  # 頭の真ん中。首の上から 12cm
HEAD = Vector((0.115, 0.125, 0.15))  # 頭の半径（幅・奥行き・高さ）。本物より少し大きく（愛嬌のため。約7頭身）
front = head_c.y - HEAD.y  # 顔の前の面
eye_z = head_c.z - 0.005

# 脚（ズボンとブーツ）
for s in ("l", "r"):
    th, ca, fo = head(f"thigh_{s}"), head(f"calf_{s}"), head(f"foot_{s}")
    part(f"thigh_{s}", f"thigh_{s}", "pants", lambda bm, th=th, ca=ca: bm_seg(bm, th, ca, 0.092, 0.07))
    part(f"calf_{s}", f"calf_{s}", None, [
        ("pants", lambda bm, ca=ca, fo=fo: bm_seg(bm, ca, fo + Vector((0, 0, 0.12)), 0.066, 0.056)),
        ("pants", lambda bm, ca=ca: bm_ball(bm, ca, (0.066, 0.066, 0.066), 7, 5)),  # ひざ（曲げたときのすき間を隠す）
        ("boots", lambda bm, fo=fo: bm_seg(bm, fo + Vector((0, 0, -0.02)), fo + Vector((0, 0, 0.16)), 0.064, 0.066)),
    ])
    toe = tail(f"ball_{s}")
    # 足: 最初の 33cm は長すぎた（試作で見て）。かかとは足首の少し後ろ、つま先は骨の先まで。足首に球を置いて、すねとのすき間を隠す
    part(f"foot_{s}", f"foot_{s}", "boots", [
        ("boots", lambda bm, fo=fo, toe=toe: bm_box(
            bm, (fo.x, (fo.y + 0.05 + toe.y) / 2, 0.055), (0.11, abs(toe.y - fo.y) + 0.05, 0.11), taper=(0.95, 0.85))),
        ("boots", lambda bm, fo=fo: bm_ball(bm, fo + Vector((0, 0.005, 0.01)), (0.066, 0.07, 0.06), 7, 5)),
    ])

# 腰・おなか・胸（ズボン・ベルト・シャツ）
part("pelvis", "pelvis", None, [
    # 最初の幅 34cm では、ふとももより広くスカートのように見えた
    ("pants", lambda bm: bm_box(bm, (0, 0.005, pelvis_z + 0.03), (0.30, 0.20, 0.17), taper=(1.03, 1.0))),
    ("belt", lambda bm: bm_box(bm, (0, 0.005, pelvis_z + 0.115), (0.31, 0.205, 0.035))),
])
s1, s3 = head("spine_01"), head("spine_03")
part("belly", "spine_01", "shirt", lambda bm: bm_box(bm, (0, 0.005, (s1.z + s3.z) / 2 - 0.02), (0.32, 0.20, s3.z - s1.z + 0.06), taper=(1.06, 1.02)))
chest_top = head("neck_01").z
part("chest", "spine_03", None, [
    ("shirt", lambda bm: bm_box(bm, (0, 0.01, (s3.z + chest_top) / 2 - 0.02), (0.36, 0.21, chest_top - s3.z + 0.06), taper=(1.12, 0.95))),
    # 首
    ("skin", lambda bm: bm_seg(bm, (0, 0.012, chest_top - 0.03), (0, 0.0, neck_top + 0.02), 0.052, 0.048)),
])

# 調査用のベスト（前が開いた2枚と後ろ1枚・ポケット・ノートとハケ）。体と同じ骨（胸）に付ける
vz0, vz1 = s1.z + 0.03, chest_top - 0.01
vest_y = 0.01 - 0.115


def vest_front(bm, side):
    x = side * 0.105
    bm_box(bm, (x, vest_y, (vz0 + vz1) / 2), (0.15, 0.025, vz1 - vz0), taper=(1.02, 1.0))
    # ポケット（上と下に1つずつ）
    bm_box(bm, (x, vest_y - 0.018, vz1 - 0.09), (0.085, 0.018, 0.07))
    bm_box(bm, (x, vest_y - 0.018, vz0 + 0.07), (0.10, 0.02, 0.08))


part("vest", "spine_03", None, [
    ("vest", lambda bm: vest_front(bm, 1)),
    ("vest", lambda bm: vest_front(bm, -1)),
    ("vest", lambda bm: bm_box(bm, (0, 0.125, (vz0 + vz1) / 2), (0.37, 0.025, vz1 - vz0), taper=(1.08, 1.0))),
    # 研究ノート（右の上のポケットから頭を出す）と、ハケ（左の上のポケット）
    ("notebook", lambda bm: bm_box(bm, (-0.105, vest_y - 0.02, vz1 - 0.05), (0.06, 0.014, 0.08))),
    ("paper", lambda bm: bm_box(bm, (-0.105, vest_y - 0.02, vz1 - 0.008), (0.054, 0.010, 0.006))),
    ("brush_handle", lambda bm: bm_seg(bm, (0.12, vest_y - 0.022, vz1 - 0.10), (0.12, vest_y - 0.022, vz1 - 0.01), 0.008, 0.008, 6)),
    ("brush_hair", lambda bm: bm_box(bm, (0.12, vest_y - 0.022, vz1 + 0.012), (0.03, 0.012, 0.04), taper=(1.3, 1.0))),
])

# 腕（半そでのシャツ・はだの腕・手）。T ポーズで腕は横（X）にのびている
for s, sign in (("l", 1), ("r", -1)):
    ua, la, ha = head(f"upperarm_{s}"), head(f"lowerarm_{s}"), head(f"hand_{s}")
    elbow = la
    sleeve_end = ua.lerp(la, 0.55)
    part(f"upperarm_{s}", f"upperarm_{s}", None, [
        ("shirt", lambda bm, ua=ua: bm_ball(bm, ua + Vector((-sign * 0.01, 0, 0)), (0.068, 0.068, 0.068), 7, 5)),  # 肩
        ("shirt", lambda bm, ua=ua, e=sleeve_end: bm_seg(bm, ua, e, 0.064, 0.058)),
        ("skin", lambda bm, e=sleeve_end, el=elbow: bm_seg(bm, e, el, 0.046, 0.042)),
    ])
    part(f"lowerarm_{s}", f"lowerarm_{s}", "skin", [
        ("skin", lambda bm, el=elbow: bm_ball(bm, el, (0.044, 0.044, 0.044), 6, 4)),  # ひじ
        ("skin", lambda bm, el=elbow, ha=ha: bm_seg(bm, el, ha, 0.042, 0.034)),
    ])
    # 手は、指を分けない手袋のような形（遠くから見て分かる大きさ）と、親指
    part(f"hand_{s}", f"hand_{s}", "skin", [
        ("skin", lambda bm, ha=ha: bm_box(bm, (ha.x + sign * 0.05, ha.y, ha.z - 0.005), (0.10, 0.085, 0.034))),
        ("skin", lambda bm, ha=ha: bm_box(bm, (ha.x + sign * 0.03, ha.y - 0.055, ha.z - 0.01), (0.05, 0.03, 0.028))),
    ])

# 頭と顔。顔は小さく単純に（目は白目・黒目・光の3つ。光があると、遠くからでも目が生きて見える）
face_dir = Vector((0, -1, 0))


def face(bm):
    bm_ball(bm, head_c, HEAD, 10, 8)
    # 耳
    for sx in (1, -1):
        bm_ball(bm, head_c + Vector((sx * HEAD.x, 0.01, -0.01)), (0.022, 0.03, 0.038), 6, 4)


def nose(bm):
    bm_box(bm, (0, front - 0.004, eye_z - 0.042), (0.022, 0.024, 0.03), taper=(0.6, 0.5))


part("head", "Head", None, [("skin", face), ("skin", nose)])
eye_y = front + 0.026  # メガネの位置に使う


def surf(x, z, out=0.0):
    """頭（だ円の球）の前の面の、横 x・高さ z の点と、そこでの面の向き。顔の部品を、頭の丸みに沿って貼るため。
    最初は目を同じ奥行きに置いたので、黒い丸の左右が頭に埋まって「( )」のように見えた"""
    dx, dz = x / HEAD.x, (z - head_c.z) / HEAD.z
    dy = -math.sqrt(max(0.0, 1 - dx * dx - dz * dz))
    p = Vector((x, head_c.y + dy * HEAD.y, z))
    n = Vector((dx / HEAD.x, dy / HEAD.y, dz / HEAD.z)).normalized()
    return p + n * out, n


for sx in (1, -1):
    ex = sx * 0.046
    # 目は、黒い縦長の丸に白い光を2つ（大と小）。最初は白目も付けたが、白目が三日月のように見えて、怒った目つきになった
    def pupil(bm, ex=ex):
        p, n = surf(ex, eye_z, 0.001)
        bm_disk(bm, p, 0.02, 0.006, 12, 1.3, n)

    def lights(bm, ex=ex):
        for dx, dz, r in ((0.006, 0.009, 0.0065), (-0.006, -0.01, 0.0033)):  # 右上に大きい光、左下に小さい光
            q, n = surf(ex + dx, eye_z + dz, 0.0045)
            bm_disk(bm, q, r, 0.002, 8, 1.0, n)

    part(f"eye_{'l' if sx > 0 else 'r'}", "Head", None, [("eye_dark", pupil), ("eye_white", lights)])
    # まゆ（少し太く、外側を少し下げて、やさしい顔に）
    def brow(bm, ex=ex):
        p, n = surf(ex, eye_z + 0.047 - abs(ex) * 0.05, 0.003)
        bm_box(bm, p, (0.042, 0.012, 0.010))

    part(f"brow_{'l' if sx > 0 else 'r'}", "Head", "hair", brow)

    # ほお（うすい赤み）
    def cheek(bm, sx=sx):
        p, n = surf(sx * 0.07, eye_z - 0.05, 0.001)
        bm_disk(bm, p, 0.019, 0.003, 10, 0.7, n)

    part(f"cheek_{'l' if sx > 0 else 'r'}", "Head", "cheek", cheek)


def smile(bm):
    # ほほえむ口: 両はしが上がった細い弧。最初は小さな箱を3つ並べたが、ひげのように見えた
    pts = []
    for i in range(7):
        x = -0.02 + i * (0.04 / 6)
        pts.append(surf(x, eye_z - 0.078 + (x / 0.02) ** 2 * 0.007, 0.001)[0])
    for a, b in zip(pts, pts[1:]):
        bm_seg(bm, a, b, 0.0032, 0.0032, 5)


part("mouth", "Head", "mouth", smile)


# --- 髪型（どれも頭の骨に付ける。ゲームで1つだけ見せる）
def shell(bm, center, radii, keep, seg=12, rings=9):
    """頭にかぶせる殻。keep(中心) が真の面だけ残す（顔の前や、えり足より下を切る）"""
    vs = bm_ball(bm, center, radii, seg, rings)
    faces = {f for v in vs for f in v.link_faces}
    kill = [f for f in faces if not keep(f.calc_center_median())]
    bmesh.ops.delete(bm, geom=kill, context="FACES")


HC = head_c


def hair_short(bm):
    # 生えぎわは、顔の前で高く（まゆが見えるように）、横と後ろで下がる。最初は前髪が低く、まゆが隠れた
    shell(bm, HC + Vector((0, 0.008, 0.012)), HEAD * 1.09,
          lambda c: (c.z > HC.z + 0.075) or (c.y > HC.y - 0.03 and c.z > HC.z + 0.02) or (c.y > HC.y + 0.02 and c.z > HC.z - 0.07)
          or (abs(c.x) > 0.095 and c.z > HC.z - 0.01 and c.y > HC.y - 0.05))
    # 前髪（おでこの上に、少し斜めの束）
    bm_box(bm, (0.02, front + 0.012, HC.z + 0.098), (0.16, 0.035, 0.04), taper=(1.1, 1.0))


def hair_bob(bm):
    shell(bm, HC + Vector((0, 0.01, 0.0)), HEAD * Vector((1.16, 1.12, 1.1)),
          lambda c: (c.z > HC.z - 0.11) and (c.y > HC.y - 0.06 or c.z > HC.z + 0.075 or abs(c.x) > 0.105))
    bm_box(bm, (0, front + 0.01, HC.z + 0.098), (0.2, 0.04, 0.04))


def hair_ponytail(bm):
    hair_short(bm)
    bm_ball(bm, HC + Vector((0, HEAD.y + 0.02, 0.03)), (0.035, 0.03, 0.035), 6, 4)  # 結んだ所
    bm_seg(bm, HC + Vector((0, HEAD.y + 0.04, 0.02)), HC + Vector((0, HEAD.y + 0.07, -0.16)), 0.045, 0.02, 6)


def hair_curly(bm):
    # くせ毛: 小さな球を頭のまわりに並べる
    for i in range(26):
        a = i * 2.399  # 黄金角でまんべんなく
        zf = 1 - (i + 0.5) / 26 * 1.15
        if zf < -0.15:
            continue
        r = math.sqrt(max(0.0, 1 - zf * zf))
        p = Vector((math.cos(a) * r * HEAD.x * 1.12, math.sin(a) * r * HEAD.y * 1.12, zf * HEAD.z * 1.12))
        if p.y < -HEAD.y * 0.55 and p.z < HEAD.z * 0.45:
            continue  # 顔の前はあける
        bm_ball(bm, HC + p + Vector((0, 0.01, 0.02)), (0.05, 0.05, 0.05), 6, 4)


def hair_buzz(bm):
    shell(bm, HC + Vector((0, 0.004, 0.004)), HEAD * 1.035,
          lambda c: c.z > HC.z + 0.06 or (c.y > HC.y and c.z > HC.z - 0.06))


for name, fn in (("short", hair_short), ("bob", hair_bob), ("ponytail", hair_ponytail), ("curly", hair_curly), ("buzz", hair_buzz)):
    part(f"hair_{name}", "Head", "hair", fn)

# --- 帽子とメガネとリュック
top = HC.z + HEAD.z


def hat_explorer(bm):
    bm_seg(bm, (0, 0.01, top - 0.045), (0, 0.01, top - 0.035), 0.24, 0.24, 14)  # つば
    bm_seg(bm, (0, 0.01, top - 0.04), (0, 0.01, top + 0.06), 0.135, 0.115, 12)  # 山
    bm_seg(bm, (0, 0.01, top - 0.035), (0, 0.01, top - 0.005), 0.138, 0.136, 12)  # 帯（同じ色。ゲームで別の色にするなら素材を分ける）


def hat_cap(bm):
    shell(bm, HC + Vector((0, 0.008, 0.02)), HEAD * 1.12, lambda c: c.z > HC.z + 0.06)
    bm_box(bm, (0, front - 0.06, HC.z + 0.075), (0.17, 0.12, 0.012), taper=(1.0, 1.0))  # つば


part("hat_explorer", "Head", "hat", hat_explorer)
part("hat_cap", "Head", "hat", hat_cap)


def glasses(bm):
    for sx in (1, -1):
        c = Vector((sx * 0.047, eye_y - 0.014, eye_z))
        for k in range(10):
            a0, a1 = k / 10 * 2 * math.pi, (k + 1) / 10 * 2 * math.pi
            p0 = c + Vector((math.cos(a0) * 0.032, 0, math.sin(a0) * 0.03))
            p1 = c + Vector((math.cos(a1) * 0.032, 0, math.sin(a1) * 0.03))
            bm_seg(bm, p0, p1, 0.0035, 0.0035, 4)
    bm_seg(bm, (-0.015, eye_y - 0.014, eye_z + 0.005), (0.015, eye_y - 0.014, eye_z + 0.005), 0.003, 0.003, 4)


part("glasses", "Head", "glasses", glasses)


def pack(bm):
    y0 = 0.135
    bm_box(bm, (0, y0 + 0.07, (s1.z + chest_top) / 2 - 0.01), (0.27, 0.13, 0.32), taper=(0.95, 0.9))
    bm_box(bm, (0, y0 + 0.07, chest_top - 0.015), (0.26, 0.135, 0.05))  # ふた
    bm_box(bm, (0, y0 + 0.145, s1.z + 0.06), (0.2, 0.03, 0.12))  # 外のポケット


def straps(bm):
    for sx in (1, -1):
        bm_box(bm, (sx * 0.085, vest_y - 0.012, (s3.z + chest_top) / 2 + 0.02), (0.035, 0.012, 0.20))


part("pack", "spine_03", None, [("pack", pack), ("belt", straps)])

dst.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.export_scene.gltf(filepath=str(dst), export_format="GLB", export_extras=True, export_yup=True, export_animations=False)
print(f"[hero_lowpoly] parts: {len([o for o in bpy.context.scene.objects if o.type == 'MESH'])} -> {dst} ({dst.stat().st_size / 1e3:.0f}KB)")
