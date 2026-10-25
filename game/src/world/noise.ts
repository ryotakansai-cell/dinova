// なめらかな乱数の地図（バリューノイズ）。地形・森・小川の形を、場所 (x, z) だけから決めるために使う。
// 同じ場所ではいつも同じ値になるので、地形や植物をその場で作り直しても形が変わらない（どこまでも続く世界を、必要な所だけ作るため）。
// 外部の部品を使わず自分で書いたのは、Web Worker（terrain-worker.ts）でも同じ関数をそのまま使えるようにするため

// 整数の升目の角ごとの乱数（0〜1）
function hash(ix: number, iz: number, seed: number): number {
  let h = Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(seed, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

// 升目の角の値を、なめらかにつなぐ（5次の曲線。つなぎ目で傾きも曲がり方もそろい、筋が見えない）
const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

// -1〜1 の値。1 升目＝1 単位なので、呼ぶ側で (x / 波の長さ) を渡す
export function noise(x: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const u = fade(fx);
  const v = fade(fz);
  const a = hash(ix, iz, seed);
  const b = hash(ix + 1, iz, seed);
  const c = hash(ix, iz + 1, seed);
  const d = hash(ix + 1, iz + 1, seed);
  return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 2 - 1;
}

// 波の長さを半分ずつにして重ねた値（-1〜1 くらい）。大きなうねりの上に、小さなでこぼこが乗る
export function fbm(x: number, z: number, seed: number, octaves: number): number {
  let sum = 0;
  let amp = 0.5;
  let total = 0;
  let f = 1;
  for (let o = 0; o < octaves; o++) {
    sum += amp * noise(x * f, z * f, seed + o * 101);
    total += amp;
    amp *= 0.5;
    f *= 2.03; // ちょうど2倍にすると、升目の角が重なって筋が見えるので少しずらす
  }
  return sum / total;
}
