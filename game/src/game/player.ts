// 自分で動かす恐竜（2026-11-15。life/play.ts の試作を作り直したもの）。
// 操作の入力（どちらへ・走るか）を受けて、体を動かし、おなか・のど・走る力を数え、食べる・飲む・休む・鳴くをする。
// 見た目（動きの混ぜ方・足音の合図）は creature.ts、カメラは camera.ts、まわりの恐竜は herd.ts
//
// 試作から変えた所:
// - 速さが、押した瞬間に最高にならず、体の大きさに合わせて少しずつ上がる（大きな体ほど重く動き出す）
// - 走るときは、走る専用の動き（Run）になる。再生の速さは進む速さに合わせるので、足がすべらない
// - 食べるのは「そこに生えている植物」。種ごとに食べる植物がちがい、小さな植物は食べると無くなる
// - 首が、カメラの見ている方を向く

import * as THREE from "three";
import type { PlantKind } from "../data/habitats";
import { SPECIES_INFO } from "../data/species";
import { SPECIES } from "../dinos";
import type { Flora, FloraKind } from "../flora";
import { waterDepthAt } from "../world/land";
import { moveBy } from "./collide";
import { FEAST_EAT_SECONDS, FEAST_FOOD, FEAST_GROW } from "./feast";
import { ATTACK_COOL, ATTACK_STAMINA, REGEN, REGEN_DELAY, moveOf } from "./combat";
import type { Creature } from "./creature";

// おなか・のど（1 が満ちている、0 が空っぽ）が、ゲームの時計の1時間に減る量。
// 草食は栄養の少ない植物を食べ続ける暮らし、肉食はたまに大きな食事をする暮らしなので、草食を早く（8時間）、肉食をゆっくり（1日）にした。
// 研究で決まった数字ではなく、暮らしの違いが分かるようにしたゲームの目安（docs/life.md）
// 2026-11-15: 肉食を 1日 → 14時間にした（おなかがすかないと、狩りに出る理由が無いため）
const FOOD_PER_HOUR = { herbivore: 1 / 8, carnivore: 1 / 14 } as const;
const WATER_PER_HOUR = 1 / 12;
// 走る力: 走ると減り、走っていないと戻る。大きな体は長く走れない、という形にした目安（体長 10m で約 8秒）
const staminaDrain = (length: number) => 1 / Math.max(4, 14 - 0.6 * length);
const STAMINA_BACK = 1 / 9;

// 図鑑の「食べる植物」（data/species.ts の needs）→ フィールドに生えている植物の種類
const EDIBLE: Record<PlantKind, FloraKind[]> = {
  flowering: ["herb", "broadleaf"],
  fern: ["fern", "undergrowth"],
  conifer: ["conifer"],
  cycad: ["cycad"],
  ginkgo: [],
};
const PLANT_NAME: Record<FloraKind, string> = {
  fern: "シダ", undergrowth: "下草のシダ", herb: "花の咲く草", cycad: "ソテツの葉", conifer: "針葉樹の葉", broadleaf: "広葉樹の葉",
  rock: "", horsetail: "トクサ",
};
// 1回食べて、おなかがどれだけ満ちるか。食べると無くなる小さな植物か
const FOOD: Partial<Record<FloraKind, { value: number; gone: boolean }>> = {
  fern: { value: 0.18, gone: true }, undergrowth: { value: 0.12, gone: true }, herb: { value: 0.2, gone: true },
  cycad: { value: 0.2, gone: false }, conifer: { value: 0.15, gone: false }, broadleaf: { value: 0.2, gone: false },
};

export type Controls = {
  x: number; // 右が +（カメラから見て）
  y: number; // 前が +
  run: boolean;
  sneak?: boolean; // しのび足（ゆっくり歩く。獲物に気づかれにくい）
  yaw: number; // カメラの向き（0 で +Z を見る）
  pitch: number;
};
export type Action = "none" | "eat" | "drink" | "lie" | "sleep" | "getup" | "call";
export type Prompt =
  | { kind: "eat"; label: string; plant: { kind: FloraKind; x: number; z: number } }
  | { kind: "drink"; label: string }
  | { kind: "wake"; label: string }
  | { kind: "feast"; label: string; done: () => void }
  | { kind: "prey"; label: string; quick?: boolean; done: () => { food: number; note: string } };

export type PlayerDeps = {
  flora: Flora;
  others: () => Iterable<Creature>;
  notify: (text: string) => void;
  onAte?: (kind: FloraKind) => void;
  onDrank?: () => void;
  onCall?: () => void;
  // 肉食の恐竜が、口の届く所でできること（かみつく・死体を食べる）。main.ts が、まわりの恐竜を見て決める
  // quick: かみつく（頭を下げて食べる動きではなく、すばやく突き出す動きにする）
  prey?: () => { label: string; quick?: boolean; done: () => { food: number; note: string } } | null;
  // 同じ種の相手に近づいたときにできること（求愛）。どの食べ方の恐竜でも
  social?: () => { label: string; done: () => { food: number; note: string } } | null;
  // ごちそうの茂み（feast.ts）が口の届く所にあれば、食べると呼ぶ関数（草食だけ）
  feast?: () => (() => void) | null;
  // 技を出した（当たったかどうかは main.ts が決める。charging は走りながら出したか）
  onAttack?: (charging: boolean) => void;
};

const mouth = new THREE.Vector2();

export class Player {
  readonly creature: Creature;
  age = 0; // 生まれてからの時間（ゲームの時計の時）
  food = 0.6;
  water = 0.6;
  stamina = 1;
  tired = false; // 走る力を使い切ったら、半分戻るまで走れない
  action: Action = "none";
  running = false;
  private actionLeft = 0;
  private vel = 0;
  private eating: Prompt | null = null;
  private callCool = 0;
  private attackCool = 0;
  // 育ち（0 生まれたて 〜 1 大人）。食べると進む。体長・走る速さ・歩く速さを、始めの値から大人の値へ少しずつ変える
  growth = 1;
  private grow0: { length: number; run: number; walkX: number } | null = null;
  private grow1 = { length: 0, run: 0, walkX: 1.6 };
  onGrew?: (stage: "young" | "adult") => void;
  private blockedNote = 0;
  private edible: FloraKind[];
  private deps: PlayerDeps;

  constructor(creature: Creature, deps: PlayerDeps) {
    this.creature = creature;
    this.deps = deps;
    const needs = SPECIES_INFO.find((s) => s.id === creature.species)?.needs.food;
    this.edible = needs && "plants" in needs ? needs.plants.flatMap((p) => EDIBLE[p]) : [];
  }

  // 育つ恐竜として始める。from は今の体（Creature を作ったときの値）、to は大人の体
  startGrowing(to: { length: number; run: number; walkX: number }) {
    const c = this.creature;
    this.grow0 = { length: c.length, run: c.topRun, walkX: c.walkX };
    this.grow1 = to;
    this.growth = 0;
  }
  // 食べたぶんだけ育つ。amount は、おなかが満ちた量
  private grow(amount: number) {
    if (!this.grow0 || this.growth >= 1) return;
    const before = this.growth;
    // おなかを 1.5 回ぶん満たすと、大人になる。おなかがいっぱいだと食べられないので、おなかの減る速さで決まり、草食で 6分ほど
    // （ゲームの都合で、本物よりずっと速い）。2026-11-29: 3回ぶん（12分）→ 1.5回ぶん。山場（ライバル・巣）の前に飽きやすかった
    this.growth = Math.min(1, this.growth + amount / 1.5);
    const g = this.growth;
    const c = this.creature;
    c.resize(this.grow0.length + (this.grow1.length - this.grow0.length) * g);
    c.topRun = this.grow0.run + (this.grow1.run - this.grow0.run) * g;
    c.walkX = this.grow0.walkX + (this.grow1.walkX - this.grow0.walkX) * g;
    if (before < 0.5 && g >= 0.5) this.onGrew?.("young");
    if (before < 1 && g >= 1) this.onGrew?.("adult");
  }

  get sleeping(): boolean {
    return this.action === "sleep";
  }
  // おなかやのどが空っぽだと、力が出ない
  get weak(): boolean {
    return this.food <= 0 || this.water <= 0;
  }

  // 今できること（画面の下に「E: 食べる」のように出す）。何も無ければ null
  prompt(): Prompt | null {
    const c = this.creature;
    if (this.action === "lie" || this.action === "sleep") return { kind: "wake", label: "起きる" };
    if (this.action !== "none") return null;
    const social = this.deps.social?.();
    if (social) return { kind: "prey", ...social };
    // ごちそう: おなかがいっぱいでも食べられる（一気に育つ）
    const feast = c.diet !== "carnivore" ? this.deps.feast?.() : null;
    if (feast) return { kind: "feast", label: "ごちそうを食べる（一気に育つ。食べている間は動けない）", done: feast };
    const prey = c.diet === "carnivore" ? this.deps.prey?.() : null;
    if (prey) return { kind: "prey", ...prey };
    c.mouth(mouth);
    if (waterDepthAt(mouth.x, mouth.y) > 0.02 || waterDepthAt(c.pos.x, c.pos.y) > 0.02) {
      // のどが満ちているときは、足元の植物を優先する
      if (this.water < 0.85 || !this.edible.length) return { kind: "drink", label: "水を飲む" };
    }
    // おなかがいっぱいのときは、食べられない（前は、いくらでも食べ続けて、すぐ大人になれた。オーナーが遊んで気づいた）
    if (this.edible.length && this.food < 0.97 && waterDepthAt(c.pos.x, c.pos.y) < 0.15) {
      c.mouth(mouth, 0.42);
      const small = this.deps.flora.nearestPlant(mouth.x, mouth.y, 0.16 * c.length + 1.2, this.edible.filter((k) => FOOD[k]?.gone));
      if (small) return { kind: "eat", label: `${PLANT_NAME[small.kind]}を食べる`, plant: small };
      // 木やソテツは、枝や葉に口が届く近さまで
      const tall = this.deps.flora.nearestPlant(mouth.x, mouth.y, 0.2 * c.length + 3, this.edible.filter((k) => !FOOD[k]?.gone));
      if (tall) return { kind: "eat", label: `${PLANT_NAME[tall.kind]}を食べる`, plant: tall };
    }
    if (waterDepthAt(mouth.x, mouth.y) > 0.02) return { kind: "drink", label: "水を飲む" };
    return null;
  }

  // E: 今できることをする
  interact() {
    const c = this.creature;
    const p = this.prompt();
    if (p?.kind === "wake") return this.rest();
    if (this.action !== "none") return;
    if (!p) {
      if (c.diet === "carnivore") this.deps.notify("肉食の恐竜は、植物を食べない。獲物に近づいてかみつくか、死体を見つけて食べる");
      else if (this.food >= 0.97) this.deps.notify("おなかがいっぱい。歩いたり走ったりして、おなかがすいたら、また食べられる");
      else this.deps.notify("ここには食べられる植物が無い。水は、水辺で水の方を向いて飲む");
      return;
    }
    // 走りながら押したとき、体がすべったまま食べ始めないように、その場で止まる
    this.vel = 0;
    if (p.kind === "drink") {
      this.action = "drink";
      // トリケラトプスには飲む動きが無いので、頭を下げる「食べる」動きを使う
      this.actionLeft = c.play(c.hasClip("Drink") ? "Drink" : "Eat") || 3;
      return;
    }
    if (p.kind === "prey") {
      // かみつくのは、押した瞬間に決まる。動きが終わるのを待つと、その間に獲物が 30m 先まで逃げてから倒れた（測って気づいた）
      const r = p.done();
      this.eating = { ...p, done: () => r };
      this.action = "eat";
      if (p.quick) {
        c.strike();
        this.actionLeft = 0.55;
      } else this.actionLeft = Math.min(2.6, c.play("Drink") || 2);
      return;
    }
    this.eating = p;
    this.action = "eat";
    // 二足の草食には食べる動きが無いので、頭を地面まで下げる Drink を使う
    const clip = c.hasClip("Eat") ? "Eat" : "Drink";
    // ごちそうは長く食べる（その間はねらわれやすい）。動きをくり返して見せる
    if (p.kind === "feast") {
      c.play(clip, true);
      this.actionLeft = FEAST_EAT_SECONDS;
    } else this.actionLeft = c.play(clip) || 3;
  }

  // R: 横になって眠る・起きる
  rest() {
    const c = this.creature;
    if (this.action === "lie" || this.action === "sleep") {
      this.action = "getup";
      this.actionLeft = c.play("GetUp") || 1.5;
      return;
    }
    if (this.action !== "none") return;
    if (waterDepthAt(c.pos.x, c.pos.y) > 0.05) return this.deps.notify("水の中では休めない");
    this.vel = 0;
    this.action = "lie";
    this.actionLeft = c.play("LieDown") || 1.5;
  }

  // 技を当てられた: 食べる・飲むの途中なら、やめる（ごちそうを食べている間に襲われると、食べそこねる）
  interrupt() {
    if (this.action !== "eat" && this.action !== "drink") return;
    this.action = "none";
    this.eating = null;
    this.creature.stop();
  }

  // Space: 戦う（種ごとの技。combat.ts）。走る力を少し使う
  attack() {
    const c = this.creature;
    if (this.attackCool > 0 || (this.action !== "none" && this.action !== "call")) return;
    if (this.stamina < ATTACK_STAMINA) return this.deps.notify("走る力が足りない。少し休もう");
    const charging = this.running && this.vel > c.walkTop * 1.2;
    this.attackCool = ATTACK_COOL;
    this.stamina -= ATTACK_STAMINA;
    if (moveOf(c.species).arc === "rear") c.whip();
    else c.strike();
    this.deps.onAttack?.(charging);
  }
  get attackReady(): boolean {
    return this.attackCool <= 0;
  }

  // Q: 鳴く
  call() {
    if (this.callCool > 0 || (this.action !== "none" && this.action !== "call")) return;
    this.callCool = 2.5;
    this.action = "call";
    this.actionLeft = 1.3;
    this.deps.onCall?.();
  }

  private finish() {
    const c = this.creature;
    if (this.action === "eat" && this.eating?.kind === "eat") {
      const plant = this.eating.plant;
      const food = FOOD[plant.kind];
      this.food = Math.min(1, this.food + (food?.value ?? 0.15));
      this.grow(food?.value ?? 0.15);
      if (food?.gone) this.deps.flora.cutAt(plant.x, plant.z);
      this.deps.onAte?.(plant.kind);
      this.deps.notify(this.food >= 1 ? "おなかがいっぱいになった" : `${PLANT_NAME[plant.kind]}を食べた`);
    }
    if (this.action === "eat" && this.eating?.kind === "feast") {
      this.food = Math.min(1, this.food + FEAST_FOOD);
      this.grow(FEAST_GROW);
      this.eating.done();
      this.deps.onAte?.("herb");
      this.deps.notify("ごちそうを食べた。体がぐんと大きくなった");
    }
    if (this.action === "eat" && this.eating?.kind === "prey") {
      const r = this.eating.done();
      this.food = Math.min(1, this.food + r.food);
      // 肉は栄養が多いので、同じ量でも 3倍育つ（肉食は食べる回数が少ない）
      this.grow(r.food * 3);
      if (r.food > 0) this.deps.onAte?.("rock");
      this.deps.notify(r.note);
    }
    if (this.action === "drink") {
      this.water = 1;
      this.deps.onDrank?.();
      this.deps.notify("水を飲んだ");
    }
    if (this.action === "lie") {
      this.action = "sleep";
      c.play("Sleep", true);
      return;
    }
    this.action = "none";
    this.eating = null;
    c.stop();
  }

  update(dt: number, gameHours: number, input: Controls) {
    const c = this.creature;
    const L = c.length;
    this.callCool = Math.max(0, this.callCool - dt);
    this.attackCool = Math.max(0, this.attackCool - dt);
    // 体力: しばらく当てられなければ少しずつ戻る（眠っていると早く。おなかやのどが空っぽだと戻らない）
    if (c.sinceHit > REGEN_DELAY && !this.weak) c.hp = Math.min(1, c.hp + REGEN * (this.sleeping ? 3 : 1) * dt);
    this.blockedNote = Math.max(0, this.blockedNote - dt);
    // 眠っている間は、おなかとのどがゆっくり減る
    this.age += gameHours;
    const slow = this.sleeping ? 0.4 : 1;
    this.food = Math.max(0, this.food - gameHours * FOOD_PER_HOUR[c.diet] * slow);
    this.water = Math.max(0, this.water - gameHours * WATER_PER_HOUR * slow);

    const len = Math.min(1, Math.hypot(input.x, input.y));
    let target = 0;
    let top = c.walkTop;
    this.running = false;
    if (this.action === "none" || this.action === "call") {
      if (len > 0.08) {
        const weak = this.weak ? 0.55 : 1;
        this.running = input.run && !this.tired && this.action === "none";
        top = (this.running ? c.runTop : c.walkTop * (input.sneak ? 0.4 : 1)) * weak;
        // カメラから見て前・右を、世界の向きに直す（前は (sin yaw, cos yaw)）
        const wantX = (Math.sin(input.yaw) * input.y - Math.cos(input.yaw) * input.x) / len;
        const wantZ = (Math.cos(input.yaw) * input.y + Math.sin(input.yaw) * input.x) / len;
        let diff = Math.atan2(wantX, wantZ) - c.heading;
        diff = Math.atan2(Math.sin(diff), Math.cos(diff));
        // 大きな体は、その場でくるっと回れない。止まっているときは少し速く回れる（足を踏みかえて向きを変える）
        const slowTurn = Math.min(1, this.vel / Math.max(0.1, c.walkTop));
        const turnRate = (3.2 - 0.9 * slowTurn) / Math.sqrt(Math.max(1, L / 2));
        c.heading += Math.sign(diff) * Math.min(Math.abs(diff), turnRate * dt);
        // 向きが大きくずれている間は、ゆっくり進む（横歩きや、行きたい所の周りをぐるぐる回るのを防ぐ）
        target = top * len * Math.max(0.18, Math.cos(diff));
      }
    } else {
      this.actionLeft -= dt;
      if (this.actionLeft <= 0) this.finish();
    }
    if (this.action === "call") {
      this.actionLeft -= dt;
      if (this.actionLeft <= 0) this.action = "none";
    }

    // 走る力
    if (this.running) {
      this.stamina = Math.max(0, this.stamina - staminaDrain(L) * dt);
      if (this.stamina <= 0) {
        this.tired = true;
        this.deps.notify("走る力を使い切った。少し歩いて休もう");
      }
    } else {
      this.stamina = Math.min(1, this.stamina + STAMINA_BACK * (this.sleeping ? 3 : this.vel < 0.1 ? 1.5 : 1) * dt);
      if (this.tired && this.stamina >= 0.5) this.tired = false;
    }

    // 速さは少しずつ変わる（大きな体ほど、動き出しも止まるのもゆっくり）
    const accel = Math.max(top, c.walkTop) / (0.35 + 0.045 * L);
    const rate = target > this.vel ? accel : accel * 2.2;
    this.vel += Math.sign(target - this.vel) * Math.min(Math.abs(target - this.vel), rate * dt);

    let moved = 0;
    if (this.vel > 0.01 && dt > 0) {
      const bx = c.pos.x;
      const bz = c.pos.y;
      const hit = moveBy(c, Math.sin(c.heading) * this.vel * dt, Math.cos(c.heading) * this.vel * dt, this.deps.flora, this.deps.others());
      moved = Math.hypot(c.pos.x - bx, c.pos.y - bz);
      if (moved < this.vel * dt * 0.35) {
        // 何かに当たって進めない: 勢いを落とす（押しつけたまま、足だけ速く動かさない）
        this.vel = Math.max(this.vel * 0.8, moved / dt);
        if (this.blockedNote <= 0 && (hit.water || hit.edge)) {
          this.deps.notify(hit.water ? "ここから先は深くて入れない" : "この先は、まだ行けない");
          this.blockedNote = 4;
        }
      }
    }
    c.speed += ((dt > 0 ? moved / dt : 0) - c.speed) * Math.min(1, dt * 10);
    // 向きを変えているだけのときも、足を動かす（止まったまま回ると、すべって見える）
    if (this.action === "none" && len > 0.08 && c.speed < 0.3) c.speed = Math.max(c.speed, SPECIES[c.species].speed * 0.45);

    // 首は、カメラの見ている方を向く（鳴くときは上を向く）
    let look = input.yaw - c.heading;
    look = Math.atan2(Math.sin(look), Math.cos(look));
    c.lookYaw = Math.abs(look) < 2.2 ? look * 0.6 : 0;
    c.lookPitch = this.action === "call" ? 0.4 : input.pitch * 0.35 + 0.08;
    c.update(dt);
  }

  // 位置を決めて置く（始めるとき）
  spawn(x: number, z: number, heading: number) {
    this.creature.pos.set(x, z);
    this.creature.heading = heading;
    this.creature.update(0);
  }
}
