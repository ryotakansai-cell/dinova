"""参考画像と、生成した3Dモデルの画像（render_views.py の出力）を1枚に並べる。

使い方（Pillow が入っていればどの仮想環境でもよい）:
  ..\\tools\\triposr\\.venv\\Scripts\\python.exe compare_models.py

列 = 作り方（TripoSR・TRELLIS.2…）、行 = 見る向き。Meshy はファイルが無い（ダウンロードは有料）ので、
数字だけを文字で入れる。新しい作り方を試したら COLUMNS に足す。
"""

from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "models" / "compare-triceratops.png"
REF = ROOT / "references" / "triceratops-ref-v2.jpg"

# (見出し, 説明, render_views.py の出力の先頭)
COLUMNS = [
    ("TripoSR", "手元の GPU・約20秒・無料・面 52,084", ROOT / "models/triposr/renders/triceratops-triposr"),
    ("TRELLIS.2", "公式デモ・約98秒・無料・面 294,101", ROOT / "models/trellis2/renders/triceratops-trellis2-raw"),
]
# 色付きは色の出方、灰色（clay）は形だけを見るため
ROWS = [("横", "side_color"), ("斜め前", "three_quarter_clay"), ("正面", "front_clay"), ("斜め後ろ", "back_quarter_color")]

CELL_W, CELL_H = 900, 700
HEAD_H, LABEL_W = 110, 150
font_big = ImageFont.truetype("C:/Windows/Fonts/meiryob.ttc", 40)
font = ImageFont.truetype("C:/Windows/Fonts/meiryo.ttc", 26)

# 1列目は参考画像と Meshy の記録
cols = len(COLUMNS) + 1
canvas = Image.new("RGB", (LABEL_W + CELL_W * cols, HEAD_H + CELL_H * len(ROWS)), (46, 46, 51))
draw = ImageDraw.Draw(canvas)

draw.text((LABEL_W + 20, 10), "参考画像（Gemini）", font=font_big, fill="white")
draw.text((LABEL_W + 20, 62), "references/triceratops-ref-v2.jpg", font=font, fill=(200, 200, 200))
ref = Image.open(REF).convert("RGB")
ref.thumbnail((CELL_W - 40, CELL_H - 40))
canvas.paste(ref, (LABEL_W + (CELL_W - ref.width) // 2, HEAD_H + (CELL_H - ref.height) // 2))
meshy = (
    "Meshy 7.1（画像なし）\n"
    "・ダウンロードは有料プランが必要\n"
    "・約2分・30クレジット\n"
    "・面 653,860\n"
    "・角・えりかざり・くちばしとも\n"
    "  参考画像どおり（画面で確認）"
)
draw.multiline_text((LABEL_W + 40, HEAD_H + CELL_H + 40), meshy, font=font_big, fill=(220, 220, 220), spacing=18)

for c, (title, note, prefix) in enumerate(COLUMNS, start=1):
    x = LABEL_W + CELL_W * c
    draw.text((x + 20, 10), title, font=font_big, fill="white")
    draw.text((x + 20, 62), note, font=font, fill=(200, 200, 200))
    for r, (_, suffix) in enumerate(ROWS):
        path = Path(f"{prefix}_{suffix}.png")
        if path.exists():
            canvas.paste(Image.open(path).convert("RGB"), (x, HEAD_H + CELL_H * r))

for r, (label, _) in enumerate(ROWS):
    draw.text((20, HEAD_H + CELL_H * r + CELL_H // 2 - 25), label, font=font_big, fill="white")

# そのままだと 3,000px を超えて重いので、見比べられる大きさまで縮める
canvas.thumbnail((2000, 2000))
canvas.save(OUT)
print(f"[compare_models] {canvas.size} -> {OUT}")
