import * as THREE from "three";
import { GRID, WORLD_R, cellCenter, cellKey, type Cell } from "./grid";

// 水場（川と池）。白亜紀の終わりのヘル・クリーク層は、海に近い湿った低地で、川が流れ、沼や湖があった（地層と化石から）。
// 地形の高さは terrain.ts の丘の数式に、ここで「ならす・くぼませる」を足して作る。
// terrain.ts から丘の数式（くぼませる前の高さ）を受け取るのは、こちらから terrain.ts を読み込むと、
// お互いに読み込み合う形になり、読み込みの順番によっては数式がまだ用意されていない状態で呼んでしまうため

type Height = (x: number, z: number) => number;

// 岸の地面と水面の差（m）。岸が水面より少し高いと、水辺らしい縁ができる
const LIP = 0.3;
// 水のマスと判定する深さ（m）。マスの中心が水面よりこれ以上低ければ水
const WET = 0.05;

// 池。中心・半径（m）。形が丸すぎると人工的に見えるので、向きによって半径を少し揺らす（wobble）
type Pond = { x: number; z: number; r: number; seed: number; level: number };
const PONDS: Pond[] = [
  // 最初からある2つの区画に1つずつ（飲みに行く動きを、始めてすぐ見られるように）
  // 区画の隅に置く（main.ts で恐竜が最初に出てくるマスと重ならないように）
  { x: -30, z: 2, r: 6.5, seed: 1.3, level: 0 },
  { x: 32, z: 6, r: 6, seed: 4.1, level: 0 },
  // 地図の真ん中の開けた所。自分で柵を作って区画に入れられる
  { x: 0, z: 36, r: 8, seed: 2.7, level: 0 },
  { x: -50, z: 30, r: 5.5, seed: 5.9, level: 0 },
  { x: 50, z: 40, r: 6, seed: 0.4, level: 0 },
  // 地図を 256m 四方に広げたときに足した、外側の森の中の池（遠くまで歩いて区画を作る理由になるように）
  { x: -96, z: 18, r: 7, seed: 3.3, level: 0 },
  { x: 92, z: -24, r: 6.5, seed: 1.9, level: 0 },
  { x: 16, z: 92, r: 7.5, seed: 4.7, level: 0 },
  { x: -78, z: 84, r: 5.5, seed: 0.9, level: 0 },
  { x: 96, z: 78, r: 6, seed: 2.2, level: 0 },
  // 2026-10-24 に地図を 512m 四方に広げたときに足した、外側（真ん中から 128〜250m）の池。どの方角にも水場があるように
  { x: -180, z: 60, r: 8, seed: 1.1, level: 0 },
  { x: 172, z: 36, r: 7, seed: 3.8, level: 0 },
  { x: -150, z: 172, r: 7.5, seed: 2.4, level: 0 },
  { x: 58, z: 196, r: 9, seed: 5.2, level: 0 },
  { x: 204, z: 178, r: 6.5, seed: 0.7, level: 0 },
  { x: -212, z: -150, r: 7, seed: 4.4, level: 0 },
  { x: 150, z: -172, r: 8, seed: 1.6, level: 0 },
  { x: -58, z: -204, r: 7, seed: 3.1, level: 0 },
  { x: 228, z: -40, r: 6, seed: 2.9, level: 0 },
  { x: -228, z: 128, r: 6.5, seed: 5.6, level: 0 },
];

// 川の道すじ（地図の奥を西から東へ）。パークを作る真ん中は通らない。
// 2026-10-19 に地図を広げたとき、両端を地図の外まで伸ばし、真ん中にパークを作る場所を広く取るため全体を 16m 奥へずらした。
// 2026-10-24 に 512m 四方にしたとき、まわりの景色（scenery.ts）の端まで伸ばした（遠くの山の間の谷を流れて、地図に入ってくる）
const RIVER_POINTS: [number, number][] = [
  [-1700, 40], [-1300, 0], [-950, -50], [-650, -90], [-430, -70], [-300, -44], [-210, -56],
  [-150, -60], [-122, -48], [-95, -54], [-70, -62], [-48, -52], [-28, -66], [-5, -74], [18, -66], [40, -72], [62, -76],
  [80, -86], [100, -92], [124, -86], [150, -96],
  [200, -110], [262, -92], [400, -62], [650, -110], [1000, -80], [1350, -130], [1700, -100],
];
const RIVER_WIDTH = 4.5; // 半分の幅（m）。川幅は約9m
// 川の途中を広げて湖にする（流れのゆるい所に水がたまったもの）
const LAKE = { x: 46, z: -73, r: 9, sigma: 9 };

function pondRadius(p: Pond, x: number, z: number): number {
  const a = Math.atan2(z - p.z, x - p.x);
  return p.r * (1 + 0.12 * Math.sin(3 * a + p.seed) + 0.07 * Math.sin(5 * a + p.seed * 2.3));
}

// 川を2mごとの点に分けたもの。点ごとに、水面の基準の高さ（谷の高さ）と川幅を持つ
let riverX: number[] = [];
let riverZ: number[] = [];
let riverV: number[] = [];
let riverW: number[] = [];
// 川の区間を、16m 四方のます目ごとに分けた表（ます目の番号 → そのます目に川の影響が届く区間の番号）。
// 地形の頂点は6万6千あり、1点ずつ川の百数十の区間を全部調べると、地形を作るのに 0.3 秒かかったため（160m 四方の地図のときは
// 川を囲む箱の外を飛ばすだけで足りたが、地図を広げると箱が地図の横幅いっぱいになった）
const BUCKET = 16;
const riverBuckets = new Map<number, number[]>();
const bucketKey = (bx: number, bz: number) => (bx + 512) * 1024 + (bz + 512);
let base: Height = () => 0;
const waterCells = new Set<string>();

function smoothstep(t: number): number {
  const q = Math.min(1, Math.max(0, t));
  return q * q * (3 - 2 * q);
}

// 水の中・岸の形。e は水の縁からの距離（m。マイナスは水の中）、d0 は中心からの距離、w は半分の幅か半径、
// v は岸の高さ（ならした地面）。戻り値は、その点の地面の高さ（ならす前の高さ h とどう混ぜるか含む）
function shape(h: number, e: number, d0: number, w: number, v: number, fade: number): number {
  const surface = v - LIP;
  let ground: number;
  if (e < 0) {
    // 水の中: 縁から真ん中へ向けて深くなる（真ん中が最大 1.5m）
    const depth = Math.min(1.5, w * 0.25);
    ground = surface - 0.15 - depth * (1 - (d0 / w) ** 2);
  } else if (e < 1.5) {
    // 水際の 1.5m で、水の中から岸の高さまで上がる
    ground = surface - 0.15 + (v - surface + 0.15) * smoothstep(e / 1.5);
  } else {
    ground = v;
  }
  // 岸から離れるほど、もとの丘の高さに戻す（3m までは平ら、その先 fade m かけて戻る）
  const k = smoothstep((e - 3) / fade);
  return ground + (h - ground) * k;
}

// 丘の数式を受け取り、川の谷の高さと、水のマスを計算しておく（terrain.ts から1回だけ呼ぶ）
export function initWater(baseHeight: Height) {
  base = baseHeight;
  for (const p of PONDS) p.level = base(p.x, p.z) - 0.2;
  const curve = new THREE.CatmullRomCurve3(RIVER_POINTS.map(([x, z]) => new THREE.Vector3(x, 0, z)));
  const pts = curve.getSpacedPoints(Math.round(curve.getLength() / 2));
  riverX = pts.map((p) => p.x);
  riverZ = pts.map((p) => p.z);
  // 谷の高さ: 上流（西）から下流（東）へ、下がるだけにする（それまでの一番低い高さを使う）。
  // 丘の高さそのままだと、川の水面が上り下りして、水が坂を登って見えるため。そのあと前後の点でならして、段差を消す
  const raw: number[] = [];
  let low = Infinity;
  for (let k = 0; k < pts.length; k++) {
    low = Math.min(low, base(riverX[k], riverZ[k]) - 0.2);
    raw.push(low);
  }
  riverV = raw.map((_, k) => {
    let sum = 0;
    let n = 0;
    for (let m = Math.max(0, k - 6); m <= Math.min(raw.length - 1, k + 6); m++, n++) sum += raw[m];
    return sum / n;
  });
  riverW = pts.map((p) => RIVER_WIDTH + LAKE.r * Math.exp(-((p.x - LAKE.x) ** 2 + (p.z - LAKE.z) ** 2) / (2 * LAKE.sigma ** 2)));
  // 川が地形を変える範囲（中心線から 川幅 + 3m の平ら + 12m で丘に戻る）。区間ごとに、この範囲がかかるます目に番号を入れておく
  const reach = Math.max(...riverW) + 20;
  riverBuckets.clear();
  for (let k = 0; k < riverX.length - 1; k++) {
    const x0 = Math.floor((Math.min(riverX[k], riverX[k + 1]) - reach) / BUCKET);
    const x1 = Math.floor((Math.max(riverX[k], riverX[k + 1]) + reach) / BUCKET);
    const z0 = Math.floor((Math.min(riverZ[k], riverZ[k + 1]) - reach) / BUCKET);
    const z1 = Math.floor((Math.max(riverZ[k], riverZ[k + 1]) + reach) / BUCKET);
    for (let bx = x0; bx <= x1; bx++) {
      for (let bz = z0; bz <= z1; bz++) {
        const key = bucketKey(bx, bz);
        const list = riverBuckets.get(key);
        if (list) list.push(k);
        else riverBuckets.set(key, [k]);
      }
    }
  }

  waterCells.clear();
  for (let i = 0; i < GRID; i++) {
    for (let j = 0; j < GRID; j++) {
      const c = cellCenter({ i, j });
      if (isWaterAt(c.x, c.z)) waterCells.add(cellKey({ i, j }));
    }
  }
}

// 川のいちばん近い点。d は川の中心線からの距離、v は谷の高さ、w は半分の幅
function nearestRiver(x: number, z: number): { d: number; v: number; w: number } {
  let best = { d: Infinity, v: 0, w: RIVER_WIDTH };
  // その点のます目に川の影響が届く区間だけを調べる。どの区間も届かない所（川から遠い所）は、すぐに返す
  const list = riverBuckets.get(bucketKey(Math.floor(x / BUCKET), Math.floor(z / BUCKET)));
  if (!list) return best;
  for (const k of list) {
    const ax = riverX[k];
    const az = riverZ[k];
    const bx = riverX[k + 1] - ax;
    const bz = riverZ[k + 1] - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * bx + (z - az) * bz) / (bx * bx + bz * bz)));
    const d = Math.hypot(x - ax - bx * t, z - az - bz * t);
    if (d < best.d) {
      best = { d, v: riverV[k] + (riverV[k + 1] - riverV[k]) * t, w: riverW[k] + (riverW[k + 1] - riverW[k]) * t };
    }
  }
  return best;
}

// 丘の高さ h の点を、水場に合わせてならし・くぼませた高さにする
export function carveWater(x: number, z: number, h: number): number {
  const r = nearestRiver(x, z);
  if (r.d < r.w + 20) h = shape(h, r.d - r.w, r.d, r.w, r.v, 12);
  for (const p of PONDS) {
    const d = Math.hypot(x - p.x, z - p.z);
    if (d > p.r * 1.25 + 12) continue;
    const w = pondRadius(p, x, z);
    h = shape(h, d - w, d, w, p.level, 8);
  }
  return h;
}

// その点の水面の高さ。水場の近くでなければ null
function surfaceAt(x: number, z: number): number | null {
  const r = nearestRiver(x, z);
  if (r.d < r.w + 1.5) return r.v - LIP;
  for (const p of PONDS) {
    if (Math.hypot(x - p.x, z - p.z) < pondRadius(p, x, z) + 1.5) return p.level - LIP;
  }
  return null;
}

// 川の中心線の点（約20m ごと）。まわりの景色（scenery.ts）が、川の谷では山を低くするのに使う
export function riverPath(): { x: number; z: number }[] {
  const out: { x: number; z: number }[] = [];
  for (let k = 0; k < riverX.length; k += 10) out.push({ x: riverX[k], z: riverZ[k] });
  return out;
}

// 池の中心・半径・水面の高さ（m）。空を飛ぶ翼竜（flyers.ts）が、水の上を低く飛ぶ行き先に使う。
// 川は細く曲がっていて、低く飛ぶと岸の木に近づきすぎるので、広い池だけを渡す
export function pondSpots(): { x: number; z: number; r: number; surface: number }[] {
  return PONDS.map((p) => ({ x: p.x, z: p.z, r: p.r, surface: p.level - LIP }));
}

// 水か陸か。植物や恐竜を置くときに、水の中を避けるために使う
export function isWaterAt(x: number, z: number): boolean {
  const s = surfaceAt(x, z);
  return s !== null && carveWater(x, z, base(x, z)) < s - WET;
}

// その点の水の深さ（m）。水の外は 0。歩くモード（walk.ts）で、人が浅い所だけ歩けるようにするために使う
// （マス単位の isWaterCell だと、見えている水際と止まる所が最大 2m ずれるため）
export function waterDepthAt(x: number, z: number): number {
  const s = surfaceAt(x, z);
  return s === null ? 0 : Math.max(0, s - carveWater(x, z, base(x, z)));
}

export function isWaterCell(c: Cell): boolean {
  return waterCells.has(cellKey(c));
}

// 岸の湿り気（0〜1）。水の縁で 1、縁から 5m 離れると 0。地面の色を泥の色に寄せるのに使う
export function wetnessAt(x: number, z: number): number {
  const r = nearestRiver(x, z);
  let e = r.d - r.w;
  for (const p of PONDS) {
    const d = Math.hypot(x - p.x, z - p.z);
    if (d < p.r * 1.25 + 6) e = Math.min(e, d - pondRadius(p, x, z));
  }
  return 1 - smoothstep(e / 5);
}

// 水面の見た目。揺れは形を動かさず、光の当たり方（面の向き）だけを時間で揺らす。
// 頂点を動かすと細かいメッシュが要って重くなるため。返す関数を毎フレーム呼んで時間を進める
// material は、時間帯（daytime.ts）が水の色を変えるために外へ渡す
export function createWater(): { mesh: THREE.Group; material: THREE.MeshStandardMaterial; update: (t: number) => void } {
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
        // 向きの違う2つの波で面の向きを少しずらす。日の光の照り返しが、さざ波のように動いて見える
        `#include <normal_fragment_maps>
        vec2 wp = vWaterPos.xz;
        float wa = sin(wp.x * 0.9 + wp.y * 0.4 + uTime * 1.3) + sin(wp.x * -0.5 + wp.y * 1.1 + uTime * 0.9);
        float wb = cos(wp.x * 0.7 - wp.y * 0.8 + uTime * 1.1) + cos(wp.x * 1.3 + wp.y * 0.3 - uTime * 0.7);
        normal = normalize(normal + (viewMatrix * vec4(wa * 0.04, 0.0, wb * 0.04, 0.0)).xyz);`,
      );
  };
  const group = new THREE.Group();

  // 池: 円の板を水面の高さに置く。岸の地面は水面より高いので、はみ出した部分は地面に隠れる
  for (const p of PONDS) {
    const disc = new THREE.Mesh(new THREE.CircleGeometry(p.r * 1.2 + 1.5, 40), mat);
    disc.rotation.x = -Math.PI / 2;
    disc.position.set(p.x, p.level - LIP, p.z);
    group.add(disc);
  }

  // 川: 中心線に沿った帯。点ごとに、その点の水面の高さにする
  const pos: number[] = [];
  const index: number[] = [];
  for (let k = 0; k < riverX.length; k++) {
    const a = Math.max(0, k - 1);
    const b = Math.min(riverX.length - 1, k + 1);
    const tx = riverX[b] - riverX[a];
    const tz = riverZ[b] - riverZ[a];
    const len = Math.hypot(tx, tz);
    const nx = -tz / len;
    const nz = tx / len;
    const half = riverW[k] + 2;
    const y = riverV[k] - LIP;
    // 川の道すじは景色の外から始まるので、水面は景色の端で切る（はみ出すと、地面の無い所に水が浮いて見えた）
    const clip = (v: number) => Math.max(-WORLD_R, Math.min(WORLD_R, v));
    pos.push(
      clip(riverX[k] + nx * half), y, clip(riverZ[k] + nz * half),
      clip(riverX[k] - nx * half), y, clip(riverZ[k] - nz * half),
    );
    if (k > 0) {
      const q = (k - 1) * 2;
      index.push(q, q + 2, q + 1, q + 1, q + 2, q + 3);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  const river = new THREE.Mesh(geo, mat);
  group.add(river);
  group.traverse((o) => (o.renderOrder = 1)); // 地面より後に描く（透ける物は不透明な物のあとに描く決まり）

  return { mesh: group, material: mat, update: (t) => (time.value = t) };
}
