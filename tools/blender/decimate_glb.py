"""GLB の面を減らし、絵を縮めて、ブラウザ向けの軽い GLB にする。

使い方（Blender を画面なしで動かす）:
  "C:\\Program Files\\Blender Foundation\\Blender 5.2\\blender.exe" -b -P decimate_glb.py -- <入力.glb> <出力.glb> <面の数> [絵の大きさ] [draco 0|1] [回す角度]

- 面の数: 減らしたあとの目標（例 20000）
- 絵の大きさ: 色などの絵の一辺（例 1024）。元は 2048。ブラウザ、とくにスマホの GPU のメモリを節約するため
- draco: 1 で形のデータを Draco で圧縮する（ファイルが小さくなるが、Three.js 側で DRACOLoader が要る）
- 回す角度: 真上から見て、Blender の Z 軸のまわりに何度回すか（省略で 0）。骨入れのスクリプトは「頭が Blender の -Y」を前提にするが、
  TRELLIS.2 はふつう頭を GLB の +Z（Blender の -Y）に作るのに、ステゴサウルスだけ頭が +X になった（2026-10-22）。-90 で +X が -Y になる
足の裏を高さ 0 にそろえる（ゲームで地面に立たせるとき、位置合わせを不要にするため）。
"""

import math

import sys
from pathlib import Path

import bpy

argv = sys.argv[sys.argv.index("--") + 1:]
src, dst, target = Path(argv[0]).resolve(), Path(argv[1]).resolve(), int(argv[2])
tex_size = int(argv[3]) if len(argv) > 3 else 0
use_draco = len(argv) > 4 and argv[4] == "1"
yaw = math.radians(float(argv[5])) if len(argv) > 5 else 0.0

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(src))
meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
before = sum(len(o.data.polygons) for o in meshes)

import bmesh

for o in meshes:
    # GLB では、絵の貼り方（UV）の切れ目で頂点が二重になっている。そのまま面を減らすと切れ目の両側が
    # 別々に動いてすき間だらけになり、骨入れ（自動のウェイト）が全部失敗した（2026-10-18）。
    # 先に同じ位置の頂点をまとめておく。Blender は UV を面の角ごとに持つので、まとめても絵の貼り方は残る
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bm.to_mesh(o.data)
    bm.free()
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    # Collapse は「近い頂点をまとめる」方式。UV（絵の貼り方）を保ったまま減らせる
    mod = o.modifiers.new("Decimate", "DECIMATE")
    mod.decimate_type = "COLLAPSE"
    mod.ratio = min(1.0, target / max(1, len(o.data.polygons)))
    bpy.ops.object.modifier_apply(modifier=mod.name)

if yaw:
    from mathutils import Matrix

    for o in meshes:
        o.matrix_world = Matrix.Rotation(yaw, 4, "Z") @ o.matrix_world

# 読み込み時の回転などを形に焼き込んでから、いちばん低い点を 0 にする
bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
min_z = min((o.matrix_world @ v.co).z for o in meshes for v in o.data.vertices)
for o in meshes:
    o.location.z -= min_z
bpy.ops.object.transform_apply(location=True)

if tex_size:
    for im in bpy.data.images:
        if im.size[0] > tex_size:
            im.scale(tex_size, tex_size)

after = sum(len(o.data.polygons) for o in meshes)
# つながっていない辺（穴の縁）の数。0 に近いほど骨入れなどの後の作業がうまくいく
bm = bmesh.new()
bm.from_mesh(meshes[0].data)
print(f"[decimate_glb] nonmanifold_edges={sum(1 for e in bm.edges if not e.is_manifold)} of {len(bm.edges)}")
bm.free()
dst.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.export_scene.gltf(
    filepath=str(dst),
    export_format="GLB",
    # WebP は JPEG/PNG より小さく、Three.js の GLTFLoader も読める（EXT_texture_webp）
    export_image_format="WEBP",
    export_draco_mesh_compression_enable=use_draco,
    export_draco_mesh_compression_level=6,
)
print(f"[decimate_glb] faces {before} -> {after}, tex={tex_size or 'keep'}, draco={use_draco}, "
      f"size={dst.stat().st_size / 1e6:.2f}MB -> {dst}")
