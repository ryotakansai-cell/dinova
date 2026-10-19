"""rig_common.render_views の連番の画像を、向きごとに横に並べた GIF にする（動きを1枚で確かめるため）。

使い方（Pillow が要る。手元では Anaconda の Python: py -3.13）:
  py -3.13 tools/frames_to_gif.py <連番のフォルダ> <動きの名前> <動きの秒数> <出力.gif> <向き> [<向き> ...]
例: py -3.13 tools/frames_to_gif.py models/trellis2/pteranodon/preview flap 1.0 models/trellis2/pteranodon/rigged/flap.gif side top front
画像の名前は <動き>_<向き>_<フレーム>.png（小文字）。1コマの時間は「動きの秒数 ÷ コマの数」にして、本物の速さで見られるようにする。
"""

import sys
from pathlib import Path

from PIL import Image, ImageDraw

LABELS = {"side": "横", "top": "上", "front": "前"}

folder, motion, seconds, out = Path(sys.argv[1]), sys.argv[2].lower(), float(sys.argv[3]), Path(sys.argv[4])
views = sys.argv[5:]
panels = [sorted(folder.glob(f"{motion}_{v}_*.png")) for v in views]
n = min(len(p) for p in panels)
if n == 0:
    sys.exit(f"no frames for {motion} in {folder}")
frames = []
for k in range(n):
    ims = [Image.open(p[k]).convert("RGB") for p in panels]
    w, h = ims[0].size
    sheet = Image.new("RGB", (w * len(ims), h))
    for i, im in enumerate(ims):
        sheet.paste(im, (i * w, 0))
    d = ImageDraw.Draw(sheet)
    for i, v in enumerate(views):
        d.text((i * w + 8, 6), v, fill=(230, 230, 230))
    # GIF は色が 256 色までなので、まとめて減らす（灰色の濃淡だけなので見た目はほとんど変わらない）
    frames.append(sheet.quantize(colors=128))
out.parent.mkdir(parents=True, exist_ok=True)
frames[0].save(out, save_all=True, append_images=frames[1:], duration=int(seconds / n * 1000), loop=0, optimize=True)
print(f"[frames_to_gif] {n} frames x {len(views)} views -> {out} ({out.stat().st_size / 1e6:.2f}MB)")
