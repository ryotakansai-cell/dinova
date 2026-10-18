"""四足の恐竜（トリケラトプス）に骨を入れ、動き（歩く Walk・休む Idle・食べる Eat）を付けて GLB で書き出す。

使い方（Blender を画面なしで動かす）:
  "C:\\Program Files\\Blender Foundation\\Blender 5.2\\blender.exe" -b -P rig_quadruped.py -- <入力.glb> <出力.glb> [確認画像のフォルダ]

前提: decimate_glb.py で軽くしたモデル（頭が GLB の +Z ＝ Blender の -Y、足の裏が高さ 0、体長およそ 1）。
骨の位置は、このトリケラトプスを輪切りにして測った値をもとに決めた（足の位置だけはメッシュから自動で探す）。
別の恐竜に使うときは BODY の値を測り直す。

骨入れの方法: Blender の「自動のウェイト」（骨からの熱の伝わり方で、どの頂点をどの骨で動かすかを決める）。
動きの数式は quadruped_motions.py（骨の名前が同じなら、ほかの四足の恐竜にも使い回せる）。
"""

import math
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector

# 同じフォルダの quadruped_motions.py を読めるようにする（Blender は -P のスクリプトの場所を探さないため）
sys.path.insert(0, str(Path(__file__).resolve().parent))
from quadruped_motions import MOTIONS, WALK_FRAMES  # noqa: E402

argv = sys.argv[sys.argv.index("--") + 1:]
src, dst = Path(argv[0]).resolve(), Path(argv[1]).resolve()
preview_dir = Path(argv[2]).resolve() if len(argv) > 2 else None

FPS = 30

# 体の中心線（Blender 座標。y は前が -、z は高さ）。輪切りの測定（2026-10-18）から:
# 腹の下 z≈0.10、背中 z≈0.38、えりかざりの付け根 y≈-0.25、くちばし y≈-0.43、しっぽの先 y≈0.50
BODY = {
    "hips": ((0, 0.08, 0.255), (0, -0.05, 0.27)),
    "chest": ((0, -0.05, 0.27), (0, -0.15, 0.245)),
    "neck": ((0, -0.15, 0.245), (0, -0.235, 0.27)),
    "head": ((0, -0.235, 0.27), (0, -0.43, 0.19)),
}
TAIL = [(0, 0.12, 0.245), (0, 0.20, 0.225), (0, 0.29, 0.195), (0, 0.38, 0.168), (0, 0.495, 0.158)]

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(src))
mesh_obj = [o for o in bpy.context.scene.objects if o.type == "MESH"][0]

# 自動のウェイトは、体長 1 のままだと全部の頂点で失敗した（「Bone Heat Weighting: failed」）。
# 小さすぎるモデルでは計算が収束しにくいため。いったん S 倍にして計算し、あとで元の大きさに戻す
S = 10.0
# 面を減らしたあとに残る、同じ位置の重なった頂点をまとめる（切れ目があると熱がうまく伝わらない）
import bmesh

bm = bmesh.new()
bm.from_mesh(mesh_obj.data)
before = len(bm.verts)
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
bm.to_mesh(mesh_obj.data)
bm.free()
print(f"[rig] merged verts {before} -> {len(mesh_obj.data.vertices)}")

verts = np.array([mesh_obj.matrix_world @ v.co for v in mesh_obj.data.vertices])

# --- 足の位置をメッシュから探す: 地面すれすれの点を、前後（y の大きなすき間）と左右（x の符号）で4つに分ける
low = verts[verts[:, 2] < 0.03]
ys = np.sort(low[:, 1])
split = ys[np.argmax(np.diff(ys))] + np.max(np.diff(ys)) / 2
feet = {}
for side, sx in (("L", 1), ("R", -1)):  # 頭が -Y を向くので、恐竜の左は +X
    for part, cond in (("front", low[:, 1] < split), ("hind", low[:, 1] >= split)):
        pts = low[cond & (np.sign(low[:, 0]) == sx)]
        feet[(part, side)] = pts.mean(axis=0)
print("[rig] feet", {f"{k[0]}{k[1]}": v.round(3).tolist() for k, v in feet.items()})

# --- 骨を作る
arm_data = bpy.data.armatures.new("Rig")
arm = bpy.data.objects.new("Rig", arm_data)
bpy.context.scene.collection.objects.link(arm)
bpy.context.view_layer.objects.active = arm
bpy.ops.object.mode_set(mode="EDIT")
eb = arm_data.edit_bones


def add_bone(name, head, tail, parent=None, connect=False, deform=True):
    b = eb.new(name)
    b.head, b.tail = Vector(head), Vector(tail)
    # どの骨も「ローカルの X 軸 ＝ 体の左右」にそろえる。こうすると X で回すと前後に振れ（足・うなずき）、
    # Z で回すと左右に振れる（しっぽ）と、全部の骨で同じ考え方で動きを書ける
    b.align_roll(Vector((1, 0, 0)).cross((b.tail - b.head).normalized()))
    if parent:
        b.parent = eb[parent]
        b.use_connect = connect
    b.use_deform = deform
    return b


add_bone("root", (0, 0, 0), (0, -0.15, 0), deform=False)
add_bone("hips", *BODY["hips"], parent="root")
add_bone("chest", *BODY["chest"], parent="hips", connect=True)
add_bone("neck", *BODY["neck"], parent="chest", connect=True)
add_bone("head", *BODY["head"], parent="neck", connect=True)
prev = "hips"
for i in range(len(TAIL) - 1):
    add_bone(f"tail{i + 1}", TAIL[i], TAIL[i + 1], parent=prev, connect=i > 0)
    prev = f"tail{i + 1}"

for (part, side), f in feet.items():
    fx, fy = float(f[0]), float(f[1])
    if part == "front":
        # 前足は肩の真下に手がつく（研究のチェックどおり）。肘は少しだけ後ろ
        joints = [(fx * 0.95, fy, 0.20), (fx, fy + 0.015, 0.115), (fx, fy, 0.035), (fx, fy - 0.045, 0.005)]
        parent = "chest"
    else:
        # 後ろ足は膝が前、かかとが後ろ（鳥やワニと同じ向きの関節）
        joints = [(fx * 0.9, fy, 0.215), (fx, fy - 0.03, 0.125), (fx, fy + 0.02, 0.04), (fx, fy - 0.04, 0.005)]
        parent = "hips"
    names = [f"{part}_upper.{side}", f"{part}_lower.{side}", f"{part}_toe.{side}"]
    for j, name in enumerate(names):
        add_bone(name, joints[j], joints[j + 1], parent=parent if j == 0 else names[j - 1], connect=j > 0)

bpy.ops.object.mode_set(mode="OBJECT")

# --- 自動のウェイトで、メッシュを骨に結びつける
def apply_scale(objs, s):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.scale = (s, s, s)
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)


apply_scale([arm, mesh_obj], S)
bpy.ops.object.select_all(action="DESELECT")
mesh_obj.select_set(True)
arm.select_set(True)
bpy.context.view_layer.objects.active = arm
bpy.ops.object.parent_set(type="ARMATURE_AUTO")
# 元の大きさに戻す。親子のままだと縮め方がややこしいので、いったん親子を外して両方を縮め、付け直す
# （どの頂点をどの骨で動かすかの重みは、頂点のグループとしてメッシュに残っている）
bpy.ops.object.select_all(action="DESELECT")
mesh_obj.select_set(True)
bpy.context.view_layer.objects.active = mesh_obj
bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
apply_scale([arm, mesh_obj], 1 / S)
mesh_obj.parent = arm
mesh_obj.matrix_parent_inverse = arm.matrix_world.inverted()
mesh_obj.modifiers["Armature"].object = arm

# 自動のウェイトは、穴のあるメッシュなどで一部の頂点に失敗することがある。
# どの骨にも結びつかなかった頂点は、いちばん近い骨に付けて、動かずに伸びる部分が出ないようにする
deform_bones = [b for b in arm_data.bones if b.use_deform]
groups = {g.name: g for g in mesh_obj.vertex_groups}
orphans = [v.index for v in mesh_obj.data.vertices if sum(g.weight for g in v.groups) < 1e-4]
if orphans:
    for idx in orphans:
        p = Vector(verts[idx])

        def dist(b):
            a, c = b.head_local, b.tail_local
            t = max(0.0, min(1.0, (p - a).dot(c - a) / max(1e-9, (c - a).length_squared)))
            return (a + (c - a) * t - p).length

        nearest = min(deform_bones, key=dist)
        groups[nearest.name].add([idx], 1.0, "REPLACE")
print(f"[rig] bones={len(arm_data.bones)} verts={len(verts)} orphans_fixed={len(orphans)}")

# --- 動きを付ける。数式は quadruped_motions.py にあり、四足ならほかの恐竜にも使い回せる
scene = bpy.context.scene
scene.render.fps = FPS
pb = arm.pose.bones
for b in pb:
    b.rotation_mode = "XYZ"
arm.animation_data_create()


def use_action(action):
    arm.animation_data.action = action
    # Blender 4.4 以降は、1つの動き（Action）の中に「どの物を動かすか」の枠（スロット）がある。
    # 動きを付け替えたとき、枠が自動で選ばれない場合があるので、明示して選ぶ
    if hasattr(arm.animation_data, "action_slot") and action.slots and arm.animation_data.action_slot is None:
        arm.animation_data.action_slot = action.slots[0]


for name, frames, fn in MOTIONS:
    action = bpy.data.actions.new(name)
    # 使っていない動きも消されずに残り、GLB に全部書き出されるように
    action.use_fake_user = True
    use_action(action)
    for f in range(frames + 1):  # 最後のフレームは最初と同じ姿勢。くり返し再生でつなぎ目が出ないように
        pose, up = fn(f / frames)
        for b in pb:
            if b.name == "root":
                continue
            b.rotation_euler = pose.get(b.name, (0, 0, 0))
            b.keyframe_insert("rotation_euler", frame=f)
        pb["root"].location = (0, 0, -up)  # root の Z は下向きなので符号を逆に
        pb["root"].keyframe_insert("location", frame=f)
    print(f"[rig] motion {name}: {frames} frames ({frames / FPS:.1f}s)")

# --- 地面との関係を数字で確かめる。動かしたあとの形で、いちばん低い点（地面は 0）を調べる。
# マイナスなら地面に沈んでいる。目で見るだけだと、数ミリの沈みや浮きは見落とすため
depsgraph = bpy.context.evaluated_depsgraph_get()
for name, frames, _ in MOTIONS:
    use_action(bpy.data.actions[name])
    lows = []
    for f in range(0, frames + 1, max(1, frames // 10)):
        scene.frame_set(f)
        ev = mesh_obj.evaluated_get(depsgraph)
        me = ev.to_mesh()
        lows.append(min((ev.matrix_world @ v.co).z for v in me.vertices))
        ev.to_mesh_clear()
    print(f"[rig] ground {name}: lowest z min={min(lows):+.4f} max={max(lows):+.4f}")

# --- 確認用に、横から見た連番の画像を書き出す（形が崩れていないか、足の順番が合っているかを見る）
if preview_dir:
    preview_dir.mkdir(parents=True, exist_ok=True)
    scene.render.engine = "BLENDER_WORKBENCH"
    scene.render.resolution_x, scene.render.resolution_y = 640, 360
    scene.view_settings.view_transform = "Standard"
    sh = scene.display.shading
    sh.light, sh.color_type, sh.single_color = "STUDIO", "SINGLE", (0.75, 0.72, 0.65)
    sh.background_type, sh.background_color = "VIEWPORT", (0.18, 0.18, 0.2)
    scene.world = bpy.data.worlds.new("World")
    cam = bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam"))
    cam.data.type, cam.data.ortho_scale = "ORTHO", 1.2
    cam.location = (3, 0, 0.2)  # 恐竜の左側（+X）から。頭が左に来る
    cam.rotation_euler = (math.radians(90), 0, math.radians(90))
    scene.collection.objects.link(cam)
    scene.camera = cam
    # 地面（高さ 0）を薄い板で入れて、沈みや浮きを目で見られるようにする。書き出す前に消す
    bpy.ops.mesh.primitive_plane_add(size=3, location=(0, 0, 0))
    ground = bpy.context.active_object
    for name, frames, _ in MOTIONS:
        use_action(bpy.data.actions[name])
        step = max(1, frames // 18)  # どの動きも 18 枚ほど
        for f in range(0, frames, step):
            scene.frame_set(f)
            scene.render.filepath = str(preview_dir / f"{name.lower()}_{f:03d}.png")
            bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(ground)

# --- 書き出し。ACTIONS は、骨に使える動きを全部、別々のアニメーションとして書き出す
use_action(bpy.data.actions["Walk"])
scene.frame_start, scene.frame_end = 0, WALK_FRAMES
bpy.ops.object.select_all(action="SELECT")
dst.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.export_scene.gltf(
    filepath=str(dst),
    export_format="GLB",
    export_image_format="WEBP",
    export_animations=True,
    export_animation_mode="ACTIONS",
    export_skins=True,
)
print(f"[rig] wrote {dst} ({dst.stat().st_size / 1e6:.2f}MB)")
