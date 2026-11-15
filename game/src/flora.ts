import * as THREE from "three";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { heightAt } from "./terrain";
import { currentLook, type FloraRule } from "./world/fields";
import { WATER_Y, WET, forestAt, landAt } from "./world/land";
import { fbm } from "./world/noise";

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
// 三畳紀（チンル層の植物。fields.ts の plants が "chinle"）では、針葉樹の枝の場所に、枝（上半分）とトクサ（下半分）を描く。
// フィールドは1つずつしか開かないので、絵の場所を分け合える
const CHINLE = currentLook().plants === "chinle";
const SHOOT_UV = rect(512, 0, 512, 256); // 幹につく側が左、枝先が右
const HORSETAIL_UV = rect(512, 256, 512, 256); // 根元が左、先が右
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

// 三畳紀の針葉樹の枝。チンル層からは、短い錐のような葉（Pagiophyllum）やうろこのような葉（Brachyphyllum）の枝が見つかる。
// 化石の木（Agathoxylon）にどの葉がついていたかは分かっていない（Ash & Creber 2000）ので、チンル層に多い錐のような葉にした。
// 枝の軸から小枝が左右に出て、どれも短い葉が前向きにびっしりつく。メタセコイアの平たい葉の並びより、細くごつごつした枝になる
function drawShoot(ctx: CanvasRenderingContext2D, rnd: () => number) {
  // 2026-11-04 に描き直した。前は小枝のあいだを暗い緑で塗りつぶし、その上に短い葉を左右に並べていたので、
  // 近くで見ると平たい「魚の骨」のようで、暗く汚れて見えた（オーナーの感想「木がきたなくてあらい」）。
  // 今は、うろこのような葉でおおわれた、ひものように太い小枝（Brachyphyllum・Pagiophyllum の枝の化石の形）が、
  // 枝分かれしながら広がる形にした。1本ずつ、ふちを暗く・真ん中を明るく塗って丸みを出し、先の若い所は黄みのある明るい緑にする
  const ox = 512;
  const cy = 128;
  // ひものような小枝を1本描く。(x0, y0) から向き a（ラジアン）へ len px、太さ w px から先へ細くなる。少しずつ曲げる
  const rope = (x0: number, y0: number, a: number, len: number, w: number) => {
    const pts: [number, number][] = [[x0, y0]];
    const bend = (rnd() - 0.5) * 0.5;
    for (let k = 1; k <= 8; k++) {
      const t = k / 8;
      const ang = a + bend * t;
      const [px, py] = pts[k - 1];
      pts.push([px + Math.cos(ang) * (len / 8), py + Math.sin(ang) * (len / 8)]);
    }
    // 3回重ねて塗る: 暗いふち → 本体の緑 → 上側の明るいすじ
    const layers: [number, string, number][] = [
      [1.35, hsl(110, 32, 15), 0],
      [1.0, hsl(98 + rnd() * 12, 34 + rnd() * 10, 28 + rnd() * 6), 0],
      [0.38, hsl(84 + rnd() * 10, 40, 42 + rnd() * 8), -0.22],
    ];
    ctx.lineCap = "round";
    for (const [k, color, shift] of layers) {
      ctx.strokeStyle = color;
      for (let i = 0; i < 8; i++) {
        const t = i / 8;
        ctx.lineWidth = Math.max(1.2, w * k * (1 - 0.55 * t));
        ctx.beginPath();
        ctx.moveTo(pts[i][0], pts[i][1] + shift * w);
        ctx.lineTo(pts[i + 1][0], pts[i + 1][1] + shift * w);
        ctx.stroke();
      }
    }
    // うろこのような葉の、小さな明るい点
    ctx.fillStyle = "rgba(190,215,120,0.35)";
    for (let i = 0; i < len / 3; i++) {
      const t = rnd();
      const q = pts[Math.min(7, Math.floor(t * 8))];
      ctx.fillRect(q[0] + (rnd() - 0.5) * w, q[1] + (rnd() - 0.5) * w, 1.4, 1.4);
    }
    // 先の若い所
    const tip = pts[8];
    ctx.fillStyle = hsl(78, 48, 50);
    ctx.beginPath();
    ctx.arc(tip[0], tip[1], Math.max(1.2, w * 0.35), 0, Math.PI * 2);
    ctx.fill();
    return pts;
  };
  // 幹につく側から先へ、小枝を左右に出す。小枝からもう一度小さな枝を出す（二度の枝分かれ）
  let side = 1;
  for (let s = 0.03; s < 0.95; s += 0.055) {
    side = -side;
    const bx = ox + 10 + 480 * s;
    const len = (1 - s) * 95 + 22;
    const a = side * (0.65 + rnd() * 0.35);
    const pts = rope(bx, cy, a, len, 7 - 2.5 * s);
    for (const at of [0.35, 0.7]) {
      const q = pts[Math.round(at * 8)];
      rope(q[0], q[1], a + side * (0.5 + rnd() * 0.3) * (rnd() < 0.5 ? 1 : -1), len * 0.42, 4.2 - 1.5 * s);
    }
  }
  // 枝の軸（いちばん上に描き、小枝の付け根を隠す）
  rope(ox + 6, cy, 0, 496, 9);
}

// 大きなトクサ（Neocalamites）の茎1本。節で区切られた緑の茎に、節ごとに細い葉が輪のようにつき、先に胞子をつくる穂がつく。
// 横向きに描く（根元が左）。板に貼るときは、この横の向きを上へ向ける
function drawHorsetail(ctx: CanvasRenderingContext2D, rnd: () => number) {
  const x0 = 516;
  const x1 = 1000;
  const cy = 384;
  const nodes = 13;
  // 節ごとの葉（茎より先に描き、付け根を茎で隠す）
  for (let k = 1; k < nodes; k++) {
    const t = k / nodes;
    const x = x0 + (x1 - x0) * t;
    const len = 78 * (1 - t) + 18;
    for (let j = 0; j < 9; j++) {
      const sg = j % 2 ? 1 : -1;
      const a = 0.35 + 0.75 * (j / 8) + (rnd() - 0.5) * 0.15;
      ctx.strokeStyle = hsl(80 + rnd() * 14, 42 + rnd() * 12, 30 + rnd() * 12);
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(x, cy);
      // 先へ向かって少しそる
      ctx.quadraticCurveTo(x + Math.cos(a) * len * 0.5, cy + sg * Math.sin(a) * len * 0.55, x + Math.cos(a * 0.8) * len, cy + sg * Math.sin(a * 0.8) * len);
      ctx.stroke();
    }
  }
  // 茎。黄みのある緑で、節は暗い帯
  for (let k = 0; k < nodes; k++) {
    const t0 = k / nodes;
    const t1 = (k + 1) / nodes;
    const w = 7 - 3.5 * t0;
    ctx.fillStyle = hsl(74 + rnd() * 6, 40, 40 + rnd() * 6);
    ctx.fillRect(x0 + (x1 - x0) * t0, cy - w / 2, (x1 - x0) * (t1 - t0) + 1, w);
    // 縦のすじ（茎のみぞ）
    ctx.fillStyle = "rgba(40,60,20,0.35)";
    ctx.fillRect(x0 + (x1 - x0) * t0, cy - 0.6, (x1 - x0) * (t1 - t0), 1.2);
    ctx.fillStyle = "#3b4520";
    ctx.fillRect(x0 + (x1 - x0) * t1 - 2, cy - w / 2 - 1, 4, w + 2);
  }
  // 先の穂（胞子をつくる所）
  ctx.fillStyle = "#7a6a3a";
  ctx.beginPath();
  ctx.ellipse(x1 + 4, cy, 12, 5, 0, 0, Math.PI * 2);
  ctx.fill();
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

// --- 2枚目の絵（2026-11-15）。広葉樹の葉のかたまり・下草・花の咲く草・広葉樹の幹の皮。
// ヘル・クリーク層の葉の化石は約9割が花の咲く植物（docs/ghost-ranch.md の「ヘル・クリーク層の植物」）なのに、前は針葉樹・シダ・ソテツしか無かった。
// 花の咲く植物の葉の形はいろいろあるが、どの木がどの葉かまでは描き分けない（丸い葉の広葉樹と、小さな花の草。形は想像）
const LEAF_UV = rect(0, 0, 512, 512);
const UNDER_UV = rect(512, 0, 512, 512); // 根元が下の真ん中
const HERB_UV = rect(0, 512, 512, 512); // 根元が下の真ん中
const BROAD_BARK_UV = rect(528, 528, 224, 480);

// 広葉樹の葉のかたまり。丸いかたまりの中に、だ円の葉をたくさん重ねる。奥の葉は暗く、手前の葉は明るくして、厚みを出す
function drawLeafCluster(ctx: CanvasRenderingContext2D, rnd: () => number) {
  const cx = 256;
  const cy = 256;
  const leaf = (x: number, y: number, a: number, len: number, light: number) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a);
    ctx.fillStyle = hsl(92 + rnd() * 26, 38 + rnd() * 16, light);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(len * 0.3, -len * 0.32, len * 0.8, -len * 0.22, len, 0);
    ctx.bezierCurveTo(len * 0.8, len * 0.22, len * 0.3, len * 0.32, 0, 0);
    ctx.fill();
    // 葉の真ん中のすじ
    ctx.strokeStyle = hsl(84, 40, light + 12);
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(2, 0);
    ctx.lineTo(len * 0.92, 0);
    ctx.stroke();
    ctx.restore();
  };
  // 3層: 奥（暗い・内側）→ 中 → 手前（明るい・外側まで）
  for (const [count, radius, light, len] of [[70, 150, 17, 62], [90, 185, 26, 58], [80, 215, 35, 54]] as const) {
    for (let k = 0; k < count; k++) {
      const a = rnd() * Math.PI * 2;
      const r = Math.sqrt(rnd()) * radius;
      // 葉は外向きを基本に、ばらつかせる
      leaf(cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.92, a + (rnd() - 0.5) * 1.6, len * (0.75 + rnd() * 0.5), light + rnd() * 9);
    }
  }
}

// 下草（低いシダのかたまり）。根元から、小さな羽のような葉が扇に広がる
function drawUndergrowth(ctx: CanvasRenderingContext2D, rnd: () => number) {
  const bx = 768;
  const by = 500;
  const N = 11;
  for (let k = 0; k < N; k++) {
    const spread = ((k / (N - 1)) * 2 - 1) * 1.25 + (rnd() - 0.5) * 0.2; // 真上を 0 に、左右へ
    const len = 330 + rnd() * 130 - Math.abs(spread) * 90;
    const curl = spread * 0.55;
    let x = bx + (rnd() - 0.5) * 30;
    let y = by;
    const steps = 22;
    const light = 28 + rnd() * 10;
    for (let i = 0; i < steps; i++) {
      const t = i / steps;
      const a = -Math.PI / 2 + spread + curl * t * t;
      const nx = x + Math.cos(a) * (len / steps);
      const ny = y + Math.sin(a) * (len / steps);
      // 小葉: 軸の両側に、先へ行くほど短く
      const pl = (26 * (1 - t) + 6) * Math.min(1, 0.3 + t * 4);
      ctx.fillStyle = hsl(84 + rnd() * 18, 44 + rnd() * 12, light + t * 12);
      for (const sg of [-1, 1]) {
        ctx.beginPath();
        ctx.ellipse(x + Math.cos(a + sg * 1.2) * pl * 0.5, y + Math.sin(a + sg * 1.2) * pl * 0.5, pl * 0.55, 4.2, a + sg * 1.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = hsl(80, 36, 22);
      ctx.lineWidth = 3 - 2 * t;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(nx, ny);
      ctx.stroke();
      x = nx;
      y = ny;
    }
  }
}

// 花の咲く草。細い茎に、丸みのある葉と、小さな白や淡い黄色の花。白亜紀の花は小さく目立たないものが多かったので、控えめに
function drawHerb(ctx: CanvasRenderingContext2D, rnd: () => number) {
  const bx = 256;
  const by = 1012;
  const N = 9;
  for (let k = 0; k < N; k++) {
    const spread = ((k / (N - 1)) * 2 - 1) * 0.95 + (rnd() - 0.5) * 0.25;
    const len = 300 + rnd() * 150 - Math.abs(spread) * 70;
    let x = bx + (rnd() - 0.5) * 36;
    let y = by;
    const steps = 9;
    for (let i = 0; i < steps; i++) {
      const t = i / steps;
      const a = -Math.PI / 2 + spread * (0.6 + 0.6 * t);
      const nx = x + Math.cos(a) * (len / steps);
      const ny = y + Math.sin(a) * (len / steps);
      ctx.strokeStyle = hsl(88, 38, 26);
      ctx.lineWidth = 3.2 - 1.6 * t;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(nx, ny);
      ctx.stroke();
      // 葉を互い違いに
      const sg = i % 2 ? 1 : -1;
      const la = a + sg * 1.0;
      const ll = 44 - 16 * t + rnd() * 10;
      ctx.fillStyle = hsl(100 + rnd() * 22, 40 + rnd() * 12, 27 + rnd() * 12);
      ctx.beginPath();
      ctx.ellipse(nx + Math.cos(la) * ll * 0.5, ny + Math.sin(la) * ll * 0.5, ll * 0.56, ll * 0.3, la, 0, Math.PI * 2);
      ctx.fill();
      x = nx;
      y = ny;
    }
    // 先に小さな花（半分くらいの茎に）
    if (rnd() < 0.6) {
      const yellow = rnd() < 0.4;
      for (let pet = 0; pet < 5; pet++) {
        const pa = (pet / 5) * Math.PI * 2 + rnd();
        ctx.fillStyle = yellow ? hsl(52, 78, 74) : hsl(60, 30, 92);
        ctx.beginPath();
        ctx.ellipse(x + Math.cos(pa) * 9, y + Math.sin(pa) * 9, 8, 5, pa, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = hsl(44, 80, 52);
      ctx.beginPath();
      ctx.arc(x, y, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

// 広葉樹の幹の皮。灰色がかった茶色で、浅いひびと、ところどころにコケ
function drawBroadBark(ctx: CanvasRenderingContext2D, rnd: () => number) {
  ctx.fillStyle = "#6b6152";
  ctx.fillRect(512, 512, 256, 512);
  for (let k = 0; k < 220; k++) {
    const x = 512 + rnd() * 256;
    const y = 512 + rnd() * 512;
    ctx.strokeStyle = rnd() < 0.55 ? "rgba(46,40,32,0.55)" : "rgba(150,140,120,0.4)";
    ctx.lineWidth = 1 + rnd() * 2.5;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (rnd() - 0.5) * 10, y + 20 + rnd() * 60);
    ctx.stroke();
  }
  for (let k = 0; k < 26; k++) {
    ctx.fillStyle = `rgba(86,108,58,${0.15 + rnd() * 0.25})`;
    ctx.beginPath();
    ctx.ellipse(512 + rnd() * 256, 512 + rnd() * 512, 10 + rnd() * 26, 8 + rnd() * 18, rnd() * 3, 0, Math.PI * 2);
    ctx.fill();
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

// second: 2枚目の絵（広葉樹・下草・花の咲く草）
function createAtlas(second = false): THREE.Texture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = ATLAS;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  const rnd = seeded(second ? 19 : 7);
  if (second) {
    drawLeafCluster(ctx, rnd);
    drawUndergrowth(ctx, rnd);
    drawHerb(ctx, rnd);
    drawBroadBark(ctx, rnd);
  } else {
    drawFern(ctx, rnd);
    drawCycad(ctx, rnd);
    if (CHINLE) {
      drawShoot(ctx, rnd);
      drawHorsetail(ctx, rnd);
    } else drawSpray(ctx, rnd);
    drawBark(ctx, rnd);
  }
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
// low: いちばん下の枝の高さ（木の高さに対する割合）。恐竜として生きるゲームでは 0.36 に上げて、枝の下に恐竜とカメラが入れるようにする
function coniferGeometry(tiers: number, perTier: number, sides: number, spread = 1, low = 0.26): THREE.BufferGeometry {
  const b = new Builder();
  const rnd = seeded(11);
  trunk(b, 0.024, 0.004, -0.02, 0.95, sides, BARK_UV, 0.9);
  for (let k = 0; k < tiers; k++) {
    const t = k / (tiers - 1); // 0 = 下の段、1 = てっぺんの近く
    const y = low + (0.9 - low) * t;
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

// 三畳紀の針葉樹（化石の木 Agathoxylon。チンル層）。まっすぐな1本の幹に、枝が根元からてっぺんまで不規則につく（Ash & Creber 2000）。
// 今のナンヨウスギのような整った段ではなく、枝の高さ・長さ・本数をばらつかせ、ところどころ枝の無い所を残す。
// 高さ 1 で作り、置くときに 20〜38m に伸ばす。横幅は高さの 0.45〜0.7 倍（細長い木。fields.ts）
function chinleConiferGeometry(branches: number, sides: number, spread = 1): THREE.BufferGeometry {
  const b = new Builder();
  const rnd = seeded(13);
  trunk(b, 0.02, 0.004, -0.02, 0.97, sides, BARK_UV, 0.85);
  for (let k = 0; k < branches; k++) {
    // 下の方は枝がまばらで、上ほど多い（下の枝は、森の中では日が当たらず枯れ落ちやすい）
    const t = Math.pow((k + rnd() * 0.8) / branches, 0.75);
    const y = 0.22 + 0.72 * t;
    // 長さは不規則に。上ほど短い（0.17 + 0.05 にしたら、枝が短くまばらで枯れ木や竹のように見えたので長くした）
    const reach = (0.22 * Math.pow(1 - t, 0.5) + 0.07) * (0.6 + rnd() * 0.7);
    const yaw = rnd() * Math.PI * 2;
    // 1本の枝を、ひねりの違う3枚の板にする（水平と、左右に傾けた2枚。横から見ても上から見ても薄く見えないように）。
    // 2枚のときは、近くで見ると枝が平たい板に見えた（2026-11-04）
    const pitch = -0.05 + rnd() * 0.35 + t * 0.2; // 水平から少し上向き。上の枝ほど立つ
    for (const extra of [0, 1.0, -1.0]) {
      frond(b, {
        base: new THREE.Vector3(0, y, 0),
        yaw: yaw + extra * 0.12,
        pitch,
        // 近い形は2節に分けて、枝先を少し上へ反らせる（ナンヨウスギの仲間の枝のように）。遠い形はまっすぐ
        droop: spread > 1 ? 0 : -0.25,
        length: reach,
        width: reach * 0.8 * spread,
        segs: spread > 1 ? 1 : 2,
        uv: SHOOT_UV,
        alongU: true,
        roll: extra + (rnd() - 0.5) * 0.6,
        shade: [0.45 + 0.3 * t, 0.8 + 0.2 * t],
        center: new THREE.Vector3(0, y - 0.05, 0),
      });
    }
  }
  // てっぺん: 上向きの小さな枝を十字に2枚
  for (const yaw of [0, Math.PI / 2]) {
    frond(b, {
      base: new THREE.Vector3(0, 0.9, 0),
      yaw,
      pitch: Math.PI / 2,
      droop: 0,
      length: 0.1,
      width: 0.05,
      segs: 1,
      uv: SHOOT_UV,
      alongU: true,
      shade: [0.85, 1],
      center: new THREE.Vector3(0, 0.85, 0),
    });
  }
  return b.build();
}

// 大きなトクサの株。何本もの茎がほぼまっすぐ立ち、少しずつ傾く。茎1本は、十字に組んだ2枚の板（drawHorsetail の絵）。
// 高さ 1 で作り、置くときに 1〜2.4m に伸ばす
function horsetailGeometry(stems: number): THREE.BufferGeometry {
  const b = new Builder();
  const rnd = seeded(37);
  for (let s = 0; s < stems; s++) {
    const a = rnd() * Math.PI * 2;
    const r = 0.06 + rnd() * 0.22;
    const base = new THREE.Vector3(Math.cos(a) * r, 0.05, Math.sin(a) * r);
    const length = 0.65 + rnd() * 0.35;
    // 外側の茎ほど、外へ傾く
    const lean = 0.06 + r * 0.6;
    const axis = new THREE.Vector3(Math.cos(a) * Math.sin(lean), Math.cos(lean), Math.sin(a) * Math.sin(lean));
    const tip = base.clone().addScaledVector(axis, length);
    // 茎の軸に直角な、たがいに直角な2つの向き（十字の板）。frond の roll は、ほぼ垂直の茎では幅がつぶれるので使わない
    const yaw = rnd() * Math.PI;
    const s1 = new THREE.Vector3(Math.cos(yaw), 0, Math.sin(yaw)).projectOnPlane(axis).normalize();
    const s2 = new THREE.Vector3().crossVectors(axis, s1).normalize();
    // 絵は横 512・縦 256 なので、板の幅は長さの半分にすると、絵がゆがまない
    for (const side of [s1, s2]) stemCard(b, base, tip, side, length * 0.5, HORSETAIL_UV);
  }
  return b.build();
}

// 茎1本ぶんの板（根元 base から先 tip まで、幅 width、横の向き side）。絵の横の向き（u）を、根元から先へ合わせる。
// 法線は株の中心から外向き（frond と同じ考え方）
function stemCard(b: Builder, base: THREE.Vector3, tip: THREE.Vector3, side: THREE.Vector3, width: number, uv: Rect) {
  const center = new THREE.Vector3(0, -0.3, 0);
  const ids = [base, tip].map((p, i) =>
    [-1, 1].map((sg) => {
      const q = p.clone().addScaledVector(side, (sg * width) / 2);
      const n = q.clone().sub(center).add(new THREE.Vector3(0, 0.4, 0)).normalize();
      const u = i === 0 ? uv.u0 : uv.u1;
      const v = sg < 0 ? uv.v0 : uv.v1;
      return b.vertex(q, n, u, v, i === 0 ? 0.5 : 1); // 根元を暗く
    }),
  );
  b.quad(ids[0][0], ids[0][1], ids[1][1], ids[1][0]);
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

// ソテツ。太く短い幹の上に、かたい葉が冠のように広がる。
// 2026-11-04 に直した: 前は太い円柱（根元 0.15・上 0.11）のてっぺんに葉が乗っていて、オーナーに「砲台の上に草が生えているようで、あらい」と言われた。
// 幹を上へすぼめ（0.13 → 0.075）、角を増やし、外の葉を幹の上の端より少し下から出して、てっぺんを葉で包むようにした
function cycadGeometry(fronds: number, segs: number, sides: number): THREE.BufferGeometry {
  const b = new Builder();
  const rnd = seeded(31);
  trunk(b, 0.13, 0.075, -0.05, 0.56, sides, CYCAD_BARK_UV, 1);
  const bend = segs > 1 ? 1 : 0;
  for (let c = 0; c < fronds; c++) {
    const yaw = (c / fronds) * Math.PI * 2 + rnd() * 0.3;
    const inner = c % 3 === 0;
    const y = inner ? 0.57 : 0.5 + rnd() * 0.04;
    frond(b, {
      base: new THREE.Vector3(Math.cos(yaw) * 0.06, y, Math.sin(yaw) * 0.06),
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

// 幹から枝への、斜めの円柱（広葉樹の太い枝）
function limb(b: Builder, from: THREE.Vector3, to: THREE.Vector3, r0: number, r1: number, sides: number, uv: Rect, shade: number) {
  const axis = to.clone().sub(from).normalize();
  const u = new THREE.Vector3(1, 0, 0).projectOnPlane(axis).normalize();
  const v = new THREE.Vector3().crossVectors(axis, u);
  const ring = (c: THREE.Vector3, r: number, tv: number) => {
    const ids: number[] = [];
    for (let k = 0; k <= sides; k++) {
      const a = (k / sides) * Math.PI * 2;
      const n = u.clone().multiplyScalar(Math.cos(a)).addScaledVector(v, Math.sin(a));
      ids.push(b.vertex(c.clone().addScaledVector(n, r), n, uv.u0 + ((uv.u1 - uv.u0) * k) / sides, tv, shade));
    }
    return ids;
  };
  const lo = ring(from, r0, uv.v0);
  const hi = ring(to, r1, uv.v1);
  for (let k = 0; k < sides; k++) b.quad(lo[k], lo[k + 1], hi[k + 1], hi[k]);
}

// 広葉樹（花の咲く植物の木。2026-11-15）。太い幹が途中で枝に分かれ、その先に葉のかたまりが丸く集まる。
// 葉のかたまりは、樹冠（丸いかたまり）の表面に、外向きの板を並べたもの。法線は樹冠の中心から外向きにそろえる
// （板の向きのままだと、1枚ずつ明るさがばらばらになる。frond と同じ考え方）。高さ 1 で作り、置くときに 9〜18m に伸ばす
function broadleafGeometry(cards: number, limbs: number, sides: number, cardSize: number): THREE.BufferGeometry {
  const b = new Builder();
  const rnd = seeded(41);
  trunk(b, 0.026, 0.016, -0.02, 0.56, sides, BROAD_BARK_UV, 0.95);
  const crown = new THREE.Vector3(0, 0.76, 0);
  const R = new THREE.Vector3(0.3, 0.22, 0.3);
  for (let k = 0; k < limbs; k++) {
    const a = (k / limbs) * Math.PI * 2 + rnd() * 0.8;
    const to = new THREE.Vector3(Math.cos(a) * R.x * 0.62, 0.68 + rnd() * 0.14, Math.sin(a) * R.z * 0.62);
    limb(b, new THREE.Vector3(0, 0.5 + rnd() * 0.05, 0), to, 0.011, 0.004, Math.max(3, sides - 2), BROAD_BARK_UV, 0.8);
  }
  for (let k = 0; k < cards; k++) {
    // 樹冠の表面に、かたよりなく散らす（下の面は少なめ: 下から見上げたときに、幹と枝が少し見えるように）
    const y = 1 - 1.75 * ((k + 0.5) / cards);
    const ring = Math.sqrt(Math.max(0, 1 - y * y));
    const a = k * 2.399963 + rnd() * 0.5; // 黄金角で回す
    const inner = k % 3 === 2 ? 0.62 : 1; // 3枚に1枚は内側に置いて、すき間から奥の葉が見えるように
    const dir = new THREE.Vector3(Math.cos(a) * ring, y, Math.sin(a) * ring);
    const p = crown.clone().add(new THREE.Vector3(dir.x * R.x, dir.y * R.y, dir.z * R.z).multiplyScalar(inner));
    // 板の向き: 外向きから少しばらつかせる。板の「上」は、外向きに直角で、なるべく世界の上を向く
    const out = dir.clone().add(new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(0.7)).normalize();
    const up = new THREE.Vector3(0, 1, 0).projectOnPlane(out);
    if (up.lengthSq() < 0.01) up.set(1, 0, 0).projectOnPlane(out);
    up.normalize();
    const right = new THREE.Vector3().crossVectors(up, out);
    const size = cardSize * (0.8 + rnd() * 0.45);
    const roll = rnd() * Math.PI * 2;
    const rx = right.clone().multiplyScalar(Math.cos(roll)).addScaledVector(up, Math.sin(roll));
    const ry = up.clone().multiplyScalar(Math.cos(roll)).addScaledVector(right, -Math.sin(roll));
    // 下の葉・内側の葉は暗く（上の葉の影になる）
    const shade = (0.55 + 0.45 * (dir.y * 0.5 + 0.5)) * (inner < 1 ? 0.72 : 1);
    const corner = (sx: number, sy: number) => {
      const q = p.clone().addScaledVector(rx, (sx * size) / 2).addScaledVector(ry, (sy * size) / 2);
      const n = q.clone().sub(crown).normalize().lerp(new THREE.Vector3(0, 1, 0), 0.25).normalize();
      return b.vertex(q, n, sx < 0 ? LEAF_UV.u0 : LEAF_UV.u1, sy < 0 ? LEAF_UV.v0 : LEAF_UV.v1, shade);
    };
    b.quad(corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1));
  }
  return b.build();
}

// 下草・花の咲く草（2026-11-15）。根元で交わる何枚かの板に、葉の絵を貼る。地面をびっしりおおって、色だけの地面を隠す。
// 法線は上向きに寄せる（地面と同じように光を受けて、地面になじむ）。高さ 1 で作り、置くときに 0.35〜0.9m に伸ばす
function clumpGeometry(planes: number, uv: Rect, lean: number): THREE.BufferGeometry {
  const b = new Builder();
  const rnd = seeded(47);
  for (let k = 0; k < planes; k++) {
    const a = (k / planes) * Math.PI + rnd() * 0.3;
    const side = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
    const fwd = new THREE.Vector3(-Math.sin(a), 0, Math.cos(a));
    const w = 0.75;
    // 板を少し外へ倒す（真横から見ても、上から見ても、薄い線に見えないように）
    const top = new THREE.Vector3(0, 1, 0).addScaledVector(fwd, lean * (k % 2 ? 1 : -1));
    const ids = [0, 1].map((row) =>
      [-1, 1].map((sg) => {
        const q = side.clone().multiplyScalar(sg * w).addScaledVector(top, row);
        q.y = row === 0 ? -0.04 : q.y; // 根元を少し埋める
        const n = new THREE.Vector3(side.x * sg * 0.35, 1, side.z * sg * 0.35).normalize();
        return b.vertex(q, n, sg < 0 ? uv.u0 : uv.u1, row === 0 ? uv.v0 : uv.v1, row === 0 ? 0.5 : 1);
      }),
    );
    b.quad(ids[0][0], ids[0][1], ids[1][1], ids[1][0]);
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
  // 三畳紀のフィールドは、赤茶色の砂岩で、乾いているのでコケは少ない
  const stone = new THREE.Color(CHINLE ? 0x8a6450 : 0x7b766c);
  const moss = new THREE.Color(CHINLE ? 0x6e6a44 : 0x56663a);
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
    shader.uniforms.uFloraSun = floraUniforms.sunView;
    shader.uniforms.uFloraSunColor = floraUniforms.sunColor;
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform vec3 uFloraSun;\nuniform vec3 uFloraSunColor;")
      .replace(
        "#include <opaque_fragment>",
        // 葉は光を少し通す。太陽の方を見たとき（逆光）に、葉が明るく透けて見える（2026-11-15）。
        // 太陽の向きと色は、ゲームの側が毎フレーム入れる（入れなければ 0 で、前と同じ見た目）
        `outgoingLight += diffuseColor.rgb * uFloraSunColor * pow(max(dot(normalize(-vViewPosition), uFloraSun), 0.0), 3.0);
        #include <opaque_fragment>`,
      )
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

// 植物の材質が共有する値（2026-11-15）。ゲームの側（game/）が毎フレーム書きかえる。何も書かなければ、風も逆光も無い前の見た目のまま
//   wind: (時間（秒）, 強さ, 風の向き x, 風の向き z)
//   push: 植物を押しのける物（自分の恐竜）の位置 (x, y, z) と、届く半径（m）。半径 0 で無し
//   sunView: カメラから見た太陽の向き。sunColor: 逆光で葉が透ける光の色（強さもふくむ）
export const floraUniforms = {
  wind: { value: new THREE.Vector4(0, 0, 0.8, 0.6) },
  push: { value: new THREE.Vector4(0, 0, 0, 0) },
  sunView: { value: new THREE.Vector3(0, 1, 0) },
  sunColor: { value: new THREE.Color(0, 0, 0) },
  // clear.x: カメラのまわりで葉を透かす半径（m）。前からの 1.3 が初めの値。
  // clear.y: カメラから focus（自分の恐竜）までの線のまわりで、葉を透かす半径（m）。0 で無し。
  // うしろから見るカメラと恐竜の間に木の枝が入っても、恐竜が見えるようにする
  clear: { value: new THREE.Vector2(1.3, 0) },
  focus: { value: new THREE.Vector3() },
};

function withLodFade<M extends THREE.Material>(
  mat: M, role: "near" | "far", lod: number, band: number, key: string, cull?: { distance: number; band: number }, wind = false,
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
    shader.uniforms.uFloraWind = floraUniforms.wind;
    shader.uniforms.uFloraPush = floraUniforms.push;
    shader.uniforms.uFloraClear = floraUniforms.clear;
    shader.uniforms.uFloraFocus = floraUniforms.focus;
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nuniform vec4 uFloraWind;\nuniform vec4 uFloraPush;\nuniform vec3 uFloraFocus;\nvarying float vSee;\nuniform float uLodStart;\nuniform float uLodBand;\nuniform float uCullStart;\nuniform float uCullBand;\nuniform vec3 uLodCamera;\nvarying float vLodFade;\nvarying float vCull;\nvarying float vCamDist;",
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
        ${wind ? `
        // 風でゆれる（2026-11-15）。根元は動かさず、高い所ほど大きく。ゆっくりした強弱（突風）と、葉先の細かいふるえを重ねる。
        // ずらす量は世界の向きで決め、1本ずつの向き・大きさ（インスタンスの行列）で、形の中の向きに戻す
        float fH = max(transformed.y, 0.0) * length(instanceMatrix[1].xyz);
        float fGust = 0.5 + 0.5 * sin(uFloraWind.x * 0.6 + lodOrigin.x * 0.045 + lodOrigin.z * 0.03);
        float fSway = sin(uFloraWind.x * 1.6 + lodOrigin.x * 0.33 + lodOrigin.z * 0.29)
          + 0.35 * sin(uFloraWind.x * 4.7 + transformed.x * 9.0 + transformed.z * 7.0 + lodOrigin.z);
        vec3 fOff = vec3(uFloraWind.z, 0.0, uFloraWind.w) * fSway * uFloraWind.y * (0.045 * min(fH, 2.5) + 0.010 * fH) * (0.35 + 0.65 * fGust);
        // 恐竜が通ると、低い植物（高さ 4m まで）が外へ倒れる
        vec2 fAway = lodOrigin.xz - uFloraPush.xz;
        float fPush = (1.0 - smoothstep(uFloraPush.w * 0.45, uFloraPush.w, length(fAway))) * min(fH, 1.2)
          * step(length(instanceMatrix[1].xyz), 4.0) * step(0.001, uFloraPush.w);
        fOff.xz += normalize(fAway + vec2(1e-4)) * fPush * 0.6;
        fOff.y -= fPush * 0.3;
        transformed.x += dot(fOff, instanceMatrix[0].xyz) / dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz);
        transformed.y += fOff.y / length(instanceMatrix[1].xyz);
        transformed.z += dot(fOff, instanceMatrix[2].xyz) / dot(instanceMatrix[2].xyz, instanceMatrix[2].xyz);` : ""}
        // この頂点とカメラの距離（葉をカメラのすぐ前で透かすため。下の fadeNearCamera）
        vec3 fWorld = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
        vCamDist = distance(fWorld, uLodCamera);
        // カメラから自分の恐竜までの線と、この頂点の距離（線のまわりの葉を透かすため。下の fadeNearCamera）
        vec3 fLine = uFloraFocus - uLodCamera;
        vSee = distance(fWorld, uLodCamera + fLine * clamp(dot(fWorld - uLodCamera, fLine) / max(dot(fLine, fLine), 1e-4), 0.0, 1.0));`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        varying float vLodFade;
        varying float vCull;
        varying float vCamDist;
        varying float vSee;
        uniform vec2 uFloraClear;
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
        ${fadeNearCamera ? "if (vCamDist < 0.4 + (uFloraClear.x - 0.4) * lodDither(gl_FragCoord.xy) || vSee < uFloraClear.y * (0.3 + 0.7 * lodDither(gl_FragCoord.xy))) discard;" : ""}`,
      );
  };
  // three.js は、材質の作り方が同じなら同じシェーダーを使い回す。近い形と遠い形でシェーダーの中身が違うので、別の名前を付ける
  mat.customProgramCacheKey = () => `${key}-lod-${role}-${wind ? "wind" : "still"}`;
  return mat;
}

// 植物の種類の名前。区画の中の植物を数える（genki.ts）・植える（main.ts）・保存する（経営モード。今は archive/manage-mode/）ときに使う
// トクサ（horsetail）は三畳紀のフィールドにだけ生える（fields.ts の flora に書いたフィールドだけ）
// broadleaf（広葉樹）・undergrowth（下草）・herb（花の咲く草）は 2026-11-15 に足した。恐竜として生きるゲーム（game/）だけが生やす（createFlora の lush）
export type FloraKind = "conifer" | "cycad" | "rock" | "fern" | "horsetail" | "broadleaf" | "undergrowth" | "herb";
// 植えられる種類（岩は植物ではないので植えない。トクサは、まだ植える道具に入れていない）
export type PlantableKind = Exclude<FloraKind, "rock" | "horsetail" | "broadleaf" | "undergrowth" | "herb">;
export type PlantedPlant = { kind: PlantableKind; x: number; z: number };

type Kind = {
  id: FloraKind;
  near: THREE.BufferGeometry;
  far: THREE.BufferGeometry;
  material: () => THREE.Material; // 近い形と遠い形で別の材質にする（入れ替わりのディザの向きが逆のため）ので、作る関数を渡す
  key: string; // シェーダーを使い回すための材質の名前
  lodDistance: number; // カメラからこれより遠いと、簡単な形にする（m）
  band: number; // 近い形と遠い形を混ぜて入れ替える幅（m）。lodDistance の前後 band/2 ずつ
  perHectare: number; // 1ha（100m 四方）あたりの本数のめやす（density が 1 の所）
  // その場所の生えやすさ（0〜maxDensity）。森の濃さ（land.ts の forestAt）と、水の縁からの距離 edge（m）などから決める。無ければどこでも 1
  density?: (x: number, z: number, forest: number, edge: number) => number;
  maxDensity?: number;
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
  // 小さなシダや岩は、遠くでは数画素にしかならないのに、本数が多くて重いため。針葉樹は、この先を1枚の絵（FarTrees）が引き継ぐ
  cull: { distance: number; band: number };
};

// --- 植物は、地面を 64m 四方の塊（チャンク）に分けて、カメラの近くの塊だけをその場で作る（2026-10-25）。
// 前は地図の広さぶんを最初に全部作っていたが、どこまでも続く世界では全部は作れないため。
// 塊の中の植物は、塊の場所から決まる乱数で作るので、作り直しても同じ森になる
const CHUNK = 64;
const chunkKey = (cx: number, cz: number) => (cx + 32768) * 65536 + (cz + 32768);
// 1本ずつ乱数を9個ずつ使う（位置2・生えるか1・大きさ1・横幅1・向き1・色3）。生えなかった所でも同じ数だけ使うので、
// 生える・生えないの決まりを変えても、ほかの植物の位置が変わらない
const RANDS_PER_PLANT = 9;
// 遠くの針葉樹の絵（FarTrees）を描く距離（m）。ここまでは針葉樹の位置を作っておく
const FAR_TREES_END = 2400;
// 近くの植物を写し直すのは、カメラがこれだけ動いたとき（m）。写すたびに行列を GPU へ送り直すので（1回 約3MB）、
// 4m ごとだとカメラを動かしている間のフレームが 7ms 前後に重くなった（2026-10-25、手元の PC）
const REFILL = 8;
// 遠くの針葉樹の絵を写し直すのは、カメラがこれだけ動いたとき（m）。約10万本あり、4m ごとに写すと1回 5〜12ms かかったため
const FAR_REFILL = 64;

// 遠くの木の絵に渡す、1本あたりの数（位置 x・y・z、横幅、高さ）
const FAR_STRIDE = 5;

// 1つの塊の、1種類の植物
class Patch {
  x: Float32Array;
  y: Float32Array;
  z: Float32Array;
  reach: Float32Array;
  // 植えたものか（1）、最初から生えていたものか（0）。植えたものだけを保存し、遊び方を切り替えたときに片づけるため
  planted: Uint8Array;
  matrices: Float32Array;
  colors: Float32Array;
  n = 0;
  minY = Infinity;
  maxY = -Infinity;
  // 遠くの木の絵（FarTrees）に渡す、1本 5個（位置・横幅・高さ）の配列。植物が増えた・減ったら作り直す
  private far: Float32Array | null = null;
  constructor(cap: number) {
    this.x = new Float32Array(cap);
    this.y = new Float32Array(cap);
    this.z = new Float32Array(cap);
    this.reach = new Float32Array(cap);
    this.planted = new Uint8Array(cap);
    this.matrices = new Float32Array(cap * 16);
    this.colors = new Float32Array(cap * 3);
  }
  private grow() {
    const cap = Math.max(8, this.x.length * 2);
    const copy = <T extends Float32Array | Uint8Array>(a: T, per: number): T => {
      const b = new (a.constructor as new (n: number) => T)(cap * per);
      b.set(a);
      return b;
    };
    this.x = copy(this.x, 1);
    this.y = copy(this.y, 1);
    this.z = copy(this.z, 1);
    this.reach = copy(this.reach, 1);
    this.planted = copy(this.planted, 1);
    this.matrices = copy(this.matrices, 16);
    this.colors = copy(this.colors, 3);
  }
  push(x: number, y: number, z: number, reach: number, matrix: THREE.Matrix4, color: THREE.Color, planted: boolean) {
    if (this.n >= this.x.length) this.grow();
    const k = this.n++;
    this.x[k] = x;
    this.y[k] = y;
    this.z[k] = z;
    this.reach[k] = reach;
    this.planted[k] = planted ? 1 : 0;
    matrix.toArray(this.matrices, k * 16);
    color.toArray(this.colors, k * 3);
    this.far = null;
    this.minY = Math.min(this.minY, y);
    this.maxY = Math.max(this.maxY, y);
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
    this.far = null;
  }
  farData(): Float32Array {
    if (!this.far) {
      const f = new Float32Array(this.n * FAR_STRIDE);
      const m = this.matrices;
      for (let k = 0; k < this.n; k++) {
        const o = k * 16;
        // 行列の4列目が位置、1列目と2列目の長さが横幅と高さ（Y 軸まわりの回転と拡大だけの行列）
        f.set([m[o + 12], m[o + 13], m[o + 14], Math.hypot(m[o], m[o + 1], m[o + 2]), Math.hypot(m[o + 4], m[o + 5], m[o + 6])], k * FAR_STRIDE);
      }
      this.far = f;
    }
    return this.far;
  }
}

type Chunk = { cx: number; cz: number; patches: (Patch | undefined)[] };

// 1本を置く（最初に生やすときと、植えるときに使う）
const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpS = new THREE.Vector3();
const tmpP = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const tmpTint = new THREE.Color();
// r は乱数5つ（大きさ・横幅・向き・色3）
// ground は根元の地面の高さ（もう計算してあれば渡す。地形の高さの計算は1回 約2µs で、植物を作る時間の大部分のため）
function placeOne(patch: Patch, kind: Kind, x: number, z: number, scale: [number, number], r: number[], planted: boolean, ground = heightAt(x, z)) {
  const size = scale[0] + r[0] * (scale[1] - scale[0]);
  const w = kind.width ? size * (kind.width[0] + r[1] * (kind.width[1] - kind.width[0])) : size;
  const y = ground - 0.1;
  tmpP.set(x, y, z);
  tmpQ.setFromAxisAngle(UP, r[2] * Math.PI * 2);
  tmpS.set(w, size, w);
  tmpM.compose(tmpP, tmpQ, tmpS);
  // 1本ずつ色を少し変えて、同じ形が並んでいる感じを減らす
  // （絵の色に掛け合わせる値なので、白に近い色で明るさと赤み・青みをわずかに揺らす）
  const b = 0.8 + r[3] * 0.4;
  tmpTint.setRGB(b * (0.95 + r[4] * 0.1), b, b * (0.9 + r[5] * 0.1));
  patch.push(x, y, z, kind.reach * w, tmpM, tmpTint, planted);
}
// 枝や葉の届く広さ（大きさの乱数と横幅の乱数から）。植える前に、柵にかかるかを調べるため
function reachOf(kind: Kind, scale: [number, number], r0: number, r1: number): number {
  const size = scale[0] + r0 * (scale[1] - scale[0]);
  const w = kind.width ? size * (kind.width[0] + r1 * (kind.width[1] - kind.width[0])) : size;
  return kind.reach * w;
}

// 点 (px, pz) から線分 (ax, az)-(bx, bz) までの水平の距離
export function distToSegment(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax;
  const dz = bz - az;
  const len2 = dx * dx + dz * dz;
  const t = len2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / len2)) : 0;
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}

// 片づける線分（柵の1区間や発掘場のまわり）。margin は、枝や葉の先から線分までの距離
type Clear = { ax: number; az: number; bx: number; bz: number; margin: number };

// 1種類の植物の描画。近い形と遠い形の2つのインスタンス描画を持つ。中身はカメラが動いたときに、近くの塊から写す
class Layer {
  near: THREE.InstancedMesh;
  far: THREE.InstancedMesh;
  private cap = 0;
  readonly kind: Kind;
  private group: THREE.Group;
  constructor(kind: Kind, group: THREE.Group) {
    this.kind = kind;
    this.group = group;
    this.near = this.mesh(kind.near, 1024, "near");
    this.far = this.mesh(kind.far, 1024, "far");
    this.cap = 1024;
    group.add(this.near, this.far);
  }
  private mesh(geo: THREE.BufferGeometry, cap: number, role: "near" | "far") {
    const { lodDistance: lod, band, key, cull } = this.kind;
    // 風でゆれるのは葉の材質の種類だけ（岩はゆれない）
    const wind = key === "leaf";
    const m = new THREE.InstancedMesh(geo, withLodFade(this.kind.material(), role, lod, band, key, cull, wind), cap);
    // 影を描くときの材質にも、同じ入れ替えを入れる（入れないと、入れ替えの幅の中では両方の形の影が重なって濃くなり、
    // 振り分け直すたびに影の形が変わった）。絵とアルファテストは three.js が本体の材質から写してくれる
    m.customDepthMaterial = withLodFade(new THREE.MeshDepthMaterial(), role, lod, band, "depth", cull, wind);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); // カメラが動くと中身を入れ替えるため
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
    m.castShadow = this.kind.shadow;
    m.receiveShadow = true;
    m.count = 0;
    m.frustumCulled = false; // 中身を入れ替えるたびに範囲を計算し直すより、いつも描く方が軽い（カメラのまわりの植物だけなので）
    return m;
  }
  // 入れ物が足りなければ、2倍の大きさで作り直す（InstancedMesh は作るときに大きさを決めるため）
  private ensure(n: number) {
    if (n <= this.cap) return;
    let cap = this.cap;
    while (cap < n) cap *= 2;
    for (const role of ["near", "far"] as const) {
      const old = this[role];
      this.group.remove(old);
      old.dispose();
      this[role] = this.mesh(role === "near" ? this.kind.near : this.kind.far, cap, role);
      this.group.add(this[role]);
    }
    this.cap = cap;
  }
  // カメラからの距離で、近い形と遠い形に振り分け直す。
  // 入れ替えの幅（band）の中にいる植物は両方に入れる。振り分け直すのはカメラが REFILL m 動いたときだけなので、
  // その間に距離が変わっても幅からはみ出さないよう、少し広めに両方へ入れておく（どちらを描くかはシェーダーが決める）。
  // 塊の中で一番近い所が近い形の範囲に入れば、塊ごと近い形に入れる（塊の奥の植物は、シェーダーが遠い形にする）
  fill(cam: THREE.Vector3, patches: { patch: Patch; x0: number; z0: number }[]) {
    const slack = this.kind.band / 2 + REFILL + 0.5;
    const nearMax = this.kind.lodDistance + slack;
    const farMin = Math.max(0, this.kind.lodDistance - slack);
    const cullMax = this.kind.cull.distance + this.kind.cull.band / 2 + REFILL + 0.5;
    const near: Patch[] = [];
    const far: Patch[] = [];
    let a = 0;
    let b = 0;
    for (const { patch: p, x0, z0 } of patches) {
      if (!p.n) continue;
      const dx = Math.max(x0 - cam.x, 0, cam.x - x0 - CHUNK);
      const dz = Math.max(z0 - cam.z, 0, cam.z - z0 - CHUNK);
      const dy = Math.max(p.minY - cam.y, 0, cam.y - p.maxY);
      const dMin = Math.hypot(dx, dy, dz);
      if (dMin > cullMax) continue;
      const dMax = Math.hypot(
        Math.max(Math.abs(cam.x - x0), Math.abs(cam.x - x0 - CHUNK)),
        Math.max(Math.abs(cam.y - p.minY), Math.abs(cam.y - p.maxY)),
        Math.max(Math.abs(cam.z - z0), Math.abs(cam.z - z0 - CHUNK)),
      );
      if (dMin < nearMax) {
        near.push(p);
        a += p.n;
      }
      if (dMax > farMin) {
        far.push(p);
        b += p.n;
      }
    }
    this.ensure(Math.max(a, b));
    for (const [mesh, list] of [[this.near, near], [this.far, far]] as const) {
      const mm = mesh.instanceMatrix.array as Float32Array;
      const cc = mesh.instanceColor!.array as Float32Array;
      let k = 0;
      for (const p of list) {
        mm.set(p.matrices.subarray(0, p.n * 16), k * 16);
        cc.set(p.colors.subarray(0, p.n * 3), k * 3);
        k += p.n;
      }
      mesh.count = k;
      mesh.visible = k > 0;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor!.needsUpdate = true;
    }
  }
}

// --- 遠くの針葉樹（2026-10-25）。近くの針葉樹が消える距離（cull）から先を、1枚の絵（いつもカメラの方を向く板）で描く。
// 1本 2三角形なので、何万本でも軽い。位置と大きさは近くの針葉樹と同じ（同じ塊の乱数で作る）ので、入れかわっても森の形が変わらない
// 絵は 128×128 の1枚。左半分（64×128）が横から見た木、右上（64×64）が真上から見た木
function farTreeTexture(): THREE.Texture {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext("2d")!;
  if (CHINLE) {
    // 三畳紀の針葉樹（chinleConiferGeometry）: 細長く、枝の茂みが不規則にかたまる。下の方は幹が見える
    ctx.fillStyle = "#4a3426";
    ctx.fillRect(30, 30, 4, 98);
    const rnd = seeded(5);
    for (let k = 0; k < 16; k++) {
      const y = 6 + Math.pow(k / 15, 0.8) * 80;
      const half = 6 + (y / 86) * 14 * (0.6 + rnd() * 0.6);
      const g = ctx.createLinearGradient(32 - half, 0, 32 + half, 0);
      g.addColorStop(0, "#4c6834");
      g.addColorStop(0.55, "#30492a");
      g.addColorStop(1, "#21341c");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(32 + (rnd() - 0.5) * 6, y, half, 5 + rnd() * 3, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // 幹
    ctx.fillStyle = "#4a3222";
    ctx.fillRect(29, 96, 6, 32);
    // 枝の段（下ほど広い）。左を明るく、右を暗くして、丸みのある木に見せる
    for (let s = 0; s < 6; s++) {
      const top = 4 + s * 17;
      const half = 8 + s * 4.6;
      const g = ctx.createLinearGradient(32 - half, 0, 32 + half, 0);
      g.addColorStop(0, "#4f6e35");
      g.addColorStop(0.55, "#33502a");
      g.addColorStop(1, "#22381c");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(32, top);
      ctx.lineTo(32 + half, top + 26);
      ctx.lineTo(32 - half, top + 26);
      ctx.closePath();
      ctx.fill();
    }
  }
  // 真上から見た木: 枝先がぎざぎざの丸。真ん中（てっぺん）を明るく
  const g = ctx.createRadialGradient(96, 32, 2, 96, 32, 30);
  g.addColorStop(0, "#4f6e35");
  g.addColorStop(1, "#22381c");
  ctx.fillStyle = g;
  ctx.beginPath();
  for (let k = 0; k <= 24; k++) {
    const a = (k / 24) * Math.PI * 2;
    const r = k % 2 ? 22 : 30;
    ctx.lineTo(96 + Math.cos(a) * r, 32 + Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

class FarTrees {
  mesh: THREE.Mesh;
  private cap = 4096;
  private geo: THREE.BufferGeometry;
  private data = new Float32Array(this.cap * FAR_STRIDE);
  private mat: THREE.Material;
  private group: THREE.Group;
  private start: number;
  constructor(group: THREE.Group, start: number, band: number) {
    this.group = group;
    this.start = start;
    // 板は2枚。カメラの方を向く縦の板（横から見た木）と、木の高さの 6割の所に寝かせた横の板（真上から見た木）。
    // 縦の板だけだと、真上から見下ろしたときに板を真横から見ることになり、森が消えた。横から見ると横の板は見えないので、両方置いてよい。
    // 縦の板の幅は、木の横幅（行列の x の倍率）の 0.55 倍（枝の段の広がりがそのくらい）。根元を原点に
    const geo = new THREE.BufferGeometry();
    const h = 0.275;
    const c = 0.27;
    geo.setAttribute("position", new THREE.Float32BufferAttribute([
      -h, 0, 0, h, 0, 0, -h, 1, 0, h, 1, 0,
      -c, 0.62, -c, c, 0.62, -c, -c, 0.62, c, c, 0.62, c,
    ], 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 0.5, 0, 0, 1, 0.5, 1, 0.5, 1, 1, 1, 0.5, 0.5, 1, 0.5], 2));
    geo.setAttribute("normal", new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
    geo.setAttribute("aTop", new THREE.Float32BufferAttribute([0, 0, 0, 0, 1, 1, 1, 1], 1));
    geo.setIndex([0, 1, 2, 2, 1, 3, 4, 6, 5, 5, 6, 7]);
    this.geo = geo;
    const mat = new THREE.MeshLambertMaterial({ map: farTreeTexture(), alphaTest: 0.5, side: THREE.DoubleSide });
    const fadeStart = start - band / 2;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uFadeStart = { value: fadeStart };
      shader.uniforms.uFadeBand = { value: band };
      shader.uniforms.uEnd = { value: FAR_TREES_END - 400 };
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nattribute float aTop;\nattribute vec3 aTreePos;\nattribute vec2 aTreeSize;\nvarying float vFarIn;\nvarying float vFarOut;\nuniform float uFadeStart;\nuniform float uFadeBand;\nuniform float uEnd;")
        // 光の向きは、上向きの面として受ける（板の向きで明るさが変わらないように。空と日の光の色は時間帯で変わる）
        .replace("#include <defaultnormal_vertex>", "vec3 transformedNormal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);")
        .replace(
          "#include <project_vertex>",
          `vec3 treeBase = aTreePos;
          float treeW = aTreeSize.x;
          float treeH = aTreeSize.y;
          vec3 toCam = cameraPosition - treeBase;
          vec3 right = normalize(vec3(toCam.z, 0.0, -toCam.x));
          vec3 wp = aTop > 0.5
            ? treeBase + vec3(transformed.x * treeW, transformed.y * treeH, transformed.z * treeW)
            : treeBase + right * transformed.x * treeW + vec3(0.0, transformed.y * treeH, 0.0);
          float camDist = length(toCam);
          vFarIn = clamp((camDist - uFadeStart) / uFadeBand, 0.0, 1.0);
          vFarOut = clamp((camDist - uEnd) / 400.0, 0.0, 1.0);
          vec4 mvPosition = viewMatrix * vec4(wp, 1.0);
          gl_Position = projectionMatrix * mvPosition;`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>
          varying float vFarIn;
          varying float vFarOut;
          float farDither(vec2 p) {
            const float m[16] = float[16](0., 8., 2., 10., 12., 4., 14., 6., 3., 11., 1., 9., 15., 7., 13., 5.);
            ivec2 i = ivec2(mod(p, 4.0));
            return (m[i.x + i.y * 4] + 0.5) / 16.0;
          }`,
        )
        .replace(
          "#include <clipping_planes_fragment>",
          // 近くの針葉樹が消えていくのと同じ距離で、点の模様で少しずつ現れる。いちばん遠くでは、また少しずつ消える
          `#include <clipping_planes_fragment>
          if (vFarIn <= farDither(gl_FragCoord.xy) || vFarOut > farDither(gl_FragCoord.xy)) discard;`,
        );
    };
    this.mat = mat;
    this.mesh = this.make(this.cap);
  }
  // 板の形（2枚の板）を、木の本数ぶん描く。木ごとの位置と大きさは、5個ずつ並べた1本の配列から読む
  private make(cap: number) {
    const geo = new THREE.InstancedBufferGeometry();
    for (const name of ["position", "uv", "normal", "aTop"]) geo.setAttribute(name, this.geo.getAttribute(name));
    geo.setIndex(this.geo.getIndex());
    this.data = new Float32Array(cap * FAR_STRIDE);
    const buf = new THREE.InstancedInterleavedBuffer(this.data, FAR_STRIDE);
    buf.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute("aTreePos", new THREE.InterleavedBufferAttribute(buf, 3, 0));
    geo.setAttribute("aTreeSize", new THREE.InterleavedBufferAttribute(buf, 2, 3));
    geo.instanceCount = 0;
    const m = new THREE.Mesh(geo, this.mat);
    m.frustumCulled = false;
    this.group.add(m);
    return m;
  }
  get count(): number {
    return (this.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount;
  }
  fill(cam: THREE.Vector3, patches: { patch: Patch; x0: number; z0: number }[]) {
    const list: Patch[] = [];
    let n = 0;
    for (const { patch: p, x0, z0 } of patches) {
      if (!p.n) continue;
      const dx = Math.max(x0 - cam.x, 0, cam.x - x0 - CHUNK);
      const dz = Math.max(z0 - cam.z, 0, cam.z - z0 - CHUNK);
      const far = Math.hypot(Math.abs(cam.x - x0) + CHUNK, Math.abs(cam.z - z0) + CHUNK);
      // 写し直すのはカメラが FAR_REFILL m 動いたときだけなので、そのぶん内側の塊も入れておく（どちらを描くかはシェーダーが距離で決める）
      if (far < this.start - 60 - FAR_REFILL || Math.hypot(dx, dz) > FAR_TREES_END) continue;
      list.push(p);
      n += p.n;
    }
    if (n > this.cap) {
      while (this.cap < n) this.cap *= 2;
      this.group.remove(this.mesh);
      this.mesh.geometry.dispose();
      this.mesh = this.make(this.cap);
    }
    let k = 0;
    for (const p of list) {
      this.data.set(p.farData(), k * FAR_STRIDE);
      k += p.n;
    }
    const geo = this.mesh.geometry as THREE.InstancedBufferGeometry;
    geo.instanceCount = k;
    const buf = (geo.getAttribute("aTreePos") as THREE.InterleavedBufferAttribute).data;
    // 送るのは使っている所だけ（入れ物は大きめに作ってあるため）
    buf.clearUpdateRanges();
    buf.addUpdateRange(0, k * FAR_STRIDE);
    buf.needsUpdate = true;
  }
}

export class Flora {
  readonly group = new THREE.Group();
  private kinds: Kind[];
  private layers: Layer[];
  private farTrees: FarTrees;
  private chunks = new Map<number, Chunk>();
  // 塊ごとの、片づける線分（線分のまわりの塊に入れておく。あとで作る塊にも当てはめるため）
  private clears = new Map<number, Clear[]>();
  // 塊ごとの、切った植物の位置（🪓 切る。2026-10-25）。まだ作っていない塊を作るときにも、この位置の植物は生やさない
  private cuts = new Map<number, { x: number; z: number }[]>();
  private lastCam = new THREE.Vector3(Infinity, 0, 0);
  private dirty = true;
  // まだ作っていない塊があれば true（次のフレームで続きを作る）
  private behind = false;
  // 遠くの針葉樹の塊に、まだ作っていないものがあれば true
  private behindFar = false;
  private lastFarCam = new THREE.Vector3(Infinity, 0, 0);

  private blocked: (x: number, z: number) => boolean;
  // 地図の真ん中を開けた土地にするか（見下ろしでパークを作るときだけ。恐竜として生きるゲームでは、真ん中も森になる）
  private openCenter: boolean;
  constructor(blocked: (x: number, z: number) => boolean, opts: FloraOptions = {}) {
    this.blocked = blocked;
    this.openCenter = opts.openCenter ?? true;
    const atlas = createAtlas();
    const leaf = () => foliageMaterial(atlas);
    const stone = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
    // 本数のめやすは、160m 四方の地図のときの本数（針葉樹 260・ソテツ 280・岩 140・シダ 2,600）を、その面積 2.56ha で割った値
    this.kinds = [
      {
        id: "conifer",
        // 三畳紀は、まっすぐな幹に不規則な枝の木（chinleConiferGeometry）
        near: CHINLE ? chinleConiferGeometry(40, 6) : coniferGeometry(opts.lush ? 13 : 11, 5, 6, 1, opts.lush ? 0.36 : 0.26),
        far: CHINLE ? chinleConiferGeometry(16, 4, 1.6) : coniferGeometry(6, 4, 4, 1.3, opts.lush ? 0.36 : 0.26),
        material: leaf,
        key: "leaf",
        lodDistance: 110,
        band: 20,
        // 森の濃い所では、前の森の 1.6倍。開けた所（シダの原）にはほとんど生えない
        // 木を高くした lush では、同じ本数だと枝が重なりすぎて暗いので、少し減らす
        perHectare: opts.lush ? 70 : 100,
        density: (_x, _z, forest) => 1.6 * forest,
        maxDensity: 1.6,
        // 2026-11-15: 恐竜として生きるゲーム（lush）では、木を高くする（16〜30m）。恐竜の目の高さから見上げる森にし、
        // 大きな恐竜とカメラが枝の下に入れるように。メタセコイアの仲間は、今の木で 30〜40m になる
        scale: opts.lush ? [16, 30] : [12, 24],
        width: opts.lush ? [0.62, 0.95] : [0.8, 1.25],
        reach: 0.25, // いちばん下の枝の先（垂れて柵の高さまで下がる）
        // 420m より先は、遠くの針葉樹の絵（FarTrees）が引き継ぐ（520m にすると、1フレームの三角形が約250万になった）
        cull: { distance: 420, band: 80 },
        shadow: true,
        avoidFences: true,
        forest: true,
        plantScale: [8, 14],
        solid: 0.03, // 幹の根元の太さ 0.024 に、皮のでこぼこの分を少し足す
        solidTop: 0.95, // 幹のてっぺん
      },
      {
        id: "cycad",
        near: cycadGeometry(20, 3, 10),
        far: cycadGeometry(9, 1, 6),
        material: leaf,
        key: "leaf",
        lodDistance: 130, // 遠い形は真上から見ると幹の黒い点が目立ったので、パーク全体を見る距離までは近い形にする
        band: 20,
        // 森のふちや開けた所に多く、森の奥には少ない
        perHectare: 110,
        density: (_x, _z, forest) => 0.5 + 0.9 * (1 - forest),
        maxDensity: 1.4,
        scale: [1.6, 3],
        cull: { distance: 300, band: 50 },
        reach: 0.9, // 葉の先まで
        shadow: true,
        avoidFences: true,
        solid: 0.13, // 幹の根元の太さ（葉は通り抜けられる。2026-11-04 に幹を細くしたので 0.15 から合わせた）
        solidTop: 0.56, // 幹のてっぺん（その上の葉は通り抜けられる）
      },
      {
        id: "rock",
        near: rockGeometry(1),
        far: rockGeometry(0),
        material: stone,
        key: "stone",
        lodDistance: 60,
        band: 12,
        perHectare: 55,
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
        perHectare: 1000,
        scale: [0.8, 1.8],
        // 200m 先のシダ（高さ 1〜2m）は、フル HD で 10画素前後。地面の色に溶けて目立たないので描かない
        cull: { distance: 200, band: 40 },
        reach: 0.6,
        shadow: false,
        avoidFences: false,
      },
      {
        // 大きなトクサ。水際に密に生える（三畳紀のフィールドだけ。下で、fields.ts に生え方が無いフィールドでは外す）
        id: "horsetail",
        near: horsetailGeometry(11),
        far: horsetailGeometry(5),
        material: leaf,
        key: "leaf",
        lodDistance: 45,
        band: 10,
        perHectare: 1400,
        scale: [1, 2.4],
        // シダと同じく、遠くでは数画素なので描かない
        cull: { distance: 170, band: 30 },
        reach: 0.35,
        shadow: false,
        avoidFences: false,
      },
    ];
    if (opts.lush && !CHINLE) {
      const atlas2 = createAtlas(true);
      const leaf2 = () => foliageMaterial(atlas2);
      this.kinds.push(
        {
          // 広葉樹（花の咲く植物の木）。森の中と、森のふち・水辺に多い。開けたシダの原にも、ぽつぽつ立つ
          id: "broadleaf",
          near: broadleafGeometry(38, 5, 7, 0.36),
          far: broadleafGeometry(14, 0, 4, 0.52),
          material: leaf2,
          key: "leaf",
          lodDistance: 90,
          band: 20,
          perHectare: 46,
          density: (_x, _z, forest) => 0.07 + 1.0 * forest,
          maxDensity: 1.07,
          scale: [13, 24],
          width: [0.85, 1.25],
          reach: 0.35,
          cull: { distance: 420, band: 80 },
          shadow: true,
          avoidFences: true,
          forest: true,
          solid: 0.03,
          solidTop: 0.56,
        },
        {
          // 下草。どこにでもびっしり生える（森の中は少し多い）。遠くでは地面の色に溶けるので、近くだけ描く
          id: "undergrowth",
          near: clumpGeometry(3, UNDER_UV, 0.25),
          far: clumpGeometry(2, UNDER_UV, 0.25),
          material: leaf2,
          key: "leaf",
          lodDistance: 30,
          band: 10,
          perHectare: 9000,
          density: (x, z, forest) => 0.45 + 0.3 * forest + 0.5 * fbm(x / 11 + 3.3, z / 11 - 7.1, 83, 2),
          maxDensity: 1.05,
          scale: [0.4, 0.95],
          width: [0.9, 1.5],
          reach: 0.7,
          cull: { distance: 85, band: 22 },
          shadow: false,
          avoidFences: false,
        },
        {
          // 花の咲く草。ところどころに、まとまって生える
          id: "herb",
          near: clumpGeometry(3, HERB_UV, 0.2),
          far: clumpGeometry(2, HERB_UV, 0.2),
          material: leaf2,
          key: "leaf",
          lodDistance: 30,
          band: 10,
          perHectare: 3200,
          density: (x, z) => Math.max(0, 2.6 * fbm(x / 19 - 6.2, z / 19 + 4.4, 89, 3) - 0.25),
          maxDensity: 1,
          scale: [0.45, 0.85],
          width: [0.8, 1.2],
          reach: 0.6,
          cull: { distance: 85, band: 22 },
          shadow: false,
          avoidFences: false,
        },
      );
    }
    // フィールドごとの生え方（fields.ts）で上書きする。白亜紀の終わりは上の値のまま。
    // トクサは、生え方を書いたフィールドにだけ置く（ほかのフィールドでは種類ごと外し、描画の手間もかけない）
    const rules = currentLook().flora;
    this.kinds = this.kinds.filter((k) => k.id !== "horsetail" || rules.horsetail);
    for (const k of this.kinds) {
      const rule = (rules as Partial<Record<FloraKind, FloraRule>>)[k.id];
      if (!rule) continue;
      k.density = (_x, _z, forest, edge) => rule.density(forest, edge);
      k.maxDensity = rule.max;
      if (rule.perHectare !== undefined) k.perHectare = rule.perHectare;
      if (rule.scale) k.scale = rule.scale;
      if (rule.width) k.width = rule.width;
    }
    this.layers = this.kinds.map((k) => new Layer(k, this.group));
    const conifer = this.kinds[0];
    this.farTrees = new FarTrees(this.group, conifer.cull.distance, conifer.cull.band);
  }

  // 中身が変わるたびに1つ増える番号。区画の中の植物の数え直し（genki.ts）を、変わったときだけにするため
  version = 0;

  private changed() {
    this.dirty = true;
    this.version++;
  }

  private chunk(cx: number, cz: number): Chunk {
    const key = chunkKey(cx, cz);
    let c = this.chunks.get(key);
    if (!c) {
      c = { cx, cz, patches: [] };
      this.chunks.set(key, c);
    }
    return c;
  }

  // 塊の1種類の植物を作る（まだなら）。塊の場所と種類から決まる乱数で作るので、いつ作っても同じ
  private patch(c: Chunk, k: number): Patch {
    const have = c.patches[k];
    if (have) return have;
    const kind = this.kinds[k];
    const max = kind.maxDensity ?? 1;
    const tries = Math.round((kind.perHectare * max * CHUNK * CHUNK) / 10000);
    const p = new Patch(Math.max(4, Math.round(tries * 0.7)));
    const rand = seeded((Math.imul(c.cx, 73856093) ^ Math.imul(c.cz, 19349663) ^ Math.imul(k + 1, 83492791)) | 0);
    const x0 = c.cx * CHUNK;
    const z0 = c.cz * CHUNK;
    const clears = this.clears.get(chunkKey(c.cx, c.cz));
    const riverside = currentLook().forest.riverside;
    const r = new Array<number>(RANDS_PER_PLANT);
    for (let t = 0; t < tries; t++) {
      for (let i = 0; i < RANDS_PER_PLANT; i++) r[i] = rand();
      const x = x0 + r[0] * CHUNK;
      const z = z0 + r[1] * CHUNK;
      if (kind.avoidFences && this.blocked(x, z)) continue;
      if (kind.forest && this.openCenter) {
        // 地図の真ん中（パークを作る所）は開けた土地にして、背の高い木はまわりの森に集める。
        // 木が区画のそばにあると、斜め上から見たときにパークが隠れてしまったため
        const rr = (Math.hypot(x, z) / OPEN_RADIUS) * 0.55;
        if (rr < 0.55 && r[2] > rr * rr) continue;
      }
      // 森の濃さで生えない所は、地形の高さを計算する前に外す。水辺では森が濃くなる（どれだけかはフィールドごと。fields.ts）が、
      // 水辺かは高さの計算でしか分からないので、濃くなる前と後の、生えやすい方で比べる（針葉樹は森が濃いほど、ソテツは薄いほど生える）
      if (kind.density) {
        const f = forestAt(x, z);
        // 水の縁からの距離もまだ分からないので、いちばん生えやすい水際（0m）として比べる
        if (r[2] * max > Math.max(kind.density(x, z, f, 0), kind.density(x, z, Math.min(1, f + riverside), 0))) continue;
      }
      const land = landAt(x, z);
      // 水の中には、どの種類も置かない
      if (land.h < WATER_Y - WET) continue;
      if (kind.density && r[2] * max > kind.density(x, z, forestAt(x, z, land.edge), land.edge)) continue;
      const cut = this.cuts.get(chunkKey(c.cx, c.cz));
      if (cut && cut.some((p) => Math.abs(p.x - x) < 0.05 && Math.abs(p.z - z) < 0.05)) continue;
      if (clears) {
        const reach = reachOf(kind, kind.scale, r[3], r[4]);
        if (clears.some((s) => distToSegment(x, z, s.ax, s.az, s.bx, s.bz) < s.margin + reach)) continue;
      }
      placeOne(p, kind, x, z, kind.scale, r.slice(3), false, land.h);
    }
    c.patches[k] = p;
    this.version++;
    return p;
  }

  // (x0, z0)-(x1, z1) にかかる塊を、kinds の種類だけ作ってから返す
  private patchesIn(x0: number, z0: number, x1: number, z1: number, kinds: number[]): { patch: Patch; k: number }[] {
    const out: { patch: Patch; k: number }[] = [];
    for (let cx = Math.floor(x0 / CHUNK); cx <= Math.floor(x1 / CHUNK); cx++) {
      for (let cz = Math.floor(z0 / CHUNK); cz <= Math.floor(z1 / CHUNK); cz++) {
        const c = this.chunk(cx, cz);
        for (const k of kinds) out.push({ patch: this.patch(c, k), k });
      }
    }
    return out;
  }

  private kindIndex(kind: FloraKind): number {
    return this.kinds.findIndex((k) => k.id === kind);
  }

  // (x, z) に1本植える。ok を渡すと、枝や葉の届く広さ（reach、m）が決まったところで呼び、false なら植えない（柵の近くに植えないため）。
  // 大きさ・向き・色は位置から決める（保存は種類と位置だけにして、読み込み直しても同じ見た目にするため）
  plant(kind: PlantableKind, x: number, z: number, ok?: (reach: number) => boolean): boolean {
    const k = this.kindIndex(kind);
    const def = this.kinds[k];
    const rand = seeded((Math.round(x * 100) * 73856093) ^ (Math.round(z * 100) * 19349663));
    const r = [rand(), rand(), rand(), rand(), rand(), rand()];
    const scale = def.plantScale ?? def.scale;
    if (ok && !ok(reachOf(def, scale, r[0], r[1]))) return false;
    const c = this.chunk(Math.floor(x / CHUNK), Math.floor(z / CHUNK));
    placeOne(this.patch(c, k), def, x, z, scale, r, true);
    this.changed();
    return true;
  }

  // 植えたものを全部取り除く（遊び方を切り替えて、パークを片づけるとき）
  removePlanted() {
    for (const c of this.chunks.values()) {
      for (const p of c.patches) {
        if (!p) continue;
        for (let k = 0; k < p.n; ) {
          if (p.planted[k]) p.removeAt(k);
          else k++;
        }
      }
    }
    this.changed();
  }

  // 植えたものの一覧（保存用）
  plantedList(): PlantedPlant[] {
    const out: PlantedPlant[] = [];
    for (const c of this.chunks.values()) {
      c.patches.forEach((p, k) => {
        const kind = this.kinds[k].id;
        if (!p || (kind !== "conifer" && kind !== "cycad" && kind !== "fern")) return;
        for (let i = 0; i < p.n; i++) if (p.planted[i]) out.push({ kind, x: p.x[i], z: p.z[i] });
      });
    }
    return out;
  }

  // 植物と岩を1本ずつ数える。group(x, z) が返す番号（区画の番号など）ごとに、種類ごとの数を足す。-1 は数えない。
  // area は数える範囲（区画をすべて囲む四角）。その範囲の塊は、まだ作っていなければ作ってから数える
  countBy(group: (x: number, z: number) => number, groups: number, area?: { x0: number; z0: number; x1: number; z1: number }): Record<FloraKind, number>[] {
    const out = Array.from({ length: groups }, () => ({ conifer: 0, cycad: 0, rock: 0, fern: 0, horsetail: 0, broadleaf: 0, undergrowth: 0, herb: 0 }));
    if (!area || !groups) return out;
    for (const { patch: p, k } of this.patchesIn(area.x0, area.z0, area.x1, area.z1, [0, 1, 2, 3])) {
      const id = this.kinds[k].id;
      for (let i = 0; i < p.n; i++) {
        const g = group(p.x[i], p.z[i]);
        if (g >= 0) out[g][id]++;
      }
    }
    return out;
  }

  // 線分（柵の1区間）から margin（m）以内に枝や葉がかかる植物と岩を取り除く。消した数を返す。
  // 線分は覚えておき、まだ作っていない塊を作るときにも当てはめる
  clearAlongSegment(ax: number, az: number, bx: number, bz: number, margin = 1.5): number {
    const s: Clear = { ax, az, bx, bz, margin };
    // 枝の届く広さは、いちばん大きな針葉樹でも約 7.5m（高さ 24m × 横幅 1.25 × 0.25）
    const pad = margin + 8;
    let removed = 0;
    for (let cx = Math.floor((Math.min(ax, bx) - pad) / CHUNK); cx <= Math.floor((Math.max(ax, bx) + pad) / CHUNK); cx++) {
      for (let cz = Math.floor((Math.min(az, bz) - pad) / CHUNK); cz <= Math.floor((Math.max(az, bz) + pad) / CHUNK); cz++) {
        const key = chunkKey(cx, cz);
        const list = this.clears.get(key);
        if (list) list.push(s);
        else this.clears.set(key, [s]);
        const c = this.chunks.get(key);
        if (!c) continue;
        for (const p of c.patches) {
          if (!p) continue;
          for (let k = 0; k < p.n; ) {
            if (distToSegment(p.x[k], p.z[k], ax, az, bx, bz) < margin + p.reach[k]) {
              p.removeAt(k); // 最後の1本が k に来るので、k は進めずにもう一度調べる
              removed++;
            } else {
              k++;
            }
          }
        }
      }
    }
    if (removed) this.changed();
    return removed;
  }

  // 毎フレーム呼ぶ。カメラが REFILL m 以上動いたとき（か、作りかけの塊が残っているとき）だけ、近くの塊を作って描く中身を写し直す
  // （毎フレームやると、止まっていても植物の行列を GPU に送り直すことになるため）。
  // 遠くの針葉樹の絵（約10万本）は、カメラが FAR_REFILL m 動いたときだけ写し直す
  update(camera: THREE.Camera) {
    lodCamera.value.copy(camera.position); // 入れ替えの割合はシェーダーが毎フレーム計算する
    if (!this.dirty && !this.behind && camera.position.distanceToSquared(this.lastCam) < REFILL * REFILL) return;
    this.lastCam.copy(camera.position);
    const cam = camera.position;
    const needFar = this.dirty || this.behindFar || cam.distanceToSquared(this.lastFarCam) > FAR_REFILL * FAR_REFILL;
    this.dirty = false;
    // 1フレームで新しく塊を作るのは 6ms まで（足りなければ次のフレームで続ける。画面が止まらないように）
    const deadline = performance.now() + 6;
    const layerReach = (k: number) => this.kinds[k].cull.distance + this.kinds[k].cull.band / 2 + 8;
    const nearReach = Math.max(...this.kinds.map((_, k) => layerReach(k)));
    const reach = needFar ? FAR_TREES_END : nearReach;
    // まだ作っていない塊は、種類に関係なくカメラに近い順に作る（遠くの針葉樹の塊を作るのに時間を使い切って、
    // 足元のシダがいつまでも生えない、ということが起きないように）
    const lists = this.kinds.map(() => [] as { patch: Patch; x0: number; z0: number }[]);
    const far: { patch: Patch; x0: number; z0: number }[] = [];
    const todo: { c: Chunk; k: number; d: number; layer: boolean }[] = [];
    const r = Math.ceil(reach / CHUNK);
    const ccx = Math.floor(cam.x / CHUNK);
    const ccz = Math.floor(cam.z / CHUNK);
    for (let cx = ccx - r; cx <= ccx + r; cx++) {
      for (let cz = ccz - r; cz <= ccz + r; cz++) {
        const dx = Math.max(cx * CHUNK - cam.x, 0, cam.x - (cx + 1) * CHUNK);
        const dz = Math.max(cz * CHUNK - cam.z, 0, cam.z - (cz + 1) * CHUNK);
        const d = Math.hypot(dx, dz);
        if (d > reach) continue;
        const key = chunkKey(cx, cz);
        let c = this.chunks.get(key);
        for (let k = 0; k < this.kinds.length; k++) {
          const inLayer = d <= layerReach(k);
          const inFar = k === 0 && needFar;
          if (!inLayer && !inFar) continue;
          const p = c?.patches[k];
          const item = { patch: p!, x0: cx * CHUNK, z0: cz * CHUNK };
          if (p) {
            if (inLayer) lists[k].push(item);
            if (inFar) far.push(item);
          } else {
            todo.push({ c: (c ??= this.chunk(cx, cz)), k, d, layer: inLayer });
          }
        }
      }
    }
    todo.sort((a, b) => a.d - b.d);
    this.behind = false;
    this.behindFar = false;
    for (const t of todo) {
      if (performance.now() > deadline) {
        this.behind = true;
        if (!t.layer) this.behindFar = true;
        continue;
      }
      const item = { patch: this.patch(t.c, t.k), x0: t.c.cx * CHUNK, z0: t.c.cz * CHUNK };
      if (t.layer) lists[t.k].push(item);
      if (t.k === 0 && needFar) far.push(item);
    }
    this.kinds.forEach((_, k) => this.layers[k].fill(cam, lists[k]));
    if (needFar) {
      this.farTrees.fill(cam, far);
      this.lastFarCam.copy(cam);
    }
  }


  // マウスの光線（origin から dir の向き）が当たる植物を1本さがす（🪓 切る）。ground は光線が地面に当たった所。
  // 高い木を押すと、光線は木の向こうの地面に当たるので、地面の点ではなく、光線にいちばん近い植物（の幹から枝先までの円柱）を選ぶ。
  // いくつも当たるときは、カメラにいちばん近いもの。見つからなければ null
  pick(origin: THREE.Vector3, dir: THREE.Vector3, ground: THREE.Vector3): { x: number; z: number } | null {
    // 光線が地面から 30m の高さを通る所から、地面に当たる所までの範囲を調べる（それより上の植物は無いため）
    const t30 = dir.y < -1e-3 ? Math.max(0, (origin.y - (ground.y + 30)) / -dir.y) : 0;
    const sx = origin.x + dir.x * t30;
    const sz = origin.z + dir.z * t30;
    const pad = 8;
    const all = this.kinds.map((_, k) => k);
    let best: { x: number; z: number; t: number } | null = null;
    const hd = Math.hypot(dir.x, dir.z);
    for (const { patch: p, k } of this.patchesIn(Math.min(sx, ground.x) - pad, Math.min(sz, ground.z) - pad, Math.max(sx, ground.x) + pad, Math.max(sz, ground.z) + pad, all)) {
      const geo = this.kinds[k].near;
      if (!geo.boundingBox) geo.computeBoundingBox();
      const h = geo.boundingBox!.max.y;
      for (let i = 0; i < p.n; i++) {
        // 光線を上から見た線と、植物の真ん中のいちばん近い所（光線の長さ t）
        const t = hd > 1e-6 ? ((p.x[i] - origin.x) * dir.x + (p.z[i] - origin.z) * dir.z) / (hd * hd) : (p.y[i] - origin.y) / dir.y;
        if (t < 0) continue;
        const ax = origin.x + dir.x * t;
        const az = origin.z + dir.z * t;
        const ay = origin.y + dir.y * t;
        // 枝や葉の広がりの 6割の円柱に入っていて、高さが根元からてっぺんの間なら当たり
        const r = Math.max(0.4, p.reach[i] * 0.6);
        const top = p.y[i] + h * p.matrices[i * 16 + 5];
        if (Math.hypot(ax - p.x[i], az - p.z[i]) > r || ay < p.y[i] - 0.5 || ay > top + 0.5) continue;
        if (!best || t < best.t) best = { x: p.x[i], z: p.z[i], t };
      }
    }
    return best && { x: best.x, z: best.z };
  }

  // (x, z) に生えている植物を1本切る（植えたものも、最初から生えていたものも）。位置を覚えて、塊を作り直しても生やさない
  cutAt(x: number, z: number): boolean {
    const key = chunkKey(Math.floor(x / CHUNK), Math.floor(z / CHUNK));
    const list = this.cuts.get(key);
    if (list) list.push({ x, z });
    else this.cuts.set(key, [{ x, z }]);
    let removed = false;
    for (const p of this.chunks.get(key)?.patches ?? []) {
      if (!p) continue;
      for (let i = 0; i < p.n; i++) {
        if (Math.abs(p.x[i] - x) < 0.05 && Math.abs(p.z[i] - z) < 0.05) {
          p.removeAt(i);
          removed = true;
          break;
        }
      }
    }
    if (removed) this.changed();
    return removed;
  }

  // (x, z) から range（m）以内で、いちばん近い植物（kinds の種類だけ）。恐竜が食べる植物を探すのに使う（game/player.ts）。無ければ null
  nearestPlant(x: number, z: number, range: number, kinds: FloraKind[]): { kind: FloraKind; x: number; z: number; dist: number } | null {
    const idx = kinds.map((id) => this.kindIndex(id)).filter((i) => i >= 0);
    if (!idx.length) return null;
    let best: { kind: FloraKind; x: number; z: number; dist: number } | null = null;
    for (const { patch: p, k } of this.patchesIn(x - range, z - range, x + range, z + range, idx)) {
      for (let i = 0; i < p.n; i++) {
        const d = Math.hypot(p.x[i] - x, p.z[i] - z);
        if (d <= range && (!best || d < best.dist)) best = { kind: this.kinds[k].id, x: p.x[i], z: p.z[i], dist: d };
      }
    }
    return best;
  }

  // (x, z) から range（m）以内にある、通り抜けられない幹と岩（歩くモードの当たり判定に使う）
  // top は、通り抜けられない部分の地面からの高さ（m）
  obstaclesNear(x: number, z: number, range: number): { x: number; z: number; r: number; top: number }[] {
    const out: { x: number; z: number; r: number; top: number }[] = [];
    const solidKinds = this.kinds.map((k, i) => (k.solid ? i : -1)).filter((i) => i >= 0);
    const pad = range + 8;
    for (const { patch: p, k } of this.patchesIn(x - pad, z - pad, x + pad, z + pad, solidKinds)) {
      const kind = this.kinds[k];
      for (let i = 0; i < p.n; i++) {
        // 横幅 w は覚えていないが、reach ＝ kind.reach × w なので、そこから戻す
        const r = (p.reach[i] / kind.reach) * kind.solid!;
        const dx = p.x[i] - x;
        const dz = p.z[i] - z;
        if (dx * dx + dz * dz >= (range + r) ** 2) continue;
        // 大きさ（高さ）は、行列の2列目（y の向き）の長さ
        const m = p.matrices;
        const size = Math.hypot(m[i * 16 + 4], m[i * 16 + 5], m[i * 16 + 6]);
        out.push({ x: p.x[i], z: p.z[i], r, top: size * (kind.solidTop ?? 1) });
      }
    }
    return out;
  }

  // (x, z) から range（m）以内に枝や葉がかかる木・ソテツ・岩の、いちばん高いてっぺん（m）。無ければ -Infinity。
  // 空を飛ぶ翼竜（flyers.ts）が、木に突っ込まないための高さに使う。シダは低いので数えない
  topNear(x: number, z: number, range: number): number {
    let top = -Infinity;
    const tall = this.kinds.map((k, i) => (k.avoidFences ? i : -1)).filter((i) => i >= 0);
    const pad = range + 8;
    for (const { patch: p, k } of this.patchesIn(x - pad, z - pad, x + pad, z + pad, tall)) {
      const geo = this.kinds[k].near;
      if (!geo.boundingBox) geo.computeBoundingBox();
      const h = geo.boundingBox!.max.y;
      for (let i = 0; i < p.n; i++) {
        const dx = p.x[i] - x;
        const dz = p.z[i] - z;
        if (dx * dx + dz * dz > (range + p.reach[i]) ** 2) continue;
        // 置くときの行列は、Y 軸まわりの回転と拡大だけ。並びの 5 番目が高さの倍率
        top = Math.max(top, p.y[i] + h * p.matrices[i * 16 + 5]);
      }
    }
    return top;
  }

  // 今の数（記録・確認用）。total は作ってある塊の本数、near・far は今描いている本数
  stats() {
    const totals = this.kinds.map(() => 0);
    let chunks = 0;
    for (const c of this.chunks.values()) {
      chunks++;
      c.patches.forEach((p, k) => p && (totals[k] += p.n));
    }
    return {
      chunks,
      kinds: this.layers.map((l, k) => ({ id: this.kinds[k].id, total: totals[k], near: l.near.count, far: l.far.count })),
      farTrees: this.farTrees.count,
    };
  }
}

// openCenter: 地図の真ん中を開けた土地にする（省くと true。見下ろしでパークを作るとき用）
// lush: 広葉樹・下草・花の咲く草も生やす（恐竜として生きるゲーム用。白亜紀の終わりのフィールドだけ）
export type FloraOptions = { openCenter?: boolean; lush?: boolean };

export function createFlora(blocked: (x: number, z: number) => boolean, opts: FloraOptions = {}): Flora {
  return new Flora(blocked, opts);
}
