// ごちそうの茂み（2026-11-29）。オーナー「草食は草を食べているばっかりで、おもしろみがない」。
// ふつうの植物は、どこでも少しずつ食べられて、危なくない。だから「食べる」に選ぶことが無かった。
// ごちそうは、食べると一気に育つが、危ない所にしか生えていない（ティラノのなわばりの近く・水辺・森の奥）。
// 「安全に少しずつ食べる」か「危険を承知で取りに行く」かを、毎回選ぶ遊びにする。
// 遠くからでも見える光の柱を立てる。食べると消え、3分たつと また実る。
// 形はプログラムで作った簡単なもの（実をたくさん付けた低い茂み）。どの植物かは決めていない（ゲームのための想像）

import * as THREE from "three";
import { heightAt, waterDepthAt, wetnessAt } from "../world/land";

export const FEAST_REGROW = 180; // 食べてから、また実るまでの秒
export const FEAST_GROW = 0.4; // 1回で育つ量（player.ts の grow に渡す。おなか 0.4 回ぶん）
export const FEAST_FOOD = 0.5; // 1回で満ちる おなか
export const FEAST_EAT_SECONDS = 5; // 食べている間（動けない）

type Patch = { x: number; z: number; group: THREE.Group; beam: THREE.Mesh; left: number };

function seeded(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 実をたくさん付けた低い茂み
function build(rnd: () => number): THREE.Group {
  const g = new THREE.Group();
  const leaf = new THREE.MeshStandardMaterial({ color: 0x6fae3a, roughness: 0.8 });
  const berry = new THREE.MeshStandardMaterial({ color: 0xe0502a, roughness: 0.35, emissive: 0x6a1500, emissiveIntensity: 0.6 });
  for (let k = 0; k < 7; k++) {
    const a = rnd() * Math.PI * 2;
    const r = 0.4 + rnd() * 1.1;
    const s = 0.6 + rnd() * 0.5;
    const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(s, 1), leaf);
    bush.scale.y = 0.7;
    bush.position.set(Math.cos(a) * r, s * 0.5, Math.sin(a) * r);
    g.add(bush);
    for (let j = 0; j < 6; j++) {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), berry);
      const u = rnd() * Math.PI * 2;
      const v = rnd() * 0.9;
      b.position.set(bush.position.x + Math.cos(u) * s * Math.cos(v), bush.position.y + Math.sin(v) * s * 0.7, bush.position.z + Math.sin(u) * s * Math.cos(v));
      g.add(b);
    }
  }
  g.traverse((o) => (o.castShadow = o.receiveShadow = true));
  return g;
}

export function createFeasts(scene: THREE.Scene, opts: { dangers: { x: number; z: number }[]; start: { x: number; z: number } }) {
  const patches: Patch[] = [];
  // 遠くから見える光の柱（上へ行くほど薄く）
  const beamMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 } },
    vertexShader: "varying float vY; void main(){ vY = uv.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
    fragmentShader:
      "uniform float uTime; varying float vY; void main(){ float a = (1.0 - vY) * (0.35 + 0.1 * sin(uTime * 2.0)); gl_FragColor = vec4(1.0, 0.72, 0.3, a); }",
    side: THREE.DoubleSide,
  });
  const beamGeo = new THREE.CylinderGeometry(0.5, 0.9, 26, 12, 1, true);
  beamGeo.translate(0, 13, 0);

  function place(x: number, z: number, rnd: () => number) {
    const group = build(rnd);
    const y = heightAt(x, z);
    group.position.set(x, y, z);
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.set(x, y, z);
    scene.add(group, beam);
    patches.push({ x, z, group, beam, left: 0 });
  }

  // 置き場所（毎回同じ）: 危ない所のまわり（ティラノのなわばり）に6つ、水辺に4つ、森の奥や遠くに4つ。
  // 始める所から 70m 以内には置かない（取りに行く道のりも遊びにする）
  const rnd = seeded(20261129);
  const ok = (x: number, z: number) =>
    waterDepthAt(x, z) <= 0 && heightAt(x, z) > 0.2 && Math.hypot(x - opts.start.x, z - opts.start.z) > 70 && !patches.some((p) => Math.hypot(p.x - x, p.z - z) < 45);
  for (const d of opts.dangers) {
    let n = 0;
    for (let k = 0; k < 80 && n < 3; k++) {
      const a = rnd() * Math.PI * 2;
      const r = 25 + rnd() * 70;
      const x = d.x + Math.cos(a) * r;
      const z = d.z + Math.sin(a) * r;
      if (!ok(x, z)) continue;
      place(x, z, rnd);
      n++;
    }
  }
  let wet = 0;
  let far = 0;
  for (let k = 0; k < 600 && (wet < 4 || far < 4); k++) {
    const x = (rnd() - 0.5) * 820;
    const z = (rnd() - 0.5) * 820;
    if (!ok(x, z)) continue;
    const w = wetnessAt(x, z);
    if (w > 0.45 && wet < 4) {
      place(x, z, rnd);
      wet++;
    } else if (w < 0.1 && Math.hypot(x - opts.start.x, z - opts.start.z) > 160 && far < 4) {
      place(x, z, rnd);
      far++;
    }
  }

  let t = 0;
  return {
    patches,
    update(dt: number) {
      t += dt;
      beamMat.uniforms.uTime.value = t;
      for (const p of patches) {
        if (p.left <= 0) continue;
        p.left -= dt;
        if (p.left <= 0) p.group.visible = p.beam.visible = true;
      }
    },
    // 口の届く所に、実っているごちそうがあれば返す
    near(x: number, z: number, reach: number): Patch | null {
      for (const p of patches) if (p.left <= 0 && Math.hypot(p.x - x, p.z - z) < reach) return p;
      return null;
    },
    eat(p: Patch) {
      p.left = FEAST_REGROW;
      p.group.visible = p.beam.visible = false;
    },
    // いちばん近い、実っているごちそう（目標の知らせ用）
    nearest(x: number, z: number): { d: number; p: Patch } | null {
      let best: { d: number; p: Patch } | null = null;
      for (const p of patches) {
        if (p.left > 0) continue;
        const d = Math.hypot(p.x - x, p.z - z);
        if (!best || d < best.d) best = { d, p };
      }
      return best;
    },
  };
}
export type Feasts = ReturnType<typeof createFeasts>;
