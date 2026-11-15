// 世界に置いてある「見つけるもの」（2026-11-15）。歩き回る理由を作る（オーナー「何をしたらよいか分からない」「ワールドを楽しめるのがいい」）。
// 近づくと短いカードが出て、見つけた種類がブラウザに残る。学びは、読ませるのではなく、歩いて出会う形で入れる。
// 形は、プログラムで作った簡単なもの（骨・足跡・古い巣・木のやに・カメ）。恐竜のような3Dモデルは使っていない。
//
// カメが恐竜の時代の水辺にいたことは、**出典を確かめていない**（広く知られているが、docs に出典が無い）。図鑑に入れる前に確かめる

import * as THREE from "three";
import type { Flora } from "../flora";
import { heightAt, waterDepthAt, wetnessAt } from "../world/land";

export type FindKind = "bones" | "tracks" | "oldnest" | "amber" | "turtle";
// 文は「この世界で生きるのに役立つこと」にした（2026-11-15。オーナー「化石の話より、ゲームにつながる情報がいい」）。
// 最初は化石の豆知識（化石になるのはごく一部・琥珀から恐竜はよみがえらない、など）を書いていた。そちらは図鑑に任せる。
// どれも、このゲームの中で本当にそうなっていること（数字は main.ts・herd.ts・player.ts）
export const FIND_TEXT: Record<FindKind, { name: string; lines: string[] }> = {
  bones: {
    name: "骨",
    lines: ["ここで、だれかが食べられた。近くに肉食の恐竜がいるかもしれない。", "肉食の恐竜なら、倒れた恐竜のにおいを遠くから感じて、歩いて探しに行ける。"],
  },
  tracks: {
    name: "足跡",
    lines: ["水を飲みに通った足跡。どの恐竜も、のどがかわくと水辺へ来る。", "草食は水辺でおそわれやすい。肉食は、水辺で待ちぶせできる。"],
  },
  oldnest: {
    name: "古い巣",
    lines: ["水から離れた、開けた所の巣。こういう所は、卵がかえりやすい。", "水辺の巣は雨で流され、森の奥の巣は卵を食べられやすい。"],
  },
  amber: {
    name: "やにの出る針葉樹",
    lines: ["針葉樹の葉は、エドモントサウルスやトリケラトプスの食べ物になる。", "食べられる植物は、恐竜の種ごとにちがう。近づいて E が出れば、食べられる。"],
  },
  turtle: {
    name: "カメ",
    lines: ["カメのいる浅い水辺。浅い所なら、歩いて水に入れる。", "深い水には入れない。追われたときの逃げ道にはならないので、気をつける。"],
  },
};
export const FIND_KINDS = Object.keys(FIND_TEXT) as FindKind[];
const STORE = "dinova.finds";

type Find = { kind: FindKind; x: number; z: number; object: THREE.Object3D; marker: THREE.Sprite; found: boolean };

function seeded(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const mat = (color: number, rough = 0.9) => new THREE.MeshStandardMaterial({ color, roughness: rough });

function build(kind: FindKind): THREE.Group {
  const g = new THREE.Group();
  if (kind === "bones") {
    const bone = mat(0xe4dcc6, 0.7);
    // あばら骨が、地面から弓なりに出ている
    for (let k = 0; k < 6; k++) {
      const rib = new THREE.Mesh(new THREE.TorusGeometry(0.75 - k * 0.05, 0.05, 6, 12, Math.PI), bone);
      rib.position.set(0, -0.05, k * 0.36 - 0.9);
      g.add(rib);
    }
    const spine = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 2.4, 6), bone);
    spine.rotation.x = Math.PI / 2;
    spine.position.y = 0.7;
    g.add(spine);
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.34, 10, 8), bone);
    skull.scale.set(0.8, 0.7, 1.5);
    skull.position.set(0.1, 0.18, 1.6);
    g.add(skull);
  } else if (kind === "tracks") {
    const mud = mat(0x2e2619, 1);
    // 三本指の足跡が、左右交互に続く
    for (let k = 0; k < 7; k++) {
      const print = new THREE.Group();
      for (const a of [-0.5, 0, 0.5]) {
        const toe = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.03, 0.5), mud);
        toe.rotation.y = a;
        toe.position.set(Math.sin(a) * 0.22, 0, Math.cos(a) * 0.22);
        print.add(toe);
      }
      print.position.set(k % 2 ? 0.45 : -0.45, 0.03, k * 1.25 - 3.7);
      g.add(print);
    }
  } else if (kind === "oldnest") {
    const mound = new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.26, 8, 18), mat(0x57452f, 1));
    mound.rotation.x = Math.PI / 2;
    g.add(mound);
    // 割れた卵のから
    for (let k = 0; k < 4; k++) {
      const shell = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 6, 0, Math.PI * 2, Math.PI * 0.45, Math.PI * 0.55), mat(0xd9cfb6, 0.8));
      (shell.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
      shell.position.set(Math.cos(k * 1.7) * 0.4, 0.14, Math.sin(k * 1.7) * 0.4);
      shell.rotation.set(0.3 * k, k, 0.2);
      g.add(shell);
    }
  } else if (kind === "amber") {
    // 幹に付いた、やにのかたまり（少し光って見える）
    const m = new THREE.MeshStandardMaterial({ color: 0xe8920c, roughness: 0.15, emissive: 0x7a3c00, emissiveIntensity: 0.9, transparent: true, opacity: 0.9 });
    for (const [x, y, s] of [[0, 1.7, 0.2], [0.06, 1.42, 0.13], [-0.05, 1.18, 0.09]]) {
      const drop = new THREE.Mesh(new THREE.IcosahedronGeometry(s, 1), m);
      drop.scale.y = 1.5;
      drop.position.set(x, y, 0);
      g.add(drop);
    }
  } else {
    const shell = new THREE.Mesh(new THREE.SphereGeometry(0.34, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat(0x3d4a2c, 0.6));
    shell.scale.set(1, 0.6, 1.25);
    shell.position.y = 0.08;
    g.add(shell);
    const skin = mat(0x5b5a3a, 0.8);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), skin);
    head.position.set(0, 0.12, 0.48);
    g.add(head);
    for (const [x, z] of [[0.28, 0.25], [-0.28, 0.25], [0.28, -0.25], [-0.28, -0.25]]) {
      const leg = new THREE.Mesh(new THREE.SphereGeometry(0.09, 6, 5), skin);
      leg.position.set(x, 0.05, z);
      g.add(leg);
    }
  }
  g.traverse((o) => (o.castShadow = o.receiveShadow = true));
  return g;
}

// まだ見つけていないものの上に出す、小さな光（「何かある」と気づけるように）
function glowTexture(): THREE.Texture {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "rgba(255,240,190,1)");
  g.addColorStop(0.25, "rgba(255,210,120,0.55)");
  g.addColorStop(1, "rgba(255,200,100,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

export function createFinds(scene: THREE.Scene, flora: Flora) {
  const finds: Find[] = [];
  const glow = new THREE.SpriteMaterial({ map: glowTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  let known = new Set<FindKind>();
  try {
    known = new Set(JSON.parse(localStorage.getItem(STORE) ?? "[]") as FindKind[]);
  } catch {
    // 覚えていなくても遊べる
  }

  function place(kind: FindKind, x: number, z: number, yaw: number) {
    const object = build(kind);
    object.position.set(x, heightAt(x, z), z);
    object.rotation.y = yaw;
    const marker = new THREE.Sprite(glow);
    marker.position.set(x, heightAt(x, z) + (kind === "amber" ? 2.6 : 1.5), z);
    scene.add(object, marker);
    finds.push({ kind, x, z, object, marker, found: false });
  }

  // 置く場所は、決まった乱数で選ぶ（毎回同じ場所にある）。始める所の近くにも、最初から2つ
  const rnd = seeded(20261115);
  const spots: [FindKind, number, number][] = [["tracks", 128, -2], ["bones", 150, 34]];
  for (let k = 0; k < 400 && spots.length < 34; k++) {
    const kind = FIND_KINDS[spots.length % FIND_KINDS.length];
    const x = (rnd() - 0.5) * 860;
    const z = (rnd() - 0.5) * 860;
    if (waterDepthAt(x, z) > 0 || heightAt(x, z) < 0.25) continue;
    const wet = wetnessAt(x, z);
    // カメと足跡は水辺、骨は水辺に近い所、古い巣は水から離れた所
    if ((kind === "turtle" || kind === "tracks") && wet < 0.45) continue;
    if (kind === "oldnest" && wet > 0.1) continue;
    if (spots.some(([, sx, sz]) => Math.hypot(sx - x, sz - z) < 55)) continue;
    spots.push([kind, x, z]);
  }
  for (const [kind, x, z] of spots) {
    if (kind === "amber") {
      // 近くの針葉樹の幹に付ける。木が無ければ置かない
      const tree = flora.nearestPlant(x, z, 40, ["conifer"]);
      if (tree) place(kind, tree.x + 0.55, tree.z, rnd() * 6.28);
      continue;
    }
    place(kind, x, z, rnd() * Math.PI * 2);
  }

  let t = 0;
  return {
    // 毎フレーム: 光をゆっくり明滅させる。pos から reach（m）以内に、まだ見つけていないものがあれば、見つけたことにして返す
    update(dt: number, pos: THREE.Vector2, reach: number): { kind: FindKind; first: boolean } | null {
      t += dt;
      let hit: { kind: FindKind; first: boolean } | null = null;
      for (const f of finds) {
        if (f.found) continue;
        const d = Math.hypot(f.x - pos.x, f.z - pos.y);
        // 光は、遠く（120m より先）では出さない。近いほど小さく
        f.marker.visible = d < 120;
        const s = (0.5 + 0.12 * Math.sin(t * 2.2 + f.x)) * Math.min(1.6, 0.5 + d / 40);
        f.marker.scale.setScalar(s);
        if (d < reach && !hit) {
          f.found = true;
          f.marker.visible = false;
          const first = !known.has(f.kind);
          known.add(f.kind);
          try {
            localStorage.setItem(STORE, JSON.stringify([...known]));
          } catch {
            // 覚えられなくても遊べる
          }
          hit = { kind: f.kind, first };
        }
      }
      return hit;
    },
    get known() {
      return known.size;
    },
    total: FIND_KINDS.length,
  };
}
