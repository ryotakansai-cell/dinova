"""TripoSR の出力を、GLB の決まり（Y が上）に合わせて回転して保存する。

TripoSR は Z が上の座標でメッシュを作るが、run.py はそのまま GLB に書く。
すると Blender や Three.js では恐竜が横倒しになる。公式の Gradio アプリも
表示の直前に tsr.utils.to_gradio_3d_orientation で回しているので、同じ回転をファイルにかける。

使い方:
  .venv\\Scripts\\python.exe fix_orientation.py <入力.glb> <出力.glb>
"""

import sys

import numpy as np
import trimesh

src, dst = sys.argv[1], sys.argv[2]
mesh = trimesh.load(src, force="mesh")
# tsr/utils.py の to_gradio_3d_orientation と同じ2回の回転（公式の import を避けたのは、
# モデル一式を読み込まずに軽く動かしたいため）
mesh.apply_transform(trimesh.transformations.rotation_matrix(-np.pi / 2, [1, 0, 0]))
mesh.apply_transform(trimesh.transformations.rotation_matrix(np.pi / 2, [0, 1, 0]))
# 足の裏を高さ 0 に置く。ゲームで地面に立たせるときに位置合わせが要らなくなる
mesh.apply_translation([0, -mesh.bounds[0][1], 0])
mesh.export(dst)
print(f"faces={len(mesh.faces)} verts={len(mesh.vertices)} extents={mesh.extents.round(3)}")
