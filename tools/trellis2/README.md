# TRELLIS.2（画像1枚から3Dモデルを作る。Hugging Face の公式デモを API で呼ぶ）

公式: https://github.com/microsoft/TRELLIS.2 （MIT ライセンス。コードも重み TRELLIS.2-4B も）
デモ: https://huggingface.co/spaces/microsoft/TRELLIS.2
結果の記録は `C:\dev\dinova\CLAUDE.md` の「進める順番 0.」。

手元の GPU（8GB）では動かさない。公式の条件が VRAM 24GB 以上・Linux のため。

## 中身

| 場所 | 何か |
| --- | --- |
| `.venv/` | Python 3.10 の仮想環境。`gradio_client` と `pillow` だけ（66MB） |
| `prepare_input.py` | 参考画像の背景を消して、透明な背景の PNG にする。rembg は TripoSR の仮想環境のものを使う |
| `run_demo.py` | デモを「前処理 → 生成 → GLB の書き出し」の順で呼ぶ。プレビューの HTML も残す |

## 動かし方（PowerShell）

```powershell
cd C:\dev\dinova\tools\trellis2
# 背景を消す（TripoSR で落とした u2net を使い回す）
$env:U2NET_HOME = "C:\dev\dinova\tools\triposr\cache\u2net"
..\triposr\.venv\Scripts\python.exe prepare_input.py C:\dev\dinova\references\triceratops-ref-v2.jpg C:\dev\dinova\models\trellis2\input-rgba.png

# デモを呼ぶ（引数: 入力PNG 出力GLB seed 解像度 面の数の目標）
.venv\Scripts\python.exe run_demo.py C:\dev\dinova\models\trellis2\input-rgba.png C:\dev\dinova\models\trellis2\triceratops-trellis2-raw.glb 0 1024 300000
```

## 結果（2026-10-18）

`models/trellis2/triceratops-trellis2-raw.glb`（面 294,101、98秒）。見た目と比べは CLAUDE.md の「進める順番 0.」と
`models/compare-triceratops.png`。4方向の画像は次で作った（頭が +Z なので、カメラを -90 度回す）:

```powershell
& "C:\Program Files\Blender Foundation\Blender 5.2\blender.exe" -b -P C:\dev\dinova\tools\triposr\render_views.py -- C:\dev\dinova\models\trellis2\triceratops-trellis2-raw.glb C:\dev\dinova\models\trellis2\renders -90
cd C:\dev\dinova\tools
.\triposr\.venv\Scripts\python.exe compare_models.py
```

## 気をつけること

- **ログインしないと GLB まで届かない。** デモは生成と書き出しで1回ずつ GPU 120秒ぶんを要求し、ログインなしの枠では
  書き出しが断られた（2026-10-18）。Hugging Face の無料アカウントを作り、オーナーが自分で
  `.venv\Scripts\hf.exe auth login` を実行してトークン（読み取りだけの権限で十分）を保存すると、`run_demo.py` がそれを使う
- 透明な部分が無い画像を渡すと、デモは背景を消すために別のサービス（briaai/BRIA-RMBG-2.0。重みは非商用ライセンス）へ
  画像を送る。`prepare_input.py` で先に消しておけば送られない
- 書き出しの面の数はデモの下限が 100,000。ゲーム用には Blender で減らす
