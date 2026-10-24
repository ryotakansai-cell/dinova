import * as THREE from "three";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { HALF } from "./grid";
import { heightAt } from "./terrain";
import { isWaterAt } from "./water";

// 白亜紀の終わり（ティラノのいた北アメリカ西部、ヘル・クリーク層）の植物にならう。
// 花粉と葉の化石から、針葉樹の森に、シダや花の咲く植物が下草として生えていたと分かっている。芝生のような草原は無かった。
// ソテツの仲間も中生代に多かった植物。
//
// 見た目の作り方: 葉の模様を canvas に描いた1枚の絵（アトラス）を作り、細長い板に貼って、絵の透明な所を抜く（アルファテスト）。
// 三角すいを重ねるより少ない三角形で、葉の細かい形が出せる。外部の画像を使わないので、ライセンスの心配も無い。
// 近くは板の多い形、遠くは板の少ない形にする（LOD）。どちらもインスタンス描画で、1種類につき描画は2回まで

// 決まった順番で乱数を出す（毎回同じ森になるように。Math.random だと読み込むたびに森が変わる）
function seeded(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// --- 葉の絵（アトラス）。1024px 四方の1枚に、シダの葉・ソテツの葉・針葉樹の枝・幹の皮を並べて描く。
// 1枚にまとめると、植物の材質（マテリアル）を1つにでき、絵の切り替えが要らない
const ATLAS = 1024;
type Rect = { u0: number; v0: number; u1: number; v1: number };
// canvas の左上を原点にした px の四角 → 絵の座標（UV）。v0 が canvas の下の辺、v1 が上の辺。
// 絵は canvas の行の順のまま GPU に送る（上下を反転しない）ので、canvas の y がそのまま v になる
function rect(x: number, y: number, w: number, h: number): Rect {
  return { u0: x / ATLAS, u1: (x + w) / ATLAS, v0: (y + h) / ATLAS, v1: y / ATLAS };
}
const FERN_UV = rect(0, 0, 256, 1024); // 根元が下、先が上
const CYCAD_UV = rect(256, 0, 256, 1024);
const SPRAY_UV = rect(512, 0, 512, 512); // 幹につく側が左、枝先が右
// 幹の皮は透明な所が無いので、縮小した絵（ミップマップ）でとなりの葉の透明な所がにじまないよう、内側だけを使う
const BARK_UV = rect(528, 528, 224, 480);
const CYCAD_BARK_UV = rect(784, 528, 224, 480);

const hsl = (h: number, s: number, l: number) => `hsl(${h},${s}%,${l}%)`;

// シダ（白亜紀の終わりの化石に多い、羽のように分かれた葉）。中心の軸から小葉（羽片）が左右に出て、それぞれがさらに細かく分かれる
function drawFern(ctx: CanvasRenderingContext2D, rnd: () => number) {
  const top = 14;
  const bottom = 1014;
  const at = (t: number) => ({ x: 128 + 5 * Math.sin(t * Math.PI), y: bottom - (bottom - top) * t });
  const N = 36;
  for (let k = 0; k < N; k++) {
    const t = 0.05 + 0.93 * (k / N);
    // 羽片は根元から少し伸びて、先へ向かって細くなる（シダの葉の形）
    const L = 116 * Math.pow(1 - t, 0.75) * Math.min(1, 0.5 + t * 2.4);
    for (const side of [-1, 1]) {
      const b = at(t + (side > 0 ? 0.012 : 0)); // 左右を少しずらす（互い違いに出るシダが多い）
      const th = (62 * Math.PI) / 180;
      const dir = { x: side * Math.sin(th), y: -Math.cos(th) };
      const perp = { x: -dir.y, y: dir.x };
      ctx.fillStyle = hsl(80 + rnd() * 14, 45 + rnd() * 14, 31 + t * 14 + rnd() * 6);
      const M = Math.max(3, Math.floor(L / 8));
      for (let m = 0; m < M; m++) {
        const s = (m + 0.5) / M;
        const r = (8.5 - 5 * s) * Math.min(1, L / 60 + 0.35);
        for (const sg of [-1, 1]) {
          ctx.beginPath();
          ctx.ellipse(
            b.x + dir.x * L * s + perp.x * r * 0.7 * sg,
            b.y + dir.y * L * s + perp.y * r * 0.7 * sg,
            r * 1.05,
            r * 0.6,
            Math.atan2(perp.y, perp.x) + sg * 0.5,
            0,
            Math.PI * 2,
          );
          ctx.fill();
        }
      }
      ctx.strokeStyle = hsl(80, 35, 22);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      ctx.lineTo(b.x + dir.x * L * 0.95, b.y + dir.y * L * 0.95);
      ctx.stroke();
    }
  }
  // 中心の軸は最後に上から描く（羽片の付け根を隠して、1本の葉に見せる）
  ctx.strokeStyle = "#56602c";
  ctx.lineCap = "round";
  for (let k = 0; k < 40; k++) {
    const a = at(k / 40);
    const b = at((k + 1) / 40);
    ctx.lineWidth = 5 - (3 * k) / 40;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
}

// ソテツの葉。まっすぐな軸に、細長くかたい小葉が櫛のように並ぶ。シダより濃く、つやのある緑
function drawCycad(ctx: CanvasRenderingContext2D, rnd: () => number) {
  const cx = 384;
  const top = 10;
  const bottom = 1014;
  const N = 52;
  for (let k = 0; k < N; k++) {
    const t = 0.1 + 0.885 * (k / N);
    // 付け根の近くは小葉が無く、先は短くなる
    const L = 108 * Math.min(1, Math.max(0, (t - 0.06) * 6)) * (t > 0.8 ? 0.35 + (0.65 * (1 - t)) / 0.2 : 1);
    for (const side of [-1, 1]) {
      const by = bottom - (bottom - top) * t;
      const th = (48 * Math.PI) / 180;
      const dir = { x: side * Math.sin(th), y: -Math.cos(th) };
      const perp = { x: -dir.y, y: dir.x };
      ctx.fillStyle = hsl(98 + rnd() * 10, 38 + rnd() * 12, 27 + rnd() * 9 + t * 6);
      ctx.beginPath();
      ctx.moveTo(cx + perp.x * 4.5, by + perp.y * 4.5);
      ctx.lineTo(cx + dir.x * L, by + dir.y * L);
      ctx.lineTo(cx - perp.x * 4.5, by - perp.y * 4.5);
      ctx.fill();
      // 小葉の片側に明るい線（つやのある葉が光を返す感じ）
      ctx.strokeStyle = "rgba(170,200,120,0.35)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(cx, by);
      ctx.lineTo(cx + dir.x * L * 0.9, by + dir.y * L * 0.9);
      ctx.stroke();
    }
  }
  ctx.strokeStyle = "#4a5a2a";
  ctx.lineCap = "round";
  for (let k = 0; k < 40; k++) {
    ctx.lineWidth = 6 - (4 * k) / 40;
    ctx.beginPath();
    ctx.moveTo(cx, bottom - ((bottom - top) * k) / 40);
    ctx.lineTo(cx, bottom - ((bottom - top) * (k + 1)) / 40);
    ctx.stroke();
  }
}

// 針葉樹の枝（メタセコイア・ヌマスギのような、平たい小枝に短い葉が向かい合って並ぶ形）
function drawSpray(ctx: CanvasRenderingContext2D, rnd: () => number) {
  const ox = 512;
  const cy = 256;
  const needles = (x0: number, y0: number, dx: number, dy: number, len: number, maxNeedle: number) => {
    const px = -dy;
    const py = dx;
    for (let u = 0; u < len; u += 4.5) {
      const n = maxNeedle * (1 - 0.55 * (u / len));
      for (const sg of [-1, 1]) {
        // 葉は小枝に対して前向きに斜めにつく
        const ex = Math.cos(1.15) * dx + sg * Math.sin(1.15) * px;
        const ey = Math.cos(1.15) * dy + sg * Math.sin(1.15) * py;
        ctx.strokeStyle = hsl(98 + rnd() * 14, 36 + rnd() * 14, 27 + rnd() * 15);
        ctx.beginPath();
        ctx.moveTo(x0 + dx * u, y0 + dy * u);
        ctx.lineTo(x0 + dx * u + ex * n, y0 + dy * u + ey * n);
        ctx.stroke();
      }
    }
  };
  // 小枝のあいだの内側を、暗い緑で塗りつぶしておく（葉が重なった奥の暗がり）。
  // 小枝と透明なすき間が平行に並ぶ縞のままだと、遠くでは縞が1〜2画素の幅になり、アルファテストで抜ける穴は
  // 縮小した絵でもぼかせないので、カメラを動かすと縞（モアレ）がちらついた。
  // 内側を塗ると、ちらつきの元になる穴は枝の外側のふちだけになり、内側の小枝の模様は色の違いとしてなめらかに縮む
  ctx.fillStyle = hsl(104, 34, 20);
  ctx.beginPath();
  ctx.moveTo(ox + 8, cy);
  for (const sg of [-1, 1]) {
    for (let k = 0; k <= 20; k++) {
      const s = sg < 0 ? k / 20 : 1 - k / 20;
      // 小枝の長さの 75% の所を結んだ扇の形（外側の 25% は葉の先がばらける、ふさふさした縁として残す）
      const len = ((1 - s) * 190 + 30) * 0.75;
      const th = (50 * Math.PI) / 180;
      ctx.lineTo(ox + 8 + 492 * s * 0.95 + Math.cos(th) * len, cy + sg * Math.sin(th) * len);
    }
  }
  ctx.closePath();
  ctx.fill();
  ctx.lineCap = "round";
  ctx.lineWidth = 3;
  let side = 1;
  for (let s = 0.03; s < 0.95; s += 0.04) {
    side = -side;
    const bx = ox + 8 + 492 * s;
    // 幹に近い小枝ほど長い（枝の先へ細くなる、扇の形）
    const len = (1 - s) * 190 + 30;
    const th = (50 * Math.PI) / 180 + (rnd() - 0.5) * 0.2;
    const dx = Math.cos(th);
    const dy = side * Math.sin(th);
    ctx.lineWidth = 3;
    needles(bx, cy, dx, dy, len, 17);
    ctx.strokeStyle = "#5a4a30";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(bx, cy);
    ctx.lineTo(bx + dx * len, cy + dy * len);
    ctx.stroke();
  }
  ctx.lineWidth = 3;
  needles(ox + 8, cy, 1, 0, 492, 14);
  ctx.strokeStyle = "#5a4a30";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(ox + 8, cy);
  ctx.lineTo(ox + 500, cy);
  ctx.stroke();
}

// 幹の皮。メタセコイアは赤茶色で、縦に細く裂ける
function drawBark(ctx: CanvasRenderingContext2D, rnd: () => number) {
  ctx.fillStyle = "#62402c";
  ctx.fillRect(512, 512, 256, 512);
  for (let k = 0; k < 160; k++) {
    const x = 512 + rnd() * 256;
    ctx.strokeStyle = rnd() < 0.6 ? "rgba(40,24,16,0.6)" : "rgba(140,96,66,0.5)";
    ctx.lineWidth = 1 + rnd() * 3;
    ctx.beginPath();
    ctx.moveTo(x, 512);
    for (let y = 512; y <= 1024; y += 32) ctx.lineTo(x + Math.sin(y * 0.03 + k) * 3, y);
    ctx.stroke();
  }
  // ソテツの幹は、落ちた葉の付け根がうろこのように残る
  ctx.fillStyle = "#5d4d35";
  ctx.fillRect(768, 512, 256, 512);
  for (let row = 0; row < 24; row++) {
    for (let col = -1; col < 9; col++) {
      const x = 768 + col * 32 + (row % 2) * 16;
      const y = 512 + row * 22;
      ctx.fillStyle = hsl(32 + rnd() * 8, 25, 26 + rnd() * 10);
      ctx.strokeStyle = "rgba(30,22,12,0.8)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x + 16, y);
      ctx.lineTo(x + 31, y + 11);
      ctx.lineTo(x + 16, y + 22);
      ctx.lineTo(x + 1, y + 11);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }
}

const ALPHA_TEST = 0.45;

// 背の高い木を減らして開けた土地にする、真ん中からの距離（m）。terrain.ts の平らにする広さ（70m）とそろえた
const OPEN_RADIUS = 70;

// 縮小した絵（ミップマップ）を自分で作る。
// 普通に縮小すると、細い葉と透明な所が平均されて透明度が下がり、アルファテストで消えてしまう（遠くの木がすかすかになった）。
// そこで、各段で「葉として残る画素の割合」が元の絵と同じになるよう、透明度を何倍かする（alpha coverage を保つ方法）
function buildMipmaps(base: Uint8ClampedArray, size: number) {
  const cut = ALPHA_TEST * 255;
  const coverage = (d: Uint8ClampedArray, scale: number) => {
    let n = 0;
    for (let k = 3; k < d.length; k += 4) if (d[k] * scale > cut) n++;
    return n / (d.length / 4);
  };
  const target = coverage(base, 1);
  const levels: { data: Uint8Array; width: number; height: number }[] = [{ data: new Uint8Array(base.buffer), width: size, height: size }];
  let prev = base;
  for (let s = size / 2; s >= 1; s /= 2) {
    const d = new Uint8ClampedArray(s * s * 4);
    for (let y = 0; y < s; y++) {
      for (let x = 0; x < s; x++) {
        // 2×2 の4画素を、透明度で重みを付けて平均する（透明な所の色が混ざって黒ずまないように）
        let r = 0, g = 0, b = 0, a = 0;
        for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
          const k = ((y * 2 + dy) * s * 2 + x * 2 + dx) * 4;
          const w = prev[k + 3] + 1; // +1: 全部透明でも色が決まるように
          r += prev[k] * w;
          g += prev[k + 1] * w;
          b += prev[k + 2] * w;
          a += w;
        }
        const k = (y * s + x) * 4;
        d[k] = r / a;
        d[k + 1] = g / a;
        d[k + 2] = b / a;
        d[k + 3] = (a - 4) / 4;
      }
    }
    // 残る割合が元と同じになる倍率を、二分探索で探す
    let lo = 1;
    let hi = 8;
    for (let it = 0; it < 12; it++) {
      const mid = (lo + hi) / 2;
      if (coverage(d, mid) < target) lo = mid;
      else hi = mid;
    }
    // 次の段は倍率をかける前の値から作る（倍率が段ごとに重なって、膨らみすぎないように）
    const scaled = new Uint8ClampedArray(d);
    for (let k = 3; k < scaled.length; k += 4) scaled[k] = d[k] * hi;
    levels.push({ data: new Uint8Array(scaled.buffer), width: s, height: s });
    prev = d;
  }
  return levels;
}

function createAtlas(): THREE.Texture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = ATLAS;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  const rnd = seeded(7);
  drawFern(ctx, rnd);
  drawCycad(ctx, rnd);
  drawSpray(ctx, rnd);
  drawBark(ctx, rnd);
  const pixels = ctx.getImageData(0, 0, ATLAS, ATLAS).data;
  // 透明な画素の色を暗い緑にしておく（canvas では透明な所の色が黒になり、葉のふちが黒く縁どられるため）
  for (let k = 0; k < pixels.length; k += 4) {
    if (pixels[k + 3] === 0) {
      pixels[k] = 52;
      pixels[k + 1] = 72;
      pixels[k + 2] = 30;
    }
  }
  const levels = buildMipmaps(pixels, ATLAS);
  const tex = new THREE.DataTexture(levels[0].data, ATLAS, ATLAS, THREE.RGBAFormat);
  tex.mipmaps = levels as unknown as THREE.Texture["mipmaps"];
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4; // 斜め上から見るので、地面に近い葉がぼやけないように
  tex.needsUpdate = true;
  return tex;
}

// --- 形を作る道具。位置・法線・絵の座標・明るさを1頂点ずつ足していく
class Builder {
  private pos: number[] = [];
  private nor: number[] = [];
  private uv: number[] = [];
  private col: number[] = [];
  private idx: number[] = [];
  private n = 0;
  vertex(p: THREE.Vector3, normal: THREE.Vector3, u: number, v: number, shade: number): number {
    this.pos.push(p.x, p.y, p.z);
    this.nor.push(normal.x, normal.y, normal.z);
    this.uv.push(u, v);
    this.col.push(shade, shade, shade);
    return this.n++;
  }
  quad(a: number, b: number, c: number, d: number) {
    this.idx.push(a, b, c, a, c, d);
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

type FrondOptions = {
  base: THREE.Vector3;
  yaw: number; // 水平の向き
  pitch: number; // 根元の上向きの角度（ラジアン）
  droop: number; // 先へ行くほど下へ曲がる量（ラジアン）
  length: number;
  width: number;
  segs: number; // 何節に分けて曲げるか（多いほどなめらかで、三角形が増える）
  uv: Rect;
  alongU?: boolean; // 絵の長い向きが横（針葉樹の枝）なら true
  roll?: number; // 板を長い軸のまわりにひねる（横から見ても薄い線にならないように）
  shade: [number, number]; // 根元と先の明るさ（根元を暗くして、葉の重なった奥の影に見せる）
  center: THREE.Vector3; // 法線の基準点
};

// 葉1枚（曲がった細長い板）。法線は板の向きではなく「植物の中心から外向き」にする。
// 板の向きのままだと、1枚ずつ明るさがばらばらになり、板を貼っただけに見えるため（草木の表示でよく使う方法）
function frond(b: Builder, o: FrondOptions) {
  const fwd = (pitch: number) =>
    new THREE.Vector3(Math.cos(pitch) * Math.cos(o.yaw), Math.sin(pitch), Math.cos(pitch) * Math.sin(o.yaw));
  const roll = o.roll ?? 0;
  const flat = new THREE.Vector3(-Math.sin(o.yaw), 0, Math.cos(o.yaw));
  const side = flat.multiplyScalar(Math.cos(roll)).add(new THREE.Vector3(0, Math.sin(roll), 0)).normalize();
  const p = o.base.clone();
  let prev: [number, number] | null = null;
  for (let i = 0; i <= o.segs; i++) {
    const t = i / o.segs;
    if (i > 0) p.addScaledVector(fwd(o.pitch - o.droop * (t - 0.5 / o.segs)), o.length / o.segs);
    const shade = o.shade[0] + (o.shade[1] - o.shade[0]) * t;
    const ids = [-1, 1].map((sg) => {
      const q = p.clone().addScaledVector(side, (sg * o.width) / 2);
      const n = q.clone().sub(o.center).add(new THREE.Vector3(0, 0.4 * o.length, 0)).normalize();
      const across = sg < 0 ? 0 : 1;
      const u = o.alongU ? o.uv.u0 + (o.uv.u1 - o.uv.u0) * t : o.uv.u0 + (o.uv.u1 - o.uv.u0) * across;
      const v = o.alongU ? o.uv.v0 + (o.uv.v1 - o.uv.v0) * across : o.uv.v0 + (o.uv.v1 - o.uv.v0) * t;
      return b.vertex(q, n, u, v, shade);
    }) as [number, number];
    if (prev) b.quad(prev[0], prev[1], ids[1], ids[0]);
    prev = ids;
  }
}

// ふたの無い円柱（幹）。上は葉に隠れ、下は地面に埋まるので、ふたは要らない
function trunk(b: Builder, r0: number, r1: number, y0: number, y1: number, sides: number, uv: Rect, shade: number) {
  const ring = (r: number, y: number, v: number, s: number) => {
    const ids: number[] = [];
    for (let k = 0; k <= sides; k++) {
      const a = (k / sides) * Math.PI * 2;
      const n = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
      ids.push(b.vertex(n.clone().multiplyScalar(r).setY(y), n, uv.u0 + ((uv.u1 - uv.u0) * k) / sides, v, s));
    }
    return ids;
  };
  const lo = ring(r0, y0, uv.v0, shade * 0.6); // 根元は暗く（地面に近い所は光が届きにくい）
  const hi = ring(r1, y1, uv.v1, shade);
  for (let k = 0; k < sides; k++) b.quad(lo[k], lo[k + 1], hi[k + 1], hi[k]);
}

// 針葉樹（メタセコイアやヌマスギのような、まっすぐ伸びて円すい形になる木）。高さ 1 で作り、置くときに 12〜24m に伸ばす
function coniferGeometry(tiers: number, perTier: number, sides: number, spread = 1): THREE.BufferGeometry {
  const b = new Builder();
  const rnd = seeded(11);
  trunk(b, 0.024, 0.004, -0.02, 0.95, sides, BARK_UV, 0.9);
  for (let k = 0; k < tiers; k++) {
    const t = k / (tiers - 1); // 0 = 下の段、1 = てっぺんの近く
    const y = 0.26 + 0.64 * t;
    const reach = 0.2 * Math.pow(1 - t, 0.85) + 0.035; // 下ほど長い枝（円すい形）
    for (let c = 0; c < perTier; c++) {
      frond(b, {
        base: new THREE.Vector3(0, y, 0),
        yaw: (c / perTier) * Math.PI * 2 + k * 2.4 + rnd() * 0.4,
        pitch: -0.2 - rnd() * 0.25 + t * 0.35, // 下の枝は垂れ、上の枝は上を向く
        droop: 0,
        length: reach * 1.1,
        width: reach * spread, // 遠い形は枝の数が少ないぶん、1枚を広くしてすき間を埋める
        segs: 1,
        uv: SPRAY_UV,
        alongU: true,
        roll: (rnd() - 0.5) * 1.8,
        shade: [0.45 + 0.3 * t, 0.8 + 0.2 * t],
        center: new THREE.Vector3(0, y - 0.05, 0),
      });
    }
  }
  // てっぺん: 上向きの小さな枝を十字に2枚
  for (const yaw of [0, Math.PI / 2]) {
    frond(b, {
      base: new THREE.Vector3(0, 0.86, 0),
      yaw,
      pitch: Math.PI / 2,
      droop: 0,
      length: 0.14,
      width: 0.08,
      segs: 1,
      uv: SPRAY_UV,
      alongU: true,
      shade: [0.85, 1],
      center: new THREE.Vector3(0, 0.8, 0),
    });
  }
  return b.build();
}

// シダ。根元から葉が弧を描いて広がり、先は垂れる。内側の若い葉ほど立っている
function fernGeometry(fronds: number, segs: number): THREE.BufferGeometry {
  const b = new Builder();
  const rnd = seeded(23);
  // 1節だけの遠い形は曲げられないので、弧の真ん中あたりの角度でまっすぐ伸ばす
  // （近い形と同じ角度にすると、ほぼ水平になって地面に埋もれた）
  const bend = segs > 1 ? 1 : 0;
  for (let c = 0; c < fronds; c++) {
    const inner = c >= fronds - 2;
    frond(b, {
      base: new THREE.Vector3(0, 0.08, 0), // 少し浮かせる（坂で根元が地面に埋もれないように）
      yaw: (c / fronds) * Math.PI * 2 + rnd() * 0.5,
      pitch: bend ? (inner ? 1.35 : 1.15 + rnd() * 0.15) : inner ? 1.0 : 0.7,
      droop: bend * (inner ? 0.6 : 1.4),
      length: inner ? 0.7 : 1,
      width: 0.42,
      segs,
      uv: FERN_UV,
      roll: (rnd() - 0.5) * 0.4,
      shade: [0.45, 1],
      center: new THREE.Vector3(0, -0.2, 0),
    });
  }
  return b.build();
}

// ソテツ。太く短い幹の上に、かたい葉が冠のように広がる
function cycadGeometry(fronds: number, segs: number, sides: number): THREE.BufferGeometry {
  const b = new Builder();
  const rnd = seeded(31);
  trunk(b, 0.15, 0.11, -0.05, 0.6, sides, CYCAD_BARK_UV, 1);
  const bend = segs > 1 ? 1 : 0;
  for (let c = 0; c < fronds; c++) {
    const yaw = (c / fronds) * Math.PI * 2 + rnd() * 0.3;
    const inner = c % 3 === 0;
    frond(b, {
      base: new THREE.Vector3(Math.cos(yaw) * 0.05, 0.58, Math.sin(yaw) * 0.05),
      yaw,
      // 葉は斜め上へ伸びて、先が垂れる
      pitch: bend ? (inner ? 1.2 : 0.95 + rnd() * 0.2) : inner ? 0.9 : 0.55,
      droop: bend * (inner ? 0.5 : 1.0),
      length: inner ? 0.85 : 1.05,
      width: 0.42,
      segs,
      uv: CYCAD_UV,
      roll: (rnd() - 0.5) * 0.5,
      shade: [0.65, 1],
      center: new THREE.Vector3(0, 0.5, 0),
    });
  }
  return b.build();
}

// 岩。正二十面体を細かく分けて、数式でこぶを付ける（角ばった十二面体だとカクカクして見えたため）。
// 上を向いた面はコケの緑に寄せる
function rockGeometry(detail: number): THREE.BufferGeometry {
  let g: THREE.BufferGeometry = new THREE.IcosahedronGeometry(1, detail);
  g.deleteAttribute("normal");
  g.deleteAttribute("uv");
  g = mergeVertices(g); // 頂点をまとめておくと、法線がなめらかにつながる
  const pos = g.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const stone = new THREE.Color(0x7b766c);
  const moss = new THREE.Color(0x56663a);
  const c = new THREE.Color();
  for (let k = 0; k < pos.count; k++) {
    const x = pos.getX(k);
    const y = pos.getY(k);
    const z = pos.getZ(k);
    const bump = 1 + 0.16 * Math.sin(x * 3.1 + y * 1.7) * Math.cos(z * 2.3 - y * 1.1) + 0.07 * Math.sin(x * 7 - z * 5 + y * 3);
    pos.setXYZ(k, x * bump, y * bump * 0.55, z * bump * 0.8);
    c.copy(stone).lerp(moss, Math.max(0, y - 0.35) * 0.9);
    c.multiplyScalar(0.75 + 0.25 * (y + 1) * 0.5 + 0.08 * Math.sin(x * 9 + z * 7));
    c.toArray(colors, k * 3);
  }
  g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  g.computeVertexNormals();
  return g;
}

// 両面の板の、裏側の法線を裏返さないようにする。
// three.js は両面の材質で裏から見たときに法線を反転するが、葉の法線は「中心から外向き」にそろえたので、反転すると裏側だけ暗くなる
function foliageMaterial(map: THREE.Texture): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    map,
    vertexColors: true,
    alphaTest: ALPHA_TEST,
    // 葉のふちを、MSAA の4つの点のうちいくつを塗るかで半透明に見せる（alpha to coverage）。
    // アルファテストだけだと、ふちの画素が「塗る・塗らない」の2通りしかなく、カメラを動かすとふちがちらついた
    alphaToCoverage: true,
    side: THREE.DoubleSide,
    roughness: 0.9,
  });
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <normal_fragment_begin>",
        THREE.ShaderChunk.normal_fragment_begin.replace("normal *= faceDirection;", ""),
      )
      .replace(
        "#include <alphatest_fragment>",
        // three.js の alpha to coverage は、しきい値ちょうどで塗る割合が 0 になる式なので、遠くの細い葉ほど薄くなり、
        // ソテツが葉の無い幹だけに見えた。しきい値で 50% になる式にして、アルファテストと同じ広さを保ったまま、ふちだけをなめらかにする
        `diffuseColor.a = clamp((diffuseColor.a - alphaTest) / max(fwidth(diffuseColor.a), 0.0001) + 0.5, 0.0, 1.0);
        if (diffuseColor.a <= 0.0) discard;`,
      );
  };
  return mat;
}

// 近い形と遠い形を、境目の距離で一度に入れ替えると、カメラを動かすたびに境目の植物の形がぱっと変わってちらついた。
// そこで境目の前後 band m では、両方の形を細かい点の模様（4×4 のディザ）で半分ずつ描き、距離に合わせて割合を変える
// （近い形が抜けた点を、遠い形がちょうど埋める）。距離は頂点シェーダーで毎フレーム計算するので、
// 振り分け直しが 4m ごとでも、入れ替わりはなめらかになる
// 距離を測るカメラの位置。three.js の cameraPosition は影を描くときは太陽の側のカメラになるので、
// 画面のカメラの位置を自分で渡す（影も画面と同じ割合で入れ替わるように）。全部の材質で1つを共有し、Flora.update で毎フレーム更新する
const lodCamera = { value: new THREE.Vector3() };

function withLodFade<M extends THREE.Material>(
  mat: M, role: "near" | "far", lod: number, band: number, key: string, cull?: { distance: number; band: number },
): M {
  const before = mat.onBeforeCompile.bind(mat);
  // 葉は、カメラから 0.4〜1.3m の所を点の模様で少しずつ透かし、0.4m より近い所は描かない。
  // 歩くモードで、シダやソテツの葉が目の前に来たときや、うしろから見るカメラが木の枝の中に入ったときに、
  // 画面が大きな葉1枚でふさがったため（walk.ts）。影を描く材質（depth）には入れないので、影は消えない
  const fadeNearCamera = key === "leaf";
  mat.onBeforeCompile = (shader, renderer) => {
    before(shader, renderer);
    shader.uniforms.uLodStart = { value: lod - band / 2 };
    shader.uniforms.uLodBand = { value: band };
    shader.uniforms.uLodCamera = lodCamera;
    // 遠くで消す距離。消さない種類は、とても遠く（1e6 m）にしておく（シェーダーの中身を種類ごとに変えずに済むように）
    shader.uniforms.uCullStart = { value: cull ? cull.distance - cull.band / 2 : 1e6 };
    shader.uniforms.uCullBand = { value: cull ? cull.band : 1 };
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nuniform float uLodStart;\nuniform float uLodBand;\nuniform float uCullStart;\nuniform float uCullBand;\nuniform vec3 uLodCamera;\nvarying float vLodFade;\nvarying float vCull;\nvarying float vCamDist;",
      )
      .replace(
        "#include <begin_vertex>",
        // 1本ずつの根元の位置（インスタンスの行列の4列目）とカメラの距離。0 = 近い形だけ、1 = 遠い形だけ
        `#include <begin_vertex>
        vec3 lodOrigin = (modelMatrix * instanceMatrix[3]).xyz;
        float lodDist = distance(lodOrigin, uLodCamera);
        vLodFade = clamp((lodDist - uLodStart) / uLodBand, 0.0, 1.0);
        // 0 = 描く、1 = 消す（遠くの小さな植物を、点の模様で少しずつ消す）
        vCull = clamp((lodDist - uCullStart) / uCullBand, 0.0, 1.0);
        // この頂点とカメラの距離（葉をカメラのすぐ前で透かすため。下の fadeNearCamera）
        vCamDist = distance((modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz, uLodCamera);`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        varying float vLodFade;
        varying float vCull;
        varying float vCamDist;
        float lodDither(vec2 p) {
          // 4×4 のバイエル行列（となり合う点の値が離れるように並べた表）。画面の画素ごとに 0〜1 のしきい値を返す
          const float m[16] = float[16](0., 8., 2., 10., 12., 4., 14., 6., 3., 11., 1., 9., 15., 7., 13., 5.);
          ivec2 i = ivec2(mod(p, 4.0));
          return (m[i.x + i.y * 4] + 0.5) / 16.0;
        }`,
      )
      .replace(
        "#include <clipping_planes_fragment>",
        `#include <clipping_planes_fragment>
        ${role === "near" ? "if (vLodFade > lodDither(gl_FragCoord.xy)) discard;" : "if (vLodFade <= lodDither(gl_FragCoord.xy) || vCull > lodDither(gl_FragCoord.xy)) discard;"}
        ${fadeNearCamera ? "if (vCamDist < 0.4 + 0.9 * lodDither(gl_FragCoord.xy)) discard;" : ""}`,
      );
  };
  // three.js は、材質の作り方が同じなら同じシェーダーを使い回す。近い形と遠い形でシェーダーの中身が違うので、別の名前を付ける
  mat.customProgramCacheKey = () => `${key}-lod-${role}`;
  return mat;
}

// 植物の種類の名前。区画の中の植物を数える（genki.ts）・植える（main.ts）・保存する（craft/save.ts）ときに使う
export type FloraKind = "conifer" | "cycad" | "rock" | "fern";
// 植えられる種類（岩は植物ではないので植えない）
export type PlantableKind = Exclude<FloraKind, "rock">;
export type PlantedPlant = { kind: PlantableKind; x: number; z: number };

// 植えられる数（1種類あたり）。InstancedMesh は作るときに入れ物の大きさを決めるので、最初の本数にこの分を足しておく
const PLANT_CAP = 600;

type Kind = {
  id: FloraKind;
  near: THREE.BufferGeometry;
  far: THREE.BufferGeometry;
  material: () => THREE.Material; // 近い形と遠い形で別の材質にする（入れ替わりのディザの向きが逆のため）ので、作る関数を渡す
  key: string; // シェーダーを使い回すための材質の名前
  lodDistance: number; // カメラからこれより遠いと、簡単な形にする（m）
  band: number; // 近い形と遠い形を混ぜて入れ替える幅（m）。lodDistance の前後 band/2 ずつ
  count: number;
  scale: [number, number]; // 大きさの幅（m）
  width?: [number, number]; // 高さに対する横幅の倍率（針葉樹だけ。細いメタセコイア〜広がるヌマスギ）
  reach: number; // 柵を置いたときに片付ける広さ（大きさに対する倍率。根元から枝や葉の届く所まで）
  shadow: boolean;
  avoidFences: boolean; // 区画の中や柵のそばには置かない（恐竜が木をすり抜けて見えないように）
  forest?: boolean; // まわりの森に集める（背の高い木）
  // 歩くモード（walk.ts）で人が通り抜けられない太さ（横幅に対する倍率）。無ければ通り抜けられる（シダは葉だけなので）
  solid?: number;
  // 通り抜けられない部分の高さ（大きさに対する倍率）。うしろから見るカメラが、低い岩の上は越えられるように（walk.ts）
  solidTop?: number;
  // 植えたときの大きさの幅（m）。無ければ scale と同じ。針葉樹は若い木として植える（大きな木をいきなり植えると、パークが隠れるため）
  plantScale?: [number, number];
  // これより遠いと描かない（m）。distance の前後 band/2 ずつで、点の模様で少しずつ消す。
  // 地図を 512m 四方にしたときに足した（小さなシダや岩は、遠くでは数画素にしかならないのに、本数が多くて重いため）。無ければ消さない
  cull?: { distance: number; band: number };
};

// 植物を並べ直す塊の大きさ（m）と、地図の1辺の塊の数
const TILE = 16;
const TILES = Math.ceil((2 * HALF) / TILE);

// 1種類の植物。近い形と遠い形の2つのインスタンス描画を持ち、1本ずつの位置と行列は自分で覚えておく
// （柵で消したり、近い・遠いを入れ替えたりするため）
class Layer {
  readonly near: THREE.InstancedMesh;
  readonly far: THREE.InstancedMesh;
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly z: Float32Array;
  readonly reach: Float32Array;
  readonly matrices: Float32Array;
  readonly colors: Float32Array;
  // 1本ずつ、植えたものか（1）、最初から生えていたものか（0）。植えたものだけを保存し、遊び方を切り替えたときに片づけるため
  readonly planted: Uint8Array;
  readonly kind: Kind;
  readonly cap: number;
  n = 0;
  constructor(kind: Kind) {
    this.kind = kind;
    const cap = kind.count + (kind.id === "rock" ? 0 : PLANT_CAP);
    this.cap = cap;
    this.near = this.mesh(kind.near, cap, "near");
    this.far = this.mesh(kind.far, cap, "far");
    this.x = new Float32Array(cap);
    this.y = new Float32Array(cap);
    this.z = new Float32Array(cap);
    this.reach = new Float32Array(cap);
    this.matrices = new Float32Array(cap * 16);
    this.colors = new Float32Array(cap * 3);
    this.planted = new Uint8Array(cap);
  }
  private mesh(geo: THREE.BufferGeometry, cap: number, role: "near" | "far") {
    const { lodDistance: lod, band, key, cull } = this.kind;
    const m = new THREE.InstancedMesh(geo, withLodFade(this.kind.material(), role, lod, band, key, cull), cap);
    // 影を描くときの材質にも、同じ入れ替えを入れる（入れないと、入れ替えの幅の中では両方の形の影が重なって濃くなり、
    // 振り分け直すたびに影の形が変わった）。絵とアルファテストは three.js が本体の材質から写してくれる
    m.customDepthMaterial = withLodFade(new THREE.MeshDepthMaterial(), role, lod, band, "depth", cull);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); // カメラが動くと中身を入れ替えるため
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
    m.castShadow = this.kind.shadow;
    m.receiveShadow = true;
    m.count = 0;
    return m;
  }
  push(x: number, y: number, z: number, reach: number, matrix: THREE.Matrix4, color: THREE.Color, planted = false) {
    const k = this.n++;
    this.planted[k] = planted ? 1 : 0;
    this.x[k] = x;
    this.y[k] = y;
    this.z[k] = z;
    this.reach[k] = reach;
    matrix.toArray(this.matrices, k * 16);
    color.toArray(this.colors, k * 3);
    this.ordered = false;
  }
  // k 番目を消す。最後の1本を空いた所へ移すので、ずらす手間が無い（並び順は関係ないため）
  removeAt(k: number) {
    const last = --this.n;
    this.x[k] = this.x[last];
    this.y[k] = this.y[last];
    this.z[k] = this.z[last];
    this.reach[k] = this.reach[last];
    this.planted[k] = this.planted[last];
    this.matrices.copyWithin(k * 16, last * 16, last * 16 + 16);
    this.colors.copyWithin(k * 3, last * 3, last * 3 + 3);
    this.ordered = false;
  }

  // --- 塊（TILE m 四方）ごとの並べ替え。
  // 前は、カメラが 4m 動くたびに1本ずつ距離を測って写していた。地図を 512m 四方にすると約3万本になり、
  // 1回に約10ms かかって画面が一瞬止まった（docs/field.md の「512m 四方の試し」）。
  // 1本ずつの並びを塊ごとにまとめておけば、距離は塊ごとに1回測るだけで、塊の分をまとめて写せる
  private ordered = false;
  private tileStart = new Int32Array(TILES * TILES + 1);
  private tileMinY = new Float32Array(TILES * TILES);
  private tileMaxY = new Float32Array(TILES * TILES);
  // 植物が増えた・減ったときだけ、塊の順に並べ直す（数え上げの並べ替え。本数に比例する時間で済む）
  private reorder() {
    const n = this.n;
    const tileOf = new Int32Array(n);
    const counts = new Int32Array(TILES * TILES + 1);
    for (let k = 0; k < n; k++) {
      const tx = Math.min(TILES - 1, Math.max(0, Math.floor((this.x[k] + HALF) / TILE)));
      const tz = Math.min(TILES - 1, Math.max(0, Math.floor((this.z[k] + HALF) / TILE)));
      tileOf[k] = tz * TILES + tx;
      counts[tileOf[k] + 1]++;
    }
    for (let t = 0; t < TILES * TILES; t++) counts[t + 1] += counts[t];
    this.tileStart.set(counts);
    const next = counts.slice(0, TILES * TILES);
    const x = this.x.slice(0, n), y = this.y.slice(0, n), z = this.z.slice(0, n);
    const reach = this.reach.slice(0, n), planted = this.planted.slice(0, n);
    const matrices = this.matrices.slice(0, n * 16), colors = this.colors.slice(0, n * 3);
    this.tileMinY.fill(Infinity);
    this.tileMaxY.fill(-Infinity);
    for (let k = 0; k < n; k++) {
      const t = tileOf[k];
      const j = next[t]++;
      this.x[j] = x[k];
      this.y[j] = y[k];
      this.z[j] = z[k];
      this.reach[j] = reach[k];
      this.planted[j] = planted[k];
      this.matrices.set(matrices.subarray(k * 16, k * 16 + 16), j * 16);
      this.colors.set(colors.subarray(k * 3, k * 3 + 3), j * 3);
      this.tileMinY[t] = Math.min(this.tileMinY[t], y[k]);
      // 高さは根元の位置。木のてっぺんまでは数えないが、距離の差は数 m なので、下の slack の中に入る
      this.tileMaxY[t] = Math.max(this.tileMaxY[t], y[k]);
    }
    this.ordered = true;
  }

  // カメラからの距離で、近い形と遠い形に振り分け直す。
  // 入れ替えの幅（band）の中にいる植物は両方に入れる。振り分け直すのはカメラが 4m 動いたときだけなので、
  // その間に距離が 4m 変わっても幅からはみ出さないよう、少し広めに両方へ入れておく（どちらを描くかはシェーダーが決める）。
  // 塊の中で一番近い所が近い形の範囲に入れば、塊ごと近い形に入れる（塊の奥の植物は、シェーダーが遠い形にする）
  sort(cam: THREE.Vector3) {
    if (!this.ordered) this.reorder();
    const slack = this.kind.band / 2 + 4.5;
    const nearMax = this.kind.lodDistance + slack;
    const farMin = Math.max(0, this.kind.lodDistance - slack);
    // これより遠い塊は、どちらの形でも描かない（シェーダーで消し終わる距離のさらに外）
    const cullMax = this.kind.cull ? this.kind.cull.distance + this.kind.cull.band / 2 + 4.5 : Infinity;
    const nm = this.near.instanceMatrix.array as Float32Array;
    const fm = this.far.instanceMatrix.array as Float32Array;
    const nc = this.near.instanceColor!.array as Float32Array;
    const fc = this.far.instanceColor!.array as Float32Array;
    let a = 0;
    let b = 0;
    for (let t = 0; t < TILES * TILES; t++) {
      const s = this.tileStart[t];
      const e = this.tileStart[t + 1];
      if (s === e) continue;
      const x0 = (t % TILES) * TILE - HALF;
      const z0 = Math.floor(t / TILES) * TILE - HALF;
      const dx = Math.max(x0 - cam.x, 0, cam.x - x0 - TILE);
      const dz = Math.max(z0 - cam.z, 0, cam.z - z0 - TILE);
      const dy = Math.max(this.tileMinY[t] - cam.y, 0, cam.y - this.tileMaxY[t]);
      const dMin = Math.hypot(dx, dy, dz);
      const dMax = Math.hypot(
        Math.max(Math.abs(cam.x - x0), Math.abs(cam.x - x0 - TILE)),
        Math.max(Math.abs(cam.y - this.tileMinY[t]), Math.abs(cam.y - this.tileMaxY[t])),
        Math.max(Math.abs(cam.z - z0), Math.abs(cam.z - z0 - TILE)),
      );
      if (dMin > cullMax) continue;
      const len = e - s;
      if (dMin < nearMax) {
        nm.set(this.matrices.subarray(s * 16, e * 16), a * 16);
        nc.set(this.colors.subarray(s * 3, e * 3), a * 3);
        a += len;
      }
      if (dMax > farMin) {
        fm.set(this.matrices.subarray(s * 16, e * 16), b * 16);
        fc.set(this.colors.subarray(s * 3, e * 3), b * 3);
        b += len;
      }
    }
    for (const [mesh, count] of [[this.near, a], [this.far, b]] as const) {
      mesh.count = count;
      mesh.visible = count > 0;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor!.needsUpdate = true;
      mesh.boundingSphere = null; // 画面の外の判定に使う範囲を、入れ替えた後の中身で計算し直させる
    }
  }
}

// 点 (px, pz) から線分 (ax, az)-(bx, bz) までの水平の距離
export function distToSegment(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax;
  const dz = bz - az;
  const len2 = dx * dx + dz * dz;
  const t = len2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / len2)) : 0;
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}

// 1本を置く（最初に生やすときと、植えるときに使う）
const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpS = new THREE.Vector3();
const tmpP = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const tmpTint = new THREE.Color();
function placeOne(layer: Layer, x: number, z: number, scale: [number, number], rand: () => number, planted: boolean) {
  const kind = layer.kind;
  const size = scale[0] + rand() * (scale[1] - scale[0]);
  const w = kind.width ? size * (kind.width[0] + rand() * (kind.width[1] - kind.width[0])) : size;
  const y = heightAt(x, z) - 0.1;
  tmpP.set(x, y, z);
  tmpQ.setFromAxisAngle(UP, rand() * Math.PI * 2);
  tmpS.set(w, size, w);
  tmpM.compose(tmpP, tmpQ, tmpS);
  // 1本ずつ色を少し変えて、同じ形が並んでいる感じを減らす
  // （絵の色に掛け合わせる値なので、白に近い色で明るさと赤み・青みをわずかに揺らす）
  const b = 0.8 + rand() * 0.4;
  tmpTint.setRGB(b * (0.95 + rand() * 0.1), b, b * (0.9 + rand() * 0.1));
  layer.push(x, y, z, kind.reach * w, tmpM, tmpTint, planted);
}

export class Flora {
  readonly group = new THREE.Group();
  private layers: Layer[] = [];
  private lastCam = new THREE.Vector3(Infinity, 0, 0);
  private dirty = true;

  constructor(blocked: (x: number, z: number) => boolean) {
    const rand = seeded(20261018);
    const atlas = createAtlas();
    const leaf = () => foliageMaterial(atlas);
    const stone = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
    // 本数は 1ha（100m 四方）あたりの数で決め、地図の面積を掛ける（地図を広げても、森やシダの混み具合が変わらないように）。
    // 160m 四方の地図のときの本数（針葉樹 260・ソテツ 280・岩 140・シダ 2,600）を、その面積 2.56ha で割った値にした
    const perHectare = (n: number) => Math.round((n * (2 * HALF) ** 2) / 10000);
    const kinds: Kind[] = [
      {
        id: "conifer",
        near: coniferGeometry(11, 5, 6),
        far: coniferGeometry(6, 4, 4, 1.3),
        material: leaf,
        key: "leaf",
        lodDistance: 110,
        band: 20,
        count: perHectare(100),
        scale: [12, 24],
        width: [0.8, 1.25],
        reach: 0.25, // いちばん下の枝の先（垂れて柵の高さまで下がる）
        shadow: true,
        avoidFences: true,
        forest: true,
        plantScale: [8, 14],
        solid: 0.03, // 幹の根元の太さ 0.024 に、皮のでこぼこの分を少し足す
        solidTop: 0.95, // 幹のてっぺん
      },
      {
        id: "cycad",
        near: cycadGeometry(14, 2, 7),
        far: cycadGeometry(7, 1, 5),
        material: leaf,
        key: "leaf",
        lodDistance: 130, // 遠い形は真上から見ると幹の黒い点が目立ったので、パーク全体を見る距離までは近い形にする（280本だけなので軽い）
        band: 20,
        count: perHectare(110),
        scale: [1.6, 3],
        cull: { distance: 300, band: 50 },
        reach: 0.9, // 葉の先まで
        shadow: true,
        avoidFences: true,
        solid: 0.15, // 幹の根元の太さ（葉は通り抜けられる）
        solidTop: 0.6, // 幹のてっぺん（その上の葉は通り抜けられる）
      },
      {
        id: "rock",
        near: rockGeometry(1),
        far: rockGeometry(0),
        material: stone,
        key: "stone",
        lodDistance: 60,
        band: 12,
        count: perHectare(55),
        scale: [0.6, 2.2],
        cull: { distance: 260, band: 40 },
        reach: 1.2, // こぶの出っ張りまで
        shadow: true,
        avoidFences: true,
        solid: 0.85, // 横 1.0・奥行き 0.8 の楕円の岩を円で近似する（こぶの出っ張りで ±16% 揺れる）
        solidTop: 0.6, // 高さは横幅の 0.55 倍（こぶで最大 0.68 倍）で、根元を 0.1m 埋めている
      },
      {
        id: "fern",
        near: fernGeometry(8, 3),
        far: fernGeometry(5, 1),
        material: leaf,
        key: "leaf",
        lodDistance: 55,
        band: 12,
        count: perHectare(1000),
        scale: [0.8, 1.8],
        // 200m 先のシダ（高さ 1〜2m）は、フル HD で十数画素。地面の色に溶けて目立たないので描かない
        cull: { distance: 200, band: 40 },
        reach: 0.6,
        shadow: false,
        avoidFences: false,
      },
    ];
    for (const kind of kinds) {
      const layer = new Layer(kind);
      for (let tries = 0; layer.n < kind.count && tries < kind.count * 20; tries++) {
        const x = (rand() * 2 - 1) * (HALF - 2);
        const z = (rand() * 2 - 1) * (HALF - 2);
        // 水の中には、どの種類も置かない（シダは柵のそばにも生やすので、下の blocked を呼ばない。そのため水の判定はここでする）
        if (isWaterAt(x, z)) continue;
        if (kind.avoidFences && blocked(x, z)) continue;
        if (kind.forest) {
          // 地図の真ん中（パークを作る所）は開けた土地にして、背の高い木はまわりの森に集める。
          // 木が区画のそばにあると、斜め上から見たときにパークが隠れてしまったため。
          // 木は群れて生えるほうが自然なので、森になりやすい所（大きな波が高い所）に多く置く
          // 開けた土地は真ん中から OPEN_RADIUS m まで（地図の広さの割合ではなく m で決め、広げた分は森になる）
          const r = (Math.hypot(x, z) / OPEN_RADIUS) * 0.55;
          if (r < 0.55 && rand() > r * r) continue;
          if (Math.sin(x * 0.045 + 1) * Math.cos(z * 0.05 - 0.5) < 0.05 && rand() < 0.8) continue;
        }
        placeOne(layer, x, z, kind.scale, rand, false);
      }
      this.layers.push(layer);
      this.group.add(layer.near, layer.far);
    }
  }

  // 中身が変わるたびに1つ増える番号。区画の中の植物の数え直し（genki.ts）を、変わったときだけにするため
  version = 0;

  // (x, z) に1本植える。入れ物がいっぱいなら false。
  // 大きさ・向き・色は位置から決める（保存は種類と位置だけにして、読み込み直しても同じ見た目にするため）
  // ok を渡すと、枝や葉の届く広さ（reach、m）が決まったところで呼び、false なら植えない（柵の近くに植えないため）
  plant(kind: PlantableKind, x: number, z: number, ok?: (reach: number) => boolean): boolean {
    const layer = this.layers.find((l) => l.kind.id === kind)!;
    if (layer.n >= layer.cap) return false;
    const seed = (Math.round(x * 100) * 73856093) ^ (Math.round(z * 100) * 19349663);
    const scale = layer.kind.plantScale ?? layer.kind.scale;
    if (ok) {
      // placeOne と同じ順番で乱数を引いて、横幅だけ先に出す
      const r = seeded(seed);
      const size = scale[0] + r() * (scale[1] - scale[0]);
      const w = layer.kind.width ? size * (layer.kind.width[0] + r() * (layer.kind.width[1] - layer.kind.width[0])) : size;
      if (!ok(layer.kind.reach * w)) return false;
    }
    placeOne(layer, x, z, scale, seeded(seed), true);
    this.changed();
    return true;
  }

  // 植えたものを全部取り除く（遊び方を切り替えて、パークを片づけるとき）
  removePlanted() {
    for (const layer of this.layers) {
      for (let k = 0; k < layer.n; ) {
        if (layer.planted[k]) layer.removeAt(k);
        else k++;
      }
    }
    this.changed();
  }

  // 植えたものの一覧（保存用）
  plantedList(): PlantedPlant[] {
    const out: PlantedPlant[] = [];
    for (const layer of this.layers) {
      const kind = layer.kind.id;
      if (kind === "rock") continue;
      for (let k = 0; k < layer.n; k++) {
        if (layer.planted[k]) out.push({ kind, x: layer.x[k], z: layer.z[k] });
      }
    }
    return out;
  }

  // 植物と岩を1本ずつ数える。group(x, z) が返す番号（区画の番号など）ごとに、種類ごとの数を足す。-1 は数えない
  countBy(group: (x: number, z: number) => number, groups: number): Record<FloraKind, number>[] {
    const out = Array.from({ length: groups }, () => ({ conifer: 0, cycad: 0, rock: 0, fern: 0 }));
    for (const layer of this.layers) {
      for (let k = 0; k < layer.n; k++) {
        const g = group(layer.x[k], layer.z[k]);
        if (g >= 0) out[g][layer.kind.id]++;
      }
    }
    return out;
  }

  private changed() {
    this.dirty = true;
    this.version++;
  }

  // 線分（柵の1区間）から margin（m）以内に枝や葉がかかる植物と岩を取り除く。消した数を返す
  clearAlongSegment(ax: number, az: number, bx: number, bz: number, margin = 1.5): number {
    let removed = 0;
    for (const layer of this.layers) {
      for (let k = 0; k < layer.n; ) {
        if (distToSegment(layer.x[k], layer.z[k], ax, az, bx, bz) < margin + layer.reach[k]) {
          layer.removeAt(k); // 最後の1本が k に来るので、k は進めずにもう一度調べる
          removed++;
        } else {
          k++;
        }
      }
    }
    if (removed) this.changed();
    return removed;
  }

  // 毎フレーム呼ぶ。カメラが 4m 以上動いたときだけ、近い形・遠い形を振り分け直す
  // （毎フレームやると、止まっていても植物の行列を GPU に送り直すことになるため）
  update(camera: THREE.Camera) {
    lodCamera.value.copy(camera.position); // 入れ替えの割合はシェーダーが毎フレーム計算する
    if (!this.dirty && camera.position.distanceToSquared(this.lastCam) < 16) return;
    this.lastCam.copy(camera.position);
    this.dirty = false;
    for (const layer of this.layers) layer.sort(camera.position);
  }

  // (x, z) から range（m）以内にある、通り抜けられない幹と岩（歩くモードの当たり判定に使う）。
  // 全部で千数百本なので、毎フレーム全部を調べても軽い（場所ごとの表は作らない）
  // top は、通り抜けられない部分の地面からの高さ（m）
  obstaclesNear(x: number, z: number, range: number): { x: number; z: number; r: number; top: number }[] {
    const out: { x: number; z: number; r: number; top: number }[] = [];
    for (const layer of this.layers) {
      const solid = layer.kind.solid;
      if (!solid) continue;
      for (let k = 0; k < layer.n; k++) {
        // 横幅 w は覚えていないが、reach ＝ kind.reach × w なので、そこから戻す
        const r = (layer.reach[k] / layer.kind.reach) * solid;
        const dx = layer.x[k] - x;
        const dz = layer.z[k] - z;
        if (dx * dx + dz * dz >= (range + r) ** 2) continue;
        // 大きさ（高さ）は、行列の2列目（y の向き）の長さ
        const m = layer.matrices;
        const size = Math.hypot(m[k * 16 + 4], m[k * 16 + 5], m[k * 16 + 6]);
        out.push({ x: layer.x[k], z: layer.z[k], r, top: size * (layer.kind.solidTop ?? 1) });
      }
    }
    return out;
  }

  // (x, z) から range（m）以内に枝や葉がかかる木・ソテツ・岩の、いちばん高いてっぺん（m）。無ければ -Infinity。
  // 空を飛ぶ翼竜（flyers.ts）が、木に突っ込まないための高さに使う。シダは低いので数えない
  topNear(x: number, z: number, range: number): number {
    let top = -Infinity;
    for (const layer of this.layers) {
      if (!layer.kind.avoidFences) continue; // シダ（柵のそばにも生やす低い草）だけが false
      const geo = layer.kind.near;
      if (!geo.boundingBox) geo.computeBoundingBox();
      const h = geo.boundingBox!.max.y;
      for (let k = 0; k < layer.n; k++) {
        const dx = layer.x[k] - x;
        const dz = layer.z[k] - z;
        if (dx * dx + dz * dz > (range + layer.reach[k]) ** 2) continue;
        // 置くときの行列は、Y 軸まわりの回転と拡大だけ。並びの 5 番目が高さの倍率
        top = Math.max(top, layer.y[k] + h * layer.matrices[k * 16 + 5]);
      }
    }
    return top;
  }

  // 今の数（記録・確認用）
  stats() {
    return this.layers.map((l) => ({ total: l.n, near: l.near.count, far: l.far.count }));
  }
}

export function createFlora(blocked: (x: number, z: number) => boolean): Flora {
  return new Flora(blocked);
}
