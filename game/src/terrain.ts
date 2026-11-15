// 地形の見た目（2026-10-25 に作り直した）。高さや色の数式は world/land.ts、ここはそれを描くだけ。
// 前は地図の広さぶんの1枚の板を作っていたので、地図の外には何も無く、まわりに作り物の景色を置いていた（オーナーの感想「いかにもちゃっちい」）。
// 今は、カメラのまわりだけを、近くは細かく・遠くは粗い塊（四分木）に分けて、その場で作る。どこまで動いても、同じ数式の同じ大地が続く。
// 塊の中身（頂点の高さ・色・向き）は Web Worker（terrain-worker.ts）が作る。画面の処理と同じスレッドで作ると、カメラを動かすたびに引っかかるため

import * as THREE from "three";
import { currentFieldId } from "./world/fields";
import { createGroundMaterial } from "./ground-material";
import { heightAt } from "./world/land";
import type { TileRequest, TileResult } from "./terrain-worker";

// 柵・恐竜・植物の足元は、今までどおり terrain.ts から読む（数式は land.ts にある）
export { heightAt };

// 四分木のいちばん大きな塊（m）。真ん中から ±8km。霧で真っ白になる距離（main.ts）より十分に遠い
const ROOT = 16384;
// いちばん小さな塊（m）。64 に分けるので、頂点の間かくは 1m（前の地形の真ん中と同じ細かさ）
const MIN = 64;
// 塊の大きさを、カメラからの距離の 1/2 以下にする（遠いほど大きく粗い塊）。
// 1/3 にすると、塊が約500個（描画命令も約500回）になったので 1/2 にした
const Q = 2;
// 塊を何等分するか。小さな塊は細かく、大きな塊（遠く）は粗く
const segsFor = (size: number) => (size <= 128 ? 64 : 32);

// 三角形のつなぎ方は、同じ分け方の塊どうしで同じなので使い回す
const indexCache = new Map<number, THREE.BufferAttribute>();
function indexFor(segs: number): THREE.BufferAttribute {
  let idx = indexCache.get(segs);
  if (idx) return idx;
  const n = segs + 1;
  const out: number[] = [];
  for (let j = 0; j < segs; j++) {
    for (let i = 0; i < segs; i++) {
      const a = j * n + i;
      // 上（y の正）から見て表になる向き
      out.push(a, a + n, a + 1, a + 1, a + n, a + n + 1);
    }
  }
  // すそ: ふちの頂点と、その下の頂点をつなぐ帯。外からも内からも見えるよう、表と裏の両方の三角形を作る
  const edge: number[] = [];
  for (let i = 0; i < segs; i++) edge.push(i);
  for (let j = 0; j < segs; j++) edge.push(j * n + segs);
  for (let i = segs; i > 0; i--) edge.push(segs * n + i);
  for (let j = segs; j > 0; j--) edge.push(j * n);
  const base = n * n;
  for (let k = 0; k < edge.length; k++) {
    const a = edge[k];
    const b = edge[(k + 1) % edge.length];
    const sa = base + k;
    const sb = base + ((k + 1) % edge.length);
    out.push(a, sa, b, b, sa, sb, a, b, sa, b, sb, sa);
  }
  idx = new THREE.BufferAttribute(new Uint32Array(out), 1);
  indexCache.set(segs, idx);
  return idx;
}

type Tile = { key: string; x0: number; z0: number; size: number; segs: number; mesh: THREE.Mesh | null; pending: boolean; used: number };

export type Terrain = ReturnType<typeof createTerrain>;

// waterMaterial: 渡すと、水のある塊に、同じ形（頂点）を使った水面のメッシュを足す（game/water.ts。2026-11-15）。
// 水の材質は、頂点の高さを水面にそろえ、もとの高さとの差（＝水の深さ）で色と透け方を決める。
// 1枚の大きな板（water.ts）では、どこが浅いかが分からず、岸がくっきり切れて「地面に置いた板」に見えたため
export function createTerrain(opts: { waterMaterial?: THREE.Material; waterY?: number } = {}) {
  const group = new THREE.Group();
  // 地面の写真の素材を貼るかは、フィールドで決まる（ground-material.ts）
  const material = createGroundMaterial();
  const tiles = new Map<string, Tile>();
  const byId = new Map<number, Tile>();
  let nextId = 1;
  let shown: Tile[] = [];
  let desired: Tile[] = [];
  const lastCam = new THREE.Vector3(Infinity, 0, 0);
  let frame = 0;

  // Worker は、パソコンの CPU の数に合わせて 1〜3 本
  const workerCount = Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 2) - 1));
  const workers: { w: Worker; busy: number }[] = [];
  for (let k = 0; k < workerCount; k++) {
    const w = new Worker(new URL("./terrain-worker.ts", import.meta.url), { type: "module" });
    const slot = { w, busy: 0 };
    w.onmessage = (e: MessageEvent<TileResult>) => {
      slot.busy--;
      receive(e.data);
      pump();
    };
    workers.push(slot);
  }
  // まだ作っていない塊の順番待ち（近い＝小さい塊から）
  let queue: Tile[] = [];
  function pump() {
    for (const slot of workers) {
      // 1本の Worker に2つまで渡しておく（受け渡しの待ち時間を埋めるため）
      while (slot.busy < 2 && queue.length) {
        const t = queue.shift()!;
        if (t.mesh || !t.pending) continue;
        const req: TileRequest = { id: nextId, x0: t.x0, z0: t.z0, size: t.size, segs: t.segs, field: currentFieldId() };
        byId.set(nextId++, t);
        slot.w.postMessage(req);
        slot.busy++;
      }
    }
  }
  function receive(r: TileResult) {
    const t = byId.get(r.id);
    byId.delete(r.id);
    if (!t) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(r.positions, 3));
    geo.setAttribute("normal", new THREE.BufferAttribute(r.normals, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(r.colors, 3));
    if (r.layers) geo.setAttribute("aLayers", new THREE.BufferAttribute(r.layers, 4));
    geo.setIndex(indexFor(t.segs));
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, material);
    mesh.receiveShadow = true;
    mesh.visible = false;
    mesh.matrixAutoUpdate = false; // 動かさないので、毎フレーム行列を計算し直さない
    if (opts.waterMaterial) {
      // 水面より低い頂点が1つでもある塊だけ（すその頂点は下へずらしてあるので数えない）
      const n = (t.segs + 1) ** 2;
      const wy = opts.waterY ?? 0;
      let wet = false;
      for (let k = 0; k < n && !wet; k++) wet = r.positions[k * 3 + 1] < wy;
      if (wet) {
        const water = new THREE.Mesh(geo, opts.waterMaterial);
        water.matrixAutoUpdate = false;
        water.renderOrder = 1; // 地面や植物のあとに描く（透ける物は不透明な物のあと）
        mesh.add(water); // 親（地面）を隠すと一緒に隠れる
      }
    }
    group.add(mesh);
    t.mesh = mesh;
    t.pending = false;
    trySwap();
  }

  // 欲しい塊が全部そろったら、見せる塊を入れかえる（そろう前に入れかえると、作っていない所が穴になるため）
  function trySwap() {
    if (!desired.length || desired.some((t) => !t.mesh)) return;
    for (const t of shown) t.mesh!.visible = false;
    for (const t of desired) t.mesh!.visible = true;
    shown = desired;
    evict();
  }

  // 使っていない塊が多くなったら、古いものから捨てる（GPU のメモリを使いすぎないように）
  function evict() {
    if (tiles.size < 700) return;
    const keep = new Set([...shown, ...desired]);
    const old = [...tiles.values()].filter((t) => !keep.has(t) && !t.pending).sort((a, b) => a.used - b.used);
    for (const t of old.slice(0, tiles.size - 500)) {
      if (t.mesh) {
        group.remove(t.mesh);
        t.mesh.geometry.dispose();
      }
      tiles.delete(t.key);
    }
  }

  // カメラの位置から、欲しい塊の一覧を作る（四分木を、カメラに近い塊ほど細かく分ける）
  function plan(cam: THREE.Vector3): Tile[] {
    const out: Tile[] = [];
    // 地面の高さはだいたい 0〜80m（西の山地）。カメラが高いほど、どの塊も遠くなる
    const dy = Math.max(0, cam.y - 20);
    const visit = (x0: number, z0: number, size: number) => {
      const dx = Math.max(x0 - cam.x, 0, cam.x - (x0 + size));
      const dz = Math.max(z0 - cam.z, 0, cam.z - (z0 + size));
      const d = Math.hypot(dx, dy, dz);
      if (size > MIN && size > d / Q) {
        const h = size / 2;
        visit(x0, z0, h);
        visit(x0 + h, z0, h);
        visit(x0, z0 + h, h);
        visit(x0 + h, z0 + h, h);
        return;
      }
      const key = `${size}:${x0}:${z0}`;
      let t = tiles.get(key);
      if (!t) {
        t = { key, x0, z0, size, segs: segsFor(size), mesh: null, pending: false, used: 0 };
        tiles.set(key, t);
      }
      t.used = frame;
      out.push(t);
    };
    visit(-ROOT / 2, -ROOT / 2, ROOT);
    return out;
  }

  return {
    group,
    // 毎フレーム呼ぶ。カメラが 12m 以上動いたときだけ、欲しい塊を考え直す
    update(camera: THREE.Camera) {
      frame++;
      if (camera.position.distanceToSquared(lastCam) < 144) return;
      lastCam.copy(camera.position);
      desired = plan(camera.position);
      const missing = desired.filter((t) => !t.mesh);
      for (const t of missing) t.pending = true;
      queue = missing.sort((a, b) => a.size - b.size);
      pump();
      trySwap();
    },
    // 最初の塊がそろったか（そろう前は地面が無く、水面だけが見えてしまうので、main.ts が水面を隠す）
    get ready(): boolean {
      return shown.length > 0;
    },
    // 見せている塊の数・作りかけの数（確かめる用）
    stats() {
      return { shown: shown.length, desired: desired.length, cached: tiles.size, queued: queue.length, workers: workerCount };
    },
    // マウスの光線が地面に当たる所。塊の形ではなく数式の高さで探す（塊は遠いほど粗く、見えていない作りかけの塊もあるため）
    pick(ray: THREE.Ray, maxDist = 3000): THREE.Vector3 | null {
      const p = new THREE.Vector3();
      let t = 0;
      let prev = 0;
      for (let k = 0; k < 400 && t < maxDist; k++) {
        ray.at(t, p);
        const gap = p.y - heightAt(p.x, p.z);
        if (gap < 0) {
          // 通り過ぎたので、前の点との間を半分ずつ詰める
          let lo = prev;
          let hi = t;
          for (let b = 0; b < 20; b++) {
            const mid = (lo + hi) / 2;
            ray.at(mid, p);
            if (p.y - heightAt(p.x, p.z) < 0) hi = mid;
            else lo = mid;
          }
          return ray.at(hi, p);
        }
        prev = t;
        // 地面からの高さの半分ずつ進む（急な坂でも、地面を飛び越さないように）。近いときは 0.25m ずつ
        t += Math.max(0.25, gap * 0.5);
      }
      return null;
    },
  };
}
