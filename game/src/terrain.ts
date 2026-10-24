import * as THREE from "three";
import { HALF } from "./grid";
import { carveWater, initWater, wetnessAt } from "./water";

// 地形の高さ（m）。ゆるい波をいくつか重ねて丘を作る。
// 外部の部品（ノイズの道具）を使わず数式にしたのは、柵の柱や恐竜の足元の高さを、どこでもすぐ計算できるようにするため
const WAVES = [
  // [向き（度）, 波の長さ（m）, 高さ（m）, ずらし]
  [20, 90, 2.2, 0.3],
  [110, 70, 1.6, 1.7],
  [65, 45, 0.9, 4.1],
  [160, 33, 0.5, 2.6],
  [-35, 21, 0.25, 5.3],
] as const;

// 真ん中から何 m までを平らにするか。この内側は丘の高さを最大 35% まで下げ、外へ行くほど元の高さに戻す。
// 前（160m 四方の地図）は地図の半分の幅の 1/1.4 ＝ 約57m だった。最初の区画（真ん中から約40m）のまわりに余裕を持たせて 70m にした
const FLAT_RADIUS = 70;

// 丘だけの高さ（水場をくぼませる前）
function hillHeightAt(x: number, z: number): number {
  let h = 0;
  for (const [deg, len, amp, phase] of WAVES) {
    const a = (deg * Math.PI) / 180;
    const d = x * Math.cos(a) + z * Math.sin(a);
    // sin を2つ掛け合わせると、まっすぐな波のうねではなく、こぶ状の丘になる
    h += amp * Math.sin((d / len) * Math.PI * 2 + phase) * Math.cos((d / (len * 1.7)) * Math.PI * 2 - phase);
  }
  // 地図の真ん中あたり（最初の区画のある所）は少し平らにする。恐竜の体は坂に合わせて傾かないので、急な坂だと足が浮くため。
  // 平らにする広さは地図の広さの割合ではなく m で決める（地図を広げても、パークを作る真ん中の広さの感じを変えず、外側の森だけを丘にする）
  const r = Math.hypot(x, z) / FLAT_RADIUS;
  return h * (0.35 + 0.65 * Math.min(1, r));
}

// 川の谷の高さや水のマスは、丘の高さから計算するので、丘の数式（上の WAVES）が用意できてから1回だけ準備する
initWater(hillHeightAt);

// 地形の高さ（m）。丘に、川と池のくぼみを足したもの。柵・恐竜・植物の足元は全部これで決まる
export function heightAt(x: number, z: number): number {
  return carveWater(x, z, hillHeightAt(x, z));
}

// 地面の色。白亜紀には芝生のような草原は無かったので、コケやシダの深い緑に、土の色を混ぜる
const MOSS = new THREE.Color(0x4f6a2e);
const FERN = new THREE.Color(0x3d5a24);
const SOIL = new THREE.Color(0x6e5a3c);
const DRY = new THREE.Color(0x7d7445);
// 水辺の泥と、水の底。水際が緑のままだと、水が地面の上に置いた板に見えるため
const MUD = new THREE.Color(0x4b3f2c);
const BED = new THREE.Color(0x3a3324);

// 頂点の間かく。真ん中（±FINE m。256m 四方の地図だったときの広さ）は 1m、その外は 2m。
// 1m ごとのまま 512m 四方にすると 26万頂点になり、作るのに約0.7秒かかった（docs/field.md の「512m 四方の試し」）。
// 外側だけ粗くして、真ん中の見た目は前と同じにする。縦と横の線の位置を両方の向きで同じにする（升目の表）ので、つなぎ目に隙間はできない
const FINE = 128;
function axisCoords(): number[] {
  const out: number[] = [];
  for (let v = -HALF; v < HALF; v += v < -FINE || v >= FINE ? 2 : 1) out.push(v);
  out.push(HALF);
  return out;
}

export function createTerrain(): THREE.Mesh {
  const axis = axisCoords();
  const n = axis.length;
  const positions = new Float32Array(n * n * 3);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const k = (j * n + i) * 3;
      positions[k] = axis[i];
      positions[k + 2] = axis[j];
    }
  }
  // 三角形の向きは、上（y の正）から見て表になるようにする（下から見た面は描かない）
  const index = new Uint32Array((n - 1) * (n - 1) * 6);
  let q = 0;
  for (let j = 0; j < n - 1; j++) {
    for (let i = 0; i < n - 1; i++) {
      const a = j * n + i;
      const b = a + 1;
      const c = a + n;
      const d = c + 1;
      index.set([a, c, b, b, c, d], q);
      q += 6;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setIndex(new THREE.BufferAttribute(index, 1));
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let k = 0; k < pos.count; k++) {
    const x = pos.getX(k);
    const z = pos.getZ(k);
    const y = heightAt(x, z);
    pos.setY(k, y);
    // 色むら: 細かい波で、コケ・シダ・土・乾いた所を混ぜる（一色だと人工的に見えるため）
    const n1 = Math.sin(x * 0.21 + z * 0.13) * Math.cos(z * 0.17 - x * 0.07);
    const n2 = Math.sin(x * 0.05 - z * 0.06 + 1.3);
    c.copy(MOSS).lerp(FERN, 0.5 + 0.5 * n1);
    if (n2 > 0.45) c.lerp(SOIL, (n2 - 0.45) * 1.2);
    if (y > 2.2) c.lerp(DRY, Math.min(0.5, (y - 2.2) * 0.4)); // 丘の上は少し乾いた色
    const wet = wetnessAt(x, z);
    if (wet > 0) c.lerp(MUD, wet * 0.85);
    if (wet >= 1) c.lerp(BED, 0.6);
    c.toArray(colors, k * 3);
  }
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
  mesh.receiveShadow = true;
  return mesh;
}
