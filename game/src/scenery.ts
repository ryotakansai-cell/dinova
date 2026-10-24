// 地図のまわりの景色（2026-10-24）。遠くの山と、森のふちの木。歩けない・作れない、見るだけの所。
// 前は地図の端の外に何も無く、空の色だけが見えていた（オーナーの感想「4辺のすみに白い何もない世界が広がっている」）。
// 細かく作ると重いので、地面は 16m ごとの粗い頂点、木は6面の円すい（1本 6三角形）にした。遠くは霧に溶ける

import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { HALF, WORLD_R } from "./grid";
import { heightAt } from "./terrain";
import { riverPath } from "./water";

const STEP = 16; // 頂点の間かく（m）。HALF（256）が割り切れる数にして、地図の端の線の上に頂点が並ぶようにする
// 地図の端の内側で、地図の地面の下にもぐらせる幅（m）。景色の地面のふちが、地図の地面とすき間なく重なるように
const OVERLAP = STEP;
// 地図の地面より下げる高さ（m）。重なった所で、景色の地面が地図の地面から突き出ないように（頂点が粗いので、丘の上では少し高くなる所があるため）
const SINK = 0.8;

function smoothstep(t: number): number {
  const q = Math.min(1, Math.max(0, t));
  return q * q * (3 - 2 * q);
}

// 遠くの山の高さ（m）。方角で高さを変えて、山並みが続くようにする（同じ高さの壁にならないように）
function mountain(x: number, z: number): number {
  const a = Math.atan2(z, x);
  const ridge = 0.5 + 0.5 * Math.sin(a * 5 + 0.7) * Math.cos(a * 3 - 1.1);
  const bumps = Math.sin(x * 0.011 + 1.3) * Math.cos(z * 0.013 - 0.4) + 0.5 * Math.sin(x * 0.027 - z * 0.021);
  return 35 + 80 * ridge + 18 * bumps;
}

// 地図の端からどれだけ外か（m。地図の中はマイナス）
const outside = (x: number, z: number) => Math.max(Math.abs(x), Math.abs(z)) - HALF;

export function createScenery(): THREE.Group {
  const group = new THREE.Group();
  const river = riverPath();
  // 川からの距離（川の谷では山を低くするため）。点は約20m ごとなので、点までの距離で足りる
  const riverDist = (x: number, z: number) => {
    let best = Infinity;
    for (const p of river) best = Math.min(best, (p.x - x) ** 2 + (p.z - z) ** 2);
    return Math.sqrt(best);
  };
  const heightOf = (x: number, z: number) => {
    const e = outside(x, z);
    if (e <= 0) return heightAt(x, z) - SINK;
    // 地図の端から 40m は地図の丘のまま。その先 600m かけて山になる。川の谷（川から 40〜250m）は山を低くする
    const rise = smoothstep((e - 40) / 600) * smoothstep((riverDist(x, z) - 40) / 210);
    return heightAt(x, z) + rise * mountain(x, z);
  };

  // --- 地面。地図の真ん中（地図の地面がある所）には三角形を作らない
  const n = (2 * WORLD_R) / STEP + 1;
  const coord = (i: number) => -WORLD_R + i * STEP;
  const pos = new Float32Array(n * n * 3);
  const col = new Float32Array(n * n * 3);
  const FOREST = new THREE.Color(0x2c4422);
  const SLOPE = new THREE.Color(0x4a5a3a);
  const ROCK = new THREE.Color(0x857d6c);
  const c = new THREE.Color();
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = coord(i);
      const z = coord(j);
      const y = heightOf(x, z);
      const k = (j * n + i) * 3;
      pos[k] = x;
      pos[k + 1] = y;
      pos[k + 2] = z;
      // 低い所は森の濃い緑、高くなるほど草地、山の上は岩の色
      c.copy(FOREST).lerp(SLOPE, smoothstep((y - 10) / 40)).lerp(ROCK, smoothstep((y - 55) / 50));
      c.toArray(col, k);
    }
  }
  const index: number[] = [];
  const inner = HALF - OVERLAP;
  for (let j = 0; j < n - 1; j++) {
    for (let i = 0; i < n - 1; i++) {
      // 四角の4つの角が全部、地図の中の重ならない所にあれば、作らない（地図の地面が覆っている）
      if (Math.max(Math.abs(coord(i)), Math.abs(coord(i + 1))) <= inner && Math.max(Math.abs(coord(j)), Math.abs(coord(j + 1))) <= inner) continue;
      const a = j * n + i;
      index.push(a, a + n, a + 1, a + 1, a + n, a + n + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  const ground = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
  group.add(ground);

  // --- 森のふちの木。地図の端から外へ行くほどまばらにし、山の高い所には生やさない
  const rand = (() => {
    let s = 20261024;
    return () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  })();
  const COUNT = 4000;
  // 円すいを3段重ねて、枝の段のある針葉樹の輪郭にする（1つの円すいだと、地図の端の近くで大きな平たい三角に見えたため）。1本 18三角形
  const cone = mergeGeometries(
    [
      [0.34, 0.5, 0.25],
      [0.26, 0.42, 0.5],
      [0.17, 0.34, 0.72],
    ].map(([r, h, y]) => new THREE.ConeGeometry(r, h, 6, 1, true).translate(0, y + h / 2 - 0.1, 0)),
  )!;
  const trees = new THREE.InstancedMesh(cone, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true }), COUNT);
  const m = new THREE.Matrix4();
  const tint = new THREE.Color();
  let placed = 0;
  for (let tries = 0; placed < COUNT && tries < COUNT * 30; tries++) {
    const x = (rand() * 2 - 1) * WORLD_R * 0.8;
    const z = (rand() * 2 - 1) * WORLD_R * 0.8;
    const e = outside(x, z);
    // 地図の端のすぐ外（4m〜）から。外へ行くほど減らす（遠くは霧に溶けて見えないので、近くに多く置く）
    if (e < 4 || rand() > Math.exp(-e / 260)) continue;
    const y = heightOf(x, z);
    if (y > 60 || riverDist(x, z) < 14) continue;
    const h = 12 + rand() * 14;
    m.makeScale(h * (0.8 + rand() * 0.4), h, h * (0.8 + rand() * 0.4)).setPosition(x, y - 0.5, z);
    trees.setMatrixAt(placed, m);
    // 地図の中の針葉樹（葉の絵と陰がある）より明るく浮いて見えたので、暗めにした（円すいは陰が無く、日の当たる面がそのまま明るいため）
    tint.setRGB(0.07 + rand() * 0.03, 0.13 + rand() * 0.04, 0.06 + rand() * 0.02);
    trees.setColorAt(placed, tint);
    placed++;
  }
  trees.count = placed;
  group.add(trees);
  return group;
}
