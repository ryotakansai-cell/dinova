"""3Dモデル（GLB / OBJ）を Blender で読み込み、4方向から画像を書き出す。

使い方（Blender を画面なしで動かす）:
  "C:\\Program Files\\Blender Foundation\\Blender 5.2\\blender.exe" -b -P render_views.py -- <モデル> <出力フォルダ> [カメラを回す角度]

TripoSR と Meshy のモデルを同じ条件で見比べるため、カメラ・光・解像度はモデルの大きさから自動で決める。
カメラを回す角度（度）は、頭の向きがモデルごとに違うときに使う。TripoSR（頭が +X）は 0、
TRELLIS.2（頭が GLB の +Z。Blender では -Y）は -90 で、どちらも「side」で頭が左に来る。
"""

import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
if len(argv) < 2:
    raise SystemExit("使い方: blender -b -P render_views.py -- <モデル> <出力フォルダ>")
model_path = Path(argv[0]).resolve()
out_dir = Path(argv[1]).resolve()
yaw_offset = float(argv[2]) if len(argv) > 2 else 0.0
out_dir.mkdir(parents=True, exist_ok=True)

# 起動時の立方体・カメラ・ライトを消して、空の状態から組み立てる
bpy.ops.wm.read_factory_settings(use_empty=True)

ext = model_path.suffix.lower()
if ext in (".glb", ".gltf"):
    bpy.ops.import_scene.gltf(filepath=str(model_path))
elif ext == ".obj":
    bpy.ops.wm.obj_import(filepath=str(model_path))
else:
    raise SystemExit(f"対応していない形式: {ext}")

meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]

# 面の数は Blender でも数えて、生成側の数字と食い違わないか確かめる
faces = sum(len(o.data.polygons) for o in meshes)
verts = sum(len(o.data.vertices) for o in meshes)
print(f"[render_views] meshes={len(meshes)} faces={faces} verts={verts}")

# モデル全体を囲む箱から中心と大きさを出す（モデルごとに縮尺も向きの原点も違うため）
corners = [o.matrix_world @ Vector(c) for o in meshes for c in o.bound_box]
lo = Vector((min(c.x for c in corners), min(c.y for c in corners), min(c.z for c in corners)))
hi = Vector((max(c.x for c in corners), max(c.y for c in corners), max(c.z for c in corners)))
center = (lo + hi) / 2
size = max((hi - lo).x, (hi - lo).y, (hi - lo).z)

scene = bpy.context.scene
# Workbench は光の計算をしない簡易表示。形を見るのが目的なので速さを優先した
scene.render.engine = "BLENDER_WORKBENCH"
scene.render.resolution_x = 900
scene.render.resolution_y = 700
scene.render.film_transparent = False
# 標準の AgX は色を薄く明るく見せる。生成された色をそのまま比べたいので Standard にする
scene.view_settings.view_transform = "Standard"
shading = scene.display.shading
shading.light = "STUDIO"
shading.show_cavity = True  # くぼみを暗くして、角やしわの形を読みやすくする
shading.cavity_type = "BOTH"
shading.background_type = "VIEWPORT"
shading.background_color = (0.18, 0.18, 0.2)
world = bpy.data.worlds.new("World")
scene.world = world

cam_data = bpy.data.cameras.new("Cam")
cam_data.type = "ORTHO"  # 遠近の歪みをなくし、横から見た比率を参考画像と比べやすくする
cam_data.ortho_scale = size * 1.25
cam = bpy.data.objects.new("Cam", cam_data)
scene.collection.objects.link(cam)
scene.camera = cam

# Blender は Z が上。glTF は読み込み時に Y上→Z上 へ直されるので、ほとんどの場合 Z 上のまま回せばよい
views = {
    "side": 180,  # 参考画像と同じく頭が左に来る向き
    "three_quarter": 135,
    "front": 90,
    "back_quarter": 315,
}
dist = size * 3
for name, deg in views.items():
    a = math.radians(deg + yaw_offset)
    # 少し上から見下ろす（パークを斜め上から見る遊び方に近づけるため）
    cam.location = center + Vector((math.sin(a) * dist, -math.cos(a) * dist, size * 0.35))
    direction = center - cam.location
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    for mode, color_type in (("color", "TEXTURE"), ("clay", "SINGLE")):
        # TripoSR は頂点に色を持つので、テクスチャが無ければ頂点色で塗る
        if mode == "color":
            has_tex = any(n.type == "TEX_IMAGE" for m in bpy.data.materials if m.use_nodes for n in m.node_tree.nodes)
            shading.color_type = "TEXTURE" if has_tex else "VERTEX"
        else:
            shading.color_type = color_type
            shading.single_color = (0.75, 0.72, 0.65)
        scene.render.filepath = str(out_dir / f"{model_path.stem}_{name}_{mode}.png")
        bpy.ops.render.render(write_still=True)
        print(f"[render_views] wrote {scene.render.filepath}")
