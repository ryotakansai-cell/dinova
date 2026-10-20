"""GLB の色の絵（baseColor）の明るさを、参考画像の恐竜の部分と比べて測り、必要なら明るくする。

TRELLIS.2 で作ったモデルの色の絵は、参考画像より暗くなることがある（光の当たり方を取り除いた色を作るためと思われる）。
明るさは「モデルに貼られている所だけ」で測る。絵のすき間（どの面にも使われていない所）まで平均すると、暗く出るため。
三角形ごとに中の点を 8 つ選んで色を拾い、三角形の面積で重みを付けて平均する（大きな面ほど画面で目立つため）。

使い方（Pillow と numpy が要る。手元では Anaconda の Python: py -3.13）:
  測るだけ:   py -3.13 tools/glb/texture_brightness.py <モデル.glb> <参考画像の背景を消した.png>
  明るくする: py -3.13 tools/glb/texture_brightness.py <モデル.glb> <参考画像.png> --out <出力.glb> [--factor 1.7]
  --factor を省くと、モデルの平均が参考画像の平均と同じになる倍率にする。
  色合いまで合わせる: ... --out <出力.glb> --per-channel
  （赤・緑・青を別々の倍率にして、それぞれの平均を参考画像に合わせる。マイアサウラは TRELLIS.2 の色が参考画像より黄色寄りになり、
  同じ倍率で明るくするだけでは、ピンクがかった茶色が黄土色に見えたため）

明るくする方法: 色の値（sRGB。0〜255）に同じ数を掛ける。sRGB の値に掛けると、光の量（リニア）にもほぼ一定の数を掛けたことに
なるので、色合い（赤・緑・青の比）は変わらない。255 を超えた所は 255 で止まるので、その割合も出す。
絵の差し替えは GLB のファイルの中で直接行い、骨・動き・形には触らない（Blender で読み直すと、書き出しの設定で中身が変わりうるため）。
"""

import argparse
import io
import json
import struct

import numpy as np
from PIL import Image


def load_glb(path):
    b = open(path, "rb").read()
    jlen = struct.unpack_from("<I", b, 12)[0]
    js = json.loads(b[20:20 + jlen])
    off = 20 + jlen
    blen = struct.unpack_from("<I", b, off)[0]
    return js, bytearray(b[off + 8: off + 8 + blen])


def save_glb(path, js, bin_):
    def pad(data, fill):
        return data + fill * ((4 - len(data) % 4) % 4)

    jb = pad(json.dumps(js, ensure_ascii=False, separators=(",", ":")).encode("utf-8"), b" ")
    bb = pad(bytes(bin_), b"\0")
    total = 12 + 8 + len(jb) + 8 + len(bb)
    with open(path, "wb") as f:
        f.write(struct.pack("<4sII", b"glTF", 2, total))
        f.write(struct.pack("<I4s", len(jb), b"JSON") + jb)
        f.write(struct.pack("<I4s", len(bb), b"BIN\0") + bb)


def accessor(js, bin_, i):
    a = js["accessors"][i]
    bv = js["bufferViews"][a["bufferView"]]
    comp = {5126: np.float32, 5123: np.uint16, 5125: np.uint32, 5121: np.uint8}[a["componentType"]]
    n = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[a["type"]]
    start = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
    size = n * np.dtype(comp).itemsize
    stride = bv.get("byteStride", size)
    raw = np.frombuffer(bytes(bin_), np.uint8, count=stride * (a["count"] - 1) + size, offset=start)
    rows = np.lib.stride_tricks.as_strided(raw, shape=(a["count"], size), strides=(stride, 1))
    return rows.copy().view(comp).reshape(a["count"], n)


def base_color_image(js, bin_, prim):
    """(画像の番号, 画像) を返す。WebP の絵は EXT_texture_webp の中に番号がある。"""
    mat = js["materials"][prim["material"]]
    tex = js["textures"][mat["pbrMetallicRoughness"]["baseColorTexture"]["index"]]
    src = tex.get("source", tex.get("extensions", {}).get("EXT_texture_webp", {}).get("source"))
    bv = js["bufferViews"][js["images"][src]["bufferView"]]
    start = bv.get("byteOffset", 0)
    return src, Image.open(io.BytesIO(bytes(bin_[start:start + bv["byteLength"]]))).convert("RGB")


def surface_colors(js, bin_, image):
    """モデルの表面に貼られている色を拾う。(色の配列, 面積の重み)"""
    im = np.asarray(image).astype(float)
    colors, weights = [], []
    rng = np.random.default_rng(0)
    for mesh in js["meshes"]:
        for prim in mesh["primitives"]:
            pos = accessor(js, bin_, prim["attributes"]["POSITION"])
            uv = accessor(js, bin_, prim["attributes"]["TEXCOORD_0"])
            idx = accessor(js, bin_, prim["indices"]).reshape(-1, 3)
            p = pos[idx]
            area = 0.5 * np.linalg.norm(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]), axis=1)
            for _ in range(8):
                w = rng.dirichlet([1, 1, 1], len(idx))
                u = (uv[idx] * w[:, :, None]).sum(1)
                x = np.clip((u[:, 0] % 1) * im.shape[1], 0, im.shape[1] - 1).astype(int)
                y = np.clip((u[:, 1] % 1) * im.shape[0], 0, im.shape[0] - 1).astype(int)
                colors.append(im[y, x])
                weights.append(area)
    return np.concatenate(colors), np.concatenate(weights)


def reference_colors(path):
    """背景を消した参考画像（rembg の出力）の、恐竜の部分（ほぼ不透明な所）の色。"""
    im = np.asarray(Image.open(path).convert("RGBA")).astype(float)
    return im[:, :, :3][im[:, :, 3] > 200]


def report(label, colors, weights=None):
    mean = np.average(colors, axis=0, weights=weights)
    print(f"{label}: 色の平均 (R, G, B) = ({mean[0]:.1f}, {mean[1]:.1f}, {mean[2]:.1f})、明るさ（3色の平均）{mean.mean():.1f}")
    return mean


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("model")
    ap.add_argument("reference")
    ap.add_argument("--out")
    ap.add_argument("--factor", type=float)
    ap.add_argument("--per-channel", action="store_true", help="赤・緑・青を別々の倍率にして、色合いも参考画像に合わせる")
    ap.add_argument("--quality", type=int, default=90, help="WebP の画質（Blender の書き出しの初期値と同じ 90）")
    args = ap.parse_args()

    js, bin_ = load_glb(args.model)
    prim = js["meshes"][0]["primitives"][0]
    src, image = base_color_image(js, bin_, prim)
    colors, weights = surface_colors(js, bin_, image)
    m = report("モデルの色の絵（貼られている所）", colors, weights)
    r = report("参考画像の恐竜の部分", reference_colors(args.reference))
    print(f"比（モデル ÷ 参考画像）: {m.mean() / r.mean():.3f}（R {m[0] / r[0]:.3f}・G {m[1] / r[1]:.3f}・B {m[2] / r[2]:.3f}）")
    if not args.out:
        return

    if args.per_channel:
        k = r / m
    else:
        k = np.full(3, args.factor or r.mean() / m.mean())
    clipped = (weights * ((colors * k).max(1) > 255)).sum() / weights.sum()
    print(f"倍率 R {k[0]:.3f}・G {k[1]:.3f}・B {k[2]:.3f}（255 を超えて止まる所: 表面の {clipped * 100:.2f}%）")
    arr = np.clip(np.asarray(image).astype(float) * k, 0, 255).astype(np.uint8)
    buf = io.BytesIO()
    Image.fromarray(arr).save(buf, "WEBP", quality=args.quality)
    new = buf.getvalue()

    # 絵のデータを差し替えて、そのあとのデータの位置（byteOffset）をずらす。どのデータも 4 バイトの区切りから始める決まり
    target = js["images"][src]["bufferView"]
    chunks = []
    for i, bv in enumerate(js["bufferViews"]):
        start = bv.get("byteOffset", 0)
        chunks.append((i, new if i == target else bytes(bin_[start:start + bv["byteLength"]])))
    out = bytearray()
    for i, data in sorted(chunks, key=lambda c: js["bufferViews"][c[0]].get("byteOffset", 0)):
        out += b"\0" * ((4 - len(out) % 4) % 4)
        js["bufferViews"][i]["byteOffset"] = len(out)
        js["bufferViews"][i]["byteLength"] = len(data)
        out += data
    js["buffers"][0]["byteLength"] = len(out)
    save_glb(args.out, js, out)

    js2, bin2 = load_glb(args.out)
    _, image2 = base_color_image(js2, bin2, js2["meshes"][0]["primitives"][0])
    c2, w2 = surface_colors(js2, bin2, image2)
    m2 = report("明るくしたあと", c2, w2)
    print(f"比（明るくしたあと ÷ 参考画像）: {m2.mean() / r.mean():.3f}（R {m2[0] / r[0]:.3f}・G {m2[1] / r[1]:.3f}・B {m2[2] / r[2]:.3f}）。書き出し: {args.out}")


if __name__ == "__main__":
    main()
