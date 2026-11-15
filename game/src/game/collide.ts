// 恐竜の体の当たり判定（2026-11-15。life/play.ts の考え方を、自分の恐竜とまわりの恐竜の両方で使えるように分けた）。
// 体は、頭からしっぽまでの線分（＋太さ）。木の幹・岩・ほかの恐竜から押し戻し、深い水には入らせない

import * as THREE from "three";
import type { Flora } from "../flora";
import { HALF } from "../grid";
import { waterDepthAt } from "../world/land";
import type { Creature } from "./creature";

const BODY_R = 0.1; // 体の太さ（体長に対する割合）
const BODY_SEG = 0.38; // 体の中心から頭・しっぽの側へ、線分を何割のばすか
const WADE = 0.3; // 歩いて入れる水の深さ（体の高さに対する割合）
// 歩ける範囲（地図の真ん中から m）。その外も大地は続くが、まわりの恐竜や水場を置いているのはこの中
export const WORLD_LIMIT = HALF - 6;

function segPoint(px: number, pz: number, ax: number, az: number, bx: number, bz: number) {
  const dx = bx - ax;
  const dz = bz - az;
  const l2 = dx * dx + dz * dz;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2)) : 0;
  return { x: ax + dx * t, z: az + dz * t };
}

function seg(p: THREE.Vector2, heading: number, length: number) {
  const half = BODY_SEG * length;
  const sx = Math.sin(heading) * half;
  const sz = Math.cos(heading) * half;
  return { ax: p.x + sx, az: p.y + sz, bx: p.x - sx, bz: p.y - sz };
}

// 体と点 (x, z) がいちばん近づく所で、min より近ければ、足りない分だけ体を押し戻す
function push(p: THREE.Vector2, heading: number, length: number, x: number, z: number, min: number, share = 1) {
  const s = seg(p, heading, length);
  const c = segPoint(x, z, s.ax, s.az, s.bx, s.bz);
  const dx = c.x - x;
  const dz = c.z - z;
  const d = Math.hypot(dx, dz);
  if (d >= min || d < 1e-6) return;
  p.x += (dx / d) * (min - d) * share;
  p.y += (dz / d) * (min - d) * share;
}

export const tooDeep = (c: Creature, x: number, z: number) => waterDepthAt(x, z) > WADE * c.height;

// p（動かしたあとの位置）を、木・岩・ほかの恐竜から押し戻す
export function resolve(self: Creature, p: THREE.Vector2, flora: Flora, others: Iterable<Creature>, trees = true) {
  const L = self.length;
  const r = BODY_R * L;
  if (trees) {
    for (const o of flora.obstaclesNear(p.x, p.y, BODY_SEG * L + r + 1)) {
      // 大きな体は、細い幹では止まらない（踏み越える・押しのける）。体長の 3% より太い幹と岩だけで止まる
      if (o.r < 0.03 * L) continue;
      push(p, self.heading, L, o.x, o.z, r + o.r);
    }
  }
  for (const d of others) {
    if (d === self) continue;
    const reach = BODY_SEG * (L + d.length) + r + BODY_R * d.length;
    if (Math.abs(d.pos.x - p.x) > reach || Math.abs(d.pos.y - p.y) > reach) continue;
    const o = seg(d.pos, d.heading, d.length);
    // 2本の線分のいちばん近い所: 相手の線分の上で自分の真ん中に近い点 → 自分の線分の上でそこに近い点 → もう一度相手の上で
    const mine = seg(p, self.heading, L);
    let c = segPoint(p.x, p.y, o.ax, o.az, o.bx, o.bz);
    const m = segPoint(c.x, c.z, mine.ax, mine.az, mine.bx, mine.bz);
    c = segPoint(m.x, m.z, o.ax, o.az, o.bx, o.bz);
    // 重い方は動きにくい（小さな恐竜が、大きな恐竜を押しのけない）
    push(p, self.heading, L, c.x, c.z, r + BODY_R * d.length, Math.min(1, (d.length / L) ** 2));
  }
  const m = WORLD_LIMIT;
  p.set(Math.max(-m, Math.min(m, p.x)), Math.max(-m, Math.min(m, p.y)));
}

// (dx, dz) だけ動かす。0.25m ずつに分け、深い水に入る動きは、その向きの成分だけ取り消す（岸に沿って歩ける）。
// 戻り値は、水や地図の端にさえぎられたか
export function moveBy(self: Creature, dx: number, dz: number, flora: Flora, others: Iterable<Creature>, trees = true): { water: boolean; edge: boolean } {
  const pos = self.pos;
  const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.25));
  let water = false;
  let edge = false;
  const next = new THREE.Vector2();
  for (let k = 0; k < n; k++) {
    let tx = dx / n;
    let tz = dz / n;
    if (tooDeep(self, pos.x + tx, pos.y + tz)) {
      water = true;
      if (!tooDeep(self, pos.x + tx, pos.y)) tz = 0;
      else if (!tooDeep(self, pos.x, pos.y + tz)) tx = 0;
      else tx = tz = 0;
    }
    next.set(pos.x + tx, pos.y + tz);
    if (Math.abs(next.x) > WORLD_LIMIT || Math.abs(next.y) > WORLD_LIMIT) edge = true;
    resolve(self, next, flora, others, trees);
    if (!tooDeep(self, next.x, next.y) || waterDepthAt(next.x, next.y) < waterDepthAt(pos.x, pos.y)) pos.copy(next);
  }
  return { water, edge };
}
