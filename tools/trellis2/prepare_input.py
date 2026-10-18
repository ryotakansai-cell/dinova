"""参考画像の背景を消して、透明な背景の PNG にする。

使い方（rembg が入っている TripoSR の仮想環境で動かす）:
  $env:U2NET_HOME = "C:\\dev\\dinova\\tools\\triposr\\cache\\u2net"
  ..\\triposr\\.venv\\Scripts\\python.exe prepare_input.py <入力画像> <出力PNG>

TRELLIS.2 の公式デモは、透明な部分が無い画像を受け取ると、背景を消すために別のサービス
（briaai/BRIA-RMBG-2.0。重みは非商用ライセンス）へ画像を送る。
手元で先に消しておけば、そのサービスを通らず、TRELLIS.2 のデモにだけ送ればよくなる。
"""

import sys

from PIL import Image
from rembg import new_session, remove

src, dst = sys.argv[1], sys.argv[2]
image = Image.open(src).convert("RGB")
# u2net は TripoSR で使ったものと同じ（MIT の rembg ＋ Apache 2.0 の U-2-Net）
session = new_session("u2net")
out = remove(image, session=session)
out.save(dst)
alpha = out.getchannel("A")
print(f"[prepare_input] {out.size} bbox={alpha.getbbox()} -> {dst}")
