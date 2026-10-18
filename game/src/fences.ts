import * as THREE from "three";
import { CELL, GRID, cellKey, cornerPos, type Cell } from "./grid";
import { heightAt } from "./terrain";
import { isWaterCell } from "./water";

// 柵の1区間（マス目の1辺）。
// "h" は x の向きに伸びる辺（z = j の線上で、x は i から i+1 まで）。
// "v" は z の向きに伸びる辺（x = i の線上で、z は j から j+1 まで）
export type EdgeKey = string;
export const edgeKey = (dir: "h" | "v", i: number, j: number): EdgeKey => `${dir}:${i}:${j}`;

const FENCE_HEIGHT = 3.5; // トリケラトプスの背中（約3.4m）より少し高く

export class FenceSystem {
  readonly edges = new Set<EdgeKey>();
  readonly group = new THREE.Group();
  private meshes = new Map<EdgeKey, THREE.Object3D>();
  // どのマスがどの区画に入っているか（区画の番号）。柵で囲まれていないマスは入っていない
  regionOf = new Map<string, number>();
  regions: Cell[][] = [];
  // 区画ごとに、水のマスがあるか（恐竜が水を飲めるか）
  regionHasWater: boolean[] = [];
  // 柵が変わるたびに1つ増える番号。恐竜は、道を決めたときの番号と違えば道を計算し直す
  // （古い道のままだと、あとから置いた柵をすり抜けてしまった）
  version = 0;

  // 柵の見た目は全部の区間で同じなので、形と色を1つずつ作って使い回す（メモリと読み込みの節約）
  // 柱は地面に 0.6m 埋める（坂の低い側で、柱の下にすき間が見えないように）
  private postGeo = new THREE.BoxGeometry(0.35, FENCE_HEIGHT + 0.6, 0.35);
  // 横木は長さ 1 で作り、坂に合わせて区間ごとに伸ばす
  private railGeo = new THREE.BoxGeometry(1, 0.25, 0.15);
  private woodMat = new THREE.MeshStandardMaterial({ color: 0x7a5a3a, roughness: 0.9 });

  add(key: EdgeKey) {
    if (this.edges.has(key)) return;
    this.edges.add(key);
    const [dir, si, sj] = key.split(":");
    const i = Number(si);
    const j = Number(sj);
    const seg = new THREE.Group();
    const a = cornerPos(i, j);
    const b = dir === "h" ? cornerPos(i + 1, j) : cornerPos(i, j + 1);
    // 柱の根元の高さ。地形に合わせるので、両端で高さが違う
    const ya = heightAt(a.x, a.z);
    const yb = heightAt(b.x, b.z);
    seg.position.set(a.x, 0, a.z);
    // "v" は z の向きに伸びるので、x の向きに作った横木を 90 度回す
    if (dir === "v") seg.rotation.y = -Math.PI / 2;
    for (const [x, y] of [[0, ya], [CELL, yb]]) {
      const post = new THREE.Mesh(this.postGeo, this.woodMat);
      post.position.set(x, y + FENCE_HEIGHT / 2 - 0.3, 0);
      seg.add(post);
    }
    // 横木は、両端の柱の同じ高さどうしを斜めにつなぐ（坂に沿わせる）
    const tilt = Math.atan2(yb - ya, CELL);
    const length = Math.hypot(CELL, yb - ya);
    for (const off of [1.2, 2.4, 3.3]) {
      const rail = new THREE.Mesh(this.railGeo, this.woodMat);
      rail.position.set(CELL / 2, (ya + yb) / 2 + off, 0);
      rail.rotation.z = tilt;
      rail.scale.x = length;
      seg.add(rail);
    }
    seg.traverse((o) => (o.castShadow = o.receiveShadow = true));
    seg.userData.edge = key;
    this.group.add(seg);
    this.meshes.set(key, seg);
  }

  remove(key: EdgeKey) {
    const m = this.meshes.get(key);
    if (!m) return;
    this.group.remove(m);
    this.meshes.delete(key);
    this.edges.delete(key);
  }

  // マスからとなりのマスへ、柵にさえぎられずに行けるか
  private open(c: Cell, di: number, dj: number): boolean {
    if (di === 1) return !this.edges.has(edgeKey("v", c.i + 1, c.j));
    if (di === -1) return !this.edges.has(edgeKey("v", c.i, c.j));
    if (dj === 1) return !this.edges.has(edgeKey("h", c.i, c.j + 1));
    return !this.edges.has(edgeKey("h", c.i, c.j));
  }

  // 柵だけを見たとなりのマス。区画の判定に使う（水のマスも区画に含めないと、区画の中の池が別の区画に数えられてしまう）
  neighbors(c: Cell): Cell[] {
    const out: Cell[] = [];
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const n = { i: c.i + di, j: c.j + dj };
      if (n.i < 0 || n.j < 0 || n.i >= GRID || n.j >= GRID) continue;
      if (this.open(c, di, dj)) out.push(n);
    }
    return out;
  }

  // 恐竜が歩いて入れるとなりのマス（柵が無く、水でもない）。道のりや、まっすぐ歩けるかの判定に使う
  walkNeighbors(c: Cell): Cell[] {
    return this.neighbors(c).filter((n) => !isWaterCell(n));
  }

  // 区画を数え直す。地図のふちから柵を越えずに行けるマスを「外」として塗り、
  // 塗れずに残ったマスを、つながりごとに1つの区画とする（塗りつぶしは幅優先探索）
  updateRegions() {
    this.version++;
    const outside = new Set<string>();
    const queue: Cell[] = [];
    for (let k = 0; k < GRID; k++) {
      // 地図のふちのマスで、外側の辺に柵が無ければ外とつながっている
      const starts: [Cell, boolean][] = [
        [{ i: 0, j: k }, !this.edges.has(edgeKey("v", 0, k))],
        [{ i: GRID - 1, j: k }, !this.edges.has(edgeKey("v", GRID, k))],
        [{ i: k, j: 0 }, !this.edges.has(edgeKey("h", k, 0))],
        [{ i: k, j: GRID - 1 }, !this.edges.has(edgeKey("h", k, GRID))],
      ];
      for (const [c, ok] of starts) {
        if (ok && !outside.has(cellKey(c))) {
          outside.add(cellKey(c));
          queue.push(c);
        }
      }
    }
    while (queue.length) {
      const c = queue.shift()!;
      for (const n of this.neighbors(c)) {
        if (!outside.has(cellKey(n))) {
          outside.add(cellKey(n));
          queue.push(n);
        }
      }
    }
    this.regionOf = new Map();
    this.regions = [];
    for (let i = 0; i < GRID; i++) {
      for (let j = 0; j < GRID; j++) {
        const start = { i, j };
        if (outside.has(cellKey(start)) || this.regionOf.has(cellKey(start))) continue;
        const id = this.regions.length;
        const cells: Cell[] = [start];
        this.regionOf.set(cellKey(start), id);
        for (let q = 0; q < cells.length; q++) {
          for (const n of this.neighbors(cells[q])) {
            if (!this.regionOf.has(cellKey(n))) {
              this.regionOf.set(cellKey(n), id);
              cells.push(n);
            }
          }
        }
        this.regions.push(cells);
      }
    }
    this.regionHasWater = this.regions.map((cells) => cells.some(isWaterCell));
  }

  // 同じ区画の中で、from から to までマスをたどる道（幅優先探索。区画の形がへこんでいても柵をすり抜けない。水のマスは通らない）
  path(from: Cell, to: Cell): Cell[] {
    const prev = new Map<string, Cell | null>([[cellKey(from), null]]);
    const queue: Cell[] = [from];
    while (queue.length) {
      const c = queue.shift()!;
      if (c.i === to.i && c.j === to.j) break;
      for (const n of this.walkNeighbors(c)) {
        if (!prev.has(cellKey(n))) {
          prev.set(cellKey(n), c);
          queue.push(n);
        }
      }
    }
    if (!prev.has(cellKey(to))) return [];
    const out: Cell[] = [];
    for (let c: Cell | null = to; c; c = prev.get(cellKey(c)) ?? null) out.unshift(c);
    return out;
  }

  // from から歩いて行ける、いちばん近い水辺のマス（柵をはさまずに水のマスととなり合う陸のマス）と、その水のマス。
  // 幅優先探索なので、最初に見つかったものが一番近い。見つからなければ null（区画に水が無い・水まで行けない）
  nearestShore(from: Cell): { shore: Cell; water: Cell } | null {
    const seen = new Set<string>([cellKey(from)]);
    const queue: Cell[] = [from];
    while (queue.length) {
      const c = queue.shift()!;
      const water = this.neighbors(c).find(isWaterCell);
      if (water) return { shore: c, water };
      for (const n of this.walkNeighbors(c)) {
        if (!seen.has(cellKey(n))) {
          seen.add(cellKey(n));
          queue.push(n);
        }
      }
    }
    return null;
  }
}
