// 大地の形（2026-10-24）。地形の高さ・川と池・森の濃さ・地面の色を、場所 (x, z) だけから決める数式。
// どこまでも続く世界を、カメラのまわりだけその場で作るため、どこを聞かれても同じ答えを返す（docs/field.md の「地続きの世界」）。
// 3D の描画（three.js の Mesh）は使わない。地形を作る Web Worker（terrain-worker.ts）からも、同じ数式をそのまま呼ぶため
//
// 景色の数式（川・丘・池）は全部のフィールドで同じで、地面の色・森の濃さ・沼の多さだけをフィールドごとに変える（fields.ts）。
// 白亜紀の終わりの景色は、ヘル・クリーク層にならう: 海に近い低い平原を、曲がりくねった大きな川と小川が流れ、
// 森・池・沼がある（habitats.ts の facts）。研究に忠実にするため、高い山の間ではなく、どこまでも続く低地にした。
// 西の遠くだけは高くなる（山地から川が土を運んできた低地、という見え方にするため。図鑑に書くなら出典を確かめてから）

import * as THREE from "three";
import { fbm } from "./noise";
import { currentLook } from "./fields";

// 水面の高さ（m）。川も池も沼も、全部この高さにそろえる。低い平原なので水面は1つでよく、
// 水面を1枚の板で描ける（場所ごとに水面の高さがちがうと、どこまでも続く世界では水を描くのが難しいため）
export const WATER_Y = 0;
// 岸の地面と水面の差（m）。岸が水面より少し高いと、水辺らしい縁ができる
const LIP = 0.3;
// 水のマスと判定する深さ（m）。マスの中心が水面よりこれ以上低ければ水
export const WET = 0.05;

function smoothstep(t: number): number {
  const q = Math.min(1, Math.max(0, t));
  return q * q * (3 - 2 * q);
}

// --- 平原の高さ（水場をくぼませる前）

// 丘の波。256m 四方の地図のころからの形（真ん中の見え方を大きく変えないため、そのまま使う）
const WAVES = [
  // [向き（度）, 波の長さ（m）, 高さ（m）, ずらし]
  [20, 90, 2.2, 0.3],
  [110, 70, 1.6, 1.7],
  [65, 45, 0.9, 4.1],
  [160, 33, 0.5, 2.6],
  [-35, 21, 0.25, 5.3],
] as const;
// 真ん中から何 m までを平らにするか（最初の区画のまわり。恐竜の体は坂に合わせて傾かないので、急な坂だと足が浮くため）
const FLAT_RADIUS = 70;
// 平原の高さの基準（水面から何 m 上か）。水場は、ここから水面までくぼませて作る
const PLAIN = 2.2;
// 平原のいちばん低い所（水面から m）。うねりの谷が水面より下がって、思わぬ所に水たまりができないように
const FLOOR = 0.9;

// 2つの値のなめらかな大きい方（角ができない max）
function smoothMax(a: number, b: number, k: number): number {
  const h = Math.max(0, Math.min(1, 0.5 + (0.5 * (a - b)) / k));
  return b + (a - b) * h + k * h * (1 - h);
}

function plainHeightAt(x: number, z: number): number {
  let waves = 0;
  for (const [deg, len, amp, phase] of WAVES) {
    const a = (deg * Math.PI) / 180;
    const d = x * Math.cos(a) + z * Math.sin(a);
    waves += amp * Math.sin((d / len) * Math.PI * 2 + phase) * Math.cos((d / (len * 1.7)) * Math.PI * 2 - phase);
  }
  // 丘のある所と、ほとんど平らな所が、数百 m ごとに入れかわる（同じでこぼこがどこまでも続くと、作り物に見えるため）
  const hilly = 0.35 + 0.65 * smoothstep(0.5 + fbm(x / 650, z / 650, 7, 2));
  const r = Math.hypot(x, z) / FLAT_RADIUS;
  const flat = 0.35 + 0.65 * Math.min(1, r);
  // 平原の大きなうねり（川の自然堤防や、少し高い台地のような高低差 ±2m）
  const swell = 1.8 * fbm(x / 700, z / 700, 3, 3);
  let h = PLAIN + swell * Math.min(1, r) + waves * flat * hilly;
  // 西の遠くは山地へ上がっていく（地図の真ん中から 2.5km より西）
  if (x < -2500) h += 75 * smoothstep((-x - 2500) / 3000) * (0.7 + 0.3 * fbm(x / 500, z / 500, 5, 3));
  return smoothMax(h, FLOOR, 0.6);
}

// --- 大きな川（西から東へ流れる）
// 真ん中の点は、256m 四方の地図のころの川の道すじ（最初の区画は、この川をまたぐように作ってある。main.ts）。
// その外は、数 km ごとに大きく曲がる道すじを数式で作り、地図の真ん中からはなれるほど川幅を広げる
const CENTER_RIVER: [number, number][] = [
  [-430, -70], [-300, -44], [-210, -56],
  [-150, -60], [-122, -48], [-95, -54], [-70, -62], [-48, -52], [-28, -66], [-5, -74], [18, -66], [40, -72], [62, -76],
  [80, -86], [100, -92], [124, -86], [150, -96],
  [200, -110], [262, -92], [400, -62],
];
// 川の道すじを、真ん中の点の両側へ 9km まで伸ばす（遠くは霧で見えないが、カメラを動かしても川が途切れないように）
const RIVER_REACH = 9000;
function riverPoints(): [number, number][] {
  const pts: [number, number][] = [];
  const far = (x: number, z0: number) => {
    const w = smoothstep((Math.abs(x) - 400) / 900);
    return z0 + w * (260 * Math.sin(x / 1500 + 0.6) + 80 * Math.sin(x / 470 + 1.9));
  };
  for (let x = -RIVER_REACH; x < -560; x += 160) pts.push([x, far(x, -70)]);
  pts.push(...CENTER_RIVER);
  for (let x = 560; x <= RIVER_REACH; x += 160) pts.push([x, far(x, -62)]);
  return pts;
}
// 川の中の湖（流れのゆるい所に水がたまったもの。256m 四方の地図のころからある）
const LAKE = { x: 46, z: -73, r: 9, sigma: 9 };
const RIVER_HALF_WIDTH = 4.5; // 真ん中の川幅の半分（m）

let riverX: Float32Array;
let riverZ: Float32Array;
let riverW: Float32Array;
// 川の区間を、32m 四方のます目ごとに分けた表（ます目 → 川の影響が届く区間）。1点ずつ全区間を調べると遅いため
const BUCKET = 32;
const riverBuckets = new Map<number, number[]>();
const bucketKey = (bx: number, bz: number) => (bx + 4096) * 8192 + (bz + 4096);

function initRiver() {
  const curve = new THREE.CatmullRomCurve3(riverPoints().map(([x, z]) => new THREE.Vector3(x, 0, z)));
  const pts = curve.getSpacedPoints(Math.round(curve.getLength() / 2));
  riverX = Float32Array.from(pts, (p) => p.x);
  riverZ = Float32Array.from(pts, (p) => p.z);
  riverW = Float32Array.from(pts, (p) => {
    const wide = RIVER_HALF_WIDTH + 5 * smoothstep((Math.abs(p.x) - 300) / 900);
    return wide + LAKE.r * Math.exp(-((p.x - LAKE.x) ** 2 + (p.z - LAKE.z) ** 2) / (2 * LAKE.sigma ** 2));
  });
  // 川が地形を変える範囲（川幅 + 平ら 3m + 丘に戻る幅）。西の山地では谷が広いので、そのぶん広く取る
  for (let k = 0; k < riverX.length - 1; k++) {
    const reach = riverW[k] + 3 + riverFade(riverX[k]) + 2;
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
}
// 川岸から元の高さに戻るまでの幅（m）。平原では 12m、西の山地では谷が広がる
const riverFade = (x: number) => 12 + 120 * smoothstep((-x - 2200) / 3000);

// 川のいちばん近い点。d は川の中心線からの距離、w は半分の幅
function nearestRiver(x: number, z: number): { d: number; w: number } {
  let bestD = Infinity;
  let bestW = RIVER_HALF_WIDTH;
  const list = riverBuckets.get(bucketKey(Math.floor(x / BUCKET), Math.floor(z / BUCKET)));
  if (!list) return { d: bestD, w: bestW };
  for (const k of list) {
    const ax = riverX[k];
    const az = riverZ[k];
    const bx = riverX[k + 1] - ax;
    const bz = riverZ[k + 1] - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * bx + (z - az) * bz) / (bx * bx + bz * bz)));
    const d = Math.hypot(x - ax - bx * t, z - az - bz * t);
    if (d < bestD) {
      bestD = d;
      bestW = riverW[k] + (riverW[k + 1] - riverW[k]) * t;
    }
  }
  return { d: bestD, w: bestW };
}

// --- 池（場所を決めて置いたもの。最初の区画に1つずつ入るように。main.ts の「自由に作る」の区画）
type Pond = { x: number; z: number; r: number; seed: number };
const PONDS: Pond[] = [
  { x: -30, z: 2, r: 6.5, seed: 1.3 },
  { x: 32, z: 6, r: 6, seed: 4.1 },
  { x: 0, z: 36, r: 8, seed: 2.7 },
  { x: -50, z: 30, r: 5.5, seed: 5.9 },
  { x: 50, z: 40, r: 6, seed: 0.4 },
  { x: -96, z: 18, r: 7, seed: 3.3 },
  { x: 92, z: -24, r: 6.5, seed: 1.9 },
  { x: 16, z: 92, r: 7.5, seed: 4.7 },
  { x: -78, z: 84, r: 5.5, seed: 0.9 },
  { x: 96, z: 78, r: 6, seed: 2.2 },
];
function pondRadius(p: Pond, x: number, z: number): number {
  const a = Math.atan2(z - p.z, x - p.x);
  return p.r * (1 + 0.12 * Math.sin(3 * a + p.seed) + 0.07 * Math.sin(5 * a + p.seed * 2.3));
}
// 池の中心・半径・水面の高さ。空を飛ぶ翼竜（flyers.ts）が、水の上を低く飛ぶ行き先に使う
export function pondSpots(): { x: number; z: number; r: number; surface: number }[] {
  return PONDS.map((p) => ({ x: p.x, z: p.z, r: p.r, surface: WATER_Y }));
}

// --- 小川と沼（数式で、どこにでも作る）。地図の真ん中（最初の区画のある所）には作らない
// 小川: なめらかな乱数の地図の「0 の等高線」に沿って流れる。等高線は曲がりくねり、つながったり輪になったりする（三日月湖のように）
// 沼: 別の乱数の地図が高い所を水にする
const CENTER_DRY = 160; // 真ん中から何 m までは小川と沼を作らないか
function wildWaterMask(x: number, z: number): number {
  return smoothstep((Math.hypot(x, z) - CENTER_DRY) / 120);
}
// 値 n の 0 の線までの距離（m）。傾きで割ると、距離のおおよそになる
function isoDistance(f: (x: number, z: number) => number, x: number, z: number): { n: number; d: number } {
  const n = f(x, z);
  const e = 2;
  const gx = (f(x + e, z) - n) / e;
  const gz = (f(x, z + e) - n) / e;
  const g = Math.max(1e-5, Math.hypot(gx, gz));
  return { n, d: n / g };
}
const creekField = (x: number, z: number) => fbm(x / 420 + 17.3, z / 420 - 5.1, 11, 3);
// 0.42・260m にしたら、真ん中から 200m あたりに幅 200m ほどの大きな沼ができたので、小さく少なくした
// 乾いたフィールドでは、値を下げて沼を小さく少なくする（fields.ts の marshDry）
const marshField = (x: number, z: number) => fbm(x / 190 - 3.7, z / 190 + 9.2, 31, 3) - 0.5 - currentLook().marshDry;

// --- 水場をくぼませる
// 水の中・岸の形。e は水の縁からの距離（m。マイナスは水の中）、depth はその点の水の深さ（水の中のとき）、
// fade は岸から元の高さ h に戻るまでの幅
function carve(h: number, e: number, depth: number, fade: number): number {
  const bank = WATER_Y + LIP;
  let ground: number;
  if (e < 0) ground = WATER_Y - 0.15 - depth;
  else if (e < 1.5) ground = WATER_Y - 0.15 + (bank - WATER_Y + 0.15) * smoothstep(e / 1.5);
  else ground = bank;
  // 岸から 3m までは平ら、その先 fade m かけて元の丘の高さに戻す
  const k = smoothstep((e - 3) / fade);
  return ground + (h - ground) * k;
}

// 地形の高さと、いちばん近い水の縁までの距離（m。地面の色を泥に寄せるのに使う）
function sample(x: number, z: number): { h: number; edge: number } {
  let h = plainHeightAt(x, z);
  let edge = Infinity;
  const r = nearestRiver(x, z);
  const fade = riverFade(x);
  if (r.d < r.w + 3 + fade) {
    const e = r.d - r.w;
    h = carve(h, e, Math.min(1.8, r.w * 0.25) * (1 - Math.min(1, r.d / r.w) ** 2), fade);
    edge = Math.min(edge, e);
  }
  const mask = wildWaterMask(x, z);
  if (mask > 0) {
    const c = isoDistance(creekField, x, z);
    const w = (2.5 + 2.5 * (0.5 + 0.5 * fbm(x / 900, z / 900, 23, 2))) * mask;
    const d = Math.abs(c.d);
    if (w > 0.5 && d < w + 15) {
      const e = d - w;
      h = carve(h, e, Math.min(1.2, w * 0.3) * (1 - Math.min(1, d / w) ** 2), 12);
      edge = Math.min(edge, e);
    }
    const m = isoDistance(marshField, x, z);
    // 沼の縁は、等高線より外（値が小さい側）が陸。mask が小さい所では沼を縮める
    const e = -m.d - (1 - mask) * 40;
    if (e < 15) {
      h = carve(h, e, Math.min(1.5, Math.max(0, -e) * 0.3), 10);
      edge = Math.min(edge, e);
    }
  }
  for (const p of PONDS) {
    const d = Math.hypot(x - p.x, z - p.z);
    if (d > p.r * 1.25 + 12) continue;
    const w = pondRadius(p, x, z);
    const e = d - w;
    h = carve(h, e, Math.min(1.5, w * 0.25) * (1 - Math.min(1, d / w) ** 2), 8);
    edge = Math.min(edge, e);
  }
  return { h, edge };
}

// 高さと、いちばん近い水の縁までの距離（m。マイナスは水の中）を一緒に返す。植物を置くとき、水の中か・水辺の森かを1回の計算で見るため
export function landAt(x: number, z: number): { h: number; edge: number } {
  return sample(x, z);
}

// 地形の高さ（m）。柵・恐竜・植物の足元は全部これで決まる
export function heightAt(x: number, z: number): number {
  return sample(x, z).h;
}

// 水か陸か。植物や恐竜を置くときに、水の中を避けるために使う
export function isWaterAt(x: number, z: number): boolean {
  return heightAt(x, z) < WATER_Y - WET;
}

// その点の水の深さ（m）。水の外は 0。歩くモード（walk.ts）で、人が浅い所だけ歩けるようにするために使う
export function waterDepthAt(x: number, z: number): number {
  return Math.max(0, WATER_Y - heightAt(x, z));
}

// 岸の湿り気（0〜1）。水の縁で 1、縁から 5m 離れると 0
export function wetnessAt(x: number, z: number): number {
  return 1 - smoothstep(sample(x, z).edge / 5);
}

// 森の濃さ（0〜1）。数百 m ごとに森と開けた所（シダの原）が入れかわり、水辺は木が多い（湿った低地の森。メタセコイアやヌマスギのような木）。
// どれだけ森になるか・水辺でどれだけ濃くなるかは、フィールドごと（fields.ts の forest）
export function forestAt(x: number, z: number, edge = Infinity): number {
  const { open, riverside, reach, wobble } = currentLook().forest;
  // 白亜紀の終わりは open 0.5。0.45 にすると、ほとんど森になったので、開けた所が広くなるよう 0.5 にした
  const f = smoothstep((0.5 + 0.5 * fbm(x / 380 + 4.1, z / 380 - 2.6, 41, 3) - open) / 0.2);
  // 水辺の森の幅を、場所でゆらす（wobble。池のまわりが円い帯になって作り物に見えないように）
  const r = wobble ? reach * (1 - wobble + 2 * wobble * (0.5 + 0.5 * fbm(x / 16 - 3.9, z / 16 + 7.2, 61, 3))) : reach;
  const side = riverside * (1 - smoothstep((edge - 6) / r));
  return Math.min(1, f + side);
}

// 地面の色（0〜1 の RGB）。色の値はフィールドごと（fields.ts の ground）。
// 白亜紀の終わりは、芝生のような草原は無かったので、コケやシダの深い緑に、土の色を混ぜる。
// 水辺の泥と水の底は、水際が緑のままだと、水が地面の上に置いた板に見えるため
const rgb = (c: number) => [((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255];
let paletteOf: object | null = null;
let P: Record<"base" | "base2" | "patch" | "hill" | "forestFloor" | "rock" | "mud" | "bed", number[]> & { riparian: number[] | null };
// フィールドの色を、混ぜやすい形（0〜1 の配列）にしておく。フィールドが変わったときだけ作り直す
function palette() {
  const look = currentLook();
  if (paletteOf !== look) {
    const g = look.ground;
    P = {
      base: rgb(g.base), base2: rgb(g.base2), patch: rgb(g.patch), hill: rgb(g.hill),
      forestFloor: rgb(g.forestFloor), rock: rgb(g.rock), mud: rgb(g.mud), bed: rgb(g.bed),
      riparian: look.riparian ? rgb(look.riparian.color) : null,
    };
    paletteOf = look;
  }
  return P;
}
function mix(c: number[], to: number[], t: number) {
  for (let i = 0; i < 3; i++) c[i] += (to[i] - c[i]) * t;
}
// 地面の写真の素材の割合（fields.ts の textures があるフィールドだけ）。0 土・1 砂・2 コケ・3 泥。
// 色を混ぜるのと同じ順番・同じ割合で、素材の割合も混ぜる（色と素材がずれないように）
export const LAYER = { soil: 0, sand: 1, moss: 2, mud: 3 } as const;
function mixLayer(w: number[] | undefined, layer: number, t: number) {
  if (!w) return;
  for (let i = 0; i < 4; i++) w[i] += ((i === layer ? 1 : 0) - w[i]) * t;
}
// 高さと水辺の距離をまとめて返す（地形を作るときに、高さと色で同じ計算を2回しないため）。
// layers を渡すと、地面の写真の素材の割合（4つ）も入れる
export function groundAt(x: number, z: number, out: number[], layers?: number[]): number {
  const { h, edge } = sample(x, z);
  // まだら（n1）と、ところどころの低い植物（n2）。2026-11-04 まで sin のくり返しで作っていたので、
  // 上から見ると斜めのしまが同じ間かくで並び、どこまで行っても同じ景色に見えた（オーナーの感想）。なめらかな乱数の地図にした。
  // 乱数の地図（fbm）は −0.6〜+0.6 くらいに集まるので、前の sin と同じ −1〜+1 の幅になるよう 1.7倍する
  const n1 = Math.max(-1, Math.min(1, 1.7 * fbm(x / 7 + 3.1, z / 7 - 8.4, 71, 3)));
  const n2 = Math.max(-1, Math.min(1, 1.7 * fbm(x / 28 - 5.7, z / 28 + 2.2, 73, 3)));
  const c = palette();
  out[0] = c.base[0];
  out[1] = c.base[1];
  out[2] = c.base[2];
  if (layers) layers.splice(0, 4, 1, 0, 0, 0);
  mix(out, c.base2, 0.5 + 0.5 * n1);
  // 丘の上の明るい砂（風の波もようの素材）は、平原のまだら（base2）にも少し混ぜる
  mixLayer(layers, LAYER.sand, 0.25 * (0.5 + 0.5 * n1));
  if (n2 > 0.45) {
    mix(out, c.patch, (n2 - 0.45) * 1.2);
    mixLayer(layers, LAYER.moss, (n2 - 0.45) * 1.2);
  }
  if (h > PLAIN + 2) {
    mix(out, c.hill, Math.min(0.5, (h - PLAIN - 2) * 0.4)); // 丘の上は少し乾いた色
    mixLayer(layers, LAYER.sand, Math.min(1, (h - PLAIN - 2) * 0.8));
  }
  // 水辺の緑（乾いたフィールドだけ）。森の暗さより先に混ぜ、水辺の森の下も緑に寄せる
  const rip = currentLook().riparian;
  if (rip && c.riparian) {
    // 緑の届く幅と濃さを場所でゆらす。同じ幅にすると、池のまわりがきれいな円の帯になって作り物に見えたため
    // ゆらす波の長さは池（半径 6〜8m）より短く。45m にしたら、1つの池のまわりではほとんど変わらず、円のままだった
    const reach = rip.reach * (0.25 + 1.1 * (0.5 + 0.5 * fbm(x / 16 + 8.3, z / 16 - 1.7, 53, 3)));
    const patchy = 0.55 + 0.45 * (0.5 + 0.5 * fbm(x / 9 + 2.1, z / 9 + 6.4, 59, 2));
    const t = rip.amount * patchy * (1 - smoothstep((edge - 2) / reach));
    mix(out, c.riparian, t);
    mixLayer(layers, LAYER.moss, t);
  }
  const forest = forestAt(x, z, edge);
  mix(out, c.forestFloor, 0.5 * forest); // 森の中は暗い
  mixLayer(layers, LAYER.moss, 0.6 * forest);
  if (h > 25) {
    mix(out, c.rock, smoothstep((h - 25) / 40)); // 西の山地の高い所は岩の色
    mixLayer(layers, LAYER.soil, smoothstep((h - 25) / 40));
  }
  const wet = 1 - smoothstep(edge / 5);
  if (wet > 0) {
    mix(out, c.mud, wet * 0.85);
    mixLayer(layers, LAYER.mud, wet);
  }
  if (wet >= 1) mix(out, c.bed, 0.6);
  // three.js は頂点の色を「リニア」（明るさをそのまま足し算できる形）として受け取る。上の色は画面の色（sRGB）の数なので、変換して渡す。
  // 前は THREE.Color が自動で変換していた。変換しないと、地面が白っぽく薄く見えた
  for (let i = 0; i < 3; i++) out[i] = out[i] <= 0.04045 ? out[i] / 12.92 : ((out[i] + 0.055) / 1.055) ** 2.4;
  return h;
}

initRiver();
