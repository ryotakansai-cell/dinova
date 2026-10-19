// 空を飛ぶ生き物（翼竜のプテラノドン）。地面を歩く恐竜（dinos.ts）とは動き方がまったく違うので、別のファイルにした。
// 柵の区画には入らず、パークの空を自由に飛ぶ（翼竜を囲うには、将来「鳥かごのような囲い」が要る。docs/pteranodon.md）。
//
// 飛び方: ふだんは翼をほぼ止めた滑空で、空に大きな輪を描く（上昇気流に乗って高さを保つ、という考え）。
// ときどき別の場所へ渡り、ときどき池の上を低く飛ぶ。上がるときと、ときどき気まぐれに、羽ばたく。
// 曲がるときは、本物の飛ぶ生き物と同じように体を内側へ傾ける。傾きは速さと曲がり方から計算する（下の bankFor）。

import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/addons/loaders/GLTFLoader.js";
import * as SkeletonUtils from "three/addons/utils/SkeletonUtils.js";
import type { Flora } from "./flora";
import { HALF } from "./grid";
import { heightAt } from "./terrain";
import { pondSpots } from "./water";

export type FlyerSpeciesId = "pteranodon";

type FlyerSpecies = {
  name: string;
  url: string;
  // 翼幅（m）。プテラノドンの大人のオスは平均約 5.6m、大きいもので 7m 余り（Bennett 1994・Witton & Habib 2010。docs/pteranodon.md）。
  // 6m にした。モデルは翼幅およそ 1.16 で作ってあるので、読み込んだときに測って倍率を決める
  wingspan: number;
  // 滑空の速さ（m/秒）。翼幅 6m のときの翼の面積 4.7m²（モデルの真上からの影の面積）・体重 20〜35kg で、
  // 失速しない速さを計算すると約 6〜8m/秒（揚力の係数を 1.5 と仮定。docs/pteranodon.md）。それより少し速くした
  speed: number;
};

export const FLYER_SPECIES: Record<FlyerSpeciesId, FlyerSpecies> = {
  pteranodon: { name: "プテラノドン", url: "/models/pteranodon.glb", wingspan: 6, speed: 9 },
};

const G = 9.81;
// 体の傾きの上限（ラジアン）。35°で、速さ 9m/秒なら いちばん小さく回れる輪の半径は約 12m
const MAX_BANK = THREE.MathUtils.degToRad(35);
// 地面・木・岩のてっぺんから、これより下には下りない（m）。翼の先は羽ばたきで体から上下に約 1.2m 動くので、その分も含めた
const CLEARANCE = 4;
// 池の上を飛ぶ高さ（水面から、m）。魚を食べていたので水の上を飛ぶ姿を見せたい。ただ、水面をかすめて魚をすくう飛び方を
// したかどうかは確かめていない（英語版 Wikipedia は否定的な考えを紹介しているが、元の論文は読めていない）ので、水面すれすれにはしない
const POND_ALT = 6;
// 地図の端からこれより内側を飛ぶ（m）。翼の半分（3m）と、曲がり始めてから向きを変えるまでの分
const EDGE = 16;
// 羽ばたいて上がる速さと、滑空で下りる速さの上限（m/秒）
const CLIMB = 1.6;
const SINK = 2.5;
// 池へ下りる角度と、池から抜けて上がる角度（高さ ÷ 進む距離）。滑空で下りる SINK ÷ 速さ、羽ばたいて上がる CLIMB ÷ 速さより少しゆるく
const DESCENT = 0.25;
const ASCENT = 0.15;
// 池のまわりの木を調べる距離と、池の出口の距離（池の真ん中から、m）
const POND_RUN = 60;
// 池の入り口の距離（m）。入り口の高さは「池の上の高さ + (この距離 - 8) × DESCENT」で、池の上より約 23m 高い。
// 60m にしたときは、入り口が池の上より 13m しか高くなく、高く飛んで来て入り口で下りきれなかった。入り口のまわりを
// 回って下りようとしても、まわりの背の高い木（20m 余り）に下りるのを止められた（2026-10-20 に確かめた）
const POND_ENTRY = 100;
// 池の上の高さが、水面からこれより高くなる池（まわりの木が高く、低く入れない池）には行かない（m）
const POND_MAX = 12;

// 輪を描く・渡る・池の上を飛ぶ、の3つの予定
type Plan =
  | { kind: "circle"; cx: number; cz: number; r: number; dir: 1 | -1; alt: number; until: number }
  | { kind: "go"; x: number; z: number; alt: number }
  // 池: 入り口（ex, ez）まで行き、池の真ん中（x, z）を通って、反対側へ抜ける。dx, dz は抜ける向き、low は池の上の高さ
  | { kind: "pond"; x: number; z: number; ex: number; ez: number; dx: number; dz: number; low: number; run: boolean; until: number };

const loader = new GLTFLoader();
const cache = new Map<FlyerSpeciesId, Promise<{ gltf: GLTF; scale: number }>>();
function loadSpecies(id: FlyerSpeciesId) {
  if (!cache.has(id)) {
    cache.set(
      id,
      loader.loadAsync(FLYER_SPECIES[id].url).then((gltf) => {
        // 休みの姿勢（翼を広げた形）の横幅を測って、翼幅（m）になる倍率を出す
        const span = new THREE.Box3().setFromObject(gltf.scene).getSize(new THREE.Vector3()).x;
        return { gltf, scale: FLYER_SPECIES[id].wingspan / span };
      }),
    );
  }
  return cache.get(id)!;
}

// 飛ぶときの周りの様子（下にある地面・木の高さ）。main.ts から渡す。version は柵の番号（FenceSystem.version）で、
// 柵が変わると柵のそばの木が取り除かれるので、池のまわりを調べ直す合図に使う
export type Sky = { flora: Flora; version: number };

// (x, z) の真下で、これより低く飛んではいけない高さ（地面か木のてっぺん + CLEARANCE）。翼の半分の幅の中の木を数える
function floorAt(sky: Sky, x: number, z: number, wingspan: number): number {
  return Math.max(heightAt(x, z), sky.flora.topNear(x, z, wingspan / 2)) + CLEARANCE;
}

// 速さ v で、1秒に omega（ラジアン）向きを変えるときの体の傾き。横すべりせずに曲がるには、
// 傾けた翼の力の横向きの分が、曲がるのに要る力（遠心力と釣り合う力）と等しくなる: tan(傾き) = v × omega ÷ g
function bankFor(v: number, omega: number): number {
  return Math.atan((v * omega) / G);
}

// 池ごとの「いちばん低く飛べる向きと高さ」。1つの池を調べるのに木の高さを約 400 か所見る（約 8ms）ので、
// 毎回は調べずためておく。柵を置くと柵のそばの木が取り除かれて池のまわりが開けるので、柵が変わったら調べ直す
const pondLines = new Map<string, { version: number; line: { low: number; a: number } | null }>();
function bestPondLine(sky: Sky, pond: { x: number; z: number; r: number; surface: number }, wingspan: number) {
  const key = `${pond.x},${pond.z}`;
  const hit = pondLines.get(key);
  if (hit && hit.version === sky.version) return hit.line;
  const lim = HALF - EDGE;
  let best: { low: number; a: number } | null = null;
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2;
    const ux = Math.sin(a);
    const uz = Math.cos(a);
    // 入り口と出口が地図の中に入る向きだけ
    if (Math.abs(pond.x - ux * POND_ENTRY) > lim || Math.abs(pond.z - uz * POND_ENTRY) > lim) continue;
    if (Math.abs(pond.x + ux * POND_RUN) > lim || Math.abs(pond.z + uz * POND_RUN) > lim) continue;
    // 入る側は DESCENT の角度で下りられて、抜ける側は ASCENT の角度で上がれる高さでなければならない
    let low = pond.surface + POND_ALT;
    for (let d = 0; d <= POND_RUN; d += 5) {
      const slack = Math.max(0, d - pond.r);
      low = Math.max(low, floorAt(sky, pond.x - ux * d, pond.z - uz * d, wingspan) - slack * DESCENT);
      low = Math.max(low, floorAt(sky, pond.x + ux * d, pond.z + uz * d, wingspan) - slack * ASCENT);
    }
    if (!best || low < best.low) best = { low, a };
  }
  pondLines.set(key, { version: sky.version, line: best });
  return best;
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const angleDiff = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export class Flyer {
  readonly species: FlyerSpeciesId;
  readonly object: THREE.Object3D;
  private mixer: THREE.AnimationMixer;
  private actions: Record<"Glide" | "Flap" | "TurnL" | "TurnR", THREE.AnimationAction>;
  // 動きの重み（0〜1）。急に切り替えると翼の姿勢が飛ぶので、少しずつ目標へ近づける
  private weights = { Glide: 1, Flap: 0, TurnL: 0, TurnR: 0 };
  private heading: number; // 向き（ラジアン。+Z が 0、+X の向きへ回ると増える＝左へ曲がる）
  private bank = 0;
  private plan: Plan;
  private time = 0;
  // 気まぐれな羽ばたき: 次の羽ばたきまでの時間と、今の羽ばたきの残り時間（秒）
  private nextFlap = rand(8, 20);
  private flapLeft = 0;
  // この先の下りてはいけない高さ（下の update）。木の高さを調べるのは1回 約 0.02ms かかり、毎フレーム7か所調べると
  // 1頭 0.3ms になったので、0.2 秒（進む距離 約 2m）ごとに調べ直す
  private aheadFloor = -Infinity;
  private aheadTimer = 0;
  // 今いる所の下りてはいけない高さ（前のフレームで、進んだあとに調べた値）
  private floorHere = -Infinity;
  private wingspan: number;
  private sky: Sky;
  // 確かめ用: 地面・木のてっぺんとの間が CLEARANCE より狭くなったフレームの数、いちばん近づいた距離（m）、
  // 地図の端の守りが働いた回数
  stats = { intoMargin: 0, minClearance: Infinity, outside: 0 };

  constructor(species: FlyerSpeciesId, gltf: GLTF, scale: number, x: number, z: number, sky: Sky) {
    this.species = species;
    this.wingspan = FLYER_SPECIES[species].wingspan;
    this.sky = sky;
    this.object = SkeletonUtils.clone(gltf.scene);
    this.object.scale.setScalar(scale);
    this.object.traverse((o) => {
      o.castShadow = true;
      // 骨で動く形は、休みの姿勢の箱で「画面の外か」を判断され、羽ばたくと翼の先が消えることがあるので、判断をやめる
      o.frustumCulled = false;
    });
    // 向き（y）→ 上下の傾き（x）→ 左右の傾き（z）の順にかける
    this.object.rotation.order = "YXZ";
    this.heading = Math.random() * Math.PI * 2;
    const y = Math.max(floorAt(sky, x, z, this.wingspan), heightAt(x, z) + 25);
    this.object.position.set(x, y, z);
    this.mixer = new THREE.AnimationMixer(this.object);
    const clip = (name: string) => {
      const c = gltf.animations.find((a) => a.name === name);
      if (!c) throw new Error(`no clip ${name}`);
      const a = this.mixer.clipAction(c);
      a.play();
      // 羽ばたきだけ、何頭いても同じ拍子にならないよう、始める位置をずらす
      a.time = Math.random() * c.duration;
      return a;
    };
    this.actions = { Glide: clip("Glide"), Flap: clip("Flap"), TurnL: clip("TurnL"), TurnR: clip("TurnR") };
    this.plan = this.circleHere();
    this.applyWeights();
  }

  static async create(species: FlyerSpeciesId, x: number, z: number, sky: Sky): Promise<Flyer> {
    const { gltf, scale } = await loadSpecies(species);
    return new Flyer(species, gltf, scale, x, z, sky);
  }

  // 今いる所の近くで輪を描く予定
  private circleHere(): Plan {
    const r = rand(22, 40);
    const p = this.object.position;
    // 輪の中心は、今の向きの横（曲がる側）に置くと、そのまま輪に入れる
    const dir: 1 | -1 = Math.random() < 0.5 ? 1 : -1;
    const side = this.heading + (dir * Math.PI) / 2;
    const lim = HALF - EDGE - r;
    const cx = THREE.MathUtils.clamp(p.x + Math.sin(side) * r, -lim, lim);
    const cz = THREE.MathUtils.clamp(p.z + Math.cos(side) * r, -lim, lim);
    return { kind: "circle", cx, cz, r, dir, alt: rand(26, 42), until: this.time + rand(18, 40) };
  }

  // 池の上を低く飛ぶ予定を作る。池のまわりは背の高い木（20m 余り）に囲まれていることが多いので、
  // 池ごとに 16 の向きから入る道を調べ、木を避けていちばん低く飛べる向きを選ぶ（bestPondLine）。
  // 低く飛べる池（水面から POND_MAX m 以内）の中から1つを選ぶ。どこも無ければ null
  private pondPlan(): Plan | null {
    const ponds = pondSpots().filter((pond) => {
      const line = bestPondLine(this.sky, pond, this.wingspan);
      return line && line.low <= pond.surface + POND_MAX;
    });
    if (!ponds.length) return null;
    const pond = ponds[Math.floor(Math.random() * ponds.length)];
    const best = bestPondLine(this.sky, pond, this.wingspan)!;
    const ux = Math.sin(best.a);
    const uz = Math.cos(best.a);
    return {
      kind: "pond", x: pond.x, z: pond.z, ex: pond.x - ux * POND_ENTRY, ez: pond.z - uz * POND_ENTRY, dx: ux, dz: uz,
      low: best.low, run: false, until: this.time + 90,
    };
  }

  // 輪を描き終えたら、次の予定を決める: 池の上を低く飛ぶ（3割）か、別の場所へ渡る
  private nextPlan(): Plan {
    if (Math.random() < 0.3) {
      const plan = this.pondPlan();
      if (plan) return plan;
    }
    const lim = HALF - EDGE - 40;
    return { kind: "go", x: rand(-lim, lim), z: rand(-lim, lim), alt: rand(28, 40) };
  }

  // 予定から、今向かう点（x, z）と、飛びたい高さを決める
  private steer(): { x: number; z: number; alt: number } {
    const p = this.object.position;
    const plan = this.plan;
    if (plan.kind === "circle") {
      // 輪の上で、今の位置より少し先（約 40° 先）の点を目指すと、なめらかに輪をたどる
      const a = Math.atan2(p.x - plan.cx, p.z - plan.cz) + plan.dir * 0.7;
      return { x: plan.cx + Math.sin(a) * plan.r, z: plan.cz + Math.cos(a) * plan.r, alt: plan.alt };
    }
    if (plan.kind === "go") return { x: plan.x, z: plan.z, alt: plan.alt };
    // 池: まず入り口へ（高さは今のまま）。入り口からは、池を通る線の上で少し先の点を目指し、
    // 池の真ん中からの距離に合わせて、入る側は DESCENT、抜ける側は ASCENT の角度の高さにする
    if (!plan.run) return { x: plan.ex, z: plan.ez, alt: plan.low + (POND_ENTRY - 8) * DESCENT };
    const along = (p.x - plan.x) * plan.dx + (p.z - plan.z) * plan.dz; // 池の真ん中より先なら +
    // 高さは少し先（10m 先）の所の値にする。下りるのが追いつかず、池の上で高すぎたため
    const slack = Math.max(0, Math.abs(along + (along < 0 ? 10 : 0)) - 8);
    const alt = plan.low + slack * (along < 0 ? DESCENT : ASCENT);
    return { x: plan.x + plan.dx * (along + 25), z: plan.z + plan.dz * (along + 25), alt };
  }

  update(dt: number, sky: Sky) {
    this.sky = sky; // 柵の番号が変わっていることがあるので、毎回新しい方を使う
    this.time += dt;
    this.mixer.update(dt);
    const p = this.object.position;
    const v = FLYER_SPECIES[this.species].speed;

    // --- 予定を進める
    const plan = this.plan;
    if (plan.kind === "circle" && this.time > plan.until) this.plan = this.nextPlan();
    else if (plan.kind === "go" && Math.hypot(plan.x - p.x, plan.z - p.z) < 15) this.plan = this.circleHere();
    else if (plan.kind === "pond") {
      const along = (p.x - plan.x) * plan.dx + (p.z - plan.z) * plan.dz;
      if (!plan.run && Math.hypot(plan.ex - p.x, plan.ez - p.z) < 14) plan.run = true;
      // 池を抜けて出口まで来たら、そこで輪を描く
      else if (plan.run && along > POND_RUN - 5) this.plan = this.circleHere();
      // 入り口でうまく向きを合わせられず回り続けることがあるので、時間でも区切る
      else if (this.time > plan.until) this.plan = this.circleHere();
    }

    // --- 向き: 目指す点の方へ、体の傾きの上限で曲がれる速さまで
    let goal = this.steer();
    // 地図の端に近づいたら、真ん中へ戻る（予定より優先する）。ただし池へ向かう・池を通る途中は除く。入り口と出口は
    // 地図の中にあると確かめてあり、ここで予定を変えると、入り口で向きを変えたとたんに「渡る」になって、池の上を
    // 通らなかったため（2026-10-20）。入り口を少し行きすぎても、下の「地図の外へは出ない」守りがある
    const ahead = { x: p.x + Math.sin(this.heading) * 25, z: p.z + Math.cos(this.heading) * 25 };
    if (this.plan.kind !== "pond" && (Math.abs(ahead.x) > HALF - EDGE || Math.abs(ahead.z) > HALF - EDGE)) {
      goal = { x: 0, z: 0, alt: goal.alt };
      if (this.plan.kind !== "go") this.plan = { kind: "go", x: rand(-40, 40), z: rand(-40, 40), alt: rand(28, 40) };
    }
    const want = Math.atan2(goal.x - p.x, goal.z - p.z);
    const maxTurn = (G * Math.tan(MAX_BANK)) / v;
    // ずれが大きいほど強く曲がる（ずれ 1 ラジアンで いっぱいに曲がる）
    const omega = THREE.MathUtils.clamp(angleDiff(want - this.heading) * 1.2, -maxTurn, maxTurn);
    this.heading += omega * dt;

    // --- 高さ: 今いる所と、この先 10〜60m の所の、下りてはいけない高さを見る（木の多い所へ入る前に上がり始める）。
    // 先の所は、そこへ着くまでに羽ばたいて上がれる分（ASCENT × 距離）を引いてよい。引かないと、遠くの木のために
    // ずっと高く飛ぶことになり、池の上へ下りられない
    this.aheadTimer -= dt;
    if (this.aheadTimer <= 0) {
      this.aheadTimer = 0.2;
      this.aheadFloor = -Infinity;
      for (let s = 10; s <= 60; s += 10) {
        const ahead = floorAt(sky, p.x + Math.sin(this.heading) * s, p.z + Math.cos(this.heading) * s, this.wingspan);
        // 調べ直すまでの 0.2 秒に近づく分（約 2m）も見込んで、少し手前の値にする
        this.aheadFloor = Math.max(this.aheadFloor, ahead - (s - 2) * ASCENT);
      }
    }
    const target = Math.max(goal.alt, this.aheadFloor, this.floorHere);
    const dy = target - p.y;
    // 下で上がるべき高さが大きいとき、または気まぐれの羽ばたきの間は、羽ばたいて上がる
    this.nextFlap -= dt;
    if (this.nextFlap <= 0) {
      this.flapLeft = rand(2, 4); // 2〜4 回（1回 1秒）
      this.nextFlap = rand(12, 30);
    }
    this.flapLeft -= dt;
    const flapping = dy > 0.5 || this.flapLeft > 0;
    // 上がるのは羽ばたいている間だけ。滑空では上がらず、高さを保つか下りる（輪を描いて高さを保つのは、上昇気流に乗っているという設定）
    const vy = THREE.MathUtils.clamp(dy * 1.5, -SINK, flapping ? CLIMB : 0);
    p.y += vy * dt;

    // --- 前へ進む。地図の外へは出ない（最後の守り）
    p.x += Math.sin(this.heading) * v * dt;
    p.z += Math.cos(this.heading) * v * dt;
    const lim = HALF - 4;
    if (Math.abs(p.x) > lim || Math.abs(p.z) > lim) {
      this.stats.outside++;
      p.x = THREE.MathUtils.clamp(p.x, -lim, lim);
      p.z = THREE.MathUtils.clamp(p.z, -lim, lim);
    }
    // 上がるのが間に合わないときの最後の守り: 進んだ先の、地面・木のてっぺんから CLEARANCE の半分より下には入らない
    // （進む前の場所で守ると、進んだ先に背の高い木があったときに、1.3m 木の中へ入った。2026-10-20 に確かめた）
    this.floorHere = floorAt(sky, p.x, p.z, this.wingspan);
    p.y = Math.max(p.y, this.floorHere - CLEARANCE * 0.5);

    // --- 体の向きと傾き。傾きは急に変えず、1秒に約 60° まで
    const bankTarget = bankFor(v, omega);
    this.bank += THREE.MathUtils.clamp(bankTarget - this.bank, -dt, dt);
    this.object.rotation.set(-Math.atan2(vy, v), this.heading, -this.bank);

    // --- 動きの重み: 羽ばたく間は羽ばたき、ほかは滑空と旋回を、曲がり方に合わせて混ぜる
    const turn = THREE.MathUtils.clamp(omega / maxTurn, -1, 1);
    const targetW = flapping
      ? { Glide: 0, Flap: 1, TurnL: 0, TurnR: 0 }
      : { Glide: 1 - Math.abs(turn), Flap: 0, TurnL: Math.max(0, turn), TurnR: Math.max(0, -turn) };
    for (const k of Object.keys(this.weights) as (keyof typeof this.weights)[]) {
      this.weights[k] += THREE.MathUtils.clamp(targetW[k] - this.weights[k], -dt * 3, dt * 3);
    }
    this.applyWeights();

    // --- 確かめ用の記録: 地面・木のてっぺんとの距離（翼の半分の幅の中）
    const clearance = p.y - (this.floorHere - CLEARANCE);
    this.stats.minClearance = Math.min(this.stats.minClearance, clearance);
    if (clearance < CLEARANCE - 0.01) this.stats.intoMargin++;
  }

  private applyWeights() {
    for (const [k, a] of Object.entries(this.actions)) a.setEffectiveWeight(this.weights[k as keyof typeof this.weights]);
  }

  // 確かめ用: 今の予定の種類
  get planKind(): Plan["kind"] {
    return this.plan.kind;
  }
}
