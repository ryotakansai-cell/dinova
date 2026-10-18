"""render_views.py の出力を、列＝モデル・行＝向き の表にして1枚にする（参考画像は入れない簡易版）。

使い方:
  ..\\tools\\triposr\\.venv\\Scripts\\python.exe grid_renders.py <出力PNG> "<見出し>|<説明>|<画像の先頭>" ...

例: 面の数を減らしたモデルどうしを並べ、どこまで減らすと角やくちばしが崩れるかを見る。
"""

import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

out = Path(sys.argv[1])
columns = [a.split("|") for a in sys.argv[2:]]
ROWS = [("横", "side_color"), ("斜め前", "three_quarter_clay"), ("正面", "front_clay")]

# 恐竜が真ん中に小さく写るので、上下左右の余白を切って並べる（900x700 → 700x420）
CROP = (100, 140, 800, 560)
CELL_W, CELL_H = CROP[2] - CROP[0], CROP[3] - CROP[1]
HEAD_H, LABEL_W = 100, 130
font_big = ImageFont.truetype("C:/Windows/Fonts/meiryob.ttc", 36)
font = ImageFont.truetype("C:/Windows/Fonts/meiryo.ttc", 24)

canvas = Image.new("RGB", (LABEL_W + CELL_W * len(columns), HEAD_H + CELL_H * len(ROWS)), (46, 46, 51))
draw = ImageDraw.Draw(canvas)
for c, (title, note, prefix) in enumerate(columns):
    x = LABEL_W + CELL_W * c
    draw.text((x + 16, 8), title, font=font_big, fill="white")
    draw.text((x + 16, 56), note, font=font, fill=(200, 200, 200))
    for r, (_, suffix) in enumerate(ROWS):
        path = Path(f"{prefix}_{suffix}.png")
        if path.exists():
            canvas.paste(Image.open(path).convert("RGB").crop(CROP), (x, HEAD_H + CELL_H * r))
for r, (label, _) in enumerate(ROWS):
    draw.text((16, HEAD_H + CELL_H * r + CELL_H // 2 - 22), label, font=font_big, fill="white")

canvas.thumbnail((2400, 2400))
canvas.save(out)
print(f"[grid_renders] {canvas.size} -> {out}")
