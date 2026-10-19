import "./walk.css";
import * as THREE from "three";
import type { MapControls } from "three/addons/controls/MapControls.js";
import { SPECIES, type Dino, type SpeciesId } from "./dinos";
import { edgeKey, type FenceSystem } from "./fences";
import type { Flora } from "./flora";
import { CELL, HALF, cellAt, cellKey, cornerPos } from "./grid";
import { heightAt } from "./terrain";
import { waterDepthAt } from "./water";

// 歩くモード: 人の目の高さでフィールドに立ち、歩いて見て回る。見下ろすカメラ（main.ts の MapControls）と同じカメラを使い、
// 入るときに見下ろしの位置を覚えておいて、出るときに戻す（カメラを2つにすると、植物の LOD や恐竜のクリックの判定が
// どちらのカメラを見るかを全部の場所で分ける必要が出るため）。
// 操作の入力は、画面全体にかぶせた透明な板（#walk-layer）で受ける。歩いている間は、見下ろしの操作（柵を置く・ドラッグで移動）に
// マウスやタッチが届かないので、main.ts の処理に「歩いているときは何もしない」を足さずに済む。
// 決めたこと（区画に入れない・浅い水だけ歩ける など）と数字の理由は docs/walk.md

const EYE = 1.6; // 目の高さ（m）。大人の目の高さ
const WALK = 1.4; // 歩く速さ（m/秒）。人のふつうの歩く速さ
const RUN = 3.5; // 走る速さ（m/秒）。ゆっくり走る（ジョギング）くらい。速すぎると画面が流れて酔いやすい
const RADIUS = 0.3; // 人の体の半径（m）。肩幅の半分くらい
const FENCE_HALF = 0.2; // 柵の厚みの半分（柱 0.35m 角の半分に少し足す）
const MAX_WADE = 0.5; // 歩いて入れる水の深さ（m）。ひざくらいまで
const WATER_SLOW = 0.6; // 水の中は歩きにくいので、速さをこの割合にする
const EDGE = 1; // 地図の端から何 m 内側までしか行けないか
const STEP_LEN = 0.75; // 1歩の長さ（m）。上下の揺れの周期に使う
const BOB = { walk: 0.022, run: 0.04 }; // 1歩ごとの上下の揺れ（m）。酔わないよう、実際の頭の揺れ（約 4〜5cm）より小さめにした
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
const BODY: Record<SpeciesId, { front: number; back: number; radius: number }> = {
  triceratops: { front: 0.36, back: 0.36, radius: 0.14 },
  edmontosaurus: { front: 0.4, back: 0.4, radius: 0.1 },
  trex: { front: 0.4, back: 0.4, radius: 0.1 },
};

const TOUCH = matchMedia("(pointer: coarse)").matches;
const REDUCED_MOTION = matchMedia("(prefers-reduced-motion: reduce)").matches;

const HINT = TOUCH
  ? "左下のスティック: 歩く（端まで倒すと走る）\n画面をドラッグ: 見回す\n恐竜をタップ: 図鑑の解説\n🚶 のボタン: 見下ろす画面に戻る"
  : "WASD・矢印の↑↓: 歩く / Shift: 走る\nクリック: マウスで見回す（Esc で解除）\n矢印の←→: 向きを変える\n真ん中の点で恐竜を狙ってクリック: 図鑑の解説\nもう一度 Esc・🚶 のボタン: 見下ろす画面に戻る";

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
    // 向き (dx, dz) へ、速さ speed で seconds 秒歩かせる（1/60 秒ずつ）。止まった位置を返す
    walk(dx: number, dz: number, seconds: number, speed?: number): { x: number; z: number };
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
  document.getElementById("toolbar")!.appendChild(button);

  // --- 状態
  let active = false;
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

  function applyCamera() {
    camera.position.set(pos.x, groundY + EYE + bobAmp * Math.sin(bobPhase), pos.y);
    camera.rotation.set(pitch, yaw, 0, "YXZ");
  }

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
    pitch = 0.05; // 少しだけ上を向く（恐竜を見上げやすいように）
    groundY = heightAt(pos.x, pos.y);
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
    keys.add(e.key.toLowerCase());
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
    pitch = Math.max(-PITCH_MAX, Math.min(PITCH_MAX, pitch - dPitch));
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
    const reading = document.body.classList.contains("zukan-open");
    // 入力 → 行きたい向き（自分から見て前・右）
    let fwd = 0;
    let side = 0;
    let running = false;
    if (!reading) {
      if (keys.has("w") || keys.has("arrowup")) fwd += 1;
      if (keys.has("s") || keys.has("arrowdown")) fwd -= 1;
      if (keys.has("d")) side += 1;
      if (keys.has("a")) side -= 1;
      running = keys.has("shift");
      const turn = (keys.has("arrowleft") ? 1 : 0) - (keys.has("arrowright") ? 1 : 0);
      if (turn) yaw += turn * dt * 1.8;
      if (stickVec.lengthSq() > 0.0025) {
        fwd += stickVec.y;
        side += stickVec.x;
        running = stickVec.length() > 0.92; // 端まで倒すと走る
      }
    }
    const len = Math.hypot(fwd, side);
    // スティックを少しだけ倒したときは、ゆっくり歩く（キーは 1 か 0 なので、いつもふつうの速さ）
    const amount = Math.min(1, len);
    const depth = waterDepthAt(pos.x, pos.y);
    const speed = (running ? RUN : WALK) * (depth > 0.05 ? WATER_SLOW : 1);
    const want = new THREE.Vector2();
    if (len > 0) {
      const f = fwd / len;
      const s = side / len;
      // カメラは -Z を見ているので、前は (-sin yaw, -cos yaw)、右は (cos yaw, -sin yaw)
      want.set(-Math.sin(yaw) * f + Math.cos(yaw) * s, -Math.cos(yaw) * f - Math.sin(yaw) * s).multiplyScalar(speed * amount);
    }
    // 目標の速さへ、0.1 秒ほどで近づける（止まるときも同じ）
    vel.lerp(want, Math.min(1, dt * 10));
    if (vel.lengthSq() > 1e-4) {
      const before = pos.clone();
      const r = moveBy(vel.x * dt, vel.y * dt);
      if (r.fence && len > 0) showNotice("柵の向こうは区画（恐竜の飼育場）。中には入れない");
      else if (r.deep && len > 0) showNotice("ここから先は深くて入れない");
      else if (r.edge && len > 0) showNotice("ここがパークの土地の端");
      // 揺れは、実際に進んだ距離で進める（壁に向かって足踏みしているときは揺らさない）
      bobPhase += (pos.distanceTo(before) / STEP_LEN) * Math.PI;
    }
    settle();
    const moving = vel.length() > 0.2;
    const targetAmp = REDUCED_MOTION || !moving ? 0 : running ? BOB.run : BOB.walk;
    bobAmp += (targetAmp - bobAmp) * Math.min(1, dt * 6);
    groundY += (heightAt(pos.x, pos.y) - groundY) * Math.min(1, dt * 12);
    applyCamera();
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
        groundY = heightAt(x, z);
        applyCamera();
      },
      walk(dx, dz, seconds, speed = WALK) {
        const d = Math.hypot(dx, dz) || 1;
        for (let t = 0; t < seconds; t += 1 / 60) {
          moveBy((dx / d) * speed / 60, (dz / d) * speed / 60);
          settle();
        }
        groundY = heightAt(pos.x, pos.y);
        applyCamera();
        return { x: pos.x, z: pos.y };
      },
    },
  };
  return walk;
}
