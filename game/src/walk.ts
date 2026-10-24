import "./walk.css";
import * as THREE from "three";
import type { MapControls } from "three/addons/controls/MapControls.js";
import { SPECIES, type Dino, type SpeciesId } from "./dinos";
import { edgeKey, type FenceSystem } from "./fences";
import type { Flora } from "./flora";
import { CELL, HALF, cellAt, cellKey, cornerPos } from "./grid";
import { heightAt } from "./terrain";
import { waterDepthAt } from "./water";
import { createAvatar, loadLook, stepLength } from "./avatar";
import { createAvatarPanel } from "./avatar-panel";

// 歩くモード: 人の目の高さでフィールドに立ち、歩いて見て回る。見下ろすカメラ（main.ts の MapControls）と同じカメラを使い、
// 入るときに見下ろしの位置を覚えておいて、出るときに戻す（カメラを2つにすると、植物の LOD や恐竜のクリックの判定が
// どちらのカメラを見るかを全部の場所で分ける必要が出るため）。
// 操作の入力は、画面全体にかぶせた透明な板（#walk-layer）で受ける。歩いている間は、見下ろしの操作（柵を置く・ドラッグで移動）に
// マウスやタッチが届かないので、main.ts の処理に「歩いているときは何もしない」を足さずに済む。
// 決めたこと（区画に入れない・浅い水だけ歩ける など）と数字の理由は docs/walk.md

const EYE = 1.6; // 目の高さ（m）。大人の目の高さ
// ふだんは走る（2026-10-19。オーナーが遊んで「歩くのが遅い。基本は走ってほしい」）。
// 4.5m/秒は人のジョギング〜小走り（1km を 3分40秒）。256m 四方の地図の真ん中から端まで約 28秒。
// これより速いと、一人称で画面が流れて酔いやすく、恐竜（トリケラトプス 1.1m/秒・ティラノ 2.5m/秒）との速さの差も大きくなりすぎる
const RUN = 4.5;
const WALK = 1.4; // Shift（スマホはスティックを少しだけ倒す）でゆっくり歩く速さ。人のふつうの歩く速さ
// どちらの視点で始めるか。"third" はうしろから自分の姿を見る、"first" は自分の目で見る（2026-10-19。オーナーと決めて三人称から）
const START_VIEW: View = "third";
// うしろから見るカメラ。注視点は足元から 1.9m（頭の少し上。真ん中の狙いの点が頭に重ならないように）、そこから 4.2m うしろ。
// 上下の角度は、見下ろしすぎて人が真上から見えるのと、地面にもぐって見上げすぎるのを防ぐ範囲にした
const TP = { height: 1.9, dist: 4.2, pitchMin: -1.05, pitchMax: 0.45, pitchStart: -0.22 };
const RADIUS = 0.3; // 人の体の半径（m）。肩幅の半分くらい
const FENCE_HALF = 0.2; // 柵の厚みの半分（柱 0.35m 角の半分に少し足す）
const MAX_WADE = 0.5; // 歩いて入れる水の深さ（m）。ひざくらいまで
const WATER_SLOW = 0.6; // 水の中は歩きにくいので、速さをこの割合にする
const EDGE = 1; // 地図の端から何 m 内側までしか行けないか
// 一人称の1歩ごとの上下の揺れ（m）。酔わないよう、実際の頭の揺れ（歩いて約 4〜5cm、走ると約 8cm）より小さめにした。
// 走るのがふだんになったので、走るときの揺れを前の 4cm から 3cm に減らした（走ると 1秒に約 1.5 回揺れる。揺れの1周期が2歩ぶんのため。大きいと酔いやすい）。
// 1歩の長さはアバターの足の動きと同じ式（avatar.ts の stepLength）にして、揺れと足音の拍子をそろえる
const BOB = { walk: 0.022, run: 0.03 };
const LOOK_MOUSE = 0.0022; // マウス 1px で回る角度（ラジアン）
const LOOK_TOUCH = 0.006; // 指 1px で回る角度。スマホの画面は狭いので、少し大きくする
const PITCH_MAX = 1.45; // 上下を見る角度の限界（約 83 度）。真上・真下まで回すと左右の向きが分からなくなるため
// 歩いているときの霧（m）。見下ろしのとき（260〜600m）のままだと、目の高さからは地図の端（真ん中から 128m）の
// 地面の切れ目と、その向こうの何も無い所が見えてしまうため、もっと手前でかすませる
const FOG = { near: 40, far: 190 };
// 恐竜の体の当たり判定。体の中心を通る前後の線（カプセル）で近似する。数字は体長に対する割合で、
// モデルの大きさを測って決めた（docs/walk.md）。front/back は中心から頭の先・しっぽの先の側へ何割か、radius は太さ。
// 線分の端 ＋ 太さ ＝ 体の端（体長の半分 0.5）になるようにした
//   トリケラトプス: 体長 8.0m・幅 2.24m（±1.12）→ 太さ 1.12m ＝ 0.14、線分は ±(4.0 − 1.12) ＝ ±0.36
//   ティラノ: 体長 12.0m・幅 3.1m（足を開いた所。胴はもっと細い）→ 太さ 1.2m ＝ 0.1、線分は ±0.4
//   エドモントサウルス: 体長 11.0m・幅 2.6m（後ろ足の外側。胴は 1.5〜2.2m）→ 太さ 1.1m ＝ 0.1、線分は ±0.4
//   マイアサウラ: GLB の幅 ±0.097・高さ 0.332 → 太さ 0.1、線分は ±0.4
//   エイニオサウルス: GLB の幅 ±0.13（後ろ足の外側）・高さ 0.489（えりかざりのトゲの先）→ 太さ 0.13、線分は ±0.37
// height は体の高さ（体長に対する割合。トリケラトプス 3.41m ÷ 8m、ティラノ 5.17m ÷ 12m、エドモントサウルス 0.406（GLB の高さ））。
// うしろから見るカメラが、恐竜の上は越えられるように
const BODY: Record<SpeciesId, { front: number; back: number; radius: number; height: number }> = {
  triceratops: { front: 0.36, back: 0.36, radius: 0.14, height: 0.43 },
  edmontosaurus: { front: 0.4, back: 0.4, radius: 0.1, height: 0.41 },
  trex: { front: 0.4, back: 0.4, radius: 0.1, height: 0.43 },
  maiasaura: { front: 0.4, back: 0.4, radius: 0.1, height: 0.33 },
  einiosaurus: { front: 0.37, back: 0.37, radius: 0.13, height: 0.49 },
  // ステゴサウルス: GLB の幅 ±0.12（後ろ足の外側）・高さ 0.49（背中の板の先）→ 太さ 0.12、線分は ±0.38
  stegosaurus: { front: 0.38, back: 0.38, radius: 0.12, height: 0.49 },
  // アロサウルス: GLB の胴の幅 ±0.12・高さ 0.46（頭のてっぺん）→ 太さ 0.1、線分は ±0.4（ティラノと同じ形）
  allosaurus: { front: 0.4, back: 0.4, radius: 0.1, height: 0.46 },
  // コエロフィシス: GLB の胴の幅 ±0.08・高さ 0.44（頭のてっぺん）→ 太さ 0.07、線分は ±0.4
  coelophysis: { front: 0.4, back: 0.4, radius: 0.07, height: 0.44 },
  // プラテオサウルス: GLB の胴の幅 ±0.13・高さ 0.46（頭のてっぺん）→ 太さ 0.12、線分は ±0.38
  plateosaurus: { front: 0.38, back: 0.38, radius: 0.12, height: 0.46 },
};

type View = "third" | "first";

const TOUCH = matchMedia("(pointer: coarse)").matches;
const REDUCED_MOTION = matchMedia("(prefers-reduced-motion: reduce)").matches;

const HINT = TOUCH
  ? "左下のスティック: 走る（少しだけ倒すと歩く）\n画面をドラッグ: 見回す\n恐竜をタップ: 図鑑の解説\n🎥: 視点を変える / 👤: 自分のすがた\n🚶 のボタン: 見下ろす画面に戻る"
  : "WASD・矢印の↑↓: 走る / Shift を押しながら: 歩く\nクリック: マウスで見回す（Esc で解除）\n矢印の←→: 向きを変える\nV: 視点を変える（うしろから・自分の目）\n真ん中の点で恐竜を狙ってクリック: 図鑑の解説\nもう一度 Esc・🚶 のボタン: 見下ろす画面に戻る";

export type WalkDeps = {
  camera: THREE.PerspectiveCamera;
  controls: MapControls;
  scene: THREE.Scene;
  fences: FenceSystem;
  dinos: Dino[];
  flora: Flora;
  onPickDino: (dino: Dino) => void;
};

export type Walk = {
  readonly active: boolean;
  toggle(on?: boolean): void;
  update(dt: number): void;
  // 確かめるための道具（ブラウザの操作ツールから呼ぶ）。Pointer Lock やキーの入力を使わずに、位置を動かして当たり判定を試す
  debug: {
    pos(): { x: number; z: number; y: number; depth: number };
    teleport(x: number, z: number, yaw?: number, pitch?: number): void;
    // 向き (dx, dz) へ、速さ speed（初めは走る速さ）で seconds 秒進ませる（1/60 秒ずつ）。止まった位置を返す
    walk(dx: number, dz: number, seconds: number, speed?: number): { x: number; z: number };
    // 視点を変える・今の視点とカメラの位置
    view(v?: View): View;
    cam(): { x: number; y: number; z: number; dist: number; avatarVisible: boolean };
  };
};

// 地図の外の地面（すそ）。目の高さで地図の端に立つと、地面がそこで切れて、その先に空しか無い崖のように見えたので、
// 地図のふちから外へ地面を伸ばし、霧の中へ消えるようにする。見下ろしのときの見た目は変えないよう、歩いている間だけ出す。
// 内側のふちは地形のふちの頂点（1m ごと）と同じ点・同じ高さにして、つなぎ目にすき間や段ができないようにする
function createSkirt(): THREE.Mesh {
  const N = 2 * HALF; // 1辺の点の数 − 1（1m ごと。terrain.ts の地形の細かさと同じ）
  const RINGS = [0, 30, 1500]; // ふちからの距離（m）。30m までで高さを 0 へ近づけ、その先は平らに霧の向こうまで
  const pos: number[] = [];
  const index: number[] = [];
  // 正方形のふちを1周する点（反時計回り）と、外向きの向き
  const edge: { x: number; z: number; nx: number; nz: number }[] = [];
  for (let k = 0; k < N; k++) edge.push({ x: -HALF + k, z: HALF, nx: 0, nz: 1 });
  for (let k = 0; k < N; k++) edge.push({ x: HALF, z: HALF - k, nx: 1, nz: 0 });
  for (let k = 0; k < N; k++) edge.push({ x: HALF - k, z: -HALF, nx: 0, nz: -1 });
  for (let k = 0; k < N; k++) edge.push({ x: -HALF, z: -HALF + k, nx: -1, nz: 0 });
  for (const e of edge) {
    const h = heightAt(e.x, e.z);
    for (const d of RINGS) {
      // 角では外向きを斜めにして、となりの辺のすそとすき間ができないようにする
      const cx = Math.abs(e.x) === HALF && Math.abs(e.z) === HALF ? Math.sign(e.x) : e.nx;
      const cz = Math.abs(e.x) === HALF && Math.abs(e.z) === HALF ? Math.sign(e.z) : e.nz;
      pos.push(e.x + cx * d, d === 0 ? h : d <= 30 ? h * 0.3 : 0, e.z + cz * d);
    }
  }
  const R = RINGS.length;
  for (let k = 0; k < edge.length; k++) {
    const a = k * R;
    const b = ((k + 1) % edge.length) * R;
    for (let r = 0; r < R - 1; r++) index.push(a + r, a + r + 1, b + r, b + r, a + r + 1, b + r + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  // 色は地形のコケとシダの色の間（terrain.ts の MOSS と FERN の中くらい）。表と裏のどちらからでも見えるようにする
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x465f28, roughness: 1, side: THREE.DoubleSide }));
  mesh.receiveShadow = true;
  mesh.visible = false;
  return mesh;
}

export function createWalk(deps: WalkDeps): Walk {
  const { camera, controls, scene, fences, dinos, flora } = deps;
  const skirt = createSkirt();
  scene.add(skirt);

  // --- 画面の部品: 入力を受ける透明な板、狙いの点、スマホのスティック、短いお知らせ
  const layer = document.createElement("div");
  layer.id = "walk-layer";
  layer.hidden = true;
  const dot = document.createElement("div");
  dot.className = "walk-dot";
  const stick = document.createElement("div");
  stick.className = "walk-stick";
  const knob = document.createElement("div");
  knob.className = "walk-knob";
  stick.appendChild(knob);
  const notice = document.createElement("div");
  notice.className = "walk-notice";
  layer.append(dot, notice);
  if (TOUCH) layer.appendChild(stick);
  // #app の中（キャンバスの後ろ）に置く。道具の列・図鑑・ヒントは #app より後ろにあるので、この板より上に重なって押せる
  document.getElementById("app")!.appendChild(layer);

  const button = document.createElement("button");
  button.type = "button";
  button.className = "walk-toggle";
  button.textContent = "🚶 歩く";
  button.title = "人の目の高さでフィールドを歩く";
  button.setAttribute("aria-pressed", "false");
  button.onclick = () => toggle();
  // 視点のボタンと、自分のすがたのボタン。歩いている間だけ出す（walk.css の .walk-only）
  const viewButton = document.createElement("button");
  viewButton.type = "button";
  viewButton.className = "walk-only walk-view";
  viewButton.onclick = () => setView(view === "third" ? "first" : "third");
  const lookButton = document.createElement("button");
  lookButton.type = "button";
  lookButton.className = "walk-only walk-look";
  lookButton.textContent = "👤 すがた";
  lookButton.title = "自分のすがた（肌・服・帽子の色など）を選ぶ";
  lookButton.onclick = () => panel.open();
  document.getElementById("toolbar")!.append(button, viewButton, lookButton);

  // --- 自分の姿（avatar.ts）と、それを選ぶ画面（avatar-panel.ts）
  const myLook = loadLook();
  const avatar = createAvatar(myLook);
  avatar.object.visible = false;
  scene.add(avatar.object);
  // 姿を選んでいる間のカメラ: アバターのまわりの角度（体の正面から何ラジアンか）の中心と、左右に揺らすための時間
  let previewBase: number | null = null;
  let previewTime = 0;
  const panel = createAvatarPanel({
    look: myLook,
    onChange: (l) => avatar.setLook(l),
    onToggle(open) {
      if (open) {
        if (document.pointerLockElement) document.exitPointerLock();
        previewBase = null; // 次に描くときに、柵や木に当たらない向きを探す
        previewTime = 0;
      } else {
        camera.clearViewOffset();
      }
    },
  });

  // --- 状態
  let active = false;
  let view: View = START_VIEW;
  let heading = 0; // アバターの体の向き。0 で +Z を向く（恐竜のモデルと同じ）
  let camDist: number = TP.dist; // うしろから見るカメラの今の距離。物に当たると縮み、離れるとゆっくり戻る
  const pos = new THREE.Vector2(); // 立っている所（x, z）
  let yaw = 0; // 左右の向き。0 で -Z（地図の奥）を見る
  let pitch = 0;
  let groundY = 0; // 足元の高さ。なめらかに追いかける（坂の上り下りでカメラががくっと動かないように）
  let bobPhase = 0;
  let bobAmp = 0;
  const vel = new THREE.Vector2(); // 今の速さ（m/秒）。急に止まったり動き出したりしないよう、目標の速さへ少しずつ近づける
  let noticeTimer = 0;
  // 見下ろしのカメラの設定。入るときに覚えて、出るときに戻す
  let saved: {
    pos: THREE.Vector3; target: THREE.Vector3; fov: number; near: number; fogNear: number; fogFar: number;
  } | null = null;

  // --- 当たり判定
  // 点 (px, pz) から線分 a-b への、いちばん近い点
  function closestOnSegment(px: number, pz: number, ax: number, az: number, bx: number, bz: number) {
    const dx = bx - ax;
    const dz = bz - az;
    const len2 = dx * dx + dz * dz;
    const t = len2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / len2)) : 0;
    return { x: ax + dx * t, z: az + dz * t };
  }

  // 円（立っている所、半径 r）を、点 c から距離 min より外へ押し出す。押し出したら true
  function pushOut(p: THREE.Vector2, cx: number, cz: number, min: number, fallbackX = 1, fallbackZ = 0): boolean {
    let dx = p.x - cx;
    let dz = p.y - cz;
    const d = Math.hypot(dx, dz);
    if (d >= min) return false;
    if (d < 1e-6) {
      // ちょうど真上にいるときは向きが決まらないので、渡された向きへ押す
      dx = fallbackX;
      dz = fallbackZ;
    } else {
      dx /= d;
      dz /= d;
    }
    p.x = cx + dx * min;
    p.y = cz + dz * min;
    return true;
  }

  // 柵: 立っている所のまわりの辺だけを調べる（柵の数が増えても重くならないように）。
  // extra: 体を何 m 大きいとみなすか（降りる場所を探すときに、柵から離すため）
  function resolveFences(p: THREE.Vector2, extra = 0): boolean {
    let hit = false;
    const ci = Math.floor((p.x + HALF) / CELL);
    const cj = Math.floor((p.y + HALF) / CELL);
    for (let i = ci - 1; i <= ci + 2; i++) {
      for (let j = cj - 1; j <= cj + 2; j++) {
        for (const dir of ["h", "v"] as const) {
          if (!fences.edges.has(edgeKey(dir, i, j))) continue;
          const a = cornerPos(i, j);
          const b = dir === "h" ? cornerPos(i + 1, j) : cornerPos(i, j + 1);
          const c = closestOnSegment(p.x, p.y, a.x, a.z, b.x, b.z);
          // 柵の線の真上に来てしまったときは、線に垂直な向きへ押す
          if (pushOut(p, c.x, c.z, RADIUS + FENCE_HALF + extra, dir === "v" ? 1 : 0, dir === "h" ? 1 : 0)) hit = true;
        }
      }
    }
    return hit;
  }

  // 恐竜の体（前後の線分＋太さ）。中心は object.position、向きは rotation.y（モデルは +Z が正面）
  function dinoCapsule(d: Dino) {
    const L = SPECIES[d.species].length;
    const b = BODY[d.species];
    const sx = Math.sin(d.object.rotation.y);
    const sz = Math.cos(d.object.rotation.y);
    const o = d.object.position;
    return {
      ax: o.x + sx * b.front * L, az: o.z + sz * b.front * L,
      bx: o.x - sx * b.back * L, bz: o.z - sz * b.back * L,
      r: b.radius * L, sx, sz,
    };
  }

  function resolveDinos(p: THREE.Vector2, extra = 0): boolean {
    let hit = false;
    for (const d of dinos) {
      const c = dinoCapsule(d);
      const q = closestOnSegment(p.x, p.y, c.ax, c.az, c.bx, c.bz);
      // 体の真ん中の線の上にいるときは、体の横（向きに垂直）へ押す
      if (pushOut(p, q.x, q.z, RADIUS + c.r + extra, c.sz, -c.sx)) hit = true;
    }
    return hit;
  }

  function resolveFlora(p: THREE.Vector2) {
    for (const o of flora.obstaclesNear(p.x, p.y, RADIUS + 0.5)) pushOut(p, o.x, o.z, RADIUS + o.r);
  }

  // 地図の中へ戻す。戻したら true
  const clampToMap = (p: THREE.Vector2): boolean => {
    const x = Math.max(-HALF + EDGE, Math.min(HALF - EDGE, p.x));
    const z = Math.max(-HALF + EDGE, Math.min(HALF - EDGE, p.y));
    const out = x !== p.x || z !== p.y;
    p.set(x, z);
    return out;
  };

  // 柵を1本もまたいでいないか（マスが変わったとき、前のマスから柵にさえぎられずに入れるマスか）。
  // 押し出しだけだと、恐竜に強く押されたときなどに柵の向こうへ抜ける恐れがあるので、最後に確かめる
  function crossesFence(from: THREE.Vector2, to: THREE.Vector2): boolean {
    const a = cellAt(from.x, from.y);
    const b = cellAt(to.x, to.y);
    if (!a || !b || (a.i === b.i && a.j === b.j)) return false;
    const open = (c: { i: number; j: number }, n: { i: number; j: number }) =>
      fences.neighbors(c).some((m) => m.i === n.i && m.j === n.j);
    if (Math.abs(a.i - b.i) + Math.abs(a.j - b.j) === 1) return !open(a, b);
    // 斜めのとなり（マスの角をまたいだ）: 2通りの曲がり方のどちらかで柵を通らずに行ければよい
    const c1 = { i: b.i, j: a.j };
    const c2 = { i: a.i, j: b.j };
    return !((open(a, c1) && open(c1, b)) || (open(a, c2) && open(c2, b)));
  }

  // (dx, dz) だけ動かす。1回に 0.15m までに分けて動かし（速く動いても柵の厚みを飛び越えないように）、
  // そのたびに 恐竜 → 幹と岩 → 柵 → 地図の端 の順で押し出す。柵を最後にするのは、押し出し合いになったときに
  // 柵の向こうへ押し込まれないようにするため。深い水に入る動きは、その向きの成分だけ取り消す（岸に沿ってすべって歩ける）
  function moveBy(dx: number, dz: number): { fence: boolean; deep: boolean; edge: boolean } {
    const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.15));
    let fence = false;
    let deep = false;
    let edge = false;
    const next = new THREE.Vector2();
    for (let k = 0; k < n; k++) {
      const sx = dx / n;
      const sz = dz / n;
      // 深い水: まず両方、だめなら x だけ、z だけを試す
      let tx = sx;
      let tz = sz;
      const here = waterDepthAt(pos.x, pos.y);
      // 行ける深さか。万一深い所に立っていても（恐竜に押されたなど）、浅くなる向きへは歩けるようにする（閉じ込められないように）
      const wadeable = (x: number, z: number) => {
        const d = waterDepthAt(x, z);
        return d <= MAX_WADE || d < here;
      };
      if (!wadeable(pos.x + tx, pos.y + tz)) {
        deep = true;
        if (wadeable(pos.x + sx, pos.y)) tz = 0;
        else if (wadeable(pos.x, pos.y + sz)) tx = 0;
        else tx = tz = 0;
      }
      next.set(pos.x + tx, pos.y + tz);
      resolveDinos(next);
      resolveFlora(next);
      if (resolveFences(next)) fence = true;
      if (clampToMap(next)) edge = true;
      // 押し出した結果、深い水に入った・柵をまたいだなら、この1歩は動かない
      if (!wadeable(next.x, next.y) || crossesFence(pos, next)) {
        if (crossesFence(pos, next)) fence = true;
        continue;
      }
      pos.copy(next);
    }
    return { fence, deep, edge };
  }

  // 恐竜が歩いてきて体が重なったときに、人を押し出す（自分が動いていなくても毎フレーム）
  function settle() {
    const next = pos.clone();
    resolveDinos(next);
    resolveFences(next);
    clampToMap(next);
    if (waterDepthAt(next.x, next.y) <= MAX_WADE && !crossesFence(pos, next)) pos.copy(next);
  }

  // 降りる場所を探す: 見下ろしのカメラが見ている点から近い順に、区画の外の乾いた陸で、柵・恐竜・幹・岩から離れた所
  function findLanding(tx: number, tz: number): THREE.Vector2 {
    const p = new THREE.Vector2();
    const ok = () => {
      if (Math.abs(p.x) > HALF - EDGE - 1 || Math.abs(p.y) > HALF - EDGE - 1) return false;
      const c = cellAt(p.x, p.y);
      if (!c || fences.regionOf.has(cellKey(c))) return false;
      if (waterDepthAt(p.x, p.y) > 0) return false;
      // 柵から 3m、恐竜から 2m、幹や岩から 0.6m 離れた所に降りる。柵のすぐ前に降りると、画面が柵でふさがったため
      const q = p.clone();
      if (resolveFences(q, 2.5) || resolveDinos(q, 2)) return false;
      return flora.obstaclesNear(p.x, p.y, RADIUS * 2).length === 0;
    };
    for (let r = 0; r <= 90; r += 1) {
      const steps = Math.max(1, Math.round((2 * Math.PI * r) / 1.5));
      for (let k = 0; k < steps; k++) {
        const a = (k / steps) * Math.PI * 2;
        p.set(tx + Math.cos(a) * r, tz + Math.sin(a) * r);
        if (ok()) return p;
      }
    }
    return p.set(0, 0);
  }

  // --- カメラ
  function walkFov(): number {
    // 横長の画面は縦 60 度（横は約 90 度）。縦長のスマホで 60 度のままだと横が 30 度ほどしか見えず、
    // のぞき穴のようになるので、横が 60 度は見えるよう縦を広げる（広げすぎるとゆがむので 90 度まで）
    const v = (2 * Math.atan(Math.tan((30 * Math.PI) / 180) / Math.min(1, camera.aspect)) * 180) / Math.PI;
    // 窓の大きさが 0 のとき（隠れたタブなど）は縦横比が計算できないので、横長と同じにする
    return Number.isFinite(v) ? Math.min(90, Math.max(60, v)) : 60;
  }

  // うしろから見るカメラが入り込んではいけない所か（柵・幹と岩・恐竜の体）。p は空中の点
  // obstacles は、調べる範囲の幹と岩（freeDistance がまとめて1回だけ集める）。
  // 幹・岩・恐竜は、人が止まる距離（半径 0.3m）より少し内側（0.2m）で当たりにする（人がくっついて立っても、注視点に余裕を残す）
  function cameraBlocked(p: THREE.Vector3, obstacles: { x: number; z: number; r: number; top: number }[]): boolean {
    const ground = heightAt(p.x, p.z);
    // 柵は高さ 3.5m ＋ 柱の頭。横木のすき間も通さない（カメラが柵の中に挟まって見えないように）。
    // 人は柵から 0.5m 離れて止まるので、それより内側（0.35m）で止める。人と同じ 0.5m にすると、柵を背にしたとき
    // 注視点がもう「当たっている」ことになり、カメラの置き場所が無くなった
    if (p.y < ground + 4 && fenceDistance(p.x, p.z) < FENCE_HALF + 0.15) return true;
    for (const o of obstacles) {
      if (p.y < ground + o.top + 0.2 && Math.hypot(p.x - o.x, p.z - o.z) < o.r + 0.2) return true;
    }
    for (const d of dinos) {
      const c = dinoCapsule(d);
      const k = closestOnSegment(p.x, p.z, c.ax, c.az, c.bx, c.bz);
      const top = d.object.position.y + BODY[d.species].height * SPECIES[d.species].length;
      if (p.y < top + 0.3 && Math.hypot(p.x - k.x, p.z - k.z) < c.r + 0.2) return true;
    }
    return false;
  }

  // 点から一番近い柵の線までの距離（まわりの辺だけを見る）
  function fenceDistance(x: number, z: number): number {
    let best = Infinity;
    const ci = Math.floor((x + HALF) / CELL);
    const cj = Math.floor((z + HALF) / CELL);
    for (let i = ci - 1; i <= ci + 2; i++) {
      for (let j = cj - 1; j <= cj + 2; j++) {
        for (const dir of ["h", "v"] as const) {
          if (!fences.edges.has(edgeKey(dir, i, j))) continue;
          const a = cornerPos(i, j);
          const b = dir === "h" ? cornerPos(i + 1, j) : cornerPos(i, j + 1);
          const c = closestOnSegment(x, z, a.x, a.z, b.x, b.z);
          best = Math.min(best, Math.hypot(x - c.x, z - c.z));
        }
      }
    }
    return best;
  }

  // 注視点 target から、向き back（カメラが下がる向き）へ、want m までのうち、物に当たらずに下がれる距離。
  // 0.1m ずつ調べる（柵は 0.35m 以内を当たりにしているので、飛び越えない）。当たったら、その 0.15m 手前まで。
  // すぐうしろに物があるときは、頭のすぐうしろまで寄る（そのときはアバターを消して、ほぼ自分の目の高さから見る）。
  // 決まった距離より近づけないようにすると、柵を背にしたときにカメラが柵の向こうへ出た
  const probe = new THREE.Vector3();
  function freeDistance(target: THREE.Vector3, back: THREE.Vector3, want: number): number {
    // 幹と岩は、線の真ん中から届く範囲の分だけ先に集める（1本ずつ全部の植物を調べ直さないように）
    const mx = target.x + back.x * want * 0.5;
    const mz = target.z + back.z * want * 0.5;
    const obstacles = flora.obstaclesNear(mx, mz, want * 0.5 + 0.3);
    for (let d = 0.1; d < want + 0.1; d += 0.1) {
      const k = Math.min(d, want);
      probe.copy(target).addScaledVector(back, k);
      if (cameraBlocked(probe, obstacles)) return Math.max(0.05, k - 0.15);
    }
    return want;
  }

  // 地面と水面より下にもぐらないようにする（見上げたとき・坂の下にいるとき）
  function keepAboveGround(p: THREE.Vector3) {
    const floor = heightAt(p.x, p.z) + Math.max(0, waterDepthAt(p.x, p.z)) + 0.35;
    if (p.y < floor) p.y = floor;
  }

  const target = new THREE.Vector3();
  const back = new THREE.Vector3();
  function applyCamera(dt = 0) {
    const panelOpen = panel.isOpen;
    avatar.object.visible = active && (view === "third" || panelOpen);
    if (panelOpen) {
      // 姿を選んでいる間: カメラをアバターの前へ回し、左右にゆっくり揺らして、顔と横と背中のリュックを見せる。
      // 画面の残りの所（PC は左、スマホは上）の真ん中にアバターが来るよう、映す範囲をずらす
      previewTime += dt;
      const rect = panel.element.getBoundingClientRect();
      const W = innerWidth;
      const H = innerHeight;
      const side = rect.top > H * 0.3; // 下に出ている（スマホの幅）
      const freeW = side ? W : Math.max(120, rect.left);
      const freeH = side ? Math.max(120, rect.top) : H;
      camera.setViewOffset(W, H, side ? 0 : (W - freeW) / 2, side ? (H - freeH) / 2 : 0, W, H);
      // アバター（帽子まで約 1.8m）が、残りの所の高さの 8割に収まる距離
      const tanHalf = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      const fit = (1.9 / 0.8) * (H / 2) / (freeH * tanHalf);
      // 横が狭いときは横に合わせる
      const fitW = (0.9 / 0.8) * (W / 2) / (freeW * tanHalf * camera.aspect);
      const dist = Math.max(1.6, fit, fitW);
      const ground = heightAt(pos.x, pos.y);
      target.set(pos.x, ground + 0.95, pos.y);
      // 向きの中心は、開いたときに1回だけ決める: 斜め前から順に試して、揺らす範囲（±0.7）のどこでも柵や木に当たらない向き。
      // 前だけを見ると、柵の前に立っていたときにカメラが柵に当たって、アバターの半分しか映らなかった。
      // 見つけた向きにカメラを置き、アバターの方をカメラへ向かせる（いつも斜め前から、顔が見えるように）
      const SWAY = 0.7;
      const dirAt = (a: number) => back.set(Math.sin(heading + a), 0.12, Math.cos(heading + a)).normalize();
      if (previewBase === null) {
        let best = { a: 0.5, free: -1 };
        for (const a of [0.5, -0.5, 1.2, -1.2, 0, 1.9, -1.9, 2.6, -2.6, Math.PI]) {
          const free = Math.min(...[-SWAY, 0, SWAY].map((k) => freeDistance(target, dirAt(a + k), dist)));
          if (free > best.free + 0.05) best = { a, free };
          if (free >= dist) break;
        }
        heading += best.a - 0.5;
        previewBase = 0.5;
        placeAvatar();
      }
      dirAt(previewBase + SWAY * Math.sin(previewTime * 0.5));
      camera.position.copy(target).addScaledVector(back, freeDistance(target, back, dist));
      keepAboveGround(camera.position);
      camera.lookAt(target);
      return;
    }
    if (view === "first") {
      camera.position.set(pos.x, groundY + EYE + bobAmp * Math.sin(bobPhase), pos.y);
      camera.rotation.set(pitch, yaw, 0, "YXZ");
      return;
    }
    // うしろから: 頭の少し上を見る点にして、見ている向きの反対へ下がる。物に当たれば手前に寄る。
    // 寄るときはすぐ、離れるときは 1秒に 4m ほどでゆっくり戻す（木の間を抜けるたびにカメラが跳ねないように）
    target.set(pos.x, groundY + TP.height, pos.y);
    back.set(Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    // 縦長のスマホは縦の画角が広い（最大 90 度）ので、同じ距離だとアバターが画面の高さの 2割ほどに小さくなった（横長は 4割）。
    // 画角に合わせて近づける。ただし近づけすぎると前が見えないので、平方根でゆるめる（90 度のとき 4.2m → 3.2m）
    const want = TP.dist * Math.min(1, Math.sqrt(Math.tan(Math.PI / 6) / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))));
    const free = freeDistance(target, back, want);
    camDist = free < camDist ? free : Math.min(free, camDist + dt * 4);
    camera.position.copy(target).addScaledVector(back, camDist);
    keepAboveGround(camera.position);
    camera.lookAt(target);
    // カメラが頭に近すぎるときは、アバターを消す（顔の内側が画面いっぱいに映らないように）
    if (camDist < 1.0) avatar.object.visible = false;
  }

  // アバターを、立っている所に置く。足は地形の高さそのもの（groundY はカメラ用になめらかにした値なので、足が浮く）
  function placeAvatar() {
    avatar.object.position.set(pos.x, heightAt(pos.x, pos.y), pos.y);
    avatar.object.rotation.y = heading;
  }

  function setView(v: View) {
    if (v === view) return;
    if (v === "first") {
      // うしろから見ていた向きのまま、自分の目に切り替える（見ていた物が、そのまま正面に来る）
      pitch = Math.max(-PITCH_MAX, Math.min(PITCH_MAX, pitch + 0.2));
    } else {
      // 自分の目から、うしろから見るカメラへ。体は今向いている方へ向け、カメラはその真うしろから
      heading = yaw + Math.PI;
      pitch = Math.max(TP.pitchMin, Math.min(TP.pitchMax, pitch - 0.2));
      camDist = TP.dist;
      placeAvatar();
    }
    view = v;
    updateViewButton();
    if (active) applyCamera();
  }

  function updateViewButton() {
    // 今の視点を見せる（押すと、もう一方に変わる）
    viewButton.textContent = view === "third" ? "🎥 うしろから" : "👀 自分の目";
    const next = view === "third" ? "自分の目で見る" : "うしろから自分のすがたを見る";
    viewButton.title = `視点を変える（V）。押すと${next}`;
    viewButton.setAttribute("aria-label", viewButton.title);
  }
  updateViewButton();

  function enter() {
    const fog = scene.fog as THREE.Fog;
    saved = {
      pos: camera.position.clone(), target: controls.target.clone(), fov: camera.fov, near: camera.near,
      fogNear: fog.near, fogFar: fog.far,
    };
    controls.enabled = false;
    const t = controls.target;
    pos.copy(findLanding(t.x, t.z));
    // 見下ろしていた向きのまま降りる。見ていた点から離れた所に降りたとき（区画の中を見ていたなど）は、その点の方を向く
    const look = new THREE.Vector2(t.x - pos.x, t.z - pos.y);
    if (look.length() < 3) look.set(t.x - camera.position.x, t.z - camera.position.z);
    yaw = Math.atan2(-look.x, -look.y);
    // 自分の目なら少しだけ上を向く（恐竜を見上げやすいように）。うしろからなら少し見下ろす（自分の姿と前の景色の両方が入るように）
    pitch = view === "first" ? 0.05 : TP.pitchStart;
    heading = yaw + Math.PI;
    camDist = TP.dist;
    groundY = heightAt(pos.x, pos.y);
    placeAvatar();
    vel.set(0, 0);
    bobAmp = 0;
    camera.near = 0.1; // 柵や恐竜の足のすぐそばに立つと、0.5m より近い所が切れて見えたため
    camera.fov = walkFov();
    camera.updateProjectionMatrix();
    fog.near = FOG.near;
    fog.far = FOG.far;
    skirt.visible = true;
    active = true;
    layer.hidden = false;
    document.body.classList.add("walking");
    button.setAttribute("aria-pressed", "true");
    setHint(HINT);
    placeStick();
    applyCamera();
  }

  function exit() {
    if (!saved) return;
    panel.close();
    camera.clearViewOffset(); // 画面を閉じた知らせ（close）は少しあとに届くので、ここでも戻す
    avatar.object.visible = false;
    if (document.pointerLockElement) document.exitPointerLock();
    const fog = scene.fog as THREE.Fog;
    camera.position.copy(saved.pos);
    controls.target.copy(saved.target);
    camera.fov = saved.fov;
    camera.near = saved.near;
    camera.rotation.order = "XYZ";
    camera.updateProjectionMatrix();
    fog.near = saved.fogNear;
    fog.far = saved.fogFar;
    skirt.visible = false;
    controls.enabled = true;
    controls.update();
    saved = null;
    active = false;
    layer.hidden = true;
    document.body.classList.remove("walking");
    button.setAttribute("aria-pressed", "false");
    setHint(null);
    stickVec.set(0, 0);
    knob.style.transform = "";
  }

  function toggle(on = !active) {
    if (on && !active) enter();
    else if (!on && active) exit();
  }

  // 右上の操作のヒント（ui.ts が作る .hint-body）を、歩いている間だけ差し替える。戻るときは元の文を戻す
  let savedHint: string | null = null;
  function setHint(text: string | null) {
    const el = document.querySelector<HTMLElement>("#hint .hint-body") ?? document.getElementById("hint");
    if (!el) return;
    if (text !== null) {
      savedHint ??= el.textContent;
      el.textContent = text;
    } else if (savedHint !== null) {
      el.textContent = savedHint;
      savedHint = null;
    }
  }

  function showNotice(text: string) {
    if (notice.textContent !== text || noticeTimer <= 0) notice.textContent = text;
    notice.classList.add("show");
    noticeTimer = 1.8;
  }

  // --- 恐竜を選ぶ（図鑑を開く）
  const raycaster = new THREE.Raycaster();
  function pickAt(ndcX: number, ndcY: number): boolean {
    raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), camera);
    const hit = raycaster.intersectObjects(dinos.map((d) => d.object), true)[0];
    const dino = hit && dinos.find((d) => d.object.getObjectById(hit.object.id));
    if (!dino) return false;
    // 図鑑を読めるよう、マウスを自由にする
    if (document.pointerLockElement) document.exitPointerLock();
    deps.onPickDino(dino);
    return true;
  }

  // --- 入力: キー
  const keys = new Set<string>();
  let unlockedAt = -Infinity;
  addEventListener("keydown", (e) => {
    if (!active) return;
    // すがたを選んでいる間は、キーを歩くことに使わない（Esc は画面を閉じるだけにする。閉じるのはブラウザがする）
    if (panel.isOpen) return;
    keys.add(e.key.toLowerCase());
    if ((e.key === "v" || e.key === "V") && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
      setView(view === "third" ? "first" : "third");
    }
    if (e.key === "Escape") {
      // 図鑑が開いていれば、Esc は図鑑を閉じるだけ（zukan.ts）。マウスを捕まえている間の Esc は、ブラウザが捕まえるのをやめるだけ。
      // ブラウザによっては、捕まえるのをやめた直後に Esc のキーが届くので、0.2秒の間は無視する
      if (document.body.classList.contains("zukan-open")) return;
      if (document.pointerLockElement || performance.now() - unlockedAt < 200) return;
      exit();
    }
  }, true); // 図鑑の Esc より先に見る（図鑑が先に閉じると、開いていたことが分からなくなるため）
  addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));
  addEventListener("blur", () => keys.clear()); // 別の窓へ移ったとき、押しっぱなしの扱いにならないように
  document.addEventListener("pointerlockchange", () => {
    if (!document.pointerLockElement) unlockedAt = performance.now();
    layer.classList.toggle("locked", !!document.pointerLockElement);
  });

  // 指やマウスが板の外へ出ても、離すまでの動きを受け取り続ける。ブラウザによっては失敗して例外になるが、
  // 受け取れないのは板の外に出た間だけなので、止めずに続ける
  const capture = (el: HTMLElement, id: number) => {
    try {
      el.setPointerCapture(id);
    } catch {
      // 何もしない
    }
  };

  // --- 入力: マウスと指（板の上）
  // PC: 押して離す（ほとんど動かさない）と、恐竜に当たれば図鑑、当たらなければマウスを捕まえて見回す（Pointer Lock）。
  // 捕まえられないとき（ブラウザが許さないなど）も、ドラッグで見回せる。
  // スマホ: スティックの外をドラッグすると見回す。タップした所に恐竜がいれば図鑑
  const presses = new Map<number, { x: number; y: number; lastX: number; lastY: number; moved: number }>();
  layer.addEventListener("pointerdown", (e) => {
    if (e.target === stick || e.target === knob) return;
    presses.set(e.pointerId, { x: e.clientX, y: e.clientY, lastX: e.clientX, lastY: e.clientY, moved: 0 });
    capture(layer, e.pointerId);
  });
  layer.addEventListener("pointermove", (e) => {
    if (document.pointerLockElement === layer) {
      look(e.movementX * LOOK_MOUSE, e.movementY * LOOK_MOUSE);
      return;
    }
    const p = presses.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.lastX;
    const dy = e.clientY - p.lastY;
    p.lastX = e.clientX;
    p.lastY = e.clientY;
    p.moved = Math.max(p.moved, Math.hypot(e.clientX - p.x, e.clientY - p.y));
    const k = e.pointerType === "mouse" ? LOOK_MOUSE : LOOK_TOUCH;
    look(dx * k, dy * k);
  });
  const release = (e: PointerEvent) => {
    const p = presses.get(e.pointerId);
    presses.delete(e.pointerId);
    if (e.type !== "pointerup") return;
    if (document.pointerLockElement === layer) {
      if (e.button === 0) pickAt(0, 0); // 真ん中の点で狙う
      return;
    }
    if (!p || p.moved > 8) return;
    const picked = pickAt((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    if (!picked && e.pointerType === "mouse" && e.button === 0) {
      // 古いブラウザは Promise を返さず、新しいブラウザは断られると Promise が失敗する。どちらでも止まらないようにする
      try {
        (layer.requestPointerLock() as unknown as Promise<void> | undefined)?.catch?.(() => {});
      } catch {
        // 捕まえられなくても、ドラッグで見回せる
      }
    }
  };
  layer.addEventListener("pointerup", release);
  layer.addEventListener("pointercancel", release);

  function look(dYaw: number, dPitch: number) {
    yaw -= dYaw;
    // マウスを上へ動かすと上を見る。うしろから見るときは、カメラが下がって見上げる形になる
    const [lo, hi] = view === "first" ? [-PITCH_MAX, PITCH_MAX] : [TP.pitchMin, TP.pitchMax];
    pitch = Math.max(lo, Math.min(hi, pitch - dPitch));
  }

  // --- 入力: スマホのスティック
  const STICK_R = 44; // つまみが動ける半径（px）
  const stickVec = new THREE.Vector2(); // -1〜1。y は上（前へ）が +
  let stickId: number | null = null;
  let stickCenter = { x: 0, y: 0 };
  stick.addEventListener("pointerdown", (e) => {
    e.stopPropagation();
    stickId = e.pointerId;
    capture(stick, e.pointerId);
    const r = stick.getBoundingClientRect();
    stickCenter = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    moveStick(e);
  });
  const moveStick = (e: PointerEvent) => {
    if (e.pointerId !== stickId) return;
    const v = new THREE.Vector2(e.clientX - stickCenter.x, e.clientY - stickCenter.y);
    if (v.length() > STICK_R) v.setLength(STICK_R);
    knob.style.transform = `translate(${v.x}px, ${v.y}px)`;
    stickVec.set(v.x / STICK_R, -v.y / STICK_R);
  };
  stick.addEventListener("pointermove", moveStick);
  const endStick = (e: PointerEvent) => {
    if (e.pointerId !== stickId) return;
    stickId = null;
    stickVec.set(0, 0);
    knob.style.transform = "";
  };
  stick.addEventListener("pointerup", endStick);
  stick.addEventListener("pointercancel", endStick);

  // スティックは道具の列の上に置く（スマホの幅では道具の列が2段になり、高さが変わるので測って合わせる）
  function placeStick() {
    requestAnimationFrame(() => {
      const bar = document.getElementById("toolbar");
      const h = bar ? innerHeight - bar.getBoundingClientRect().top : 60;
      stick.style.bottom = `${Math.round(h + 16)}px`;
    });
  }
  addEventListener("resize", () => {
    if (!active) return;
    camera.fov = walkFov();
    camera.updateProjectionMatrix();
    placeStick();
  });

  // --- 毎フレーム
  function update(dt: number) {
    if (!active) return;
    // 図鑑を読んでいる間・すがたを選んでいる間は歩かない
    const reading = document.body.classList.contains("zukan-open") || panel.isOpen;
    // 入力 → 行きたい向き（カメラから見て前・右）と速さ
    let fwd = 0;
    let side = 0;
    let speed = RUN; // ふだんは走る
    if (!reading) {
      if (keys.has("w") || keys.has("arrowup")) fwd += 1;
      if (keys.has("s") || keys.has("arrowdown")) fwd -= 1;
      if (keys.has("d")) side += 1;
      if (keys.has("a")) side -= 1;
      if (keys.has("shift")) speed = WALK;
      const turn = (keys.has("arrowleft") ? 1 : 0) - (keys.has("arrowright") ? 1 : 0);
      if (turn) yaw += turn * dt * 1.8;
      const a = stickVec.length();
      if (a > 0.05) {
        fwd += stickVec.y / a;
        side += stickVec.x / a;
        // 少しだけ倒すとゆっくり歩き（倒した分だけ速く）、半分を越えると走り出す。間はなめらかにつなぐ（急に速さが跳ねないように）
        speed = a < 0.55 ? WALK * Math.max(0.35, a / 0.55) : THREE.MathUtils.lerp(WALK, RUN, Math.min(1, (a - 0.55) / 0.25));
      }
    }
    const len = Math.hypot(fwd, side);
    const depth = waterDepthAt(pos.x, pos.y);
    if (depth > 0.05) speed *= WATER_SLOW;
    const want = new THREE.Vector2();
    if (len > 0) {
      const f = fwd / len;
      const s = side / len;
      // カメラは -Z を見ているので、前は (-sin yaw, -cos yaw)、右は (cos yaw, -sin yaw)
      want.set(-Math.sin(yaw) * f + Math.cos(yaw) * s, -Math.cos(yaw) * f - Math.sin(yaw) * s).multiplyScalar(speed);
    }
    // 目標の速さへ、0.1 秒ほどで近づける（止まるときも同じ）
    vel.lerp(want, Math.min(1, dt * 10));
    const before = pos.clone();
    if (vel.lengthSq() > 1e-4) {
      const r = moveBy(vel.x * dt, vel.y * dt);
      if (r.fence && len > 0) showNotice("柵の向こうは区画（恐竜の飼育場）。中には入れない");
      else if (r.deep && len > 0) showNotice("ここから先は深くて入れない");
      else if (r.edge && len > 0) showNotice("ここがパークの土地の端");
    }
    settle();
    // 実際に進んだ距離（柵に当たって止まったら 0）。揺れとアバターの足は、これで進める（壁に向かって足踏みしているときは揺らさない）
    const moved = pos.distanceTo(before);
    const v = dt > 0 ? moved / dt : 0;
    bobPhase += (moved / stepLength(v)) * Math.PI;
    const targetAmp = REDUCED_MOTION || v < 0.2 ? 0 : THREE.MathUtils.lerp(BOB.walk, BOB.run, Math.min(1, Math.max(0, (v - WALK) / (RUN - WALK))));
    bobAmp += (targetAmp - bobAmp) * Math.min(1, dt * 6);
    groundY += (heightAt(pos.x, pos.y) - groundY) * Math.min(1, dt * 12);
    // アバターの体の向き: うしろから見ているときは進む向きへ回る（うしろへ歩くと、こちらを向いて走ってくる）。
    // 自分の目のときは見ている向き（切り替えたときに、見ていた方を向いているように）
    if (view === "first" && !panel.isOpen) heading = yaw + Math.PI;
    else if (moved > 0.2 * dt && want.lengthSq() > 0) {
      const goal = Math.atan2(vel.x, vel.y);
      const diff = Math.atan2(Math.sin(goal - heading), Math.cos(goal - heading)); // −π〜π の、近い回り方
      heading += diff * Math.min(1, dt * 12);
    }
    placeAvatar();
    // 体の向きに沿った地面の傾き（前後 0.5m ずつの高さの差）。足を坂に合わせて置くため
    const fx = Math.sin(heading) * 0.5;
    const fz = Math.cos(heading) * 0.5;
    avatar.update(dt, moved, heightAt(pos.x + fx, pos.y + fz) - heightAt(pos.x - fx, pos.y - fz));
    applyCamera(dt);
    if (noticeTimer > 0) {
      noticeTimer -= dt;
      if (noticeTimer <= 0) notice.classList.remove("show");
    }
  }

  const walk: Walk = {
    get active() {
      return active;
    },
    toggle,
    update,
    debug: {
      pos: () => ({ x: pos.x, z: pos.y, y: camera.position.y, depth: waterDepthAt(pos.x, pos.y) }),
      teleport(x, z, y = yaw, p = pitch) {
        pos.set(x, z);
        yaw = y;
        pitch = p;
        if (view === "third") heading = yaw + Math.PI;
        groundY = heightAt(x, z);
        camDist = TP.dist;
        placeAvatar();
        applyCamera();
      },
      walk(dx, dz, seconds, speed = RUN) {
        const d = Math.hypot(dx, dz) || 1;
        for (let t = 0; t < seconds; t += 1 / 60) {
          moveBy((dx / d) * speed / 60, (dz / d) * speed / 60);
          settle();
        }
        groundY = heightAt(pos.x, pos.y);
        placeAvatar();
        applyCamera();
        return { x: pos.x, z: pos.y };
      },
      view(v) {
        if (v) setView(v);
        return view;
      },
      cam: () => ({
        x: camera.position.x, y: camera.position.y, z: camera.position.z, dist: camDist, avatarVisible: avatar.object.visible,
      }),
    },
  };
  return walk;
}
