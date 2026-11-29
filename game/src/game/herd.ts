// まわりで暮らす恐竜（2026-11-15）。前の作り（dinos.ts）は、マス目と柵の区画の上で道を計算して歩いていた。
// 恐竜として生きるゲームには柵もマス目も無いので、作り直した: 群れの集まる所（anchor）のまわりを歩き、食べ、水を飲み、夜は眠る。
//
// 自分の恐竜とのやり取り（どれも化石から分かったことではなく、今の動物を手本にした想像。図鑑に書くときは「想像」と書く）:
// - 肉食の恐竜が近づくと、草食の恐竜は顔を向けて見張り、もっと近づくと走って逃げる。
//   角やよろいのある種（トリケラトプス・アンキロサウルス）は逃げずに、相手の方を向く
// - 自分が鳴くと、同じ種の群れが鳴き返して、しばらく自分のまわりに集まる

import * as THREE from "three";
import { SPECIES, type SpeciesId } from "../dinos";
import type { Flora } from "../flora";
import { heightAt, waterDepthAt } from "../world/land";
import { WORLD_LIMIT, moveBy, tooDeep } from "./collide";
import { REGEN, REGEN_DELAY, WINDUP, inReach, moveOf, type Move } from "./combat";
import { Creature } from "./creature";

// まわりの恐竜が出す技。うしろへの技（しっぽ）は、向きを変えて当てるのが難しいので、まわりの恐竜は前への体当たりにする
function npcMove(id: SpeciesId): Move {
  const m = moveOf(id);
  return m.arc === "front" ? m : { name: "体当たり", power: 0.25, arc: "front", reach: 0.14, push: 1.2 };
}

type State = "idle" | "walk" | "drink" | "flee" | "alert" | "sleep" | "dead" | "stalk" | "charge" | "feed" | "raid" | "fight";
// どの恐竜が、どの Npc のものか（獲物をしとめるとき、恐竜から Npc を引く）
const owner = new Map<Creature, Npc>();
// 逃げずに相手の方を向く種
const STANDS_GROUND = new Set<SpeciesId>(["triceratops", "ankylosaurus"]);

export type HerdWorld = {
  flora: Flora;
  hours: () => number; // ゲームの時刻
  player: () => Creature | null;
  all: () => Creature[]; // 自分の恐竜もふくむ、全部の恐竜（当たり判定用）
  onCall?: (c: Creature) => void; // 鳴いた（音を出す）
  onHunted?: (hunter: Creature) => void; // 肉食の恐竜が、自分の恐竜をねらって走り出した
  onCaught?: (hunter: Creature) => void; // 自分の恐竜が、つかまった
  onAlarm?: (who: Creature, threat: Creature) => void; // まわりの恐竜が、肉食の恐竜に気づいた（仲間に知らせる声）
  // 巣を守る（main.ts）: 自分の恐竜が巣のそばにいるか。巣の卵を1つ食べた（残りがあれば true）
  guarding?: () => boolean;
  onRaidEgg?: (raider: Creature) => boolean;
  // 戦う（combat.ts）: まわりの恐竜が技を出した（当たるかは main.ts が決める）。rival は求愛のライバル（倒しきらない）
  onNpcAttack?: (who: Creature, target: Creature, move: Move, rival: boolean) => void;
};

const tmp = new THREE.Vector2();
const aim = new THREE.Vector2();
// 群れで狩る種（2026-11-29）。1頭が獲物を見つけると、近くの仲間も一緒に追い、左右から回りこむ。
// ダコタラプトルが群れで狩ったという証拠は無い（遊びのための想像。図鑑にもそう書く）
const PACK = new Set<SpeciesId>(["dakotaraptor"]);
const rand = (a: number, b: number) => a + Math.random() * (b - a);


export class Herd {
  readonly species: SpeciesId;
  readonly home = new THREE.Vector2();
  readonly anchor = new THREE.Vector2();
  readonly members: Npc[] = [];
  range: number; // 群れが動き回る広さ（home からの m）
  private drift = rand(20, 60);
  followLeft = 0; // 自分の恐竜について歩く残りの秒
  constructor(species: SpeciesId, x: number, z: number, range: number) {
    this.species = species;
    this.home.set(x, z);
    this.anchor.set(x, z);
    this.range = range;
  }
  update(dt: number, world: HerdWorld) {
    const p = world.player();
    if (this.followLeft > 0 && p) {
      this.followLeft -= dt;
      this.anchor.copy(p.pos);
      return;
    }
    // ときどき、集まる所を移す（群れがゆっくり移動する）
    this.drift -= dt;
    if (this.drift > 0) return;
    this.drift = rand(50, 120);
    for (let k = 0; k < 8; k++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * this.range;
      const x = this.home.x + Math.cos(a) * r;
      const z = this.home.y + Math.sin(a) * r;
      if (Math.abs(x) > WORLD_LIMIT - 20 || Math.abs(z) > WORLD_LIMIT - 20 || waterDepthAt(x, z) > 0) continue;
      this.anchor.set(x, z);
      break;
    }
  }
}

export class Npc {
  readonly creature: Creature;
  readonly herd: Herd;
  state: State = "idle";
  thirst = Math.random() * 0.5;
  private timer = rand(1, 6);
  private target = new THREE.Vector2();
  private stuck = 0;
  private vel = 0;
  private threat: Creature | null = null;
  private callIn = 0;
  private comeTo: THREE.Vector2 | null = null;
  // 狩り（肉食だけ）: 次に狩りに出るまでの秒・ねらっている獲物・追いかけている秒
  private hungry = rand(25, 70);
  private prey: Creature | null = null;
  private chase = 0;
  private fleeTime = 0;
  // 倒れたあと: 残っている肉（何回食べられるか）と、消えて群れに戻るまでの秒
  meals = 0;
  private deadLeft = 0;
  // 1頭ずつの個体差（足の速さ・体の大きさ。1 がふつう）。相手に選ぶと、子に半分受け継がれる（main.ts）
  readonly trait = { speed: 0.92 + Math.random() * 0.16, size: 0.94 + Math.random() * 0.12 };
  // つがいの相手（自分の恐竜）。いる間は、群れではなく相手のそばで暮らす
  partner: Creature | null = null;
  private scan = Math.random();
  // 自分の恐竜の巣をねらう（2026-11-29）: 巣の場所と、あきらめるまでの秒。
  // 秒は、追い払われて遠くへ引きつけられている間も減る。だから「巣から引きはなして時間をかせぐ」が守り方になる
  raid: THREE.Vector2 | null = null;
  private raidLeft = 0;

  // 巣をねらいに行かせる（main.ts から）。死体を食べている間・相手がいる間は行かない
  sendToNest(at: THREE.Vector2): boolean {
    if (this.dead || this.creature.diet !== "carnivore" || this.state === "feed" || this.partner) return false;
    this.raid = at.clone();
    this.stuck = 0;
    this.raidLeft = 55;
    this.prey = null;
    this.state = "raid";
    this.timer = 0;
    this.creature.stop();
    return true;
  }
  // 群れの狩りで、獲物の右（+）か左（-）から回りこむ量。0 はまっすぐ
  private flank = 0;
  // 仲間が見つけた獲物を、一緒に追う（k は何頭目か。左右に振り分ける）
  joinHunt(prey: Creature, k: number) {
    if (this.dead || this.state === "fight" || this.state === "feed" || this.state === "flee" || this.partner || this.raid) return;
    this.prey = prey;
    this.state = "stalk";
    this.stuck = 0;
    this.chase = 0;
    this.flank = (k % 2 ? 1 : -1) * (0.7 + 0.35 * Math.floor(k / 2));
    this.creature.stop();
  }

  // --- 戦う（2026-11-29）
  private fightTarget: Creature | null = null;
  private fightLeft = 0;
  private attackCool = 0;
  private windup = 0; // 技を出す前の「ため」の残りの秒（頭を上げて鳴く。この間に下がれば、よけられる）
  private stun = 0;
  private stunFree = 0; // ひるまない残りの秒
  rival = false; // 求愛のライバルとして戦っている（体力が減ったら、負けを認めて去る）
  // まだ気づいていない（ふつうに暮らしている）。不意打ちは 1.6倍のダメージ
  get unaware(): boolean {
    return this.state === "idle" || this.state === "walk" || this.state === "drink" || this.state === "sleep" || this.state === "feed";
  }
  get fighting(): Creature | null {
    return this.state === "fight" ? this.fightTarget : null;
  }
  // target と戦う（seconds 秒たつか、相手が遠くへ逃げたらやめる）
  fight(target: Creature, seconds: number, rival = false) {
    if (this.dead) return;
    this.fightTarget = target;
    this.fightLeft = seconds;
    this.rival = rival;
    this.state = "fight";
    this.attackCool = rival ? 1.2 : 0.3;
    this.creature.stop();
  }
  private endFight() {
    this.fightTarget = null;
    this.rival = false;
  }
  // 自分の恐竜を倒した・ライバルとして勝った: 満足して帰る（巣をねらっていたなら、それもやめる）
  afterWin() {
    this.endFight();
    this.endRaid();
    this.prey = null;
    this.vel = 0;
    if (!this.dead) this.rest();
  }
  // 技を当てられた（main.ts から）。from は当てた相手。どうなったかを返す
  hurt(dmg: number, from: Creature, stun = 0): "beaten" | "killed" | "fled" | "fight" | "flee" {
    const c = this.creature;
    if (this.dead) return "killed";
    // ライバルは、同じ種どうしの力比べなので、長めに続くよう受けるダメージを半分に
    c.hp -= this.rival ? dmg * 0.5 : dmg;
    c.sinceHit = 0;
    // ひるみは、続けて入らない（前のひるみが終わってから 2.5秒は、ひるまない。こん棒を当て続けて、ずっと動けなくなるのを防ぐ）
    if (stun > 0 && this.stun <= 0 && this.stunFree <= 0) {
      this.stun = stun;
      this.stunFree = stun + 2.5;
    }
    if (this.rival && c.hp < 0.3) {
      // ライバル: 負けを認めて去る
      c.hp = 0.3;
      this.endFight();
      this.runFrom(from, 7);
      return "beaten";
    }
    if (c.hp <= 0) {
      c.hp = 0;
      this.endFight();
      this.endRaid();
      this.kill();
      return "killed";
    }
    if (c.diet === "carnivore" && c.hp < 0.35) {
      // 肉食: 弱ったら、逃げ出す（巣をねらっていたなら、それもやめる）
      this.endFight();
      this.endRaid();
      this.prey = null;
      this.hungry = rand(150, 240);
      this.runFrom(from, 9);
      return "fled";
    }
    if (c.diet === "carnivore" || STANDS_GROUND.has(c.species) || this.rival) {
      // 肉食・角やよろいのある種は、やり返してくる
      if (this.state !== "fight") this.fight(from, 12, this.rival);
      else this.fightLeft = Math.max(this.fightLeft, 8);
      return "fight";
    }
    if (this.state !== "fight") this.runFrom(from, rand(5, 8));
    return "flee";
  }
  private runFrom(from: Creature, seconds: number) {
    this.threat = from;
    this.state = "flee";
    this.timer = seconds;
    this.fleeTime = 0;
    this.creature.stop();
  }
  giveUpRaid() {
    this.raidLeft = 0;
  }
  private endRaid() {
    this.raid = null;
    this.hungry = rand(120, 200);
  }

  constructor(creature: Creature, herd: Herd) {
    this.creature = creature;
    this.herd = herd;
    owner.set(creature, this);
  }

  get dead(): boolean {
    return this.state === "dead";
  }
  // しとめられた: その場に倒れる。しばらく死体として残り（肉食が食べられる）、そのあと群れの集まる所に、別の1頭として戻る
  // （数が減り続けないようにするゲームの都合。血は見せない）
  kill() {
    const c = this.creature;
    this.state = "dead";
    this.vel = 0;
    this.threat = this.prey = null;
    c.dead = true;
    c.stop();
    c.play("LieDown");
    this.meals = 3;
    this.deadLeft = 240;
  }
  private revive() {
    const c = this.creature;
    c.dead = false;
    c.hp = 1;
    c.stop();
    for (let k = 0; k < 20; k++) {
      const a = Math.random() * Math.PI * 2;
      c.pos.set(this.herd.home.x + Math.cos(a) * (20 + k * 3), this.herd.home.y + Math.sin(a) * (20 + k * 3));
      if (waterDepthAt(c.pos.x, c.pos.y) <= 0) break;
    }
    this.thirst = 0.2;
    this.rest();
  }

  // ねらえる獲物をさがす（肉食だけ）。倒れている死体があれば、そちらを先に食べに行く
  private findPrey(world: HerdWorld): Creature | null {
    const me = this.creature;
    let best: Creature | null = null;
    let bd = 130;
    for (const o of world.all()) {
      if (o === me || o.diet === "carnivore") continue;
      const n = owner.get(o);
      if (n?.dead && n.meals <= 0) continue;
      let d = o.pos.distanceTo(me.pos);
      if (n?.dead) d *= 0.4; // 死体は、遠くてもにおいで見つける
      else if (STANDS_GROUND.has(o.species)) {
        // 角やよろいのある相手は、こちらを向いていたら襲わない（うしろや横からだけ）
        const face = Math.sin(o.heading) * (me.pos.x - o.pos.x) + Math.cos(o.heading) * (me.pos.y - o.pos.y);
        if (n || face > 0.2 * d) continue;
      }
      if (d < bd) {
        bd = d;
        best = o;
      }
    }
    return best;
  }

  // 群れの集まる所の近くで、歩いて行ける陸の点を選ぶ
  private pickSpot(): boolean {
    const c = this.creature;
    const spread = 10 + c.length * 2.2 + this.herd.members.length * 2;
    for (let k = 0; k < 10; k++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * spread;
      const x = this.herd.anchor.x + Math.cos(a) * r;
      const z = this.herd.anchor.y + Math.sin(a) * r;
      if (tooDeep(c, x, z) || waterDepthAt(x, z) > 0.1) continue;
      this.target.set(x, z);
      return true;
    }
    return false;
  }

  // 近くの水辺を探す（まわりを輪の形に調べて、いちばん近い水）
  private findWater(): boolean {
    const c = this.creature;
    let best = Infinity;
    for (let r = 8; r <= 160 && best === Infinity; r += 12) {
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * Math.PI * 2;
        const x = c.pos.x + Math.cos(a) * r;
        const z = c.pos.y + Math.sin(a) * r;
        if (Math.abs(x) > WORLD_LIMIT || Math.abs(z) > WORLD_LIMIT) continue;
        if (waterDepthAt(x, z) > 0.08 && r < best) {
          best = r;
          this.target.set(x, z);
        }
      }
    }
    return best < Infinity;
  }

  private rest() {
    const c = this.creature;
    this.state = "idle";
    c.stop();
    // 草食は、休む間の3回に2回は食べている（植物は栄養が少ないので、食べ続ける）
    const clips = SPECIES[c.species].restClips;
    const clip = clips[Math.floor(Math.random() * clips.length)];
    if (clip !== "Idle") this.timer = c.play(clip) + rand(0.5, 2);
    else this.timer = rand(3, 8);
  }

  // いちばん近い「こわい相手」（肉食の恐竜。自分が肉食なら、自分より大きな肉食だけ）
  private nearestThreat(world: HerdWorld): { c: Creature; d: number } | null {
    const me = this.creature;
    if (me.diet === "carnivore") return null;
    let best: { c: Creature; d: number } | null = null;
    for (const o of world.all()) {
      if (o === me || o.diet !== "carnivore") continue;
      let d = o.pos.distanceTo(me.pos);
      // しのび足（ゆっくり歩く）の相手には、近づかれるまで気づきにくい。眠っているときは、もっと気づかない
      if (o.speed < o.walkTop * 0.55) d *= 1.9;
      // うしろから来る相手には、気づきにくい（自分の向いている側の半分だけが、よく見える）
      if (Math.sin(me.heading) * (o.pos.x - me.pos.x) + Math.cos(me.heading) * (o.pos.y - me.pos.y) < 0) d *= 1.5;
      if (this.state === "sleep") d *= 2.2;
      if (!best || d < best.d) best = { c: o, d };
    }
    return best;
  }

  // 向きを goal（ラジアン）へ少しずつ変えながら、速さ top で進む。戻り値は進んだ距離
  private steer(dt: number, goal: number, top: number, world: HerdWorld): number {
    const c = this.creature;
    let diff = goal - c.heading;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    const turnRate = 2.4 / Math.sqrt(Math.max(1, c.length / 2));
    c.heading += Math.sign(diff) * Math.min(Math.abs(diff), turnRate * dt);
    const want = top * Math.max(0.15, Math.cos(diff));
    const accel = top / (0.5 + 0.05 * c.length);
    this.vel += Math.sign(want - this.vel) * Math.min(Math.abs(want - this.vel), accel * dt);
    const bx = c.pos.x;
    const bz = c.pos.y;
    moveBy(c, Math.sin(c.heading) * this.vel * dt, Math.cos(c.heading) * this.vel * dt, world.flora, world.all());
    return Math.hypot(c.pos.x - bx, c.pos.y - bz);
  }

  update(dt: number, gameHours: number, world: HerdWorld) {
    const c = this.creature;
    if (this.state === "dead") {
      this.deadLeft -= dt;
      c.speed = 0;
      c.update(dt);
      if (this.deadLeft <= 0 || (this.meals <= 0 && this.deadLeft < 200)) this.revive();
      return;
    }
    // 体力は、しばらく当てられなければ少しずつ戻る
    if (c.sinceHit > REGEN_DELAY) c.hp = Math.min(1, c.hp + REGEN * dt);
    this.stunFree -= dt;
    // ひるんでいる間は、動けない
    if (this.stun > 0) {
      this.stun -= dt;
      this.vel = 0;
      c.speed *= Math.exp(-dt * 8);
      c.update(dt);
      return;
    }
    if (c.diet === "carnivore") this.hungry -= dt;
    this.thirst = Math.min(1, this.thirst + gameHours / 12);
    const h = world.hours();
    const night = h >= 21 || h < 4.5;
    let moved = 0;
    // 巣をねらう時間が切れたら、あきらめて帰る
    if (this.raid && (this.raidLeft -= dt) <= 0) {
      this.endRaid();
      if (this.state === "raid") {
        this.vel = 0;
        this.rest();
      }
    }

    // --- こわい相手を見張る（毎フレームではなく、0.3秒ごと）
    this.scan -= dt;
    // 戦っている間は、見張り・逃げるより戦いを続ける
    if (this.scan <= 0 && this.state !== "fight") {
      this.scan = 0.3;
      const t = this.nearestThreat(world);
      const fleeAt = t ? 16 + t.c.length * 1.6 + (t.c.speed > t.c.walkTop * 1.3 ? 14 : 0) : 0;
      if (t && t.d < fleeAt * (STANDS_GROUND.has(c.species) ? 0.9 : 1)) {
        if (this.state !== "flee" && this.state !== "alert") world.onAlarm?.(c, t.c);
        this.threat = t.c;
        if (STANDS_GROUND.has(c.species)) {
          if (this.state !== "alert") c.stop();
          this.state = "alert";
        } else if (this.state !== "flee") {
          c.stop();
          this.state = "flee";
          this.timer = rand(5, 8);
          this.fleeTime = 0;
        }
      } else if (t && t.d < fleeAt * 2.1 && this.state !== "flee" && this.state !== "sleep") {
        // 遠くに見えたら、手を止めて見張る
        if (this.state !== "alert") world.onAlarm?.(c, t.c);
        this.threat = t.c;
        if (this.state !== "alert") c.stop();
        this.state = "alert";
      } else if (this.state === "alert") {
        this.threat = null;
        this.rest();
      }
    }

    switch (this.state) {
      case "idle": {
        this.timer -= dt;
        if (this.timer > 0) break;
        // つがいの相手から離れたら、そばへ行く
        if (this.partner && c.pos.distanceTo(this.partner.pos) > c.length * 2.5 + 6) {
          const a = Math.random() * Math.PI * 2;
          const r = c.length * (1.2 + Math.random());
          this.target.set(this.partner.pos.x + Math.cos(a) * r, this.partner.pos.y + Math.sin(a) * r);
          this.state = "walk";
          this.stuck = 0;
          c.stop();
          break;
        }
        // 巣をねらっている途中なら（追いかけて引きはなされたあとも）、また巣へ向かう
        if (this.raid) {
          this.state = "raid";
          this.timer = 0;
          c.stop();
          break;
        }
        // 肉食: おなかがすいたら、獲物をさがしに行く
        if (c.diet === "carnivore" && !this.partner && this.hungry <= 0) {
          this.prey = this.findPrey(world);
          if (this.prey) {
            this.state = "stalk";
            this.stuck = 0;
            this.chase = 0;
            this.flank = 0;
            c.stop();
            // 群れで狩る種: 90m 以内の仲間も一緒に追う
            if (PACK.has(c.species)) {
              let k = 0;
              for (const m of this.herd.members) {
                if (m === this || m.creature.pos.distanceTo(c.pos) > 90) continue;
                m.joinHunt(this.prey, k++);
              }
            }
            break;
          }
          this.hungry = rand(20, 40);
        }
        if (night && !this.threat) {
          this.state = "sleep";
          this.timer = c.play("LieDown") || 2;
          break;
        }
        if (this.thirst > 0.6 && this.findWater()) {
          this.state = "drink";
          this.stuck = 0;
          c.stop();
          break;
        }
        // 群れの集まる所から離れすぎていたら、必ず戻る。そうでなければ、歩くか、また休む
        const far = c.pos.distanceTo(this.herd.anchor) > 14 + c.length * 2.5 + this.herd.members.length * 2;
        if ((far || Math.random() < 0.6) && this.pickSpot()) {
          this.state = "walk";
          this.stuck = 0;
          c.stop();
        } else this.rest();
        break;
      }
      case "walk":
      case "drink": {
        tmp.subVectors(this.target, c.pos);
        const dist = tmp.length();
        // 水を飲みに来たとき: 口が水に届いたら、飲む
        if (this.state === "drink" && waterDepthAt(c.mouth(tmp).x, tmp.y) > 0.03) {
          this.state = "idle";
          this.thirst = 0;
          this.vel = 0;
          this.timer = c.play(c.hasClip(SPECIES[c.species].drinkClip) ? SPECIES[c.species].drinkClip : "Idle") + rand(1, 3);
          break;
        }
        if (dist < 1.2 + c.length * 0.1 || this.stuck > 3) {
          this.vel = 0;
          this.rest();
          break;
        }
        tmp.subVectors(this.target, c.pos);
        // 群れからはぐれて遠いときは、小走りで追いつく
        const hurry = this.state === "walk" && dist > 22 ? c.walkTop : c.stroll;
        moved = this.steer(dt, Math.atan2(tmp.x, tmp.y), hurry, world);
        this.stuck = moved < hurry * dt * 0.25 ? this.stuck + dt : 0;
        break;
      }
      case "flee": {
        this.timer -= dt;
        const t = this.threat;
        if (!t || (this.timer <= 0 && t.pos.distanceTo(c.pos) > 60)) {
          this.threat = null;
          this.vel = 0;
          this.rest();
          break;
        }
        // 相手と反対の向きへ走る。水や木にさえぎられて進めないときは、横へそれる
        let away = Math.atan2(c.pos.x - t.pos.x, c.pos.y - t.pos.y);
        if (this.stuck > 0.4) away += 1.2;
        // 全力で逃げられるのは 6秒ほど。そのあとは疲れて遅くなる（走る力。自分の恐竜と同じ考え方）
        this.fleeTime += dt;
        const top = this.fleeTime < 6 ? c.runTop * 0.9 : Math.max(c.walkTop * 1.3, c.runTop * 0.4);
        moved = this.steer(dt, away, top, world);
        this.stuck = moved < c.runTop * dt * 0.2 ? this.stuck + dt : Math.max(0, this.stuck - dt * 0.5);
        break;
      }
      case "stalk":
      case "charge": {
        const p = this.prey;
        const pn = p && owner.get(p);
        if (!p || !world.all().includes(p) || (pn?.dead && pn.meals <= 0)) {
          this.prey = null;
          this.hungry = rand(30, 60);
          this.vel = 0;
          this.rest();
          break;
        }
        tmp.subVectors(p.pos, c.pos);
        const dist = tmp.length();
        const reach = c.length * 0.45 + p.length * 0.25;
        if (dist < reach) {
          this.vel = 0;
          if (pn?.dead) {
            // 死体を食べる
            pn.meals--;
            this.state = "feed";
            this.timer = (c.play("Drink") || 4) + 4;
            this.hungry = rand(150, 260);
          } else if (pn) {
            pn.kill();
            this.state = "feed";
            this.timer = (c.play("Drink") || 4) + 6;
            this.hungry = rand(90, 160);
          } else {
            // 自分の恐竜に追いついた: かみつき合いになる（2026-11-29。前は、追いついたらすぐ「つかまった」で終わっていた）。
            // 体力が 0 になったら、main.ts が「つかまった」にする
            this.prey = null;
            this.fight(p, 14);
            this.attackCool = 0;
          }
          break;
        }
        // 2026-11-29: 前は、角やよろいのある大人がこちらを向いて待っていたら、ティラノがあきらめていた（自分の恐竜だけ）。
        // 戦う（combat.ts）を入れたので、やめた。角で突く・こん棒を当てて、追い払う
        // 死体へは歩いて行く。生きた獲物には、気づかれるまで歩いて近づき、近くから走り出す
        const pack = PACK.has(c.species);
        const dash = !pn?.dead && (dist < (pack ? 38 : 22) || this.state === "charge");
        if (dash && this.state === "stalk") {
          this.state = "charge";
          this.chase = 0;
          if (!pn) world.onHunted?.(c);
        }
        if (this.state === "charge") this.chase += dt;
        // 追いかけるのは 9秒まで（大きな体は長く走れない）。逃げ切られたら、あきらめる
        // 群れで狩る種は、体が軽く長く走れるので 14秒まで（目安）
        if (this.chase > (pack ? 14 : 9) || dist > 150) {
          this.prey = null;
          this.hungry = rand(40, 80);
          this.vel = 0;
          this.rest();
          break;
        }
        // 群れで狩る種は、しのび足ではなく小走りで近づく（ゆっくりだと、回りこむ前に獲物が離れた）
        const top = this.state === "charge" ? c.runTop : pack ? c.walkTop : c.stroll;
        // 木や水や仲間にさえぎられて進めないときは、横へそれて回りこむ（左右を 4秒ごとに入れかえる）。9秒進めなければ、あきらめる
        // （2026-11-29: 巣をねらいに来たティラノが、細い幹に引っかかったまま止まっていたことがあった）
        const side = this.stuck > 0.6 ? (Math.floor(this.stuck / 4) % 2 ? -1.3 : 1.3) : 0;
        // 群れの狩り: 獲物のまっすぐではなく、横（獲物から見て左右）の点をねらって回りこむ。近づいたら（10m）まっすぐ
        if (this.flank && dist > 10) {
          // 獲物から自分への向きを 90度回した向きへ、距離の 35%（最大 10m）ずらす。
          // 前は 50%（最大 14m）で、獲物のまわりを 30m のまま回り続けて近づかなかった
          aim.set(-tmp.y, tmp.x).normalize().multiplyScalar(this.flank * Math.min(dist * 0.35, 10)).add(p.pos).sub(c.pos);
          tmp.copy(aim);
        }
        moved = this.steer(dt, Math.atan2(tmp.x, tmp.y) + side, top, world);
        this.stuck = moved < top * dt * 0.25 ? this.stuck + dt : Math.max(0, this.stuck - dt * 0.3);
        if (this.stuck > 9) {
          this.stuck = 0;
          this.prey = null;
          this.endRaid();
          this.vel = 0;
          this.rest();
        }
        break;
      }
      case "raid": {
        const at = this.raid;
        if (!at) {
          this.vel = 0;
          this.rest();
          break;
        }
        tmp.subVectors(at, c.pos);
        const dist = tmp.length();
        const me = world.player();
        // 巣のそばで、自分の恐竜が守っていたら、先にそちらをねらう（草食の自分だけ）。
        // 逃げて引きつける・角を向けて追い払う、という、今までの身の守り方がそのまま巣の守り方になる
        if (me && me.diet !== "carnivore" && dist < 45 && world.guarding?.()) {
          this.prey = me;
          this.state = "stalk";
          this.chase = 0;
          c.stop();
          break;
        }
        if (dist < c.length * 0.4 + 2.5) {
          // 巣に着いた: 少しずつ卵を食べる（Drink の動きで、頭を下げる）
          this.vel = 0;
          this.timer -= dt;
          if (this.timer <= 0) {
            if (!world.onRaidEgg?.(c)) {
              this.endRaid();
              this.rest();
              break;
            }
            this.timer = Math.max(4, c.play("Drink") || 4);
          }
          break;
        }
        // 遠いうちは小走り、近づいたら しのび足。
        // 池や木にさえぎられたら、横へそれて回りこむ（左右を 4秒ごとに入れかえる）。
        // 2026-11-29: 巣の 58m 手前で池にさえぎられ、そのまま止まっていたことがあった
        const top = dist > 40 ? c.walkTop : c.stroll;
        const side = this.stuck > 0.6 ? (Math.floor(this.stuck / 4) % 2 ? -1.3 : 1.3) : 0;
        moved = this.steer(dt, Math.atan2(tmp.x, tmp.y) + side, top, world);
        this.stuck = moved < top * dt * 0.25 ? this.stuck + dt : Math.max(0, this.stuck - dt * 0.3);
        break;
      }
      case "fight": {
        const t = this.fightTarget;
        this.fightLeft -= dt;
        if (!t || t.dead || this.fightLeft <= 0 || t.pos.distanceTo(c.pos) > 90) {
          this.endFight();
          this.vel = 0;
          this.rest();
          break;
        }
        this.attackCool -= dt;
        const mv = npcMove(c.species);
        tmp.subVectors(t.pos, c.pos);
        const want = Math.atan2(tmp.x, tmp.y);
        let diff = want - c.heading;
        diff = Math.atan2(Math.sin(diff), Math.cos(diff));
        if (this.windup > 0) {
          // ため: 頭を上げて止まる。終わったら技を出す（そのとき届かなければ、空ぶり）
          this.vel = 0;
          c.lookPitch = 0.45;
          this.windup -= dt;
          if (this.windup <= 0) {
            c.lookPitch = 0;
            c.strike();
            world.onNpcAttack?.(c, t, mv, this.rival);
          }
        } else if (inReach(c, mv, t)) {
          // 届く: その場で相手の方を向き、向いたら、ためてから技を出す
          this.vel = 0;
          const turn = 2 / Math.sqrt(Math.max(1, c.length / 2));
          c.heading += Math.sign(diff) * Math.min(Math.abs(diff), turn * dt);
          if (this.attackCool <= 0 && Math.abs(diff) < 0.7) {
            this.attackCool = (this.rival ? 2 : 1.8) + WINDUP;
            this.windup = WINDUP;
            world.onCall?.(c);
          }
        } else {
          // 届かない: 追いかける（近くは歩いて回りこむ）
          const top = tmp.length() > 9 ? c.runTop : c.walkTop;
          moved = this.steer(dt, want, top, world);
        }
        break;
      }
      case "feed": {
        this.timer -= dt;
        if (this.timer <= 0) {
          this.prey = null;
          this.rest();
        }
        break;
      }
      case "alert": {
        const t = this.threat;
        if (!t) break;
        // その場で、相手の方へ体を向ける
        let diff = Math.atan2(t.pos.x - c.pos.x, t.pos.y - c.pos.y) - c.heading;
        diff = Math.atan2(Math.sin(diff), Math.cos(diff));
        // 2026-11-15: 向き直る速さを半分に（1.4 → 0.7）。速すぎて、どこから近づいても角を向けられ、トリケラトプスを襲えなかった
        const turn = (STANDS_GROUND.has(c.species) ? 0.7 : 0.5) / Math.sqrt(Math.max(1, c.length / 2));
        if (Math.abs(diff) > 0.5 || STANDS_GROUND.has(c.species)) c.heading += Math.sign(diff) * Math.min(Math.abs(diff), turn * dt);
        c.lookYaw = THREE.MathUtils.clamp(diff, -0.7, 0.7);
        this.vel = 0;
        break;
      }
      case "sleep": {
        this.timer -= dt;
        if (this.timer <= 0 && this.timer > -100) {
          c.play("Sleep", true);
          this.timer = -1000;
        }
        // 朝になるか、こわい相手が来たら起きる
        if (this.timer < -100 && (!night || this.threat)) {
          this.timer = c.play("GetUp") || 2;
          this.state = "idle";
        }
        break;
      }
    }
    if (this.state !== "alert") c.lookYaw = 0;

    // 鳴き返す（自分の恐竜が鳴いたあと、少し間をおいて）
    if (this.callIn > 0) {
      this.callIn -= dt;
      if (this.callIn <= 0 && this.state !== "sleep") {
        world.onCall?.(c);
        c.lookPitch = 0.35;
        this.timer = Math.max(this.timer, 1.2);
        // 鳴き返したら、呼んだ相手のそばへ歩いて行く。前は「次に歩くとき、集まる所の近く（半径 40m ほど）を選ぶ」だけで、
        // 集まってくるように見えなかった（オーナーが遊んで気づいた）
        if (this.comeTo && this.state !== "flee") {
          const a = Math.random() * Math.PI * 2;
          const r = c.length * (1.2 + Math.random() * 1.3);
          this.target.set(this.comeTo.x + Math.cos(a) * r, this.comeTo.y + Math.sin(a) * r);
          this.state = "walk";
          this.stuck = 0;
          c.stop();
        }
        this.comeTo = null;
      }
    } else if (c.lookPitch > 0) c.lookPitch = Math.max(0, c.lookPitch - dt * 0.4);

    c.speed += ((dt > 0 ? moved / dt : 0) - c.speed) * Math.min(1, dt * 8);
    c.update(dt);
  }

  // 自分の恐竜が鳴いた。同じ種なら、少し間をおいて鳴き返す
  // 草食の鳴き声を聞いた肉食: おなかがすいていなくても、ようすを見に来る（すぐ狩りに出る）
  lure() {
    if (this.creature.diet === "carnivore" && !this.dead && this.state !== "feed") this.hungry = Math.min(this.hungry, rand(2, 7));
  }
  hear(delay: number, from?: THREE.Vector2) {
    this.callIn = delay;
    this.comeTo = from ? from.clone() : null;
  }
}

// --- まわりの恐竜を置く
export type World = ReturnType<typeof createHerds>;

// 群れの置き方（白亜紀の終わりのフィールド）。数と群れの大きさはゲームの目安。
// エドモントサウルスは何千頭もの骨がまとまって見つかる所があり、群れで暮らしたと考えられている（docs/edmontosaurus.md）。ティラノは1頭で置く
const LAYOUT: { species: SpeciesId; x: number; z: number; n: number; range: number }[] = [
  // 始める所（main.ts の START。東の森のふち）のまわりに、最初から見える群れを置く
  { species: "edmontosaurus", x: 132, z: 26, n: 5, range: 70 },
  { species: "triceratops", x: 158, z: -34, n: 3, range: 60 },
  { species: "ornithomimus", x: 140, z: 76, n: 4, range: 90 },
  { species: "ankylosaurus", x: 60, z: 40, n: 1, range: 60 },
  { species: "trex", x: -170, z: 110, n: 1, range: 170 },
  // 始める所の東にも1頭（前は、始める所の近くにティラノがいなくて、草食はほとんど襲われなかった）
  { species: "trex", x: 250, z: 40, n: 1, range: 190 },
  { species: "edmontosaurus", x: 230, z: 150, n: 6, range: 80 },
  { species: "triceratops", x: -230, z: -170, n: 4, range: 70 },
  { species: "ornithomimus", x: 160, z: -220, n: 5, range: 100 },
  { species: "ankylosaurus", x: 300, z: -40, n: 2, range: 60 },
  // ダコタラプトルの群れ（2026-11-29）。始める所から南西へ 200m ほどと、北東の遠く
  { species: "dakotaraptor", x: -40, z: -130, n: 4, range: 160 },
  { species: "dakotaraptor", x: 330, z: 210, n: 3, range: 150 },
];

// ティラノの暮らす所（ごちそうの茂みを、このまわりに置く。feast.ts）
export const DANGER_SPOTS = LAYOUT.filter((g) => g.species === "trex").map((g) => ({ x: g.x, z: g.z }));

export function createHerds(scene: THREE.Scene, world: HerdWorld) {
  const herds: Herd[] = [];
  const npcs: Npc[] = [];

  async function populate() {
    const jobs: Promise<void>[] = [];
    for (const g of LAYOUT) {
      const herd = new Herd(g.species, g.x, g.z, g.range);
      herds.push(herd);
      for (let k = 0; k < g.n; k++) {
        jobs.push(
          Creature.create(g.species).then((c) => {
            // 群れの集まる所のまわりの、乾いた陸に置く
            for (let t = 0; t < 30; t++) {
              const a = Math.random() * Math.PI * 2;
              const r = 4 + Math.random() * (10 + g.n * 3) + t;
              c.pos.set(g.x + Math.cos(a) * r, g.z + Math.sin(a) * r);
              if (waterDepthAt(c.pos.x, c.pos.y) <= 0 && heightAt(c.pos.x, c.pos.y) > 0.2) break;
            }
            c.heading = Math.random() * Math.PI * 2;
            c.update(0);
            scene.add(c.object);
            const npc = new Npc(c, herd);
            herd.members.push(npc);
            npcs.push(npc);
          }),
        );
      }
    }
    await Promise.all(jobs);
  }

  return {
    herds,
    npcs,
    populate,
    creatures: () => npcs.map((n) => n.creature),
    update(dt: number, gameHours: number, focus: THREE.Vector2) {
      for (const h of herds) h.update(dt, world);
      for (const n of npcs) {
        // 遠くの恐竜（300m より先）は、ときどきしか動かさない（見えないので）
        const d = n.creature.pos.distanceTo(focus);
        if (d > 300 && Math.random() > 0.1) continue;
        n.update(d > 300 ? dt * 10 : dt, d > 300 ? gameHours * 10 : gameHours, world);
      }
    },
    npcOf: (c: Creature) => owner.get(c) ?? null,
    // 巣をねらう肉食の恐竜を1頭送る（巣にいちばん近い、まだ巣をねらっていない1頭。max m より遠ければ送らない）
    sendRaider(at: THREE.Vector2, max: number): Creature | null {
      let best: Npc | null = null;
      let bd = max;
      for (const m of npcs) {
        if (m.raid || m.creature.diet !== "carnivore" || m.dead) continue;
        const d = m.creature.pos.distanceTo(at);
        if (d < bd) {
          bd = d;
          best = m;
        }
      }
      return best && best.sendToNest(at) ? best.creature : null;
    },
    // target と戦っている恐竜（いちばん近い1頭）
    foeOf(target: Creature): Npc | null {
      let best: Npc | null = null;
      for (const m of npcs) if (m.fighting === target && (!best || m.creature.pos.distanceTo(target.pos) < best.creature.pos.distanceTo(target.pos))) best = m;
      return best;
    },
    // 自分の恐竜が倒れた: 戦っていた恐竜を、全部帰す
    stopFightsWith(target: Creature) {
      for (const m of npcs) if (m.fighting === target) m.afterWin();
    },
    // 巣の時間が終わった: 巣をねらっている恐竜を帰す
    callOffRaids() {
      for (const m of npcs) if (m.raid) m.giveUpRaid();
    },
    // 草食の自分が鳴いた: 声は肉食の恐竜にも聞こえる（140m 以内）。聞いた頭数を返す
    lureHunters(player: Creature): number {
      let n = 0;
      for (const m of npcs) {
        if (m.creature.diet !== "carnivore" || m.dead || m.creature.pos.distanceTo(player.pos) > 140) continue;
        m.lure();
        n++;
      }
      return n;
    },
    // 自分の恐竜が鳴いた: 同じ種の群れ（150m 以内）が鳴き返し、しばらくついて来る
    playerCalled(player: Creature): number {
      let heard = 0;
      for (const h of herds) {
        if (h.species !== player.species) continue;
        const near = h.members.filter((m) => !m.dead && m.creature.pos.distanceTo(player.pos) < 150);
        if (!near.length) continue;
        h.followLeft = 90;
        near.forEach((m, i) => m.hear(0.9 + i * 0.5 + Math.random() * 0.4, player.pos));
        heard += near.length;
      }
      return heard;
    },
  };
}
