"""恐竜に骨を入れて動きを付ける作業のうち、体のつくり（四足・二足）によらず同じ部分。

rig_quadruped.py（四足）と rig_biped.py（二足）から使う。流れは:
  メッシュを読む → 骨を作る → 自動のウェイトで結びつける → 動きを焼き込む → 地面のチェック → 確認画像 → GLB に書き出す

決まり（骨の向き）: どの骨も「ローカルの X 軸 ＝ 体の左右」にそろえる。こうすると X で回すと前後に振れ
（足・うなずき）、Z で回すと左右に振れる（しっぽ）と、全部の骨で同じ考え方で動きを書ける。
動きの関数は t（0 以上 1 未満）を受け取り、({骨の名前: (X, Y, Z) の回転}, 体の上下) を返す。
"""

import math
import sys
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Vector

FPS = 30
# 自動のウェイトは、体長 1 のままだと全部の頂点で失敗した（「Bone Heat Weighting: failed」）。
# 小さすぎるモデルでは計算が収束しにくいため。いったん S 倍にして計算し、あとで元の大きさに戻す。
# アロサウルス（2026-10-22）は 10 倍でも全部の頂点で失敗し、100 倍で 77個だけになった（爪などの小さな部品が55個に分かれていた）。
# 種のファイルに HEAT_SCALE を書くと、その種だけ倍率を変えられる
S = 10.0
# 腕の骨が持ってよい頂点の高さの上限（肩からの高さ）。None なら何もしない。種のファイルの ARM_ABOVE_SHOULDER で決める（bind() の説明）
ARM_ABOVE_SHOULDER = None
# 重みを「代わりの形」で計算するときの立方体の大きさ（体長 1 に対して）。None なら元のメッシュで計算する。
# 種のファイルの PROXY_VOXEL で決める（_bind_by_proxy() の説明）
PROXY_VOXEL = None


def parse_args(skip=0):
    """-- のあとの引数（入力・出力・確認画像のフォルダ）を読む。skip は、その前にある引数（種の名前など）の数。"""
    argv = sys.argv[sys.argv.index("--") + 1 + skip:]
    src, dst = Path(argv[0]).resolve(), Path(argv[1]).resolve()
    preview_dir = Path(argv[2]).resolve() if len(argv) > 2 else None
    return src, dst, preview_dir


def load_mesh(src):
    """GLB を読み、重なった頂点をまとめて、(メッシュ, 頂点の座標の配列) を返す。"""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(src))
    mesh_obj = [o for o in bpy.context.scene.objects if o.type == "MESH"][0]
    # 面を減らしたあとに残る、同じ位置の重なった頂点をまとめる（切れ目があると熱がうまく伝わらない）
    bm = bmesh.new()
    bm.from_mesh(mesh_obj.data)
    before = len(bm.verts)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bm.to_mesh(mesh_obj.data)
    bm.free()
    print(f"[rig] merged verts {before} -> {len(mesh_obj.data.vertices)}")
    verts = np.array([mesh_obj.matrix_world @ v.co for v in mesh_obj.data.vertices])
    return mesh_obj, verts


def build_armature(bones):
    """bones: (名前, 根元, 先, 親, 親とつなぐか, 形を動かすか[, ローカルの Z を向ける向き]) の並び。親は先に書いておく。
    7つ目を省くと、上の決まり（ローカルの X ＝ 体の左右）になる。翼竜の翼の骨のように、骨そのものが左右へ伸びて
    この決まりが使えない骨だけ、向き（例: 真上 (0, 0, 1)）を渡す。"""
    arm_data = bpy.data.armatures.new("Rig")
    arm = bpy.data.objects.new("Rig", arm_data)
    bpy.context.scene.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm_data.edit_bones
    for name, head, tail, parent, connect, deform, *z_axis in bones:
        b = eb.new(name)
        b.head, b.tail = Vector(head), Vector(tail)
        b.align_roll(Vector(z_axis[0]) if z_axis else Vector((1, 0, 0)).cross((b.tail - b.head).normalized()))
        if parent:
            b.parent = eb[parent]
            b.use_connect = connect
        b.use_deform = deform
    bpy.ops.object.mode_set(mode="OBJECT")
    return arm


def _apply_scale(objs, s):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.scale = (s, s, s)
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)


def bind(arm, mesh_obj, verts):
    """自動のウェイトで、メッシュを骨に結びつける。"""
    if PROXY_VOXEL:
        _bind_by_proxy(arm, mesh_obj)
    else:
        _bind_heat(arm, mesh_obj)
    _fix_weights(arm, mesh_obj, verts)


def _bind_heat(arm, mesh_obj):
    _apply_scale([arm, mesh_obj], S)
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
    _apply_scale([arm, mesh_obj], 1 / S)
    mesh_obj.parent = arm
    mesh_obj.matrix_parent_inverse = arm.matrix_world.inverted()
    mesh_obj.modifiers["Armature"].object = arm


def _bind_by_proxy(arm, mesh_obj):
    """すき間の無い「代わりの形」で自動のウェイトを計算し、元のメッシュへ写す。
    オルニトミムス（2026-10-25）は、羽毛のかけらがメッシュから離れた小さな塊（57個）になっていて、
    倍率 S を 3〜1,000 にしても、自動のウェイトが全部の頂点で失敗した。羽毛は形として残したいので消さず、
    メッシュを細かい立方体で作り直した（ボクセルのリメッシュ。すき間も離れた塊も無い1つの皮になる）形で重みを計算し、
    元のメッシュの頂点に、いちばん近い面の重みを写す"""
    proxy = mesh_obj.copy()
    proxy.data = mesh_obj.data.copy()
    proxy.name = "WeightProxy"
    bpy.context.scene.collection.objects.link(proxy)
    for m in list(proxy.modifiers):
        proxy.modifiers.remove(m)
    rm = proxy.modifiers.new("Remesh", "REMESH")
    rm.mode = "VOXEL"
    rm.voxel_size = PROXY_VOXEL
    bpy.ops.object.select_all(action="DESELECT")
    proxy.select_set(True)
    bpy.context.view_layer.objects.active = proxy
    bpy.ops.object.modifier_apply(modifier=rm.name)
    print(f"[rig] weight proxy: voxel {PROXY_VOXEL} -> verts {len(proxy.data.vertices)}")
    _bind_heat(arm, proxy)
    # Armature の変形は元のメッシュだけに付ける（代わりの形は重みを写したら消す）
    proxy.parent = None
    for m in list(proxy.modifiers):
        proxy.modifiers.remove(m)
    # 全部の骨の頂点のグループを先に作っておく（代わりの形で重みが付かなかった骨も、あとで名前で探すため）
    for b in arm.data.bones:
        if b.use_deform and b.name not in mesh_obj.vertex_groups:
            mesh_obj.vertex_groups.new(name=b.name)
    dt = mesh_obj.modifiers.new("WeightsFromProxy", "DATA_TRANSFER")
    dt.object = proxy
    dt.use_vert_data = True
    dt.data_types_verts = {"VGROUP_WEIGHTS"}
    dt.vert_mapping = "POLYINTERP_NEAREST"
    dt.layers_vgroup_select_src = "ALL"
    dt.layers_vgroup_select_dst = "NAME"
    bpy.ops.object.select_all(action="DESELECT")
    mesh_obj.select_set(True)
    bpy.context.view_layer.objects.active = mesh_obj
    bpy.ops.object.modifier_apply(modifier=dt.name)
    bpy.data.objects.remove(proxy, do_unlink=True)
    mesh_obj.parent = arm
    mesh_obj.matrix_parent_inverse = arm.matrix_world.inverted()
    am = mesh_obj.modifiers.new("Armature", "ARMATURE")
    am.object = arm


def _fix_weights(arm, mesh_obj, verts):
    # 自動のウェイトは、穴のあるメッシュなどで一部の頂点に失敗することがある。
    # どの骨にも結びつかなかった頂点は、いちばん近い骨に付けて、動かずに伸びる部分が出ないようにする
    deform_bones = [b for b in arm.data.bones if b.use_deform]
    groups = {g.name: g for g in mesh_obj.vertex_groups}
    orphans = [v.index for v in mesh_obj.data.vertices if sum(g.weight for g in v.groups) < 1e-4]
    for idx in orphans:
        p = Vector(verts[idx])

        def dist(b):
            a, c = b.head_local, b.tail_local
            t = max(0.0, min(1.0, (p - a).dot(c - a) / max(1e-9, (c - a).length_squared)))
            return (a + (c - a) * t - p).length

        groups[min(deform_bones, key=dist).name].add([idx], 1.0, "REPLACE")
    print(f"[rig] bones={len(arm.data.bones)} verts={len(verts)} orphans_fixed={len(orphans)}")

    # 腕の骨は、肩より上の頂点を持たない（ARM_ABOVE_SHOULDER を種のファイルで決めたときだけ）。
    # 首の長い二足（プラテオサウルス）は、肩が首の付け根のそばにあり、自動のウェイトが首の付け根の皮ふを腕に付けた。
    # 首を下げても腕は動かないので、首の背中の皮ふが元の場所に帯のように残った（2026-10-24）
    if ARM_ABOVE_SHOULDER is not None:
        arm_bones = [b for b in deform_bones if b.name.startswith("arm_")]
        others = [b for b in deform_bones if not b.name.startswith("arm_")]
        moved = 0
        for v in mesh_obj.data.vertices:
            if not v.groups:
                continue
            top = max(v.groups, key=lambda g: g.weight)
            bone = next((b for b in arm_bones if groups[b.name].index == top.group), None)
            if bone is None:
                continue
            shoulder = min(arm_bones, key=lambda b: (b.head_local - Vector(verts[v.index])).length).head_local
            if verts[v.index][2] <= shoulder.z + ARM_ABOVE_SHOULDER:
                continue
            p = Vector(verts[v.index])

            def dist(b):
                a, c = b.head_local, b.tail_local
                t = max(0.0, min(1.0, (p - a).dot(c - a) / max(1e-9, (c - a).length_squared)))
                return (a + (c - a) * t - p).length

            for b in arm_bones:
                groups[b.name].remove([v.index])
            groups[min(others, key=dist).name].add([v.index], 1.0, "REPLACE")
            moved += 1
        print(f"[rig] arm_above_shoulder_moved={moved}")


def use_action(arm, action):
    arm.animation_data.action = action
    # Blender 4.4 以降は、1つの動き（Action）の中に「どの物を動かすか」の枠（スロット）がある。
    # 動きを付け替えたとき、枠が自動で選ばれない場合があるので、明示して選ぶ
    if hasattr(arm.animation_data, "action_slot") and action.slots and arm.animation_data.action_slot is None:
        arm.animation_data.action_slot = action.slots[0]


def bake(arm, motions):
    """動きの関数を、1フレームずつ骨の回転として記録する（キーフレーム）。"""
    bpy.context.scene.render.fps = FPS
    pb = arm.pose.bones
    for b in pb:
        b.rotation_mode = "XYZ"
    arm.animation_data_create()
    for name, frames, fn in motions:
        action = bpy.data.actions.new(name)
        # 使っていない動きも消されずに残り、GLB に全部書き出されるように
        action.use_fake_user = True
        use_action(arm, action)
        for f in range(frames + 1):  # 最後のフレームは最初と同じ姿勢。くり返し再生でつなぎ目が出ないように
            pose, up = fn(f / frames)
            for b in pb:
                if b.name == "root":
                    continue
                b.rotation_euler = pose.get(b.name, (0, 0, 0))
                b.keyframe_insert("rotation_euler", frame=f)
            pb["root"].location = (0, 0, -up)  # root は水平で Z が下向きなので符号を逆に
            pb["root"].keyframe_insert("location", frame=f)
        print(f"[rig] motion {name}: {frames} frames ({frames / FPS:.1f}s)")


def ground_check(arm, mesh_obj, motions):
    """動かしたあとの形で、いちばん低い点（地面は 0）を調べる。マイナスなら地面に沈んでいる。
    目で見るだけだと、数ミリの沈みや浮きは見落とすため。"""
    scene = bpy.context.scene
    depsgraph = bpy.context.evaluated_depsgraph_get()
    for name, frames, _ in motions:
        use_action(arm, bpy.data.actions[name])
        lows = []
        # 頭の骨の先（口先のあたり）のいちばん低い位置。飲む・食べる動きで、口が地面や水面に届くかを数字で見るため
        head_low = None
        for f in range(0, frames + 1, max(1, frames // 10)):
            scene.frame_set(f)
            ev = mesh_obj.evaluated_get(depsgraph)
            me = ev.to_mesh()
            lows.append(min((ev.matrix_world @ v.co).z for v in me.vertices))
            ev.to_mesh_clear()
            if "head" in arm.pose.bones:
                tip = arm.matrix_world @ arm.pose.bones["head"].tail
                if head_low is None or tip.z < head_low.z:
                    head_low = tip
        extra = f" head tip lowest z={head_low.z:+.4f} y={head_low.y:+.4f}" if head_low else ""
        print(f"[rig] ground {name}: lowest z min={min(lows):+.4f} max={max(lows):+.4f}{extra}")


def render_previews(arm, motions, preview_dir, cam_z=0.2):
    """確認用に、横から見た連番の画像を書き出す（形が崩れていないか、足の順番が合っているかを見る）。"""
    scene = bpy.context.scene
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
    cam.location = (3, 0, cam_z)  # 恐竜の左側（+X）から。頭が左に来る
    cam.rotation_euler = (math.radians(90), 0, math.radians(90))
    scene.collection.objects.link(cam)
    scene.camera = cam
    for name, frames, _ in motions:
        use_action(arm, bpy.data.actions[name])
        step = max(1, frames // 18)  # どの動きも 18 枚ほど
        for f in range(0, frames, step):
            scene.frame_set(f)
            scene.render.filepath = str(preview_dir / f"{name.lower()}_{f:03d}.png")
            bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(cam)


def render_views(arm, motions, preview_dir, views, ortho=1.2, frames_per_motion=18):
    """render_previews の、いくつもの向きから撮れる版（空を飛ぶ翼竜は、横だけでなく上や前から見ないと翼の動きが分からないため）。
    views: (名前, カメラの位置, カメラの回転（度）) の並び。画像は <動き>_<名前>_<フレーム>.png。"""
    scene = bpy.context.scene
    preview_dir.mkdir(parents=True, exist_ok=True)
    scene.render.engine = "BLENDER_WORKBENCH"
    scene.render.resolution_x, scene.render.resolution_y = 480, 360
    scene.view_settings.view_transform = "Standard"
    sh = scene.display.shading
    sh.light, sh.color_type, sh.single_color = "STUDIO", "SINGLE", (0.75, 0.72, 0.65)
    sh.background_type, sh.background_color = "VIEWPORT", (0.18, 0.18, 0.2)
    scene.world = bpy.data.worlds.new("World")
    cam = bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam"))
    cam.data.type, cam.data.ortho_scale = "ORTHO", ortho
    scene.collection.objects.link(cam)
    scene.camera = cam
    for name, frames, _ in motions:
        use_action(arm, bpy.data.actions[name])
        step = max(1, frames // frames_per_motion)
        for f in range(0, frames, step):
            scene.frame_set(f)
            for view, loc, rot in views:
                cam.location = loc
                cam.rotation_euler = tuple(math.radians(a) for a in rot)
                scene.render.filepath = str(preview_dir / f"{name.lower()}_{view}_{f:03d}.png")
                bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(cam)


def export(arm, dst, first_action, frames):
    """ACTIONS は、骨に使える動きを全部、別々のアニメーションとして書き出す。"""
    use_action(arm, bpy.data.actions[first_action])
    bpy.context.scene.frame_start, bpy.context.scene.frame_end = 0, frames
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


def run(src, dst, preview_dir, mesh_obj, verts, bones, motions):
    arm = build_armature(bones)
    bind(arm, mesh_obj, verts)
    bake(arm, motions)
    ground_check(arm, mesh_obj, motions)
    if preview_dir:
        render_previews(arm, motions, preview_dir)
    export(arm, dst, motions[0][0], motions[0][1])
    return arm
