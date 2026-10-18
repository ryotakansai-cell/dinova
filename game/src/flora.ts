import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { HALF } from "./grid";
import { heightAt } from "./terrain";

// 白亜紀の終わり（ティラノのいた北アメリカ西部、ヘル・クリーク層）の植物にならう。
// 花粉と葉の化石から、針葉樹の森に、シダや花の咲く植物が下草として生えていたと分かっている。芝生のような草原は無かった。
// ソテツの仲間も中生代に多かった植物。形はコードで簡単に作る（あとで本物らしいモデルに差し替えられる）

// 決まった順番で乱数を出す（毎回同じ森になるように。Math.random だと読み込むたびに森が変わる）
function seeded(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 部品ごとに色を付けてから1つの形にまとめる（1種類の植物を1回の描画で何百本も描くため）
function painted(geo: THREE.BufferGeometry, color: number): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const c = new THREE.Color(color);
  const colors = new Float32Array(g.attributes.position.count * 3);
  for (let k = 0; k < colors.length; k += 3) c.toArray(colors, k);
  g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  g.deleteAttribute("uv");
  return g;
}

// 針葉樹（メタセコイアやヌマスギのような、まっすぐ伸びる木）。高さ 1 で作り、置くときに 12〜24m に伸ばす
function coniferGeometry(): THREE.BufferGeometry {
  const parts = [painted(new THREE.CylinderGeometry(0.018, 0.03, 0.45, 6).translate(0, 0.225, 0), 0x5a4030)];
  for (const [y, r, h] of [[0.3, 0.16, 0.35], [0.5, 0.13, 0.32], [0.68, 0.1, 0.28], [0.84, 0.06, 0.2]]) {
    parts.push(painted(new THREE.ConeGeometry(r, h, 7).translate(0, y + h / 2 - 0.05, 0), 0x2f4a26));
  }
  return mergeGeometries(parts)!;
}

// 葉（細長い三角）を、根元から外へ斜めに広げる。シダとソテツの葉に使う
function frondCrown(count: number, length: number, width: number, lean: number, y: number, color: number) {
  const parts: THREE.BufferGeometry[] = [];
  for (let k = 0; k < count; k++) {
    const leaf = new THREE.ConeGeometry(width, length, 3);
    leaf.scale(1, 1, 0.25); // 平たくして葉らしくする
    leaf.translate(0, length / 2, 0);
    leaf.rotateX(lean);
    leaf.rotateY((k / count) * Math.PI * 2 + (k % 2) * 0.3);
    leaf.translate(0, y, 0);
    parts.push(painted(leaf, color));
  }
  return parts;
}

function fernGeometry(): THREE.BufferGeometry {
  return mergeGeometries(frondCrown(9, 1, 0.12, 1.05, 0, 0x4a6b2a))!;
}

function cycadGeometry(): THREE.BufferGeometry {
  const trunk = painted(new THREE.CylinderGeometry(0.16, 0.22, 0.7, 8).translate(0, 0.35, 0), 0x6b5a3e);
  return mergeGeometries([trunk, ...frondCrown(12, 1.1, 0.1, 0.9, 0.65, 0x3f6224)])!;
}

function rockGeometry(): THREE.BufferGeometry {
  return painted(new THREE.DodecahedronGeometry(1, 0).scale(1, 0.55, 0.8), 0x7b766c);
}

type Kind = {
  geometry: THREE.BufferGeometry;
  count: number;
  scale: [number, number]; // 大きさの幅（m）
  shadow: boolean;
  avoidFences: boolean; // 区画の中や柵のそばには置かない（恐竜が木をすり抜けて見えないように）
};

export function createFlora(blocked: (x: number, z: number) => boolean): THREE.Group {
  const rand = seeded(20261018);
  const group = new THREE.Group();
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide });
  const kinds: Kind[] = [
    { geometry: coniferGeometry(), count: 260, scale: [12, 24], shadow: true, avoidFences: true },
    { geometry: cycadGeometry(), count: 280, scale: [1.6, 3], shadow: true, avoidFences: true },
    { geometry: rockGeometry(), count: 140, scale: [0.6, 2.2], shadow: true, avoidFences: true },
    { geometry: fernGeometry(), count: 2600, scale: [0.8, 1.8], shadow: false, avoidFences: false },
  ];
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  const p = new THREE.Vector3();
  const tint = new THREE.Color();
  for (const kind of kinds) {
    const mesh = new THREE.InstancedMesh(kind.geometry, material, kind.count);
    mesh.castShadow = kind.shadow;
    mesh.receiveShadow = true;
    let placed = 0;
    for (let tries = 0; placed < kind.count && tries < kind.count * 20; tries++) {
      // 木は群れて生えるほうが自然なので、針葉樹は森になりやすい所（大きな波が高い所）に多く置く
      const x = (rand() * 2 - 1) * (HALF - 2);
      const z = (rand() * 2 - 1) * (HALF - 2);
      if (kind.avoidFences && blocked(x, z)) continue;
      if (kind.geometry === kinds[0].geometry) {
        // 地図の真ん中（パークを作る所）は開けた土地にして、背の高い木はまわりの森に集める。
        // 木が区画のそばにあると、斜め上から見たときにパークが隠れてしまったため
        const r = Math.hypot(x, z) / HALF;
        if (r < 0.55 && rand() > r * r) continue;
        if (Math.sin(x * 0.045 + 1) * Math.cos(z * 0.05 - 0.5) < 0.05 && rand() < 0.8) continue;
      }
      const size = kind.scale[0] + rand() * (kind.scale[1] - kind.scale[0]);
      p.set(x, heightAt(x, z) - 0.1, z);
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rand() * Math.PI * 2);
      s.setScalar(size);
      m.compose(p, q, s);
      mesh.setMatrixAt(placed, m);
      // 1本ずつ色を少し変えて、同じ形が並んでいる感じを減らす
      // （頂点の色に掛け合わせる値なので、白に近い色で明るさと赤み・青みをわずかに揺らす）
      const b = 0.8 + rand() * 0.4;
      tint.setRGB(b * (0.95 + rand() * 0.1), b, b * (0.9 + rand() * 0.1));
      mesh.setColorAt(placed, tint);
      placed++;
    }
    mesh.count = placed;
    group.add(mesh);
  }
  return group;
}
