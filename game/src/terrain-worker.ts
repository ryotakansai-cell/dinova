// 地形の塊を1つ作る Web Worker（別のスレッド）。
// 塊1つは数千の頂点で、1点ずつ高さと色を数式で出すと 数ms〜10ms かかる。カメラを動かすたびに画面の処理と同じスレッドで作ると、
// そのたびに画面が引っかかるので、別のスレッドで作って、できた数字の配列だけを画面の側（terrain.ts）へ渡す

import { currentLook, setFieldId, type FieldId } from "./world/fields";
import { groundAt } from "./world/land";

// field: どのフィールドの地面か（Worker は URL も保存も読めないので、画面の側から毎回渡す）
export type TileRequest = { id: number; x0: number; z0: number; size: number; segs: number; field: FieldId };
// layers: 地面の写真の素材の割合（1頂点に4つ。素材のあるフィールドだけ）
export type TileResult = { id: number; positions: Float32Array; normals: Float32Array; colors: Float32Array; layers?: Float32Array };

// 塊のふちから下へ垂らす「すそ」の頂点の数（ふち1周ぶん）。となりの塊と細かさがちがうと、つなぎ目にすき間ができるので、すそで隠す。
// terrain.ts にも同じ数え方がある（この file を画面の側から読み込むと、Worker 用の処理が画面の側でも動いてしまうため、関数を共有しない）
const skirtCount = (segs: number) => segs * 4;

self.onmessage = (e: MessageEvent<TileRequest>) => {
  const { id, x0, z0, size, segs, field } = e.data;
  setFieldId(field);
  const step = size / segs;
  const n = segs + 1;
  // 法線を出すため、ふちの外側にも1列ずつ高さを取る（(n + 2) × (n + 2)）
  const m = n + 2;
  const heights = new Float32Array(m * m);
  const col = [0, 0, 0];
  const total = n * n + skirtCount(segs);
  const positions = new Float32Array(total * 3);
  const normals = new Float32Array(total * 3);
  const colors = new Float32Array(total * 3);
  const layers = currentLook().textures ? new Float32Array(total * 4) : undefined;
  const lay = [1, 0, 0, 0];
  for (let j = -1; j <= n; j++) {
    for (let i = -1; i <= n; i++) {
      const x = x0 + i * step;
      const z = z0 + j * step;
      const inside = i >= 0 && j >= 0 && i < n && j < n;
      const h = groundAt(x, z, col, layers ? lay : undefined);
      heights[(j + 1) * m + (i + 1)] = h;
      if (inside) {
        const k = (j * n + i) * 3;
        positions[k] = x;
        positions[k + 1] = h;
        positions[k + 2] = z;
        colors[k] = col[0];
        colors[k + 1] = col[1];
        colors[k + 2] = col[2];
        if (layers) layers.set(lay, (j * n + i) * 4);
      }
    }
  }
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const hl = heights[(j + 1) * m + i];
      const hr = heights[(j + 1) * m + i + 2];
      const hu = heights[j * m + i + 1];
      const hd = heights[(j + 2) * m + i + 1];
      const nx = -(hr - hl) / (2 * step);
      const nz = -(hd - hu) / (2 * step);
      const len = Math.hypot(nx, 1, nz);
      const k = (j * n + i) * 3;
      normals[k] = nx / len;
      normals[k + 1] = 1 / len;
      normals[k + 2] = nz / len;
    }
  }
  // すそ: ふちの頂点を1周（上の辺 → 右の辺 → 下の辺 → 左の辺）、同じ位置から下へずらした頂点
  const drop = Math.max(1, step * 2);
  let s = n * n;
  const edge: number[] = [];
  for (let i = 0; i < segs; i++) edge.push(i); // 上の辺（j = 0）
  for (let j = 0; j < segs; j++) edge.push(j * n + segs); // 右の辺
  for (let i = segs; i > 0; i--) edge.push(segs * n + i); // 下の辺
  for (let j = segs; j > 0; j--) edge.push(j * n); // 左の辺
  for (const v of edge) {
    positions.set([positions[v * 3], positions[v * 3 + 1] - drop, positions[v * 3 + 2]], s * 3);
    normals.set(normals.subarray(v * 3, v * 3 + 3), s * 3);
    colors.set(colors.subarray(v * 3, v * 3 + 3), s * 3);
    layers?.set(layers.subarray(v * 4, v * 4 + 4), s * 4);
    s++;
  }
  const result: TileResult = { id, positions, normals, colors, layers };
  const transfer = [positions.buffer, normals.buffer, colors.buffer];
  if (layers) transfer.push(layers.buffer);
  (self as unknown as Worker).postMessage(result, transfer);
};
