"""GLB の色の絵（baseColor）を、別の GLB の絵と入れ替える。

骨入れをやり直した GLB（tools/blender/rig_*.py の出力）は、色の絵が明るくする前（TRELLIS.2 のまま）に戻る。
前に texture_brightness.py で明るさ・色合いを合わせた絵を、そのまま新しい GLB に写すために作った（2026-11-15。走る動きを足して骨入れをやり直したとき）。
倍率を覚えておいて掛け直すより、絵そのものを写す方が確実（同じ絵になる）。骨・動き・形には触らない。

使い方（Python だけで動く。Pillow は要らない）:
  python tools/glb/copy_texture.py <絵をもらう.glb> <絵の元.glb> <出力.glb>
"""

import json
import struct
import sys


def load(path):
    b = open(path, "rb").read()
    jlen = struct.unpack_from("<I", b, 12)[0]
    js = json.loads(b[20:20 + jlen])
    off = 20 + jlen
    blen = struct.unpack_from("<I", b, off)[0]
    return js, bytearray(b[off + 8: off + 8 + blen])


def save(path, js, bin_):
    def pad(data, fill):
        return data + fill * ((4 - len(data) % 4) % 4)

    j = pad(json.dumps(js, separators=(",", ":")).encode("utf-8"), b" ")
    body = pad(bytes(bin_), b"\0")
    with open(path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(j) + 8 + len(body)))
        f.write(struct.pack("<II", len(j), 0x4E4F534A) + j)
        f.write(struct.pack("<II", len(body), 0x004E4942) + body)


def base_color_image(js):
    """色の絵（materials[0] の baseColorTexture）の、images の番号。"""
    tex = js["textures"][js["materials"][0]["pbrMetallicRoughness"]["baseColorTexture"]["index"]]
    # WebP の絵は拡張（EXT_texture_webp）の方に入っている
    return tex.get("extensions", {}).get("EXT_texture_webp", {}).get("source", tex.get("source"))


def image_bytes(js, bin_, index):
    view = js["bufferViews"][js["images"][index]["bufferView"]]
    start = view.get("byteOffset", 0)
    return bytes(bin_[start:start + view["byteLength"]])


def main():
    dst_path, src_path, out_path = sys.argv[1:4]
    js, bin_ = load(dst_path)
    src_js, src_bin = load(src_path)
    data = image_bytes(src_js, src_bin, base_color_image(src_js))
    index = base_color_image(js)
    if js["images"][index].get("mimeType") != src_js["images"][base_color_image(src_js)].get("mimeType"):
        raise SystemExit("絵の形式（mimeType）がちがう")
    # 新しい絵を、バッファの終わりに足して、絵の場所（bufferView）をそこへ向け直す。前の絵のバイトは残るが、読まれないだけ
    # （取り除くと、うしろの全部の場所をずらす必要がある）。前の絵が同じ大きさなら、同じ場所に上書きする
    view = js["bufferViews"][js["images"][index]["bufferView"]]
    old = view["byteLength"]
    start = view.get("byteOffset", 0)
    if len(data) <= old:
        bin_[start:start + len(data)] = data
        view["byteLength"] = len(data)
    else:
        while len(bin_) % 4:
            bin_ += b"\0"
        view["byteOffset"] = len(bin_)
        view["byteLength"] = len(data)
        bin_ += data
    js["buffers"][0]["byteLength"] = len(bin_) + (4 - len(bin_) % 4) % 4
    save(out_path, js, bin_)
    print(f"[copy_texture] {out_path}: image {old} -> {len(data)} bytes")


main()
