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
const RAILS = [1.2, 2.4, 3.3]; // 横木の高さ（柱の根元から m）

// 同じ形の部品（柱か横木）を、1区間あたり per 個ずつまとめて描くインスタンス描画。
// 前は1区間を柱2本・横木3本の別々の Mesh で作っていたので、区画4つ（138区間）で Mesh が 690 個になり、
// 影の分と合わせて1フレームに約1,400回の描画命令を出していた。これが CPU の時間の大半だった（docs/performance.md）。
// 区間の並びは、消すときに最後の区間を空いた所へ移して詰める（並び順は見た目に関係ないため）
class Parts {
  mesh: THREE.InstancedMesh;
  private geo: THREE.BufferGeometry;
  private mat: THREE.Material;
  private per: number; // 1区間あたりの部品の数
  private group: THREE.Group;
  constructor(geo: THREE.BufferGeometry, mat: THREE.Material, per: number, group: THREE.Group) {
    this.geo = geo;
    this.mat = mat;
    this.per = per;
    this.group = group;
    this.mesh = this.make(64);
  }
  private make(segments: number) {
    const m = new THREE.InstancedMesh(this.geo, this.mat, segments * this.per);
    m.castShadow = m.receiveShadow = true;
    m.count = 0;
    this.group.add(m);
    return m;
  }
  // k 番目の区間の部品の行列を入れる。入りきらなければ、2倍の大きさで作り直して写す
  set(k: number, matrices: THREE.Matrix4[]) {
    if ((k + 1) * this.per > this.mesh.instanceMatrix.count) {
      const old = this.mesh;
      this.mesh = this.make(Math.ceil(old.instanceMatrix.count / this.per) * 2);
      this.mesh.instanceMatrix.array.set(old.instanceMatrix.array);
      this.group.remove(old);
      old.dispose();
    }
    matrices.forEach((m, n) => this.mesh.setMatrixAt(k * this.per + n, m));
    this.changed(Math.max(this.mesh.count, (k + 1) * this.per));
  }
  // from 番目の区間の部品を to 番目へ写す（消した区間の穴を、最後の区間で埋める）
  move(from: number, to: number) {
    const a = this.mesh.instanceMatrix.array;
    a.copyWithin(to * this.per * 16, from * this.per * 16, (from + 1) * this.per * 16);
  }
  changed(count: number) {
    this.mesh.count = count;
    this.mesh.instanceMatrix.needsUpdate = true;
    // 画面の外かどうかの判定に使う範囲を、今の部品から計算し直させる
    this.mesh.boundingSphere = null;
    this.mesh.boundingBox = null;
  }
}

export class FenceSystem {
  readonly edges = new Set<EdgeKey>();
  readonly group = new THREE.Group();
  // 区間ごとの、部品の並びの中での番号（order[番号] がその区間）
  private slot = new Map<EdgeKey, number>();
  private order: EdgeKey[] = [];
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
  private posts = new Parts(this.postGeo, this.woodMat, 2, this.group);
  private rails = new Parts(this.railGeo, this.woodMat, RAILS.length, this.group);

  add(key: EdgeKey) {
    if (this.edges.has(key)) return;
    this.edges.add(key);
    const [dir, si, sj] = key.split(":");
    const i = Number(si);
    const j = Number(sj);
    const a = cornerPos(i, j);
    const b = dir === "h" ? cornerPos(i + 1, j) : cornerPos(i, j + 1);
    // 柱の根元の高さ。地形に合わせるので、両端で高さが違う
    const ya = heightAt(a.x, a.z);
    const yb = heightAt(b.x, b.z);
    // 区間の置き方。"v" は z の向きに伸びるので、x の向きに作った横木を 90 度回す
    const seg = new THREE.Matrix4().compose(
      new THREE.Vector3(a.x, 0, a.z),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), dir === "v" ? -Math.PI / 2 : 0),
      new THREE.Vector3(1, 1, 1),
    );
    const post = (x: number, y: number) => seg.clone().multiply(new THREE.Matrix4().makeTranslation(x, y + FENCE_HEIGHT / 2 - 0.3, 0));
    // 横木は、両端の柱の同じ高さどうしを斜めにつなぐ（坂に沿わせる）
    const tilt = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.atan2(yb - ya, CELL));
    const length = Math.hypot(CELL, yb - ya);
    const rail = (off: number) =>
      seg.clone().multiply(new THREE.Matrix4().compose(
        new THREE.Vector3(CELL / 2, (ya + yb) / 2 + off, 0), tilt, new THREE.Vector3(length, 1, 1),
      ));
    const k = this.order.length;
    this.order.push(key);
    this.slot.set(key, k);
    this.posts.set(k, [post(0, ya), post(CELL, yb)]);
    this.rails.set(k, RAILS.map(rail));
  }

  remove(key: EdgeKey) {
    const k = this.slot.get(key);
    if (k === undefined) return;
    // 最後の区間を、消した区間の番号へ移す
    const last = this.order.length - 1;
    const moved = this.order[last];
    this.posts.move(last, k);
    this.rails.move(last, k);
    this.order[k] = moved;
    this.slot.set(moved, k);
    this.order.pop();
    this.slot.delete(key);
    this.posts.changed(this.order.length * 2);
    this.rails.changed(this.order.length * RAILS.length);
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

  // from から to までマスをたどる道（幅優先探索。区画の形がへこんでいても柵をすり抜けない。水のマスは通らない）。
  // area を渡すと、その円（中心のマスと半径のマス数）の中だけを探す。1km 四方の地図（6万5千マス）を毎回ぜんぶ探すと重いため（2026-10-25）
  path(from: Cell, to: Cell, area?: Area): Cell[] {
    const prev = new Map<string, Cell | null>([[cellKey(from), null]]);
    const queue: Cell[] = [from];
    // 配列の先頭から取り出す（shift）と、取り出すたびに全体をずらすので、読む位置だけを進める
    for (let q = 0; q < queue.length; q++) {
      const c = queue[q];
      if (c.i === to.i && c.j === to.j) break;
      for (const n of this.walkNeighbors(c)) {
        if (prev.has(cellKey(n)) || !inArea(n, area)) continue;
        prev.set(cellKey(n), c);
        queue.push(n);
      }
    }
    if (!prev.has(cellKey(to))) return [];
    const out: Cell[] = [];
    for (let c: Cell | null = to; c; c = prev.get(cellKey(c)) ?? null) out.unshift(c);
    return out;
  }

  // from から歩いて行ける、いちばん近い水辺のマス（柵をはさまずに水のマスととなり合う陸のマス）と、その水のマス。
  // 幅優先探索なので、最初に見つかったものが一番近い。見つからなければ null（区画に水が無い・なわばりの中に水が無い・水まで行けない）
  nearestShore(from: Cell, area?: Area): { shore: Cell; water: Cell } | null {
    const seen = new Set<string>([cellKey(from)]);
    const queue: Cell[] = [from];
    for (let q = 0; q < queue.length; q++) {
      const c = queue[q];
      const water = this.neighbors(c).find(isWaterCell);
      if (water) return { shore: c, water };
      for (const n of this.walkNeighbors(c)) {
        if (seen.has(cellKey(n)) || !inArea(n, area)) continue;
        seen.add(cellKey(n));
        queue.push(n);
      }
    }
    return null;
  }
}

// 探す範囲（なわばり）。中心のマスと、半径（マスの数）
export type Area = { center: Cell; r: number };
function inArea(c: Cell, area?: Area): boolean {
  return !area || (c.i - area.center.i) ** 2 + (c.j - area.center.j) ** 2 <= area.r * area.r;
}
