// 地面のマス目。柵はマスの境目（線）に置き、恐竜はマスの中を歩く。
// 単位はメートル。1マスを 4m にしたのは、体長 8m のトリケラトプスが2マス、12m のティラノが3マスになり、
// 区画の大きさを「何マス」で考えやすいため
export const CELL = 4;
// 256×256 マス（1km 四方）。恐竜が暮らし、パークを作れる「遊べる範囲」。その外も同じ大地が続いて見える（terrain.ts）。
// 2026-10-25 に 512m 四方から広げた（オーナーの希望「もっと広く」。docs/field.md の「地続きの世界」）。
// その前は 128×128（512m、2026-10-24）、64×64（256m）、40×40（160m）。最初の区画や池は、地図の真ん中からの位置（m）で決めているので、広げても真ん中に残る
export const GRID = 256;
export const HALF = (GRID * CELL) / 2;

export type Cell = { i: number; j: number };

// マスの番号 → そのマスの中心の位置（x, z）。地図の中心が原点になるようにずらす
export function cellCenter(c: Cell): { x: number; z: number } {
  return { x: (c.i + 0.5) * CELL - HALF, z: (c.j + 0.5) * CELL - HALF };
}

// 地面の位置 → その点を含むマス。地図の外なら null
export function cellAt(x: number, z: number): Cell | null {
  const i = Math.floor((x + HALF) / CELL);
  const j = Math.floor((z + HALF) / CELL);
  return i >= 0 && j >= 0 && i < GRID && j < GRID ? { i, j } : null;
}

// 地面の位置 → いちばん近いマス目の角（柵の端はここにくっつく）
export function nearestCorner(x: number, z: number): { i: number; j: number } {
  const clamp = (v: number) => Math.max(0, Math.min(GRID, v));
  return { i: clamp(Math.round((x + HALF) / CELL)), j: clamp(Math.round((z + HALF) / CELL)) };
}

export function cornerPos(i: number, j: number): { x: number; z: number } {
  return { x: i * CELL - HALF, z: j * CELL - HALF };
}

export const cellKey = (c: Cell) => `${c.i},${c.j}`;
