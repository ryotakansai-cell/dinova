import "./life.css";
import * as THREE from "three";
import type { MapControls } from "three/addons/controls/MapControls.js";
import { GLTFLoader, type GLTF } from "three/addons/loaders/GLTFLoader.js";
import * as SkeletonUtils from "three/addons/utils/SkeletonUtils.js";
import { SPECIES, SPECIES_IDS, type Dino, type SpeciesId } from "../dinos";
import { inField } from "../data/field";
import { SPECIES_INFO } from "../data/species";
import type { FenceSystem } from "../fences";
import type { Flora } from "../flora";
import { HALF, cellAt, type Cell } from "../grid";
import { heightAt } from "../terrain";
import { waterDepthAt } from "../water";

// 恐竜になって動かす試作（2026-11-15。docs/life.md の「次の手」）。
// 主人公を恐竜にする方向（2026-11-08 の相談・2026-11-13 にオーナーが確認）で、
// 「今ある恐竜を自分で動かして、楽しい・愛着がわくと感じるか」を確かめるためのもの。卵・交配・育つ・世代は、まだ無い。
// 歩くモード（walk.ts）と同じく、見下ろしのカメラ（main.ts の MapControls）を借りて、出るときに戻す。
// 自分の恐竜は、AI で歩く恐竜（main.ts の dinos）とは別に持つ（AI に動かされないように。元気の顔も付けない）

// 体の大きさに対する割合で決める数字（種ごとに測るのは、遊んでみて決まってから）
const BODY_R = 0.1; // 体の太さ（体長に対する割合）。当たり判定の半径
const BODY_SEG = 0.4; // 体の中心から頭・しっぽの側へ、当たり判定の線分を何割のばすか
const HEIGHT = 0.42; // 体の高さ（体長に対する割合）。walk.ts の BODY の height の多くが 0.4 前後
const WADE = 0.3; // 歩いて入れる水の深さ（体の高さに対する割合）
// ふだんの速さ（歩く動きの速さの何倍か）。オーナーが遊んで「歩くのが遅い」（2026-11-15）。動きも同じ倍率で速く再生するので、足はすべらない
const WALK_X = 1.6;
// Shift で走るときの速さ（m/秒。大人）。研究で見積もられた値があるものはそれを、無いものは今の動物を参考にした目安にした（docs/life.md の「走る」）。
//   ティラノ 5.4: Sellers ら 2017（PeerJ。走ると骨が持たず、速歩きが限界。約 20km/時）
//   アロサウルス 9.4: Sellers & Manning 2007（Proc. R. Soc. B。筋肉の値でぶれが大きい。Bates ら 2010 で 4.5〜10.7）
//   エドモントサウルス 14: Sellers ら 2009（若い個体の模型で、二本足で走る。四本足で 16）
//   ほかは目安（研究で決まった値ではない）: 大きな角竜はゾウやサイを参考に 7、よろい竜は重いので 4、
//   ダチョウに似たオルニトミムスとエフィギアは足の長い二足なので速く、小さな肉食は 9〜10
const RUN_SPEED: Record<SpeciesId, number> = {
  trex: 5.4, allosaurus: 9.4, edmontosaurus: 14,
  triceratops: 7, einiosaurus: 7, maiasaura: 10, stegosaurus: 4, ankylosaurus: 4, plateosaurus: 5,
  ornithomimus: 15, effigia: 10, coelophysis: 10, hesperosuchus: 6, dakotaraptor: 13,
};
// 走る動き（Run）が無い種は、歩く動きを速く再生する。この倍率より速いときは、足が少しすべって見える（しかたない）
const ANIM_MAX_X = 3.5;
// 走る動き（Run）で、体が1秒に進む距離（体長 1 の単位）。tools/blender の rig_*.py が「run speed」として出す値（2026-11-15）。
// 進む速さ ÷（これ × 体長）で再生の速さを決めるので、足がすべらない。ここに無い種は、まだ Run を付けていない（GLB を作り直していない）
const RUN_CLIP_SPEED: Partial<Record<SpeciesId, number>> = {
  triceratops: 0.6944, edmontosaurus: 0.9474, trex: 0.4365, ankylosaurus: 0.4773, ornithomimus: 1.125,
};
// 走る力（スタミナ）: 走ると減り、走っていないと戻る。大きな体は長く走れない、という形にした目安（体長 10m で約 8秒）
const staminaDrain = (length: number) => 1 / Math.max(4, 14 - 0.6 * length);
const STAMINA_BACK = 1 / 10; // 1秒に戻る量（10秒で満タン）
// のど（0〜1）が、ゲームの時計の1時間に増える量。AI の恐竜（dinos.ts の THIRST_PER_GAME_HOUR）と同じ半日で渇く
const THIRST_PER_HOUR = 1 / 12;
// おなか（0〜1）が1時間に減る量。草食は栄養の少ない植物を食べ続ける暮らし、肉食はたまに大きな食事をする暮らしなので、
// 草食を早く（8時間）、肉食をゆっくり（1日）にした。研究で決まった数字ではなく、暮らしの違いが分かるようにしたゲームの目安
const HUNGER_PER_HOUR = { herbivore: 1 / 8, carnivore: 1 / 24, omnivore: 1 / 12 } as const;
// カメラ: 体の上を見る点から、体長に合わせた距離だけうしろへ
const CAM = { pitchMin: -1.2, pitchMax: 0.25, pitchStart: -0.3, zoomMin: 0.6, zoomMax: 2.5 };
const LOOK = 0.005; // ドラッグ 1px で回る角度

type Diet = keyof typeof HUNGER_PER_HOUR;
type Action = "none" | "eat" | "drink" | "lie" | "sleep" | "getup";

export type LifeDeps = {
  camera: THREE.PerspectiveCamera;
  controls: MapControls;
  scene: THREE.Scene;
  dinos: Dino[];
  flora: Flora;
  fences: FenceSystem;
  onPickDino: (dino: Dino) => void;
  beforeEnter: () => void; // 歩くモードを閉じるなど
};

export type Life = {
  readonly active: boolean;
  toggle(on?: boolean): void;
  update(dt: number, gameHours: number): void;
  debug: {
    state(): { species: SpeciesId | null; x: number; z: number; heading: number; hunger: number; thirst: number; action: Action; speed: number; stamina: number };
    start(species: SpeciesId): Promise<void>;
    // 入力の代わりに、向き（ラジアン。0 で +Z）へ seconds 秒進ませる（1/60 秒ずつ）
    move(heading: number, seconds: number, run?: boolean): { x: number; z: number };
    act(a: "eat" | "drink" | "lie"): void;
    teleport(x: number, z: number, heading: number): void;
  };
};

const loader = new GLTFLoader();
const cache = new Map<SpeciesId, Promise<GLTF>>();
const load = (id: SpeciesId) => {
  if (!cache.has(id)) cache.set(id, loader.loadAsync(SPECIES[id].url));
  return cache.get(id)!;
};
const dietOf = (id: SpeciesId): Diet => (SPECIES_INFO.find((s) => s.id === id)?.diet as Diet) ?? "herbivore";
const DIET_JA: Record<Diet, string> = { herbivore: "草食", carnivore: "肉食", omnivore: "雑食" };

export function createLife(deps: LifeDeps): Life {
  const { camera, controls, scene, dinos, flora, fences } = deps;

  // --- 画面の部品
  const layer = document.createElement("div");
  layer.id = "life-layer";
  layer.hidden = true;
  const hud = document.createElement("div");
  hud.className = "life-hud";
  const notice = document.createElement("div");
  notice.className = "life-notice";
  layer.append(hud, notice);
  const chooser = document.createElement("div");
  chooser.className = "life-chooser";
  chooser.hidden = true;
  document.getElementById("app")!.append(layer, chooser);

  const button = document.createElement("button");
  button.type = "button";
  button.className = "life-toggle";
  button.textContent = "🦖 恐竜になる";
  button.title = "恐竜を自分で動かす（試作）";
  button.setAttribute("aria-pressed", "false");
  button.onclick = () => toggle();
  document.getElementById("toolbar")!.append(button);

  // --- 状態
  let active = false;
  let species: SpeciesId | null = null;
  let body: THREE.Object3D | null = null;
  let mixer: THREE.AnimationMixer | null = null;
  let clips: THREE.AnimationClip[] = [];
  let current: THREE.AnimationAction | null = null;
  let heading = 0; // 体の向き。0 で +Z（恐竜のモデルの正面）
  let yaw = 0; // カメラの向き（体のうしろから見る向き）
  let pitch = CAM.pitchStart;
  let zoom = 1;
  let hunger = 0.4;
  let thirst = 0.4;
  let action: Action = "none";
  let actionLeft = 0;
  let speedNow = 0;
  let stamina = 1;
  let tired = false; // 走る力を使い切ったら、半分戻るまで走れない（Shift を押しっぱなしで、走る・歩くが細かく切り替わらないように）
  let noticeTimer = 0;
  const pos = new THREE.Vector2();
  let saved: { pos: THREE.Vector3; target: THREE.Vector3; fov: number; near: number } | null = null;

  const length = () => (species ? SPECIES[species].length : 1);

  function play(name: string, fade = 0.3, once = false) {
    const clip = clips.find((c) => c.name === name);
    if (!clip || !mixer) return null;
    const next = mixer.clipAction(clip);
    next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
    next.clampWhenFinished = once;
    if (next === current && !once) return next;
    next.reset().fadeIn(fade).play();
    if (current && current !== next) current.fadeOut(fade);
    current = next;
    return next;
  }

  function showNotice(text: string) {
    notice.textContent = text;
    notice.classList.add("show");
    noticeTimer = 2.5;
  }

  // --- 種を選ぶ画面（今のフィールドの時代に生きていた種だけ）
  function openChooser() {
    const ids = SPECIES_IDS.filter((id) => inField(id));
    chooser.innerHTML = `
      <h2>どの恐竜になる？</h2>
      <p class="note">このフィールドの時代に生きていた生き物から選ぶ。試作なので、卵・育つ・相手を見つける、はまだ無い。</p>
      <div class="life-species">${ids
        .map((id) => `<button type="button" data-id="${id}"><b>${SPECIES[id].name}</b><small>${DIET_JA[dietOf(id)]}・体長 ${SPECIES[id].length}m</small></button>`)
        .join("")}</div>
      <button type="button" class="life-cancel">やめる</button>`;
    chooser.hidden = false;
    for (const b of chooser.querySelectorAll<HTMLButtonElement>("[data-id]")) b.onclick = () => void start(b.dataset.id as SpeciesId);
    chooser.querySelector<HTMLButtonElement>(".life-cancel")!.onclick = () => (chooser.hidden = true);
  }

  async function start(id: SpeciesId) {
    chooser.hidden = true;
    deps.beforeEnter();
    const gltf = await load(id);
    if (body) scene.remove(body);
    species = id;
    body = SkeletonUtils.clone(gltf.scene);
    body.scale.setScalar(SPECIES[id].length);
    body.rotation.order = "YXZ";
    body.traverse((o) => (o.castShadow = o.receiveShadow = true));
    scene.add(body);
    mixer = new THREE.AnimationMixer(body);
    clips = gltf.animations;
    current = null;
    action = "none";
    hunger = thirst = 0.4;
    stamina = 1;
    tired = false;
    if (!active) enter();
    // 見下ろしで見ていた所の近くの、乾いた陸に降りる
    const t = saved!.target;
    pos.set(t.x, t.z);
    for (let r = 0; r < 80 && waterDepthAt(pos.x, pos.y) > 0; r += 2) pos.set(t.x + r, t.z);
    clampToMap(pos);
    heading = Math.atan2(t.x - saved!.pos.x, t.z - saved!.pos.z);
    yaw = heading;
    pitch = CAM.pitchStart;
    play("Idle", 0);
    place();
    applyCamera();
    showNotice(`${SPECIES[id].name}（${DIET_JA[dietOf(id)]}）になった`);
  }

  function enter() {
    saved = { pos: camera.position.clone(), target: controls.target.clone(), fov: camera.fov, near: camera.near };
    controls.enabled = false;
    camera.fov = 55;
    camera.near = 0.1;
    camera.updateProjectionMatrix();
    active = true;
    layer.hidden = false;
    document.body.classList.add("living");
    button.setAttribute("aria-pressed", "true");
  }

  function exit() {
    chooser.hidden = true;
    if (!active || !saved) return;
    if (body) scene.remove(body);
    body = null;
    species = null;
    camera.position.copy(saved.pos);
    controls.target.copy(saved.target);
    camera.fov = saved.fov;
    camera.near = saved.near;
    camera.rotation.order = "XYZ";
    camera.updateProjectionMatrix();
    controls.enabled = true;
    controls.update();
    saved = null;
    active = false;
    layer.hidden = true;
    document.body.classList.remove("living");
    button.setAttribute("aria-pressed", "false");
    keys.clear();
  }

  function toggle(on = !(active || !chooser.hidden)) {
    if (on) openChooser();
    else exit();
  }

  // --- 当たり判定（walk.ts の考え方を、体の大きさに合わせて簡単にしたもの。柵は、まだ見ない）
  function clampToMap(p: THREE.Vector2) {
    const m = HALF - 2;
    p.set(Math.max(-m, Math.min(m, p.x)), Math.max(-m, Math.min(m, p.y)));
  }
  function segPoint(px: number, pz: number, ax: number, az: number, bx: number, bz: number) {
    const dx = bx - ax;
    const dz = bz - az;
    const l2 = dx * dx + dz * dz;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2)) : 0;
    return { x: ax + dx * t, z: az + dz * t };
  }
  // 自分の体は、頭からしっぽまでの線分（＋太さ）として、ほかの物から押し出す。
  // 最初は線分の上の3つの点で調べたが、しっぽの点がうしろのソテツに当たり続けて、前へ進む力を打ち消した（4秒で 1.4m しか進まなかった）
  function bodySeg(p: THREE.Vector2) {
    const half = BODY_SEG * length();
    const sx = Math.sin(heading) * half;
    const sz = Math.cos(heading) * half;
    return { ax: p.x + sx, az: p.y + sz, bx: p.x - sx, bz: p.y - sz };
  }
  // 体と点 (x, z) がいちばん近づく所で、min より近ければ、足りない分だけ体を押し戻す
  function pushBody(p: THREE.Vector2, x: number, z: number, min: number) {
    const s = bodySeg(p);
    const c = segPoint(x, z, s.ax, s.az, s.bx, s.bz);
    const dx = c.x - x;
    const dz = c.z - z;
    const d = Math.hypot(dx, dz);
    if (d >= min || d < 1e-6) return;
    p.x += (dx / d) * (min - d);
    p.y += (dz / d) * (min - d);
  }
  function resolve(p: THREE.Vector2) {
    const L = length();
    const r = BODY_R * L;
    for (const o of flora.obstaclesNear(p.x, p.y, BODY_SEG * L + r + 1)) {
      // 大きな体は、細いソテツの幹やシダでは止まらない（踏み越える・押しのける）。体長の 3% より太い幹と岩だけで止まる
      if (o.r < 0.03 * L) continue;
      pushBody(p, o.x, o.z, r + o.r);
    }
    for (const d of dinos) {
      const DL = SPECIES[d.species].length;
      const dsx = Math.sin(d.object.rotation.y) * BODY_SEG * DL;
      const dsz = Math.cos(d.object.rotation.y) * BODY_SEG * DL;
      const o = d.object.position;
      // 2本の線分のいちばん近い所: 相手の線分の上で自分の体の真ん中に近い点 → 自分の線分の上でそこに近い点 → もう一度相手の上で、の順に寄せる
      const s = bodySeg(p);
      let c = segPoint(p.x, p.y, o.x + dsx, o.z + dsz, o.x - dsx, o.z - dsz);
      const mine = segPoint(c.x, c.z, s.ax, s.az, s.bx, s.bz);
      c = segPoint(mine.x, mine.z, o.x + dsx, o.z + dsz, o.x - dsx, o.z - dsz);
      pushBody(p, c.x, c.z, r + BODY_R * DL);
    }
    clampToMap(p);
  }
  // 柵を1本もまたいでいないか（体の真ん中が、前のマスから柵にさえぎられずに入れるマスか。walk.ts の crossesFence と同じ考え方）
  function crossesFence(from: THREE.Vector2, to: THREE.Vector2): boolean {
    const a = cellAt(from.x, from.y);
    const b = cellAt(to.x, to.y);
    if (!a || !b || (a.i === b.i && a.j === b.j)) return false;
    const open = (c: Cell, n: Cell) => fences.neighbors(c).some((m) => m.i === n.i && m.j === n.j);
    if (Math.abs(a.i - b.i) + Math.abs(a.j - b.j) === 1) return !open(a, b);
    const c1 = { i: b.i, j: a.j };
    const c2 = { i: a.i, j: b.j };
    return !((open(a, c1) && open(c1, b)) || (open(a, c2) && open(c2, b)));
  }
  const deep = (x: number, z: number) => waterDepthAt(x, z) > WADE * HEIGHT * length();

  // (dx, dz) だけ動かす。0.2m ずつに分け、深い水に入る動きは、その向きの成分だけ取り消す（岸に沿って歩ける）
  function moveBy(dx: number, dz: number) {
    const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.2));
    let blockedByWater = false;
    let blockedByFence = false;
    for (let k = 0; k < n; k++) {
      let tx = dx / n;
      let tz = dz / n;
      if (deep(pos.x + tx, pos.y + tz)) {
        blockedByWater = true;
        if (!deep(pos.x + tx, pos.y)) tz = 0;
        else if (!deep(pos.x, pos.y + tz)) tx = 0;
        else tx = tz = 0;
      }
      const next = new THREE.Vector2(pos.x + tx, pos.y + tz);
      resolve(next);
      if (crossesFence(pos, next)) {
        blockedByFence = true;
        continue;
      }
      if (!deep(next.x, next.y) || waterDepthAt(next.x, next.y) < waterDepthAt(pos.x, pos.y)) pos.copy(next);
    }
    return { water: blockedByWater, fence: blockedByFence };
  }

  // 足元の高さに合わせ、体を坂の向きに少し傾ける（dinos.ts の followGround と同じ考え方）
  function place() {
    if (!body) return;
    const half = length() * 0.3;
    const sx = Math.sin(heading) * half;
    const sz = Math.cos(heading) * half;
    const front = heightAt(pos.x + sx, pos.y + sz);
    const back = heightAt(pos.x - sx, pos.y - sz);
    body.position.set(pos.x, (front + back) / 2, pos.y);
    body.rotation.y = heading;
    body.rotation.x = Math.max(-0.25, Math.min(0.25, -Math.atan2(front - back, half * 2)));
  }

  // --- カメラ: 体の上の点から、見ている向きの反対へ下がる。地面にはもぐらない
  const target = new THREE.Vector3();
  function applyCamera() {
    if (!body) return;
    const L = length();
    target.set(pos.x, body.position.y + HEIGHT * L * 0.85, pos.y);
    const dist = (L * 1.1 + 4) * zoom;
    const back = new THREE.Vector3(-Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
    camera.position.copy(target).addScaledVector(back, dist);
    const floor = heightAt(camera.position.x, camera.position.z) + Math.max(0, waterDepthAt(camera.position.x, camera.position.z)) + 0.5;
    if (camera.position.y < floor) camera.position.y = floor;
    camera.lookAt(target);
  }

  // --- 食べる・飲む・休む
  function act(a: "eat" | "drink" | "lie") {
    if (!species || !body) return;
    if (action === "lie" || action === "sleep") {
      // 休んでいる間に押したら、起き上がる
      action = "getup";
      actionLeft = (play("GetUp", 0.3, true)?.getClip().duration ?? 1.5);
      return;
    }
    if (action !== "none") return;
    const L = length();
    const mouthX = pos.x + Math.sin(heading) * L * 0.5;
    const mouthZ = pos.y + Math.cos(heading) * L * 0.5;
    if (a === "drink") {
      // 頭の先（体長の半分前）が水に届くか
      if (waterDepthAt(mouthX, mouthZ) <= 0 && waterDepthAt(pos.x, pos.y) <= 0) {
        showNotice("水に届かない。水辺で、水の方を向いて飲む");
        return;
      }
      // トリケラトプスには飲む動きが無いので、頭を下げる「食べる」動きを使い回す（dinos.ts の drinkClip と同じ）
      const clip = clips.some((c) => c.name === "Drink") ? "Drink" : "Eat";
      action = "drink";
      actionLeft = play(clip, 0.3, true)?.getClip().duration ?? 3;
      return;
    }
    if (a === "eat") {
      const diet = dietOf(species);
      if (diet === "carnivore") {
        showNotice("肉食は、獲物をとるか、死体を見つけて食べる（まだ作っていない）");
        return;
      }
      if (waterDepthAt(pos.x, pos.y) > 0.1) {
        showNotice("水の中では食べられない");
        return;
      }
      // 二足の草食には食べる動きが無いので、頭を地面まで下げる Drink を使う（dinos.ts の restClips と同じ）
      const clip = clips.some((c) => c.name === "Eat") ? "Eat" : "Drink";
      action = "eat";
      actionLeft = play(clip, 0.3, true)?.getClip().duration ?? 3;
      return;
    }
    // 横になる → 眠る
    action = "lie";
    actionLeft = play("LieDown", 0.3, true)?.getClip().duration ?? 1.5;
  }

  function finishAction() {
    if (action === "eat") {
      hunger = Math.max(0, hunger - 0.25);
      showNotice(species && dietOf(species) === "herbivore" ? "シダやソテツを食べた（植物は栄養が少ないので、何度も食べる）" : "食べた");
    }
    if (action === "drink") {
      thirst = 0;
      showNotice("水を飲んだ");
    }
    if (action === "lie") {
      action = "sleep";
      play("Sleep", 0.3);
      return;
    }
    action = "none";
    play("Idle", 0.3);
  }

  // --- 入力
  const keys = new Set<string>();
  addEventListener("keydown", (e) => {
    if (!active || document.body.classList.contains("zukan-open")) return;
    const k = e.key.toLowerCase();
    keys.add(k);
    if (e.repeat) return;
    if (k === "e") act("eat");
    if (k === "f") act("drink");
    if (k === "r") act("lie");
    if (k === "escape") exit();
  });
  addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));
  addEventListener("blur", () => keys.clear());

  // ドラッグでカメラを回す。ほとんど動かさずに離したら、そこにいる恐竜の図鑑を開く
  const raycaster = new THREE.Raycaster();
  let press: { x: number; y: number; lastX: number; lastY: number; moved: number } | null = null;
  layer.addEventListener("pointerdown", (e) => {
    press = { x: e.clientX, y: e.clientY, lastX: e.clientX, lastY: e.clientY, moved: 0 };
    try {
      layer.setPointerCapture(e.pointerId);
    } catch {
      // 受け取れなくても、板の上の動きは届く
    }
  });
  layer.addEventListener("pointermove", (e) => {
    if (!press) return;
    yaw -= (e.clientX - press.lastX) * LOOK;
    pitch = Math.max(CAM.pitchMin, Math.min(CAM.pitchMax, pitch - (e.clientY - press.lastY) * LOOK));
    press.lastX = e.clientX;
    press.lastY = e.clientY;
    press.moved = Math.max(press.moved, Math.hypot(e.clientX - press.x, e.clientY - press.y));
  });
  layer.addEventListener("pointerup", (e) => {
    const p = press;
    press = null;
    if (!p || p.moved > 6) return;
    raycaster.setFromCamera(new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1), camera);
    const hit = raycaster.intersectObjects(dinos.map((d) => d.object), true)[0];
    const dino = hit && dinos.find((d) => d.object.getObjectById(hit.object.id));
    if (dino) deps.onPickDino(dino);
  });
  layer.addEventListener("pointercancel", () => (press = null));
  layer.addEventListener("wheel", (e) => {
    zoom = Math.max(CAM.zoomMin, Math.min(CAM.zoomMax, zoom * Math.exp(e.deltaY * 0.001)));
  }, { passive: true });

  // --- 画面の表示（種・おなか・のど・操作）
  function drawHud() {
    if (!species) return;
    const bar = (label: string, v: number) =>
      `<div class="life-bar"><span>${label}</span><i><b style="width:${Math.round((1 - v) * 100)}%"></b></i></div>`;
    hud.innerHTML = `<b>${SPECIES[species].name}</b>（${DIET_JA[dietOf(species)]}）
      ${bar("おなか", hunger)}${bar("のど", thirst)}${bar("走る力", 1 - stamina)}
      <small>WASD: 歩く・Shift: 走る（速さ ${RUN_SPEED[species]}m/秒） / ドラッグ: 見回す・ホイール: 近づく / E: 食べる・F: 水を飲む・R: 休む / 恐竜をクリック: 図鑑 / Esc: もどる</small>`;
  }

  // --- 毎フレーム
  let hudTimer = 0;
  function step(dt: number, gameHours: number, input: { fwd: number; side: number; run: boolean } | null) {
    if (!species || !body || !mixer) return;
    const diet = dietOf(species);
    if (action !== "sleep") {
      hunger = Math.min(1, hunger + gameHours * HUNGER_PER_HOUR[diet]);
      thirst = Math.min(1, thirst + gameHours * THIRST_PER_HOUR);
    }
    let moved = 0;
    if (action === "none") {
      const fwd = input?.fwd ?? 0;
      const side = input?.side ?? 0;
      const len = Math.hypot(fwd, side);
      // おなかやのどが空っぽだと、力が出ずに遅くなる（まだ倒れはしない）
      const weak = hunger >= 1 || thirst >= 1 ? 0.5 : 1;
      const running = !!input?.run && len > 0 && !tired;
      if (running) {
        stamina = Math.max(0, stamina - staminaDrain(length()) * dt);
        if (stamina <= 0) {
          tired = true;
          showNotice("走る力を使い切った。少し歩いて休む");
        }
      }
      const base = (running ? RUN_SPEED[species] : SPECIES[species].speed * WALK_X) * weak;
      if (len > 0) {
        // カメラから見て前・右（前は (sin yaw, cos yaw)）
        const f = fwd / len;
        const s = side / len;
        const wantX = Math.sin(yaw) * f - Math.cos(yaw) * s;
        const wantZ = Math.cos(yaw) * f + Math.sin(yaw) * s;
        const goal = Math.atan2(wantX, wantZ);
        const diff = Math.atan2(Math.sin(goal - heading), Math.cos(goal - heading));
        // 大きな体は、その場でくるっと回れないので、向きを少しずつ変える（体長が長いほどゆっくり）
        const turnRate = 2.4 / Math.sqrt(Math.max(1, length() / 2));
        heading += Math.sign(diff) * Math.min(Math.abs(diff), turnRate * dt);
        // 向きが大きくずれている間は、ゆっくり進む（dinos.ts と同じ）
        const v = base * Math.max(0.25, Math.cos(diff));
        const before = pos.clone();
        const hit = moveBy(Math.sin(heading) * v * dt, Math.cos(heading) * v * dt);
        moved = pos.distanceTo(before);
        if (moved < v * dt * 0.3) {
          if (hit.water) showNotice("ここから先は深くて入れない");
          else if (hit.fence) showNotice("柵があって通れない（柵は「自由に作る」で置いたもの）");
        }
      }
    } else {
      actionLeft -= dt;
      if (actionLeft <= 0) finishAction();
    }
    // 走っていない間は、走る力が戻る
    if (!(input?.run && action === "none" && !tired && Math.hypot(input.fwd, input.side) > 0)) {
      stamina = Math.min(1, stamina + STAMINA_BACK * dt);
      if (tired && stamina >= 0.5) tired = false;
    }
    // 歩く動きの速さを、実際に進んだ速さに合わせる（足が地面をすべらないように）
    speedNow += ((dt > 0 ? moved / dt : 0) - speedNow) * Math.min(1, dt * 8);
    if (action === "none") {
      const runClip = RUN_CLIP_SPEED[species];
      // ふつうの速さ（歩く動きの WALK_X 倍）より 2割速ければ、走る動きに切り替える
      if (runClip && speedNow > SPECIES[species].speed * WALK_X * 1.2 && clips.some((c) => c.name === "Run")) {
        const a = play("Run", 0.25);
        if (a) a.timeScale = speedNow / (runClip * length());
      } else if (speedNow > 0.05) {
        const a = play("Walk", 0.25);
        if (a) a.timeScale = Math.max(0.3, Math.min(ANIM_MAX_X, speedNow / SPECIES[species].speed));
      } else if (input && Math.hypot(input.fwd, input.side) > 0) {
        // 向きを変えている・何かに当たっている: その場で足を動かす（止まったまま回ると、すべって見える）
        const a = play("Walk", 0.25);
        if (a) a.timeScale = 0.5;
      } else {
        play("Idle", 0.4);
      }
    }
    mixer.update(dt);
    place();
    hudTimer -= dt;
    if (hudTimer <= 0) {
      drawHud();
      hudTimer = 0.25;
    }
    if (noticeTimer > 0) {
      noticeTimer -= dt;
      if (noticeTimer <= 0) notice.classList.remove("show");
    }
  }

  function update(dt: number, gameHours: number) {
    if (!active) return;
    const reading = document.body.classList.contains("zukan-open");
    let fwd = 0;
    let side = 0;
    if (!reading) {
      if (keys.has("w") || keys.has("arrowup")) fwd += 1;
      if (keys.has("s") || keys.has("arrowdown")) fwd -= 1;
      if (keys.has("d") || keys.has("arrowright")) side += 1;
      if (keys.has("a") || keys.has("arrowleft")) side -= 1;
    }
    step(dt, gameHours, { fwd, side, run: keys.has("shift") });
    applyCamera();
  }

  return {
    get active() {
      return active;
    },
    toggle,
    update,
    debug: {
      state: () => ({ species, x: pos.x, z: pos.y, heading, hunger, thirst, action, speed: speedNow, stamina }),
      start,
      move(h, seconds, run = false) {
        for (let t = 0; t < seconds; t += 1 / 60) {
          // 体の向き h へ進むよう、カメラの向きから見た前・右に直して渡す
          const rel = h - yaw;
          step(1 / 60, 0, { fwd: Math.cos(rel), side: -Math.sin(rel), run });
        }
        applyCamera();
        return { x: pos.x, z: pos.y };
      },
      act,
      teleport(x, z, h) {
        pos.set(x, z);
        heading = yaw = h;
        place();
        applyCamera();
      },
    },
  };
}
