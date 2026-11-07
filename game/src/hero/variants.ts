// 主人公の見た目のパターン（2026-11-08。docs/hero.md の「いろいろなパターンで作ってみる」）。
// オーナーの感想: 今のアバター（src/avatar.ts）が一番かわいい。「シンプルさが大事。角ばった形と目のキラキラは合わない」。
// なので、今のアバターと同じ単純さ（three.js の箱・球・カプセルだけ・角ばった陰・点の目）のまま、
// 頭・顔・髪型・服・小物・体つきを変えたパターンを作って並べ、どれが好きかを選んでもらう。
// 動きは見た目が決まってから付ける（オーナー「アバターを完成してから動きを作ろう」）ので、ここでは立っているだけ。
// 寸法は avatar.ts と同じ（身長 1.70m・頭の高さ ≒ 身長の 1/7）。前が +z。

import * as THREE from "three";

export type Variant = {
  id: string;
  name: string;
  note: string;
  headScale?: number; // 頭の大きさ（1 が今の 7 頭身。1.15 で 6 頭身くらい）
  head?: "ico" | "round" | "box"; // 角ばった球（今）・丸めの球・四角
  eyes?: "dot" | "big" | "oval" | "happy";
  brows?: boolean;
  mouth?: "smile" | "small" | "open" | "none";
  cheeks?: boolean;
  hair?: "short" | "bob" | "ponytail" | "bun" | "curly" | "long" | "spiky" | "buzz" | "box" | "none";
  top?: "tee" | "vest" | "overalls" | "jacket";
  bottom?: "long" | "shorts";
  hat?: "none" | "explorer" | "cap" | "beanie" | "bandana";
  glasses?: boolean;
  pack?: boolean;
  satchel?: boolean;
  scarf?: boolean;
  build?: "regular" | "stocky" | "slim";
  colors?: Partial<Record<"skin" | "hair" | "shirt" | "pants" | "vest" | "hat" | "pack" | "extra", string>>;
};

// はじめの色は avatar.ts の DEFAULT_LOOK と同じ
const BASE_COLORS = {
  skin: "#c48b5f", hair: "#3d2718", shirt: "#5d7838", pants: "#a3895b",
  vest: "#bfa36a", hat: "#c7ad78", pack: "#d06a25", extra: "#b33a2e",
};

// --- 体の寸法（m）。avatar.ts と同じ
const FOOT_H = 0.08;
const THIGH = 0.43;
const SHIN = 0.4;
const HIP_Y = FOOT_H + THIGH + SHIN; // 0.91m
const HIP_X = 0.095;
const SHOULDER = { x: 0.225, y: 0.49 };
const UPPER_ARM = 0.29;
const FOREARM = 0.25;
const HEAD = { y: 0.67, r: 0.112, sy: 1.08 };
const TOE = 0.17;
const HEEL = 0.06;

export function buildVariant(v: Variant): THREE.Group {
  const C = { ...BASE_COLORS, ...v.colors };
  const mat = (color: string | number, rough = 0.85, side: THREE.Side = THREE.FrontSide) =>
    new THREE.MeshStandardMaterial({ color, roughness: rough, flatShading: true, side });
  const dark = (hex: string, k: number) => "#" + new THREE.Color(hex).multiplyScalar(k).getHexString();
  const M = {
    skin: mat(C.skin, 0.7), hair: mat(C.hair, 0.9), hairOpen: mat(C.hair, 0.9, THREE.DoubleSide),
    shirt: mat(C.shirt), pants: mat(C.pants), vest: mat(C.vest), vestDark: mat(dark(C.vest, 0.75)),
    hat: mat(C.hat), hatDark: mat(dark(C.hat, 0.72)), pack: mat(C.pack), packDark: mat(dark(C.pack, 0.7)),
    extra: mat(C.extra), extraDark: mat(dark(C.extra, 0.75)),
    boot: mat(0x4a3222, 0.75), belt: mat(0x3a2a1c, 0.6), eye: mat(0x1a1a1a, 0.4), mouth: mat(0x7a2e26, 0.6),
    cheek: mat(0xe0857a, 0.8), glasses: mat(0x2a2420, 0.5), notebook: mat(0x8a3324, 0.8),
  };
  const part = (geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    return mesh;
  };
  const limb = (r: number, len: number, m: THREE.Material) => part(new THREE.CapsuleGeometry(r, Math.max(0.001, len - 2 * r), 2, 7), m, 0, -len / 2);
  // 体つき: 胴と手足の太さだけ変える（背の高さと手足の長さは同じ）
  const W = v.build === "stocky" ? 1.15 : v.build === "slim" ? 0.88 : 1;

  const root = new THREE.Group();
  root.name = v.id;
  const hips = new THREE.Group();
  hips.position.y = HIP_Y;
  root.add(hips);
  hips.add(part(new THREE.BoxGeometry(0.33 * W, 0.18, 0.21 * W), M.pants, 0, 0.04, 0));

  // 脚。半ズボンは、ふとももの上だけズボンの色で、ひざから下は肌
  for (const side of [1, -1]) {
    const hip = new THREE.Group();
    hip.position.set(side * HIP_X * W, 0, 0);
    if (v.bottom === "shorts") {
      hip.add(limb(0.09 * W, 0.24, M.pants));
      const rest = limb(0.075 * W, THIGH + 0.04, M.skin);
      hip.add(rest);
    } else {
      hip.add(limb(0.085 * W, THIGH + 0.04, M.pants));
    }
    const knee = new THREE.Group();
    knee.position.y = -THIGH;
    hip.add(knee);
    knee.add(limb(0.07 * W, SHIN + 0.02, v.bottom === "shorts" ? M.skin : M.pants));
    const ankle = new THREE.Group();
    ankle.position.y = -SHIN;
    knee.add(ankle);
    ankle.add(part(new THREE.BoxGeometry(0.115 * W, FOOT_H + 0.02, TOE + HEEL), M.boot, 0, -FOOT_H / 2 + 0.01, (TOE - HEEL) / 2));
    ankle.add(part(new THREE.CylinderGeometry(0.066 * W, 0.066 * W, v.bottom === "shorts" ? 0.16 : 0.12, 7), M.boot, 0, 0.03, 0));
    hips.add(hip);
  }

  // 胴
  const spine = new THREE.Group();
  spine.position.y = 0.1;
  hips.add(spine);
  const torsoGeo = new THREE.CylinderGeometry(0.27 * W, 0.23 * W, 0.44, 4, 1);
  torsoGeo.rotateY(Math.PI / 4);
  torsoGeo.scale(1, 1, 0.62);
  spine.add(part(torsoGeo, M.shirt, 0, 0.21, 0));
  spine.add(part(new THREE.BoxGeometry(0.34 * W, 0.05, 0.215 * W), M.belt, 0, -0.03, 0));
  spine.add(part(new THREE.CylinderGeometry(0.05, 0.055, 0.1, 7), M.skin, 0, 0.47, 0));
  // 胴の前の面の奥行き（4角すい台を45度回して奥行きを 0.62 倍にしたので、前の面は半径×cos45°×0.62）
  const frontZ = (y: number) => {
    const r = THREE.MathUtils.lerp(0.23, 0.27, (y + 0.01) / 0.44) * W;
    return r * Math.SQRT1_2 * 0.62;
  };

  if (v.top === "vest") {
    // 調査用のベスト: 前が開いた2枚と後ろ1枚、ポケット、研究ノート（docs/story.md で決めた持ち物）
    for (const s of [1, -1]) {
      const panel = part(new THREE.BoxGeometry(0.12 * W, 0.36, 0.025), M.vest, s * 0.09 * W, 0.2, frontZ(0.2) + 0.012);
      panel.rotation.x = -0.04;
      spine.add(panel);
      spine.add(part(new THREE.BoxGeometry(0.075 * W, 0.06, 0.02), M.vestDark, s * 0.09 * W, 0.28, frontZ(0.28) + 0.03));
      spine.add(part(new THREE.BoxGeometry(0.085 * W, 0.07, 0.02), M.vestDark, s * 0.09 * W, 0.08, frontZ(0.08) + 0.03));
    }
    spine.add(part(new THREE.BoxGeometry(0.05, 0.07, 0.014), M.notebook, -0.09 * W, 0.335, frontZ(0.3) + 0.035));
    spine.add(part(new THREE.BoxGeometry(0.34 * W, 0.38, 0.025), M.vest, 0, 0.2, -frontZ(0.2) - 0.012));
  }
  if (v.top === "overalls") {
    // オーバーオール: 胸当てと肩ひも（ズボンと同じ色）
    spine.add(part(new THREE.BoxGeometry(0.2 * W, 0.2, 0.02), M.pants, 0, 0.12, frontZ(0.12) + 0.01));
    spine.add(part(new THREE.BoxGeometry(0.06, 0.04, 0.016), M.belt, 0, 0.17, frontZ(0.17) + 0.022)); // 胸のポケット
    for (const s of [1, -1]) {
      const strap = part(new THREE.BoxGeometry(0.04, 0.24, 0.02), M.pants, s * 0.08 * W, 0.32, frontZ(0.32) + 0.01);
      strap.rotation.z = s * 0.12;
      spine.add(strap);
      spine.add(part(new THREE.BoxGeometry(0.04, 0.42, 0.02), M.pants, s * 0.08 * W, 0.2, -frontZ(0.2) - 0.01));
    }
  }
  if (v.top === "jacket") {
    // 上着: えり（シャツの色を少し暗く）と、前の合わせ目
    spine.add(part(new THREE.CylinderGeometry(0.075, 0.09, 0.05, 7), mat(dark(C.shirt, 0.8)), 0, 0.43, 0));
    spine.add(part(new THREE.BoxGeometry(0.012, 0.4, 0.01), mat(dark(C.shirt, 0.7)), 0, 0.2, frontZ(0.2) + 0.002));
  }
  if (v.scarf) {
    const ring = part(new THREE.TorusGeometry(0.068, 0.028, 4, 9), M.extra, 0, 0.44, 0);
    ring.rotation.x = Math.PI / 2;
    spine.add(ring);
    const tail = part(new THREE.BoxGeometry(0.06, 0.18, 0.025), M.extraDark, 0.05, 0.33, frontZ(0.33) + 0.02);
    tail.rotation.z = 0.12;
    spine.add(tail);
  }

  // 頭（顔と髪と帽子は、ふつうの大きさで作ってから頭ごと大きさを変える）
  const hs = v.headScale ?? 1;
  const head = new THREE.Group();
  head.position.y = HEAD.y - 0.1 + (hs - 1) * HEAD.r * HEAD.sy; // 大きくしても、あごの位置は首の上のまま
  head.scale.setScalar(hs);
  spine.add(head);
  const R = HEAD.r;
  const skullGeo =
    v.head === "box" ? new THREE.BoxGeometry(R * 1.85, R * 2.0, R * 1.85) : new THREE.IcosahedronGeometry(R, v.head === "round" ? 2 : 1);
  const skull = part(skullGeo, M.skin);
  if (v.head !== "box") skull.scale.set(1, HEAD.sy, 1);
  head.add(skull);
  const faceZ = v.head === "box" ? R * 0.925 + 0.004 : R - 0.014; // 目などを置く奥行き

  // 目
  for (const s of [1, -1]) {
    const ex = s * 0.042;
    const eyes = v.eyes ?? "dot";
    if (eyes === "dot") head.add(part(new THREE.SphereGeometry(0.019, 6, 4), M.eye, ex, 0.012, faceZ));
    if (eyes === "big") head.add(part(new THREE.SphereGeometry(0.026, 7, 5), M.eye, s * 0.045, 0.01, faceZ - 0.004));
    if (eyes === "oval") {
      const e = part(new THREE.SphereGeometry(0.02, 6, 5), M.eye, ex, 0.012, faceZ);
      e.scale.set(0.8, 1.35, 0.8);
      head.add(e);
    }
    if (eyes === "happy") {
      // にっこり目: 上に丸い線（逆さの V を2本の細い箱で）
      for (const k of [1, -1]) {
        const b = part(new THREE.BoxGeometry(0.024, 0.008, 0.01), M.eye, ex + k * 0.009, 0.016, faceZ + 0.004);
        b.rotation.z = -k * 0.55;
        head.add(b);
      }
    }
    if (v.brows !== false) {
      const brow = part(new THREE.BoxGeometry(0.042, 0.011, 0.014), M.hair, s * 0.043, 0.048, faceZ + 0.002);
      brow.rotation.z = s * -0.12;
      head.add(brow);
    }
    if (v.cheeks) {
      const c = part(new THREE.SphereGeometry(0.02, 6, 4), M.cheek, s * 0.068, -0.026, faceZ - 0.012);
      c.scale.set(1, 0.6, 0.35);
      head.add(c);
    }
  }
  // 口と鼻
  const mouth = v.mouth ?? "smile";
  if (mouth === "smile") {
    for (const s of [1, -1]) {
      const lip = part(new THREE.BoxGeometry(0.026, 0.009, 0.01), M.mouth, s * 0.017, -0.046, faceZ + 0.002);
      lip.rotation.z = s * 0.3;
      head.add(lip);
    }
  }
  if (mouth === "small") head.add(part(new THREE.BoxGeometry(0.026, 0.008, 0.01), M.mouth, 0, -0.048, faceZ + 0.002));
  if (mouth === "open") {
    const o = part(new THREE.SphereGeometry(0.018, 7, 4, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), M.mouth, 0, -0.04, faceZ - 0.004);
    o.scale.set(1.2, 1, 0.5);
    head.add(o);
  }
  const nose = part(new THREE.ConeGeometry(0.022, 0.05, 4), M.skin, 0, -0.012, faceZ + 0.024);
  nose.rotation.x = Math.PI / 2;
  head.add(nose);
  if (v.glasses) {
    for (const s of [1, -1]) {
      const ring = part(new THREE.TorusGeometry(0.03, 0.0055, 4, 10), M.glasses, s * 0.043, 0.012, faceZ + 0.012);
      head.add(ring);
    }
    head.add(part(new THREE.BoxGeometry(0.026, 0.008, 0.008), M.glasses, 0, 0.018, faceZ + 0.014));
  }

  // 髪型（頭の球にかぶせる形。今のアバターの「後ろへ傾けた半球」をもとにする）
  const cap = (extra: number, tilt: number, color = M.hair) => {
    const g = new THREE.SphereGeometry(R + extra, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2);
    const m = part(g, color, 0, 0.005, -0.006);
    m.rotation.x = tilt;
    m.scale.set(1, HEAD.sy, 1);
    return m;
  };
  // 頭の後ろと横を包む筒（前は開ける）。theta は +z（前）から測る
  const skirt = (top: number, bottom: number, y: number, h: number, open = 1.0) =>
    part(new THREE.CylinderGeometry(top, bottom, h, 12, 1, true, open, Math.PI * 2 - 2 * open), M.hairOpen, 0, y, -0.004);
  const hair = v.hair ?? "short";
  if (v.head === "box") {
    // 四角い頭には、四角い髪（上と後ろを包む箱）
    if (hair !== "none") {
      head.add(part(new THREE.BoxGeometry(R * 1.95, R * 0.55, R * 1.95), M.hair, 0, R * 0.8, 0));
      head.add(part(new THREE.BoxGeometry(R * 1.95, R * 1.4, R * 0.35), M.hair, 0, R * 0.25, -R * 0.82));
    }
  } else {
    if (["short", "ponytail", "bun", "spiky"].includes(hair)) head.add(cap(0.012, -0.55));
    if (hair === "buzz") head.add(cap(0.004, -0.4));
    if (hair === "bob" || hair === "long") {
      head.add(cap(0.02, -0.25));
      const len = hair === "long" ? 0.3 : 0.13;
      head.add(skirt(R + 0.02, R + (hair === "long" ? 0.05 : 0.035), -len / 2 + 0.03, len, 0.95));
      head.add(part(new THREE.BoxGeometry(0.17, 0.04, 0.05), M.hair, 0, 0.085, R * 0.72)); // 前髪
    }
    if (hair === "ponytail") {
      head.add(part(new THREE.SphereGeometry(0.03, 6, 4), M.extra, 0, 0.02, -R - 0.005)); // ゴム
      const tail = part(new THREE.CapsuleGeometry(0.035, 0.14, 2, 6), M.hair, 0, -0.06, -R - 0.04);
      tail.rotation.x = 0.35;
      head.add(tail);
    }
    if (hair === "bun") head.add(part(new THREE.IcosahedronGeometry(0.05, 1), M.hair, 0, R * 0.95, -0.05));
    if (hair === "curly") {
      // くせ毛: 小さな角ばった球を頭のまわりに（顔の前はあける）
      for (let i = 0; i < 30; i++) {
        const a = i * 2.399;
        const zf = 1 - ((i + 0.5) / 30) * 1.25;
        const rr = Math.sqrt(Math.max(0, 1 - zf * zf));
        const p = new THREE.Vector3(Math.cos(a) * rr, zf, Math.sin(a) * rr).multiplyScalar(R * 1.1);
        if (p.z > R * 0.5 && p.y < R * 0.45) continue;
        if (p.y < -R * 0.35) continue;
        head.add(part(new THREE.IcosahedronGeometry(0.045, 0), M.hair, p.x, p.y * HEAD.sy + 0.01, p.z - 0.01));
      }
    }
    if (hair === "spiky") {
      for (const [x, z, t] of [[0, 0.04, -0.3], [0.05, 0.0, -0.2], [-0.05, 0.0, -0.2], [0.03, -0.05, 0.2], [-0.03, -0.05, 0.2], [0, 0.07, -0.6]] as const) {
        const c = part(new THREE.ConeGeometry(0.035, 0.09, 4), M.hair, x, R * 1.0, z);
        c.rotation.x = t;
        c.rotation.z = -x * 4;
        head.add(c);
      }
    }
  }

  // 帽子（avatar.ts と同じ形）とバンダナ
  const top = R * HEAD.sy;
  const hat = v.hat ?? "none";
  if (hat === "explorer") {
    head.add(part(new THREE.CylinderGeometry(0.1, 0.126, 0.12, 10), M.hat, 0, top, 0));
    head.add(part(new THREE.CylinderGeometry(0.128, 0.128, 0.03, 10), M.hatDark, 0, top - 0.04, 0));
    head.add(part(new THREE.CylinderGeometry(0.21, 0.22, 0.014, 14), M.hat, 0, top - 0.055, 0));
  }
  if (hat === "cap") {
    const crown = part(new THREE.SphereGeometry(R + 0.014, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), M.hat, 0, 0.03, 0);
    crown.scale.set(1, 0.95, 1.04);
    head.add(crown);
    const visor = part(new THREE.BoxGeometry(0.17, 0.012, 0.11), M.hatDark, 0, 0.04, R + 0.035);
    visor.rotation.x = 0.12;
    head.add(visor);
  }
  if (hat === "beanie") {
    const crown = part(new THREE.SphereGeometry(R + 0.016, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), M.hat, 0, 0.02, 0);
    crown.scale.set(1, 1.15, 1);
    head.add(crown);
    head.add(part(new THREE.CylinderGeometry(R + 0.02, R + 0.022, 0.05, 10), M.hatDark, 0, 0.035, 0));
    head.add(part(new THREE.IcosahedronGeometry(0.035, 0), M.hatDark, 0, 0.02 + (R + 0.016) * 1.15 + 0.02, 0));
  }
  if (hat === "bandana") {
    const b = cap(0.018, -0.35, M.extra);
    head.add(b);
    for (const s of [1, -1]) {
      const knot = part(new THREE.BoxGeometry(0.03, 0.07, 0.015), M.extraDark, s * 0.02, -0.0, -R - 0.02);
      knot.rotation.z = s * 0.5;
      knot.rotation.x = 0.4;
      head.add(knot);
    }
  }

  // 腕。上着は長そで（腕も服の色）
  const sleeveM = v.top === "jacket" ? M.shirt : M.skin;
  for (const side of [1, -1]) {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * SHOULDER.x * W, SHOULDER.y - 0.1, 0);
    shoulder.rotation.z = side * 0.08; // 立っているときの、腕を少し開いた姿（avatar.ts の止まっているときと同じくらい）
    shoulder.add(part(new THREE.IcosahedronGeometry(0.068 * W, 0), M.shirt));
    shoulder.add(limb(0.064 * W, 0.16, M.shirt));
    shoulder.add(limb(0.052 * W, UPPER_ARM + 0.03, sleeveM));
    const elbow = new THREE.Group();
    elbow.position.y = -UPPER_ARM;
    elbow.rotation.x = -0.15;
    shoulder.add(elbow);
    elbow.add(limb(0.048 * W, FOREARM, sleeveM));
    elbow.add(part(new THREE.IcosahedronGeometry(0.055 * W, 0), M.skin, 0, -FOREARM - 0.02, 0));
    spine.add(shoulder);
  }

  // リュック（avatar.ts と同じ形）と肩かけかばん
  if (v.pack) {
    const back = -0.075;
    spine.add(part(new THREE.BoxGeometry(0.3, 0.36, 0.15), M.pack, 0, 0.21, back - 0.075));
    spine.add(part(new THREE.BoxGeometry(0.31, 0.1, 0.16), M.packDark, 0, 0.36, back - 0.078));
    spine.add(part(new THREE.BoxGeometry(0.2, 0.13, 0.05), M.packDark, 0, 0.12, back - 0.17));
    for (const s of [1, -1]) {
      spine.add(part(new THREE.BoxGeometry(0.045, 0.05, 0.2), M.packDark, s * 0.1, 0.45, 0));
      const strap = part(new THREE.BoxGeometry(0.045, 0.3, 0.02), M.packDark, s * 0.1, 0.3, 0.122 * W);
      strap.rotation.x = 0.045;
      spine.add(strap);
    }
  }
  if (v.satchel) {
    // 肩かけかばん: 右の腰に箱、左の肩から斜めにひも
    spine.add(part(new THREE.BoxGeometry(0.06, 0.16, 0.2), M.pack, -0.2 * W, -0.05, 0.02));
    spine.add(part(new THREE.BoxGeometry(0.065, 0.06, 0.205), M.packDark, -0.2 * W, 0.01, 0.02));
    for (const z of [1, -1]) {
      const strap = part(new THREE.BoxGeometry(0.035, 0.62, 0.015), M.packDark, 0.0, 0.2, z * (frontZ(0.2) + 0.012));
      strap.rotation.z = -0.62;
      spine.add(strap);
    }
  }
  return root;
}

// 並べるパターン（今の姿をはじめに、変える所を少しずつ変えた）
export const VARIANTS: Variant[] = [
  { id: "now", name: "1. いまの姿", note: "比べる元。avatar.ts と同じ", hat: "explorer", pack: true },
  { id: "bighead", name: "2. 頭を少し大きく", note: "1 の頭だけ 1.15 倍（6頭身くらい）", headScale: 1.15, hat: "explorer", pack: true },
  {
    id: "round", name: "3. 丸い頭・大きめの目・ほお", note: "顔をやわらかく", head: "round", eyes: "big", cheeks: true, headScale: 1.08,
    colors: { skin: "#efc4a2", hair: "#70452a" },
  },
  {
    id: "vest", name: "4. 調査用のベスト・ボブ", note: "古生物学者らしく（ノート付き）", top: "vest", hair: "bob", satchel: true,
    colors: { skin: "#dda77e", hair: "#1d1a17", shirt: "#ecebe6", pants: "#6b4a2c", pack: "#7a5532" },
  },
  {
    id: "overalls", name: "5. オーバーオール・ポニーテール", note: "作業着らしく", top: "overalls", hair: "ponytail", hat: "cap", cheeks: true,
    colors: { skin: "#f7dcc8", hair: "#a5462a", shirt: "#ecc232", pants: "#3d5a80", hat: "#c2382c", extra: "#c2382c" },
  },
  {
    id: "shorts", name: "6. 半ズボン・くせ毛・バンダナ", note: "身軽な探検家", bottom: "shorts", hair: "curly", hat: "bandana", pack: true,
    colors: { skin: "#7d4e2f", hair: "#1d1a17", shirt: "#e27a26", pants: "#55602f", extra: "#4fa3d9", pack: "#4d6a32" },
  },
  {
    id: "bun", name: "7. おだんご・メガネ・マフラー", note: "研究者らしく", hair: "bun", glasses: true, scarf: true, top: "jacket", eyes: "oval",
    colors: { skin: "#efc4a2", hair: "#3d2718", shirt: "#2c3d6e", pants: "#a3895b", extra: "#c2382c" },
  },
  {
    id: "stocky", name: "8. がっしり・つんつん頭", note: "体を太く", build: "stocky", hair: "spiky", mouth: "open", pack: true,
    colors: { skin: "#a26a43", hair: "#3d2718", shirt: "#c2382c", pants: "#26324d", pack: "#35629a" },
  },
  {
    id: "long", name: "9. ほっそり・長い髪・にっこり目", note: "表情をやさしく", build: "slim", hair: "long", eyes: "happy", cheeks: true,
    colors: { skin: "#dda77e", hair: "#d9b45c", shirt: "#4fa3d9", pants: "#ecebe6" },
  },
  {
    id: "box", name: "10. 四角い頭", note: "マインクラフト寄り（作る遊びと合わせる）", head: "box", hair: "box", mouth: "small", pack: true, hat: "none",
    colors: { skin: "#c48b5f", hair: "#3d2718", shirt: "#5d7838" },
  },
];
