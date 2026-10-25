// 水場（川・小川・沼・池）。形の数式は world/land.ts にあり、ここは水のマスの表と、水面の見た目。
// 2026-10-25 に、水面を全部同じ高さ（land.ts の WATER_Y）にそろえた。どこまでも続く世界で川や沼がどこにでもできるので、
// 池や川ごとに水面の板を作るのをやめ、カメラについて動く大きな水面の板1枚にした（地面が水面より低い所だけ、水が見える）

import * as THREE from "three";
import { GRID, cellCenter, cellKey, type Cell } from "./grid";
import { WATER_Y, isWaterAt } from "./world/land";

export { isWaterAt, pondSpots, waterDepthAt, wetnessAt } from "./world/land";

// 地図の中の水のマス（マスの中心が水面より低いもの）。恐竜の歩ける所・区画の水場の判定に使う。最初に1回だけ数える
let waterCells: Set<string> | null = null;
export function isWaterCell(c: Cell): boolean {
  if (!waterCells) {
    waterCells = new Set();
    for (let i = 0; i < GRID; i++) {
      for (let j = 0; j < GRID; j++) {
        const p = cellCenter({ i, j });
        if (isWaterAt(p.x, p.z)) waterCells.add(cellKey({ i, j }));
      }
    }
  }
  return waterCells.has(cellKey(c));
}

// 水面の板の大きさ（m）。霧で真っ白になる距離（main.ts の 4000m）より少し大きく
const SIZE = 9000;

// 水面の見た目。揺れは形を動かさず、光の当たり方（面の向き）だけを時間で揺らす。
// 頂点を動かすと細かいメッシュが要って重くなるため。material は、時間帯（daytime.ts）が水の色を変えるために外へ渡す
export function createWater(): { mesh: THREE.Mesh; material: THREE.MeshStandardMaterial; update: (t: number, camera: THREE.Camera) => void } {
  const time = { value: 0 };
  const mat = new THREE.MeshStandardMaterial({
    color: 0x3f6a63, // 沼や川の、少し緑がかった濁った水
    roughness: 0.12,
    metalness: 0.0,
    transparent: true,
    opacity: 0.78,
    depthWrite: false, // 透ける水の後ろの川床が、正しく描かれるように
  });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vWaterPos;")
      .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nvWaterPos = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vWaterPos;\nuniform float uTime;")
      .replace(
        "#include <normal_fragment_maps>",
        // 向きの違う2つの波で面の向きを少しずらす。日の光の照り返しが、さざ波のように動いて見える。
        // 波の模様は世界の位置で決めるので、板がカメラについて動いても、波は動かない
        `#include <normal_fragment_maps>
        vec2 wp = vWaterPos.xz;
        float wa = sin(wp.x * 0.9 + wp.y * 0.4 + uTime * 1.3) + sin(wp.x * -0.5 + wp.y * 1.1 + uTime * 0.9);
        float wb = cos(wp.x * 0.7 - wp.y * 0.8 + uTime * 1.1) + cos(wp.x * 1.3 + wp.y * 0.3 - uTime * 0.7);
        normal = normalize(normal + (viewMatrix * vec4(wa * 0.04, 0.0, wb * 0.04, 0.0)).xyz);`,
      );
  };
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(SIZE, SIZE), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = WATER_Y;
  mesh.renderOrder = 1; // 地面より後に描く（透ける物は不透明な物のあとに描く決まり）
  return {
    mesh,
    material: mat,
    update(t, camera) {
      time.value = t;
      // カメラの真下に板を置く（64m ごとに動かす。板の端が見えないように）
      mesh.position.x = Math.round(camera.position.x / 64) * 64;
      mesh.position.z = Math.round(camera.position.z / 64) * 64;
    },
  };
}
