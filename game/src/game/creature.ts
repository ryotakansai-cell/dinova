// 動く恐竜1頭（2026-11-15）。自分で動かす恐竜（player.ts）と、まわりで暮らす恐竜（herd.ts）の両方が使う。
// 受け持つのは「見た目」だけ: モデルを読む・動き（立つ・歩く・走る・食べる…）を混ぜる・地面に沿わせる・首やしっぽを生きているように動かす・足音の合図。
// どこへ歩くか（操作や AI）は、使う側が pos・heading・speed を書きかえて決める
//
// 前の作り（dinos.ts・life/play.ts）は、動きを1つずつ切り替えていた（歩く ⇄ 立つ を 0.4秒で混ぜる）。
// ここでは 立つ・歩く・走る の3つをいつも同時に流し、進む速さに合わせて重みだけを変える。
// 動きの再生の速さは、実際に進んだ速さ ÷ その動きが進む速さ にするので、どの速さでも足がすべらない

import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/addons/loaders/GLTFLoader.js";
import * as SkeletonUtils from "three/addons/utils/SkeletonUtils.js";
import { SPECIES_INFO } from "../data/species";
import { SPECIES, type SpeciesId } from "../dinos";
import { heightAt } from "../world/land";

// 走る動き（Run）で、体が1秒に進む距離（体長 1 の単位）。tools/blender の rig_*.py が「run speed」として出す値。
// ここに無い種は、まだ Run を付けていない（歩く動きを速く再生する）
export const RUN_CLIP_SPEED: Partial<Record<SpeciesId, number>> = {
  triceratops: 0.6944, edmontosaurus: 0.9474, trex: 0.4365, ankylosaurus: 0.4773, ornithomimus: 1.125, dakotaraptor: 1.0,
};
// 走る速さ（m/秒。大人）。研究の見積もりがあるものはその値、無いものは目安（出どころは docs/life.md の「走る」）
export const RUN_SPEED: Record<SpeciesId, number> = {
  trex: 5.4, allosaurus: 9.4, edmontosaurus: 14,
  triceratops: 7, einiosaurus: 7, maiasaura: 10, stegosaurus: 4, ankylosaurus: 4, plateosaurus: 5,
  ornithomimus: 15, effigia: 10, coelophysis: 10, hesperosuchus: 6,
  // ダコタラプトルは研究の見積もりが無い。群れで追いかけてくる こわさが出るよう、エドモントサウルス（14m/秒）より少し遅い 13m/秒（目安）。
  // 2026-11-29: 12 → 13。子どもは大人の 9割で走る（main.ts の start。ほかの種は 7割）。
  // 前は子どものラプトルが 8.4m/秒で、エドモントサウルスの子ども（9.8m/秒）より遅かった（オーナー「走るのこんなに遅かった？」）
  dakotaraptor: 13,
};
// 歩く動きが四本足の種（1周期に足音が4回。二足は2回）
const QUADRUPED = new Set<SpeciesId>(["triceratops", "edmontosaurus", "maiasaura", "einiosaurus", "stegosaurus", "ankylosaurus", "hesperosuchus"]);
// 走るときも四本足のままの種（斜めの足どうしを同時に出すので、1周期に足音は2回）。エドモントサウルスは走るとき二本足

export type Diet = "herbivore" | "carnivore";
export const dietOf = (id: SpeciesId): Diet => (SPECIES_INFO.find((s) => s.id === id)?.diet === "carnivore" ? "carnivore" : "herbivore");

const loader = new GLTFLoader();
const cache = new Map<SpeciesId, Promise<GLTF>>();
export function loadSpecies(id: SpeciesId): Promise<GLTF> {
  if (!cache.has(id)) {
    cache.set(
      id,
      loader.loadAsync(SPECIES[id].url).then((gltf) => {
        gltf.scene.traverse((o) => {
          const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
          if (!m || !("roughness" in m)) return;
          // 皮膚は少しだけ光を返す（つやつやにはしない）。空の映り込みは弱めに
          m.roughness = Math.max(m.roughness, 0.62);
          m.metalness = 0;
          m.envMapIntensity = 0.7;
        });
        return gltf;
      }),
    );
  }
  return cache.get(id)!;
}

// 同じ種の、別の育ちぐあい（今は若いティラノだけ）。体の大きさ・走る速さ・走る動きを、大人とは別に持つ
export type Variant = {
  key: string;
  name: string;
  length: number; // 体長（m）
  runTop: number; // 走る速さ（m/秒）
  runClip: string; // 走る動きの名前
  runClipSpeed: number; // その動きが1秒に進む距離（体長 1 の単位）
  walkX: number; // ふつうに歩く速さ（歩く動きの何倍か。小さな体は足の運びが速い）
};
// 若いティラノ（2026-11-15）。大人は遅くて爽快感が無い（オーナーの感想）。若い個体は体が軽く足が長く、速く走れたと考えられているので、
// 遊ぶ人が動かす肉食は、まず若い個体にした。体長 6m・走る速さ 9m/秒（時速 約32km）は**目安（研究で決まった値ではない）**。
// モデルは大人のものを小さくしただけで、若い個体の体つき（長い足・細い頭）にはなっていない
export const YOUNG_TREX: Variant = { key: "trex-young", name: "若いティラノサウルス", length: 6, runTop: 9, runClip: "RunYoung", runClipSpeed: 0.9028, walkX: 2.6 };

type Loop = "Idle" | "Walk" | "Run";
type Override = { action: THREE.AnimationAction; weight: number; live: boolean };

const qTmp = new THREE.Quaternion();
const eTmp = new THREE.Euler();

export class Creature {
  readonly species: SpeciesId;
  length: number; // 体長（m）。育つと変わる（resize）
  readonly diet: Diet;
  readonly object: THREE.Object3D;
  // 位置（x, z）・向き（0 で +Z。モデルの正面）・進む速さ（m/秒）。使う側が書きかえる
  readonly pos = new THREE.Vector2();
  heading = 0;
  speed = 0;
  // 首を向ける先（体の向きからの角度。ラジアン。左右・上下）。使う側が書きかえると、なめらかに追う
  lookYaw = 0;
  lookPitch = 0;
  // 倒れている（しとめられた獲物）。横倒しにして、首やしっぽを動かさない
  dead = false;
  // 足が地面についた合図（足音・土ぼこり・画面のゆれ）
  onStep: ((c: Creature, running: boolean) => void) | null = null;
  // 戦う（combat.ts）: 体力（0〜1）・最後に当てられてからの秒・押し返されている速さ（m/秒。少しずつ弱まる）
  hp = 1;
  sinceHit = 99;
  readonly knock = new THREE.Vector2();
  private whipT = 0; // しっぽを振る動きの残りの秒

  private mixer: THREE.AnimationMixer;
  private clips: THREE.AnimationClip[];
  private loops = new Map<Loop, { action: THREE.AnimationAction; weight: number }>();
  private overrides: Override[] = [];
  private stepIndex = -1;
  private neck: THREE.Object3D | null;
  private head: THREE.Object3D | null;
  private tail: THREE.Object3D[] = [];
  private lookY = 0;
  private lookP = 0;
  private turn = 0; // 向きを変えている速さ（ラジアン/秒。なめらかにしたもの）
  private lastHeading = 0;
  private strikeT = 0; // かみつく動きの残りの秒
  private walkSpeed: number;
  private runClip: number | null;

  readonly variant: Variant | null;
  // ふつうに歩く速さ（歩く動きの何倍か）。2026-11-15 に 1.6 → 2.0（オーナー「遅い恐竜はストレスがたまる」。
  // 研究の見積もりがあるのは走る速さだけで、歩く速さはゲームの目安。動きも同じ倍率で速く再生するので、足はすべらない）
  walkX = 2.0;
  topRun: number; // 走る速さ（m/秒）
  private clipSpeed: number | null = null; // 走る動きが1秒に進む距離（体長 1 の単位）

  constructor(species: SpeciesId, gltf: GLTF, variant: Variant | null = null) {
    this.species = species;
    this.variant = variant;
    this.length = variant?.length ?? SPECIES[species].length;
    this.topRun = variant?.runTop ?? RUN_SPEED[species];
    this.diet = dietOf(species);
    this.object = SkeletonUtils.clone(gltf.scene);
    this.object.scale.setScalar(this.length);
    this.object.rotation.order = "YXZ";
    this.object.traverse((o) => {
      o.castShadow = o.receiveShadow = true;
      // 骨で形が動くので、休めの姿勢の大きさで「画面の外」と決めると、端で消えることがある
      o.frustumCulled = false;
    });
    this.mixer = new THREE.AnimationMixer(this.object);
    this.clips = gltf.animations;
    for (const name of ["Idle", "Walk", "Run"] as Loop[]) {
      const clip = this.clips.find((c) => c.name === (name === "Run" && variant ? variant.runClip : name));
      if (!clip) continue;
      const action = this.mixer.clipAction(clip);
      action.play();
      // 同じ種が何頭もいるとき、足並みがそろいすぎないように、始まりをずらす
      action.time = Math.random() * clip.duration;
      action.setEffectiveWeight(name === "Idle" ? 1 : 0);
      this.loops.set(name, { action, weight: name === "Idle" ? 1 : 0 });
    }
    this.neck = this.object.getObjectByName("neck") ?? null;
    this.head = this.object.getObjectByName("head") ?? null;
    for (let i = 1; i <= 5; i++) {
      const t = this.object.getObjectByName(`tail${i}`);
      if (t) this.tail.push(t);
    }
    // 歩く動きが進む速さは体の大きさに比例する（動きは体長 1 で作ってある）
    this.walkSpeed = (SPECIES[species].speed / SPECIES[species].length) * this.length;
    const clipSpeed = variant ? variant.runClipSpeed : RUN_CLIP_SPEED[species];
    this.clipSpeed = clipSpeed && this.loops.has("Run") ? clipSpeed : null;
    this.runClip = this.clipSpeed ? this.clipSpeed * this.length : null;
    if (variant) this.walkX = variant.walkX;
  }

  // 体の大きさを変える（育つ）。歩く・走る動きが進む速さも、体の大きさに合わせ直す（足がすべらないように）
  resize(length: number) {
    this.length = length;
    this.object.scale.setScalar(length);
    this.walkSpeed = (SPECIES[this.species].speed / SPECIES[this.species].length) * length;
    this.runClip = this.clipSpeed ? this.clipSpeed * length : null;
  }

  static async create(species: SpeciesId, variant: Variant | null = null): Promise<Creature> {
    return new Creature(species, await loadSpecies(species), variant);
  }
  get name(): string {
    return this.variant?.name ?? SPECIES[this.species].name;
  }

  // ふつうに歩く速さ（歩く動きの 1.6倍。docs/life.md の「走る」でオーナーが決めた速さ）と、走る速さ
  get walkTop(): number {
    // ふつうの速さは「小走り」: 走る動きを、ゆっくり（0.55倍）再生したときの速さ（2026-11-15）。
    // その前は、歩く動きを 2〜4倍で再生して速くしていたが、足だけがせかせか動いて変に見えた（オーナーの感想「モーションが変」）。
    // 走る動きが無い種は、歩く動きの 1.6倍まで。走る速さの 75% は超えない
    // 小さな体（子ども）は足の運びが速いので、少し速めに再生する（大人の 4割の体長で 0.76倍）。どの体でも、秒速 1.5m は出るようにする
    // （体の大きさに比例させるだけだと、子どものアンキロサウルスが秒速 0.7m になった）
    const small = 1 - Math.min(1, this.length / SPECIES[this.species].length);
    const jog = this.runClip ? this.runClip * (0.55 + 0.35 * small) : 0;
    return Math.min(Math.max(this.walkSpeed * 1.6, jog, 1.5), this.topRun * 0.75);
  }
  // ゆっくり歩く速さ（まわりの恐竜が、群れの中を歩くとき。歩く動きがちょうど合う速さ）
  get stroll(): number {
    return this.walkSpeed * 1.3;
  }
  get runTop(): number {
    return this.topRun;
  }
  // 体の高さのめやす（m）
  get height(): number {
    return this.length * 0.42;
  }
  hasClip(name: string): boolean {
    return this.clips.some((c) => c.name === name);
  }

  // 1回だけの動き（食べる・飲む・寝そべる・起きる）や、くり返す別の動き（眠る）を、歩く・立つの上にかぶせる。戻り値は動きの長さ（秒）
  play(name: string, loop = false): number {
    const clip = this.clips.find((c) => c.name === name);
    if (!clip) return 0;
    for (const o of this.overrides) o.live = false;
    const action = this.mixer.clipAction(clip);
    action.reset();
    action.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
    action.clampWhenFinished = !loop;
    action.setEffectiveWeight(0);
    action.play();
    const existing = this.overrides.find((o) => o.action === action);
    if (existing) existing.live = true;
    else this.overrides.push({ action, weight: 0, live: true });
    return clip.duration;
  }
  // かぶせた動きをやめて、歩く・立つに戻す
  stop() {
    for (const o of this.overrides) o.live = false;
  }
  get busy(): boolean {
    return this.overrides.some((o) => o.live);
  }

  // かみつく: 頭をすばやく前へ突き出して戻す（0.45秒）。専用の動きを骨入れで作るまでの、その場で足す動き
  strike() {
    this.strikeT = 0.45;
  }
  // しっぽを大きく振る（0.5秒）。アンキロサウルスのこん棒・エドモントサウルスのしっぽで払う
  whip() {
    this.whipT = 0.5;
  }
  private get strikeAmount(): number {
    return this.strikeT > 0 ? Math.sin(Math.PI * (1 - this.strikeT / 0.45)) : 0;
  }

  // 位置と向きを決めたあとで、毎フレーム呼ぶ
  update(dt: number) {
    // --- 立つ・歩く・走る の重み
    const v = this.speed;
    // 歩く動きが合うのは、その動きの 1.7倍の速さまで。それより速ければ、走る動きをゆっくり再生する（小走り）
    const runFrom = this.walkSpeed * 1.7;
    let want: Loop = v < 0.06 ? "Idle" : this.runClip && v > runFrom ? "Run" : "Walk";
    if (!this.loops.has(want)) want = "Walk";
    let over = 0;
    for (let i = this.overrides.length - 1; i >= 0; i--) {
      const o = this.overrides[i];
      o.weight += ((o.live ? 1 : 0) - o.weight) * Math.min(1, dt * 5);
      if (!o.live && o.weight < 0.01) {
        o.action.stop();
        this.overrides.splice(i, 1);
        continue;
      }
      o.action.setEffectiveWeight(o.weight);
      over += o.weight;
    }
    const base = 1 - Math.min(1, over);
    for (const [name, l] of this.loops) {
      l.weight += ((name === want ? 1 : 0) - l.weight) * Math.min(1, dt * 7);
      l.action.setEffectiveWeight(l.weight * base);
    }
    // 再生の速さを、進む速さに合わせる
    const walk = this.loops.get("Walk");
    if (walk) walk.action.timeScale = Math.max(0.35, Math.min(this.runClip ? 1.9 : 3.6, v / this.walkSpeed));
    const run = this.loops.get("Run");
    if (run && this.runClip) run.action.timeScale = Math.max(0.42, v / this.runClip);

    // --- 足音の合図: 歩く・走る動きの中の位置から、足が地面につく時を数える
    const moving = want === "Run" ? run : want === "Walk" ? walk : null;
    if (moving && base > 0.5 && v > 0.2) {
      const steps = want === "Walk" && QUADRUPED.has(this.species) ? 4 : 2;
      const idx = Math.floor((moving.action.time / moving.action.getClip().duration) * steps);
      if (idx !== this.stepIndex) {
        if (this.stepIndex >= 0) this.onStep?.(this, want === "Run");
        this.stepIndex = idx;
      }
    } else this.stepIndex = -1;

    this.mixer.update(dt);

    // --- 動きの上に足す、生きている感じ
    let dh = this.heading - this.lastHeading;
    dh = Math.atan2(Math.sin(dh), Math.cos(dh));
    this.lastHeading = this.heading;
    if (dt > 0) this.turn += (dh / dt - this.turn) * Math.min(1, dt * 5);
    // 首: 向けたい先を、首と頭に半分ずつ（1つの骨で曲げると、つなぎ目の形が崩れる）。曲がる向きへも先に首を向ける
    const k = Math.min(1, dt * 4);
    const yaw = this.dead ? 0 : THREE.MathUtils.clamp(this.lookYaw + this.turn * 0.25, -0.75, 0.75) * base;
    this.lookY += (yaw - this.lookY) * k;
    this.lookP += (THREE.MathUtils.clamp(this.lookPitch, -0.45, 0.45) * base - this.lookP) * k;
    this.strikeT = Math.max(0, this.strikeT - dt);
    const strike = this.strikeAmount;
    for (const bone of [this.neck, this.head]) {
      if (!bone) continue;
      // かみつくとき、首と頭を前の下へ振り下ろす
      if (strike > 0) bone.quaternion.multiply(qTmp.setFromEuler(eTmp.set(0.32 * strike, 0, 0)));
      // 骨の X の回転がうなずき（+ が下）、Z の回転が左右（tools/blender の決まり）。
      // 前を向く骨は、骨の Z 軸が下を向いている（ブラウザで骨の向きを読んで確かめた）ので、体の向き（上の軸まわり）とは回る向きが逆
      bone.quaternion.multiply(qTmp.setFromEuler(eTmp.set(-this.lookP * 0.5, 0, -this.lookY * 0.5)));
    }
    // しっぽ: 曲がるとき、遅れて外へ振れる（付け根より先の方が大きい）
    // しっぽを振るときは、片側へ大きく振ってから戻す
    this.whipT = Math.max(0, this.whipT - dt);
    const whip = this.whipT > 0 ? Math.sin(Math.PI * 2 * (1 - this.whipT / 0.5)) * 0.32 : 0;
    const sway = THREE.MathUtils.clamp(this.turn * 0.09, -0.16, 0.16) + whip;
    // 押し返されている間は、その向きへ少しずつ動く
    if (this.knock.lengthSq() > 0.01) {
      this.pos.addScaledVector(this.knock, dt);
      this.knock.multiplyScalar(Math.exp(-dt * 6));
    } else this.knock.set(0, 0);
    this.sinceHit += dt;
    this.tail.forEach((bone, i) => bone.quaternion.multiply(qTmp.setFromEuler(eTmp.set(0, 0, -sway * (0.5 + 0.25 * i)))));

    this.place();
  }

  // 足元の高さに合わせ、体を坂の向きに少し傾ける。曲がるときは内側へ少し体を倒す
  private place() {
    const half = this.length * 0.3;
    const sx = Math.sin(this.heading) * half;
    const sz = Math.cos(this.heading) * half;
    const front = heightAt(this.pos.x + sx, this.pos.y + sz);
    const back = heightAt(this.pos.x - sx, this.pos.y - sz);
    const o = this.object;
    // かみつくとき、体ごと少し前へ出る
    const lunge = this.strikeAmount * this.length * 0.1;
    o.position.set(this.pos.x + Math.sin(this.heading) * lunge, (front + back) / 2, this.pos.y + Math.cos(this.heading) * lunge);
    o.rotation.y = this.heading;
    const pitch = Math.max(-0.25, Math.min(0.25, -Math.atan2(front - back, half * 2)));
    o.rotation.x += (pitch - o.rotation.x) * 0.25;
    const lean = this.dead ? 1.25 : THREE.MathUtils.clamp(-this.turn * 0.045 * Math.min(1, this.speed / Math.max(0.1, this.walkTop)), -0.09, 0.09);
    o.rotation.z += (lean - o.rotation.z) * (this.dead ? 0.06 : 0.15);
    // 横倒しのとき、体の幅の半分だけ持ち上げる（地面にめりこまないように）
    if (this.dead) o.position.y += this.length * 0.07 * Math.min(1, Math.abs(o.rotation.z));
  }

  // 頭のあたりの位置（体の真ん中から体長の半分前。食べる・飲むの届く所）
  mouth(out: THREE.Vector2, reach = 0.5): THREE.Vector2 {
    return out.set(this.pos.x + Math.sin(this.heading) * this.length * reach, this.pos.y + Math.cos(this.heading) * this.length * reach);
  }
}
