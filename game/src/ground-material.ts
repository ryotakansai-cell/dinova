// 地面の材質（2026-11-01）。素材の無いフィールドは、前と同じ頂点の色だけの材質。
// 素材のあるフィールド（fields.ts の textures）は、地面の写真の素材を4つ（土・砂・コケ・泥）、頂点ごとの割合（terrain-worker.ts の layers）で混ぜて貼る。
//
// 貼り方:
// - 地面はほとんど平らなので、真上から投影する（世界の x・z をそのまま絵の座標にする）。地形の塊ごとの UV を作らなくてよく、塊のつなぎ目でも模様がずれない
// - 素材の色は、頂点の色（フィールドの地面の色）に「模様と明暗」として掛ける（素材の色 ÷ 素材の平均の色）。
//   色あいはフィールドの地面の色が決めるので、素材の茶色が赤い地面を濁さない。遠くは縮小した絵が平均の色になり、頂点の色だけに戻る
// - 同じ絵のくり返しが見えないよう、大きさと向きを変えたもう1枚を重ねる
// - 凹凸の絵（法線マップ）は、地面の向きを x 方向と z 方向に傾ける形で入れる（地形の頂点に接線が無いため、シェーダーの中で作る）

import * as THREE from "three";
import { currentLook } from "./world/fields";

export function createGroundMaterial(): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 });
  const tex = currentLook().textures;
  if (!tex) return material;

  const loader = new THREE.TextureLoader();
  const load = (name: string, color: boolean) => {
    const t = loader.load(`/textures/ground/${name}.webp`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = 8; // 斜め上から見るので、少し先の地面がぼやけないように
    return t;
  };
  const uniforms = {
    uGroundCol: { value: tex.layers.map((n) => load(`${n}-color`, true)) },
    uGroundNor: { value: tex.layers.map((n) => load(`${n}-normal`, false)) },
    uGroundAvg: { value: tex.avg.map((c) => new THREE.Vector3(...c)) },
    uGroundTile: { value: tex.tile },
    uGroundDetail: { value: tex.detail },
    uGroundBump: { value: tex.bump },
  };

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nattribute vec4 aLayers;\nvarying vec4 vLayers;\nvarying vec3 vGroundPos;",
      )
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvLayers = aLayers;\nvGroundPos = (modelMatrix * vec4(transformed, 1.0)).xyz;",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec4 vLayers;
        varying vec3 vGroundPos;
        uniform sampler2D uGroundCol[4];
        uniform sampler2D uGroundNor[4];
        uniform vec3 uGroundAvg[4];
        uniform float uGroundTile;
        uniform float uGroundDetail;
        uniform float uGroundBump;
        // 割合の合計を 1 にそろえる（混ぜた割合のずれで、明るさが変わらないように）
        vec4 groundWeights() { return vLayers / max(1e-4, dot(vLayers, vec4(1.0))); }
        vec2 groundUvA() { return vGroundPos.xz / uGroundTile; }
        // 2枚目: 2.7倍の大きさで、37度回す（くり返しの模様を崩す）
        vec2 groundUvB() { return mat2(0.8, -0.6, 0.6, 0.8) * vGroundPos.xz / (uGroundTile * 2.7) + vec2(0.37, 0.71); }`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        {
          vec4 w = groundWeights();
          vec2 a = groundUvA();
          vec2 b = groundUvB();
          vec3 d = vec3(0.0);
          // sampler の配列は、定数の番号でしか読めない（WebGL の決まり）ので、4つを書き並べる
          d += w.x * (texture2D(uGroundCol[0], a).rgb * 0.6 + texture2D(uGroundCol[0], b).rgb * 0.4) / uGroundAvg[0];
          d += w.y * (texture2D(uGroundCol[1], a).rgb * 0.6 + texture2D(uGroundCol[1], b).rgb * 0.4) / uGroundAvg[1];
          d += w.z * (texture2D(uGroundCol[2], a).rgb * 0.6 + texture2D(uGroundCol[2], b).rgb * 0.4) / uGroundAvg[2];
          d += w.w * (texture2D(uGroundCol[3], a).rgb * 0.6 + texture2D(uGroundCol[3], b).rgb * 0.4) / uGroundAvg[3];
          diffuseColor.rgb *= mix(vec3(1.0), d, uGroundDetail);
        }`,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        // 水辺の泥（4つ目の素材）は、ぬれているので少し光を返す（2026-11-15）
        `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.42, groundWeights().w * 0.85);`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
        {
          vec4 w = groundWeights();
          vec2 a = groundUvA();
          vec3 t = vec3(0.0);
          t += w.x * (texture2D(uGroundNor[0], a).xyz * 2.0 - 1.0);
          t += w.y * (texture2D(uGroundNor[1], a).xyz * 2.0 - 1.0);
          t += w.z * (texture2D(uGroundNor[2], a).xyz * 2.0 - 1.0);
          t += w.w * (texture2D(uGroundNor[3], a).xyz * 2.0 - 1.0);
          t.xy *= uGroundBump;
          t = normalize(t);
          // 絵の横（u）は世界の +x、縦（v）は世界の +z。地面の向き（世界の座標）に合わせて、横・縦の向きを作る
          vec3 nw = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
          vec3 tx = normalize(vec3(1.0, 0.0, 0.0) - nw * nw.x);
          vec3 tz = cross(tx, nw);
          vec3 bent = normalize(tx * t.x + tz * t.y + nw * t.z);
          normal = normalize((viewMatrix * vec4(bent, 0.0)).xyz);
        }`,
      );
  };
  // 素材のある材質と無い材質で、シェーダーを使い分けさせる
  material.customProgramCacheKey = () => "ground-textured";
  // 確かめる用（ブラウザから模様や凹凸の強さを変えて見比べる）
  material.userData.groundUniforms = uniforms;
  return material;
}
