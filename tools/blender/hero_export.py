"""主人公の体（MakeHuman の CC0 の体）を作り、体つきと顔を変える仕組み（シェイプキー）を付けて GLB で書き出す（2026-11-05 試作）。

使い方（MPFB 2 を入れた Blender で、画面なしで動かす。docs/hero.md の「試作」）:
  set BLENDER_USER_RESOURCES=<MPFB 2 を入れた作業用の設定フォルダ>
  "C:\\Program Files\\Blender Foundation\\Blender 5.2\\blender.exe" -b -P hero_export.py -- <出力.glb>

ゲームの中で体つきを変えるため、MakeHuman の「体つきの仕組み（target）」を、決まった向きの変化（シェイプキー）として書き出す。
three.js では、シェイプキーを morphTargetInfluences（0〜1）で混ぜる。
- 性別・体重・筋肉は、MakeHuman の大きなつまみ（macro）。真ん中（0.5）から端（0 と 1）へ動かしたときの形の差を、1つずつのキーにする
- 顔（目・鼻・口・顔の丸さ・耳）は、MakeHuman の細かい target を 1 にしたときの差
- 身長は、ゲームの中で全体の大きさを変える（キーにすると、骨の位置と合わなくなるため）
髪・まゆ毛・まつ毛・目・服は、MakeHuman の「体に合わせて形を変える部品（proxy）」。体つきを変えたときに付いてくるよう、
部品にも同じ名前のキーを作る（体を変える → MPFB 2 で部品を合わせ直す → 形の差を記録する）。
"""

import sys
from pathlib import Path

import bpy
import numpy as np
from bl_ext.user_default.mpfb.entities.objectproperties import HumanObjectProperties
from bl_ext.user_default.mpfb.services.exportservice import ExportService
from bl_ext.user_default.mpfb.services.humanservice import HumanService
from bl_ext.user_default.mpfb.services.locationservice import LocationService
from bl_ext.user_default.mpfb.services.targetservice import TargetService

dst = Path(sys.argv[sys.argv.index("--") + 1]).resolve()
DATA = Path(LocationService.get_user_data())
TARGETS = Path(LocationService.get_mpfb_data("targets"))

# --- 付ける部品（どれも makehuman_system_assets の CC0）。髪とまゆ毛は、ゲームで選べるよう何種類も入れて、見せる・隠すで切り替える
HAIR = ["short02", "bob01", "ponytail01", "afro01"]
EYEBROWS = ["eyebrow001", "eyebrow005", "eyebrow010"]
PARTS = (
    [("Eyes", DATA / "eyes/low-poly/low-poly.mhclo")]
    + [("Eyelashes", DATA / "eyelashes/eyelashes01/eyelashes01.mhclo")]
    + [("Eyebrows", DATA / f"eyebrows/{n}/{n}.mhclo") for n in EYEBROWS]
    + [("Hair", DATA / f"hair/{n}/{n}.mhclo") for n in HAIR]
    + [("Clothes", DATA / "clothes/male_worksuit01/male_worksuit01.mhclo"), ("Clothes", DATA / "clothes/shoes01/shoes01.mhclo")]
)

# --- 体つきと顔のキー。名前 → (大きなつまみの値, 顔の target と重み)
MACRO = {
    "female": {"gender": 0.0}, "male": {"gender": 1.0},
    "thin": {"weight": 0.0}, "heavy": {"weight": 1.0},
    "weak": {"muscle": 0.0}, "strong": {"muscle": 1.0},
}
FACE = {
    "eyesBig": ["eyes/l-eye-scale-incr", "eyes/r-eye-scale-incr"],
    "eyesSmall": ["eyes/l-eye-scale-decr", "eyes/r-eye-scale-decr"],
    "noseBig": ["nose/nose-scale-horiz-incr", "nose/nose-scale-vert-incr"],
    "noseSmall": ["nose/nose-scale-horiz-decr", "nose/nose-scale-vert-decr"],
    "mouthWide": ["mouth/mouth-scale-horiz-incr"],
    "mouthNarrow": ["mouth/mouth-scale-horiz-decr"],
    "faceRound": ["head/head-fat-incr"],
    "faceThin": ["head/head-fat-decr"],
    "earsBig": ["ears/l-ear-scale-incr", "ears/r-ear-scale-incr"],
    "earsSmall": ["ears/l-ear-scale-decr", "ears/r-ear-scale-decr"],
}
NEUTRAL = {"gender": 0.5, "age": 0.5, "muscle": 0.5, "weight": 0.5, "proportions": 0.5, "height": 0.5, "cupsize": 0.5, "firmness": 0.5}


def mix_coords(obj):
    """シェイプキーを今の値で混ぜた形の頂点の座標（シェイプキーが無ければ形そのもの）。"""
    me = obj.data
    n = len(me.vertices)
    base = np.empty(n * 3, dtype=np.float64)
    me.vertices.foreach_get("co", base)
    if not me.shape_keys:
        return base
    blocks = me.shape_keys.key_blocks
    basis = np.empty(n * 3)
    blocks[0].data.foreach_get("co", basis)
    out = basis.copy()
    tmp = np.empty(n * 3)
    for kb in blocks[1:]:
        if kb.value == 0 or kb.mute:
            continue
        kb.data.foreach_get("co", tmp)
        out += kb.value * (tmp - basis)
    return out


def set_macro(basemesh, values):
    for k, v in {**NEUTRAL, **values}.items():
        HumanObjectProperties.set_value(k, v, entity_reference=basemesh)
    TargetService.reapply_macro_details(basemesh)


bpy.ops.wm.read_factory_settings(use_empty=True)
basemesh = HumanService.create_human(macro_detail_dict={**NEUTRAL, "race": {"asian": 0.34, "caucasian": 0.33, "african": 0.33}})
# 肌は、あとからゲームの中で色を変えやすいよう、絵の無いアニメ風の肌（toon01）にする
HumanService.set_character_skin(str(DATA / "skins/toon01/toon01.mhmat"), basemesh, skin_type="GAMEENGINE")
# 骨はゲーム用の骨格（あとで動きを付ける）
HumanService.add_builtin_rig(basemesh, "game_engine")

parts = {}
for kind, path in PARTS:
    before = set(bpy.data.objects)
    HumanService.add_mhclo_asset(str(path), basemesh, asset_type=kind, subdiv_levels=0, material_type="GAMEENGINE")
    new = [o for o in bpy.data.objects if o not in before and o.type == "MESH"]
    for o in new:
        o.name = f"{kind.lower()}_{path.stem}"
        parts[o.name] = o
    print(f"[hero] part {kind} {path.stem} -> {[o.name for o in new]}")


def refit():
    for o in parts.values():
        HumanService.refit(o)
        break  # refit は体に付いた部品を全部合わせ直す


def snapshot():
    return {"__body__": mix_coords(basemesh), **{name: mix_coords(o) for name, o in parts.items()}}


# 愛嬌のある初めの形（2026-11-07）。MakeHuman のままだと本物の人に近く、無表情に見えた（docs/hero.md の「分かった課題」）。
# 頭を少し大きく（アニメ映画のキャラのように、6頭身くらいへ寄せる）・目を大きく・口角を少し上げて・顔を少し若くした形を、
# 最初から焼き込む。つまみは、この形を真ん中として動く
STYLE = {
    # 最初の 頭0.35・目0.6 では、まだ本物の人に近く、目が小さく見えたので大きくした
    "head/head-scale-vert-incr": 0.5, "head/head-scale-horiz-incr": 0.5, "head/head-scale-depth-incr": 0.35,
    "eyes/l-eye-scale-incr": 1.0, "eyes/r-eye-scale-incr": 1.0,
    # 目を大きくしても、まぶたの開きが細いままで小さく見えたので、上下のまぶたを開く（目の高さ。真ん中・内・外の3か所）
    "eyes/l-eye-height1-incr": 0.6, "eyes/r-eye-height1-incr": 0.6,
    "eyes/l-eye-height2-incr": 0.8, "eyes/r-eye-height2-incr": 0.8,
    "eyes/l-eye-height3-incr": 0.6, "eyes/r-eye-height3-incr": 0.6,
    "mouth/mouth-angles-up": 0.45,
    "head/head-age-decr": 0.4,
    "nose/nose-scale-horiz-decr": 0.2, "nose/nose-scale-vert-decr": 0.2,
}
for t, w in STYLE.items():
    TargetService.load_target(basemesh, str(TARGETS / f"{t}.target.gz"), weight=w, name=f"style_{Path(t).name}")

# 真ん中の形
set_macro(basemesh, {})
refit()
neutral = snapshot()

# 体つきのキー
deltas = {}
for key, values in MACRO.items():
    set_macro(basemesh, values)
    refit()
    snap = snapshot()
    deltas[key] = {n: snap[n] - neutral[n] for n in snap}
    print(f"[hero] {key}: body max move {np.abs(deltas[key]['__body__']).max():.4f}")
set_macro(basemesh, {})

# 顔のキー（target を 1 にして差を取り、0 に戻す）
for key, targets in FACE.items():
    names = []
    for t in targets:
        name = f"face_{Path(t).name}"
        TargetService.load_target(basemesh, str(TARGETS / f"{t}.target.gz"), weight=1.0, name=name)
        names.append(name)
    refit()
    snap = snapshot()
    deltas[key] = {n: snap[n] - neutral[n] for n in snap}
    for name in names:
        basemesh.shape_key_remove(basemesh.data.shape_keys.key_blocks[name])
    print(f"[hero] {key}: body max move {np.abs(deltas[key]['__body__']).max():.4f}")
refit()

# 真ん中の形を元の形として焼き込み、体つき・顔のキーを付け直す
TargetService.bake_targets(basemesh)


def add_keys(obj, base, per_key):
    if not obj.data.shape_keys:
        obj.shape_key_add(name="Basis", from_mix=False)
    for key, d in per_key.items():
        if np.abs(d).max() < 1e-6:
            continue  # その部品が動かないキーは付けない（ファイルを小さくするため）
        kb = obj.shape_key_add(name=key, from_mix=False)
        kb.data.foreach_set("co", base + d)
        kb.value = 0.0


add_keys(basemesh, neutral["__body__"], {k: v["__body__"] for k, v in deltas.items()})
for name, o in parts.items():
    add_keys(o, neutral[name], {k: v[name] for k, v in deltas.items()})

# 服の下に隠れる体の面と、補助の形（MakeHuman が服を合わせるための見えない形）を消す。シェイプキーは残す
ExportService.bake_modifiers_remove_helpers(basemesh, bake_masks=True, bake_subdiv=False, remove_helpers=True)

dst.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.export_scene.gltf(
    filepath=str(dst), export_format="GLB", export_morph=True, export_skins=True, export_animations=False,
    export_apply=False, export_yup=True, export_image_format="WEBP",
    # キーの「面の向きの変化」は書き出さない（three.js が形から計算し直す）。入れると形の差と同じだけファイルが大きくなる
    export_morph_normal=False,
)
print(f"[hero] wrote {dst} ({dst.stat().st_size / 1e6:.2f}MB)")
