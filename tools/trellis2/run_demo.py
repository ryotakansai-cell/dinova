"""TRELLIS.2 の公式デモ（Hugging Face の microsoft/TRELLIS.2）を API で呼び、GLB を受け取る。

使い方:
  .venv\\Scripts\\python.exe run_demo.py <背景を消したPNG> <出力GLB> [seed] [resolution] [decimation_target]

ブラウザの画面でボタンを押すのと同じ順番（画像の前処理 → 生成 → GLB の書き出し）で呼ぶ。
同じ Client を使い続けるのは、生成の結果がサーバーの「セッション」に保存され、
GLB の書き出しはそれを読むため（セッションが変わると書き出せない）。
"""

import shutil
import sys
import time

from gradio_client import Client, handle_file

src, dst = sys.argv[1], sys.argv[2]
seed = int(sys.argv[3]) if len(sys.argv) > 3 else 0
resolution = sys.argv[4] if len(sys.argv) > 4 else "1024"
# デモの下限は 100,000 面。ゲーム用にはあとで Blender で減らす前提
decimation_target = int(sys.argv[5]) if len(sys.argv) > 5 else 300000

# ログインしていないと、GPU を使える時間が少なく、生成のあとの GLB の書き出しで断られた
# （2026-10-18。「120s requested vs. 160s left」）。生成も書き出しも1回 120 秒を要求するため。
# `hf auth login` で保存したトークンがあれば使う（ここではトークンの中身を表示しない）
from huggingface_hub import get_token

client = Client("microsoft/TRELLIS.2", token=get_token())

t0 = time.time()
# 透明な背景の PNG を渡すので、デモ側では背景消しをせず、切り抜きと縮小だけをする
pre = client.predict(input=handle_file(src), api_name="/preprocess_image")
t1 = time.time()
from PIL import Image

# 参考画像を大きく作っても意味があるかを知るため、デモが実際に使う大きさを残す
print(f"[run_demo] preprocess {t1 - t0:.1f}s size={Image.open(pre).size}")

# 値はデモの画面の初期値のまま（seed だけ固定して、やり直したときに同じ結果になるようにする）
preview_html = client.predict(
    image=handle_file(pre),
    seed=seed,
    resolution=resolution,
    api_name="/image_to_3d",
)
t2 = time.time()
# 画面のプレビュー（いろいろな角度の画像）を残す。GLB の書き出しが断られても見た目は確かめられるように
with open(dst.rsplit(".", 1)[0] + "-preview.html", "w", encoding="utf-8") as f:
    f.write(preview_html)
print(f"[run_demo] image_to_3d {t2 - t1:.1f}s (seed={seed}, resolution={resolution})")

glb, _ = client.predict(
    decimation_target=decimation_target,
    texture_size=2048,
    api_name="/extract_glb",
)
t3 = time.time()
print(f"[run_demo] extract_glb {t3 - t2:.1f}s")

shutil.copy(glb if isinstance(glb, str) else glb["path"], dst)
print(f"[run_demo] total {t3 - t0:.1f}s -> {dst}")
