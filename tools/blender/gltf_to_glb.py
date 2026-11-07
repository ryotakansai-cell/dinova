"""gltf（.gltf ＋ .bin ＋ 絵）を、ブラウザで読みやすい1つの GLB にする（2026-11-07。Quaternius の人と髪を試作に入れるため）。

使い方（Blender を画面なしで動かす）:
  "C:\\Program Files\\Blender Foundation\\Blender 5.2\\blender.exe" -b -P gltf_to_glb.py -- <入力.gltf> <出力.glb> <絵の一辺> <絵を探すフォルダ>...

- Quaternius の gltf は、絵の名前だけが書いてあり、絵は別のフォルダ（Textures/）にある。見つからない絵を、指定したフォルダから名前で探して付け直す
- 絵は一辺を縮める（元は 2048〜4096px で重い）。骨（スキン）はそのまま書き出す
"""

import sys
from pathlib import Path

import bpy

argv = sys.argv[sys.argv.index("--") + 1:]
src, dst, size = Path(argv[0]), Path(argv[1]), int(argv[2])
search = [Path(p) for p in argv[3:]]

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(src))

for img in bpy.data.images:
    if img.has_data or img.source != "FILE":
        continue
    name = Path(img.filepath).name
    # 名前の書き方が少し違うものがある（T_Eye_Normal_png.png → T_Eye_Normal.png）
    names = [name, name.replace("_png.png", ".png")]
    hit = next((d / n for d in search for n in names if (d / n).exists()), None)
    if hit:
        img.filepath = str(hit)
        img.reload()
    print(f"[gltf_to_glb] image {name} -> {hit}")

for img in bpy.data.images:
    if img.has_data and max(img.size) > size:
        w, h = img.size
        k = size / max(w, h)
        img.scale(max(1, int(w * k)), max(1, int(h * k)))

dst.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.export_scene.gltf(
    filepath=str(dst), export_format="GLB", export_skins=True, export_animations=False,
    export_image_format="WEBP", export_yup=True,
)
print(f"[gltf_to_glb] wrote {dst} ({dst.stat().st_size / 1e6:.2f}MB)")
