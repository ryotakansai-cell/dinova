"""翼竜（プテラノドン）に骨を入れ、飛ぶ動き（滑空・羽ばたき・左右の旋回）を付けて GLB で書き出す。

使い方（Blender を画面なしで動かす）:
  "C:\\Program Files\\Blender Foundation\\Blender 5.2\\blender.exe" -b -P rig_pterosaur.py -- <入力.glb> <出力.glb> [確認画像のフォルダ]

前提: decimate_glb.py で軽くしたモデル（models/trellis2/pteranodon の 2万面の版）。翼幅およそ 1。
参考画像が「翼を広げてこちらへ飛んでくる姿を、正面やや下から」描いたものだったので、TRELLIS.2 の形は
体が斜め下にぶら下がり（約56°）、翼が V の字に上がっている。そこで:
  1. メッシュ全体を X 軸まわりに 56° 回して、体を水平に起こす（測った値。体の背中と腹の線がほぼ水平になる）
  2. すると、くちばしは約70°下を向き、翼は前へ約27°出て約18°上がった形になるので、骨を入れてから
     首・頭・翼を回し、その姿勢を「休みの姿勢」として焼き込む（Blender の Apply Pose as Rest）
  3. その休みの姿勢から、pterosaur_motions.py の動きを焼き込む
ゲームでは体の中心を原点にして飛ばす（傾けるときの回転の中心になるため）。足の裏を 0 にする恐竜とはちがう。
骨の位置は、1. のあとのメッシュを輪切りにして測った（2026-10-19）。
"""

import math
import sys
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.kdtree import KDTree

sys.path.insert(0, str(Path(__file__).resolve().parent))
import pterosaur_motions  # noqa: E402
import rig_common  # noqa: E402

# 体を水平に起こす角度（度）と、体の中心（回したあとの座標。ここが原点になる）
# 体が水平になるのは 56°。そこから 6° 多く回して、体をわずかに前へ傾ける（翼の膜が前の縁ほど高く、
# 56° のままだと翼が前の縁で約20°上を向いていたため。滑空する鳥も体を少し前へ傾ける）
LEVEL_DEG = 62.0
CENTER = Vector((0, -0.12, 0.265))

# 骨の位置（回したあと・原点へ動かす前の座標。y は前が -、z は高さ、x は + が左）。輪切りで測った値:
# 首は y -0.29〜-0.20 で z 0.22〜0.28、体は y -0.20〜-0.02 で z 0.20〜0.32、頭のつけ根は y -0.30。
# くちばしの先は (−0.43, −0.10)（下を向いている）、とさかの先は (−0.34, 0.47)（上を向いている）
BODY = {
    "body": ((0, -0.02, 0.265), (0, -0.20, 0.265)),
    "neck": ((0, -0.20, 0.25), (0, -0.30, 0.25)),
    "head": ((0, -0.30, 0.25), (0, -0.43, -0.08)),
    # とさかは頭とは別の骨にする。頭の骨（くちばしの向き）だけだと、とさかの根元が首の骨にも引っぱられ、
    # 首と頭を大きく回したときに、とさかが途中で曲がる・裂けるため
    "crest": ((0, -0.31, 0.27), (0, -0.345, 0.46)),
    "tail": ((0, -0.01, 0.29), (0, 0.06, 0.30)),
}
# 左の翼: 肩 → ひじ → 手首 → 指のつけ根（小さな3本の指のある所） → 長い翼の指の3つの区切り → 翼の先。
# 腕は「前の縁から 3cm 以内の点の中心」を x ごとに追った線（腕の骨が翼の前の縁を作っているため）
WING = [(0.05, -0.17, 0.28), (0.10, -0.23, 0.33), (0.15, -0.28, 0.345), (0.20, -0.35, 0.385),
        (0.30, -0.378, 0.408), (0.40, -0.413, 0.432), (0.505, -0.431, 0.446)]
WING_NAMES = ["wing_upper", "wing_fore", "wing_hand", "finger1", "finger2", "finger3"]
# 左の後ろ足: 腰 → ひざ → かかと → 指先。後ろへまっすぐ流れている
LEG = [(0.04, -0.03, 0.27), (0.065, 0.05, 0.27), (0.048, 0.135, 0.27), (0.05, 0.185, 0.265)]
LEG_NAMES = ["thigh", "shin", "foot"]

# 休みの姿勢に焼き込む直し（世界の軸での回転、度）。左の翼の値で、右は左右反転する
FIX_NECK = -20  # X 軸。- で上を向く
FIX_HEAD = -48  # 首と合わせて約68°上げ、くちばしを水平より少し下に
FIX_WING = [  # (骨, 後ろへ流す（Z 軸）, 下げる（Y 軸）, 前へ倒す（X 軸。翼の後ろの縁を上げる）)
    ("wing_upper", 20, 12, 8),
    ("finger1", 12, 6, 4),
]

UP = (0, 0, 1)


def drop_specks(mesh_obj, min_verts=12):
    """どこにもつながっていない小さなかけら（頂点が min_verts 未満）を消す。TRELLIS.2 の形には、くちばしの下や
    爪のあたりに 3〜10 頂点のかけらが 9 つあった。くちばしの下のかけらは頭の骨に結びつかず、頭を上げると
    宙に浮いた点として残ったため（2026-10-19、確認画像で見つけた）。"""
    bm = bmesh.new()
    bm.from_mesh(mesh_obj.data)
    seen, drop = set(), []
    for v in bm.verts:
        if v.index in seen:
            continue
        comp, stack = [], [v]
        seen.add(v.index)
        while stack:
            a = stack.pop()
            comp.append(a)
            for e in a.link_edges:
                b = e.other_vert(a)
                if b.index not in seen:
                    seen.add(b.index)
                    stack.append(b)
        if len(comp) < min_verts:
            drop.extend(comp)
    bmesh.ops.delete(bm, geom=drop, context="VERTS")
    bm.to_mesh(mesh_obj.data)
    bm.free()
    print(f"[rig] dropped {len(drop)} verts in small loose pieces")


def islands(mesh):
    """つながっている頂点のまとまりごとに、頂点の番号を返す（辺をたどってまとめる）。"""
    parent = list(range(len(mesh.vertices)))

    def find(a):
        while parent[a] != a:
            parent[a] = parent[parent[a]]
            a = parent[a]
        return a

    for e in mesh.edges:
        a, b = find(e.vertices[0]), find(e.vertices[1])
        if a != b:
            parent[a] = b
    groups = {}
    for i in range(len(parent)):
        groups.setdefault(find(i), []).append(i)
    return sorted(groups.values(), key=len, reverse=True)


def copy_weights_to_pieces(mesh_obj):
    """体とつながっていない部品（目など）に、いちばん近い体の頂点と同じ重みを付ける。
    目は頭の中に閉じた別の部品で、自動のウェイト（熱が伝わる計算）が届かず、左の目だけ首の骨に付いた。
    そのまま頭を上げると、左の目だけが元の場所に残って宙に浮いた（2026-10-19、確認画像で見つけた）。"""
    me = mesh_obj.data
    parts = islands(me)
    body = parts[0]
    kd = KDTree(len(body))
    for i in body:
        kd.insert(me.vertices[i].co, i)
    kd.balance()
    groups = mesh_obj.vertex_groups
    moved = 0
    for part in parts[1:]:
        # 部品の中心にいちばん近い体の頂点の重みを、部品の全部の頂点に付ける（部品が形を保ったまま動くように）。
        # 頂点ごとに近い体の頂点を探すと、首と頭の境目にある目が首と頭に分かれ、辺が 11 倍に伸びたため
        center = sum((me.vertices[i].co for i in part), Vector()) / len(part)
        _, src, _ = kd.find(center)
        for i in part:
            for g in list(me.vertices[i].groups):
                groups[g.group].remove([i])
            for g in me.vertices[src].groups:
                groups[g.group].add([i], g.weight, "REPLACE")
            moved += 1
    print(f"[rig] pieces {[len(p) for p in parts[1:]]} -> copied weights for {moved} verts")


def level_mesh(mesh_obj):
    """メッシュを回して体を水平にし、体の中心を原点へ動かす。頂点の座標の配列を返す。"""
    mesh_obj.data.transform(mesh_obj.matrix_world)
    mesh_obj.matrix_world = Matrix.Identity(4)
    mesh_obj.data.transform(Matrix.Translation(-CENTER) @ Matrix.Rotation(math.radians(LEVEL_DEG), 4, "X"))
    mesh_obj.data.update()
    return np.array([v.co[:] for v in mesh_obj.data.vertices])


def bone_list():
    c = CENTER

    def p(v, sx=1):
        return (v[0] * sx - c.x, v[1] - c.y, v[2] - c.z)

    bones = [("root", (0, 0, 0), (0, -0.15, 0), None, False, False)]
    bones.append(("body", p(BODY["body"][0]), p(BODY["body"][1]), "root", False, True))
    bones.append(("neck", p(BODY["neck"][0]), p(BODY["neck"][1]), "body", False, True))
    bones.append(("head", p(BODY["head"][0]), p(BODY["head"][1]), "neck", True, True))
    bones.append(("crest", p(BODY["crest"][0]), p(BODY["crest"][1]), "head", False, True))
    bones.append(("tail", p(BODY["tail"][0]), p(BODY["tail"][1]), "body", False, True))
    for side, sx in (("L", 1), ("R", -1)):
        for k, name in enumerate(WING_NAMES):
            parent = "body" if k == 0 else f"{WING_NAMES[k - 1]}.{side}"
            # 翼の骨は左右へ伸びるので、ローカルの Z を真上に向ける（pterosaur_motions.py の決まり）
            bones.append((f"{name}.{side}", p(WING[k], sx), p(WING[k + 1], sx), parent, k > 0, True, UP))
        for k, name in enumerate(LEG_NAMES):
            parent = "body" if k == 0 else f"{LEG_NAMES[k - 1]}.{side}"
            bones.append((f"{name}.{side}", p(LEG[k], sx), p(LEG[k + 1], sx), parent, k > 0, True))
    return bones


def edge_lengths(mesh_obj, evaluated=True):
    """辺の長さの配列。evaluated: 骨で動かしたあとの形で測る。"""
    if evaluated:
        dg = bpy.context.evaluated_depsgraph_get()
        ev = mesh_obj.evaluated_get(dg)
        me = ev.to_mesh()
    else:
        me = mesh_obj.data
    co = np.array([v.co[:] for v in me.vertices])
    ed = np.array([e.vertices[:] for e in me.edges])
    out = np.linalg.norm(co[ed[:, 0]] - co[ed[:, 1]], axis=1)
    if evaluated:
        ev.to_mesh_clear()
    return out


def stretch_report(label, rest, now):
    """辺の長さが、休みの姿勢からどれだけ伸び縮みしたか。膜が裂ける（伸びすぎ）・しわくちゃ（縮みすぎ）を数字で見る。"""
    r = now / np.maximum(rest, 1e-9)
    print(f"[rig] stretch {label}: max {r.max():.2f} min {r.min():.2f} p99 {np.percentile(r, 99):.3f} "
          f"p1 {np.percentile(r, 1):.3f} over1.3 {int((r > 1.3).sum())} under0.7 {int((r < 0.7).sum())} of {len(r)}")
    return r


def worst_edges(mesh_obj, r, n=8):
    """いちばん伸び縮みした辺の場所（どこが裂けそうかを探すため）。"""
    me = mesh_obj.data
    for k in list(np.argsort(r)[:n // 2]) + list(np.argsort(r)[-n // 2:]):
        a, b = me.edges[int(k)].vertices
        m = (me.vertices[a].co + me.vertices[b].co) / 2
        print(f"[rig]   edge ratio {r[k]:.2f} at ({m.x:+.3f}, {m.y:+.3f}, {m.z:+.3f})")


def rotate_world(arm, name, axis, angle):
    """ポーズの骨を、世界の軸 axis のまわりに、骨の根元を中心として angle（度）回す。"""
    pb = arm.pose.bones[name]
    h = pb.head.copy()
    rot = Matrix.Rotation(math.radians(angle), 4, Vector(axis))
    pb.matrix = Matrix.Translation(h) @ rot @ Matrix.Translation(-h) @ pb.matrix
    bpy.context.view_layer.update()


def fix_rest(arm, mesh_obj):
    """首・頭・翼を回した姿勢を、新しい休みの姿勢として焼き込む。"""
    before = edge_lengths(mesh_obj, evaluated=False)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="POSE")
    rotate_world(arm, "neck", (1, 0, 0), FIX_NECK)
    rotate_world(arm, "head", (1, 0, 0), FIX_HEAD)
    for name, back, down, pitch in FIX_WING:
        for side, s in (("L", 1), ("R", -1)):
            rotate_world(arm, f"{name}.{side}", (0, 0, 1), back * s)
            rotate_world(arm, f"{name}.{side}", (0, 1, 0), down * s)
            # 左右へ伸びる翼を X 軸（体の左右の軸）で回すと、左右どちらの翼も後ろの縁が上がる
            rotate_world(arm, f"{name}.{side}", (1, 0, 0), pitch)
    bpy.ops.object.mode_set(mode="OBJECT")
    # メッシュは、今の姿勢で動かした形をそのまま自分の形にする（骨との結びつきの重みは頂点のグループとして残る）
    bpy.ops.object.select_all(action="DESELECT")
    mesh_obj.select_set(True)
    bpy.context.view_layer.objects.active = mesh_obj
    bpy.ops.object.modifier_apply(modifier="Armature")
    r = stretch_report("rest-fix", before, edge_lengths(mesh_obj, evaluated=False))
    worst_edges(mesh_obj, r)
    # 骨は、今の姿勢を休みの姿勢にする
    bpy.ops.object.select_all(action="DESELECT")
    arm.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="POSE")
    bpy.ops.pose.select_all(action="SELECT")
    bpy.ops.pose.armature_apply(selected=False)
    # 回した骨はローカルの軸の向き（roll）も一緒に回っているので、動きの数式の決まりに合わせて付け直す
    bpy.ops.object.mode_set(mode="EDIT")
    for b in arm.data.edit_bones:
        d = (b.tail - b.head).normalized()
        b.align_roll(Vector(UP) if b.name.startswith(("wing_", "finger")) else Vector((1, 0, 0)).cross(d))
    bpy.ops.object.mode_set(mode="OBJECT")
    mod = mesh_obj.modifiers.new("Armature", "ARMATURE")
    mod.object = arm


def shape_report(mesh_obj):
    """休みの姿勢の形: 翼幅、くちばしの向き、翼の前後の縁の傾き（翼を横から見た角度）。"""
    v = np.array([x.co[:] for x in mesh_obj.data.vertices])
    print(f"[rig] rest bbox min {np.round(v.min(0), 3)} max {np.round(v.max(0), 3)} span {v[:, 0].max() - v[:, 0].min():.3f}")
    for x in (0.15, 0.25, 0.35, 0.45):
        s = v[(v[:, 0] > x - 0.01) & (v[:, 0] < x + 0.01)]
        if len(s) < 5:
            continue
        f, b = s[s[:, 1].argmin()], s[s[:, 1].argmax()]
        tilt = math.degrees(math.atan2(f[2] - b[2], b[1] - f[1]))
        print(f"[rig] wing x={x:.2f}: front y {f[1]:+.3f} z {f[2]:+.3f} back y {b[1]:+.3f} z {b[2]:+.3f} "
              f"chord tilt {tilt:+.1f}deg (+ = front higher)")


def motion_stretch(arm, mesh_obj, motions, rest):
    for name, frames, _ in motions:
        rig_common.use_action(arm, bpy.data.actions[name])
        worst = None
        for f in range(0, frames + 1, max(1, frames // 10)):
            bpy.context.scene.frame_set(f)
            r = edge_lengths(mesh_obj) / np.maximum(rest, 1e-9)
            if worst is None or r.max() / r.min() > worst[0].max() / worst[0].min():
                worst = (r, f)
        r, f = worst
        print(f"[rig] stretch {name} (worst frame {f}): max {r.max():.2f} min {r.min():.2f} "
              f"p99 {np.percentile(r, 99):.3f} p1 {np.percentile(r, 1):.3f} over1.3 {int((r > 1.3).sum())} under0.7 {int((r < 0.7).sum())}")
        bpy.context.scene.frame_set(f)
        worst_edges(mesh_obj, r, 6)


# 地上で歩く姿（翼をたたむ）を試す姿勢。足跡の化石（Pteraichnus）から、地上では長い翼の指を後ろへ折りたたみ、
# 残りの3本の指で手をついて四足で歩いたと考えられている（Bennett 1997）。膜がどれだけ縮むかを数字で見るだけで、書き出さない
FOLD = {
    "wing_upper": (-35, 0, 35),  # (上げる, ひねる, 後ろへ流す)
    "wing_fore": (-30, 0, -90),
    "wing_hand": (-60, 0, 0),
    "finger1": (0, 0, 160),
}


def fold_test(arm, mesh_obj, rest, preview_dir):
    arm.animation_data.action = None
    pb = arm.pose.bones
    for b in pb:
        b.rotation_mode = "XYZ"
        b.rotation_euler = (0, 0, 0)
    for side, s in (("L", 1), ("R", -1)):
        for name, (up, tw, back) in FOLD.items():
            pb[f"{name}.{side}"].rotation_euler = (math.radians(up), math.radians(tw) * s, math.radians(back) * s)
    bpy.context.view_layer.update()
    r = stretch_report("fold-test", rest, edge_lengths(mesh_obj))
    if preview_dir:
        scene = bpy.context.scene
        cam = bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam"))
        cam.data.type, cam.data.ortho_scale = "ORTHO", 1.0
        scene.collection.objects.link(cam)
        scene.camera = cam
        for view, loc, rot in VIEWS:
            cam.location = loc
            cam.rotation_euler = tuple(math.radians(a) for a in rot)
            scene.render.filepath = str(preview_dir / f"foldtest_{view}.png")
            bpy.ops.render.render(write_still=True)
        bpy.data.objects.remove(cam)
    for b in pb:
        b.rotation_euler = (0, 0, 0)
    return r


# 確認画像の向き: 横（+X から。頭が左）、上（頭が画面の上）、前（正面から）
VIEWS = [
    ("side", (3, 0, 0), (90, 0, 90)),
    ("top", (0, 0, 3), (0, 0, 180)),
    ("front", (0, -3, 0), (90, 0, 0)),
]

src, dst, preview_dir = rig_common.parse_args()
mesh_obj, _ = rig_common.load_mesh(src)
drop_specks(mesh_obj)
verts = level_mesh(mesh_obj)
arm = rig_common.build_armature(bone_list())
rig_common.bind(arm, mesh_obj, verts)
copy_weights_to_pieces(mesh_obj)
fix_rest(arm, mesh_obj)
shape_report(mesh_obj)
rest = edge_lengths(mesh_obj, evaluated=False)
motions = pterosaur_motions.MOTIONS
rig_common.bake(arm, motions)
motion_stretch(arm, mesh_obj, motions, rest)
if preview_dir:
    rig_common.render_views(arm, motions, preview_dir, VIEWS, ortho=1.3)
fold_test(arm, mesh_obj, rest, preview_dir)
rig_common.export(arm, dst, motions[0][0], motions[0][1])
