# TripoSR（画像1枚から3Dモデルを作る。手元の GPU で動かす）

公式: https://github.com/VAST-AI-Research/TripoSR （MIT ライセンス。コードも学習済みの重みも）
2026-10-18 に `TripoSR/` へ取得（commit 107cefd）。結果の記録は `C:\dev\dinova\CLAUDE.md` の「進める順番 0.」。

## 中身

| 場所 | 何か |
| --- | --- |
| `.venv/` | Python 3.10 の仮想環境。PyTorch 2.6.0（CUDA 12.6 版）ほか。システム全体の Python には何も入れていない |
| `TripoSR/` | 公式のコード。**`tsr/models/isosurface.py` だけ書き換えた**（下の「公式から変えたところ」） |
| `cache/hf/` | 学習済みの重み（Hugging Face の stabilityai/TripoSR。1.6GB） |
| `cache/u2net/` | 背景を消すモデル（rembg が使う。168MB） |
| `fix_orientation.py` | 出力の GLB を「Y が上」に回して、足の裏を高さ 0 に置く |
| `render_views.py` | Blender で4方向の画像を書き出す（Meshy・TRELLIS.2 のモデルにも使える。頭の向きが違うときは3つ目の引数でカメラを回す） |

## 動かし方（PowerShell）

```powershell
cd C:\dev\dinova\tools\triposr\TripoSR
# 重みをプロジェクトの中から読むため（ユーザーフォルダのキャッシュを使わない）
$env:HF_HOME = "C:\dev\dinova\tools\triposr\cache\hf"
$env:U2NET_HOME = "C:\dev\dinova\tools\triposr\cache\u2net"
..\.venv\Scripts\python.exe run.py C:\dev\dinova\references\triceratops-ref-v2.jpg --output-dir C:\dev\dinova\models\triposr\run1-default --model-save-format glb

cd ..
.venv\Scripts\python.exe fix_orientation.py C:\dev\dinova\models\triposr\run1-default\0\mesh.glb C:\dev\dinova\models\triposr\triceratops-triposr.glb

& "C:\Program Files\Blender Foundation\Blender 5.2\blender.exe" -b -P render_views.py -- C:\dev\dinova\models\triposr\triceratops-triposr.glb C:\dev\dinova\models\triposr\renders
```

## 公式から変えたところ

- `tsr/models/isosurface.py`: 表面を取り出す部品を **torchmcubes → PyMCubes** に置き換えた。
  torchmcubes は完成品が配られておらず、Windows では Visual Studio の C++ と CUDA Toolkit でビルドが要るため。
  PyMCubes は CPU で動くが、256³ の格子で約2.7秒（表面の取り出し全体）なので困らない。
  PyMCubes は座標を軸の順のまま返すので、公式にあった並べ替え（`[2, 1, 0]`）は外した。面の向きは外向きのまま（体積がプラスで確認）
- `run.py` は変えていない。向きは `fix_orientation.py` で後から直す

## 入れたもの（2026-10-18）

容量（実測）: `.venv/` 5.5GB、`cache/` 1.8GB、`TripoSR/` 71MB。いらなくなったら `tools/triposr` を丸ごと消せば元に戻る
（システム全体に入れた VS の部品は除く）

- 仮想環境の中: PyTorch 2.6.0+cu126、`requirements.txt` の torchmcubes 以外（`requirements-no-mcubes.txt`）、
  `numpy<2`（trimesh 4.0.5 が古いため）、`rembg[cpu]`、PyMCubes 0.1.6。
  ビルドに使うつもりで入れた scikit-build-core・pybind11・cmake・ninja も残っている（使っていない）
- システム全体: Visual Studio 2022 に「C++ のビルドツール（MSVC 14.44）」と「Windows 11 SDK」を追加した。
  最初は torchmcubes をビルドする予定だったが、途中で PyMCubes に切り替えたので **今は使っていない**。
  要らなければ Visual Studio Installer →「変更」→「個別のコンポーネント」から外せる
- CUDA Toolkit は入れていない（PyTorch の中に動かすのに要る部品が入っているので、ビルドしないなら不要）
