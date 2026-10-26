// お客さん（2026-10-26。docs/guests.md）。入口のゲートから来て、道を歩いて恐竜を見て、帰るときに満足したぶんお土産を買う。
// 人形はインスタンス描画（同じ形をまとめて1回で描く）。60人いても描画命令は3回
// 頭の上の「+💰20」「🤩」などの文字は HTML で出す（文字がくっきり読めて、作るのも簡単なため）

import * as THREE from "three";
import { GUESTS, SPECIES_ECONOMY } from "../data/economy";
import { SPECIES, type Dino, type SpeciesId } from "../dinos";
import type { Flora } from "../flora";
import { cellAt, cellCenter, cellKey, type Cell } from "../grid";
import { heightAt } from "../terrain";
import { DECK_Y, GATE, type Park } from "./park";

type Seen = { drink: boolean; eat: boolean; close: boolean };
type Guest = {
  pos: THREE.Vector3;
  heading: number;
  speed: number;
  // マスの真ん中からのずれ（みんなが1列に並んで歩かないように）
  ox: number;
  oz: number;
  route: Cell[];
  routeVersion: number;
  dest: Cell | null;
  wait: number;
  stopsLeft: number;
  leaving: boolean;
  visited: Set<string>;
  seen: Map<SpeciesId, Seen>;
  sad: boolean;
  scan: number;
  phase: number; // 歩くときの上下の揺れ
  lift: number; // 観察台の上にいるときの高さ（0〜DECK_Y。少しずつ上がる）
};

export type GuestResult = {
  satisfaction: number;
  shop: number;
  voice: string; // お客さんの声（左上に出す）
  face: string;
};

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T>(list: T[]): T => list[Math.floor(Math.random() * list.length)];

// 満足（0〜1）と、お客さんの声。何を見たかだけで決める（研究どおりの暮らしを見られるほど喜ぶ）
export function judge(seen: Map<SpeciesId, Seen>, sad: boolean): GuestResult {
  const S = GUESTS.satisfaction;
  let sat: number = S.base;
  const all = [...seen.values()];
  for (const id of seen.keys()) sat += SPECIES_ECONOMY[id].appeal;
  if (all.some((s) => s.drink)) sat += S.drink;
  if (all.some((s) => s.eat)) sat += S.eat;
  if (all.some((s) => s.close)) sat += S.close;
  if (sad) sat += S.sad;
  sat = Math.max(0, Math.min(1, sat));
  // 声は、いちばん見どころの大きい種と、そのとき見た様子から作る（なぜ喜んだかが分かるように）
  let voice: string;
  if (!seen.size) voice = "恐竜が見えなかった…";
  else {
    const [top, s] = [...seen].sort((a, b) => SPECIES_ECONOMY[b[0]].appeal - SPECIES_ECONOMY[a[0]].appeal)[0];
    const name = SPECIES[top].name;
    const drinker = [...seen].find(([, v]) => v.drink);
    const first = drinker ? `${SPECIES[drinker[0]].name}が水を飲んでた！` : s.eat ? `${name}が食べてた！` : `${name}を見た！`;
    const second = seen.size >= 2 ? `${seen.size}種類も見られた` : all.some((v) => v.close) ? "近くで見られた" : "";
    voice = [first, second].filter(Boolean).join(" ");
  }
  if (sad) voice += "（元気の無い恐竜がいた…）";
  const face = sat >= 0.6 ? "😊" : sat >= 0.3 ? "🙂" : "😞";
  return { satisfaction: sat, shop: Math.round(GUESTS.shopMax * sat), voice, face };
}

export type Guests = ReturnType<typeof createGuests>;

export function createGuests(o: {
  scene: THREE.Scene;
  camera: THREE.Camera;
  park: Park;
  flora: Flora;
  dinos: Dino[];
  genki(d: Dino): number;
  // 入ってきた（入場料を払う）・帰った（お土産を買う）
  onEnter(at: THREE.Vector3): void;
  onLeave(r: GuestResult, at: THREE.Vector3): void;
}) {
  const guests: Guest[] = [];
  const MAX = GUESTS.capacity.max;

  // --- 人形: 足（ズボン）・体（服）・頭。インスタンスごとに色を変える
  const legs = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.17, 0.14, 0.85, 6).translate(0, 0.42, 0), new THREE.MeshStandardMaterial({ roughness: 0.9 }), MAX);
  const body = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.2, 0.25, 0.7, 8).translate(0, 1.18, 0), new THREE.MeshStandardMaterial({ roughness: 0.8 }), MAX);
  const head = new THREE.InstancedMesh(new THREE.SphereGeometry(0.15, 10, 8).translate(0, 1.68, 0), new THREE.MeshStandardMaterial({ roughness: 0.7 }), MAX);
  const SHIRTS = [0xe8553e, 0xf2b134, 0x3f8fd8, 0xf4f1e8, 0x5cb85c, 0xd35fa0, 0xff8c42, 0x2e4a7d];
  const PANTS = [0x2d3a4a, 0x4a3b2b, 0x3b3b3b, 0x6b5a45];
  const SKIN = [0xf1c9a5, 0xd9a47a, 0xa86f4c, 0x6e4a32];
  const col = new THREE.Color();
  for (let k = 0; k < MAX; k++) {
    body.setColorAt(k, col.set(SHIRTS[k % SHIRTS.length]));
    legs.setColorAt(k, col.set(PANTS[(k * 3) % PANTS.length]));
    head.setColorAt(k, col.set(SKIN[(k * 5) % SKIN.length]));
  }
  for (const m of [legs, body, head]) {
    m.count = 0;
    m.castShadow = true;
    // 人は小さく、画面の外かどうかの判定（範囲）を毎回計算し直すと重いので、判定しない
    m.frustumCulled = false;
    o.scene.add(m);
  }

  // --- 頭の上の文字（HTML）
  const layer = document.createElement("div");
  layer.id = "float-labels";
  document.body.appendChild(layer);
  type Label = { el: HTMLDivElement; pos: THREE.Vector3; life: number; max: number };
  const labels: Label[] = [];
  const v = new THREE.Vector3();
  function float(text: string, at: THREE.Vector3, kind: "money" | "react" = "react") {
    // 一度に出すのは 16個まで（多すぎると読めず、重くもなるため）
    if (labels.length >= 16) return;
    const el = document.createElement("div");
    el.className = `flabel ${kind}`;
    el.textContent = text;
    layer.appendChild(el);
    labels.push({ el, pos: at.clone(), life: kind === "money" ? 2.2 : 1.6, max: kind === "money" ? 2.2 : 1.6 });
  }
  function updateLabels(dt: number) {
    for (let k = labels.length - 1; k >= 0; k--) {
      const l = labels[k];
      l.life -= dt;
      if (l.life <= 0) {
        l.el.remove();
        labels.splice(k, 1);
        continue;
      }
      // 少しずつ上へのぼりながら消える
      l.pos.y += dt * 1.2;
      v.copy(l.pos).project(o.camera);
      const visible = v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1;
      l.el.style.display = visible ? "" : "none";
      if (!visible) continue;
      l.el.style.transform = `translate(${((v.x + 1) / 2) * innerWidth}px, ${((1 - v.y) / 2) * innerHeight}px) translate(-50%, -100%)`;
      l.el.style.opacity = String(Math.min(1, l.life / (l.max * 0.35)));
    }
  }

  // --- 道のり（ゲートから道のマスをたどる幅優先探索）
  function route(from: Cell, to: Cell): Cell[] {
    const prev = new Map<string, Cell | null>([[cellKey(from), null]]);
    const queue: Cell[] = [from];
    for (let q = 0; q < queue.length; q++) {
      const c = queue[q];
      if (c.i === to.i && c.j === to.j) break;
      for (const n of o.park.walkNeighbors(c)) {
        if (prev.has(cellKey(n))) continue;
        prev.set(cellKey(n), c);
        queue.push(n);
      }
    }
    if (!prev.has(cellKey(to))) return [];
    const out: Cell[] = [];
    for (let c: Cell | null = to; c; c = prev.get(cellKey(c)) ?? null) out.unshift(c);
    return out.slice(1);
  }

  const here = (g: Guest): Cell | null => cellAt(g.pos.x, g.pos.z);

  // 次に行く所: まだ寄っていない観察台があれば、そちら（6割）。無ければ、道のどこか（今いる所から離れた所）
  function chooseDest(g: Guest) {
    const at = here(g);
    if (!at) return leave(g);
    const reach = [...o.park.reach.keys()];
    const lookouts = reach.filter((k) => o.park.lookouts.has(k) && !g.visited.has(k));
    let dest: string;
    if (lookouts.length && Math.random() < 0.6) dest = pick(lookouts);
    else {
      const far = reach.filter((k) => !o.park.lookouts.has(k) && k !== cellKey(at));
      if (!far.length) return leave(g);
      // 遠い所ほど選ばれやすくする（いつもゲートの近くで止まると、道を伸ばした意味が見えないため）
      const d = (k: string) => {
        const [i, j] = k.split(",").map(Number);
        return Math.abs(i - at.i) + Math.abs(j - at.j);
      };
      const total = far.reduce((s, k) => s + d(k), 0);
      let r = Math.random() * total;
      dest = far.find((k) => (r -= d(k)) <= 0) ?? far[far.length - 1];
    }
    const [i, j] = dest.split(",").map(Number);
    g.dest = { i, j };
    g.route = route(at, g.dest);
    g.routeVersion = o.park.version;
    if (!g.route.length) leave(g);
  }

  function leave(g: Guest) {
    g.leaving = true;
    g.dest = GATE;
    const at = here(g);
    g.route = at ? route(at, GATE) : [];
    g.routeVersion = o.park.version;
  }

  function spawn() {
    const p = cellCenter(GATE);
    const g: Guest = {
      pos: new THREE.Vector3(p.x, heightAt(p.x, p.z), p.z + 1.5),
      heading: Math.PI,
      speed: rand(GUESTS.speed.min, GUESTS.speed.max),
      ox: rand(-1.1, 1.1),
      oz: rand(-1.1, 1.1),
      route: [],
      routeVersion: -1,
      dest: null,
      wait: 0,
      stopsLeft: Math.round(rand(GUESTS.stops.min, GUESTS.stops.max)),
      leaving: false,
      visited: new Set(),
      seen: new Map(),
      sad: false,
      scan: Math.random(),
      phase: Math.random() * 6,
      lift: 0,
    };
    guests.push(g);
    o.onEnter(g.pos.clone().setY(g.pos.y + 3));
    chooseDest(g);
  }

  // 恐竜までの間に、木やソテツがあって見えないか（目の高さ eye から、恐竜の体の高さまでの線の下に、植物のてっぺんが来るか）
  function blocked(from: THREE.Vector3, eye: number, d: Dino): boolean {
    const to = d.object.position;
    const len = Math.hypot(to.x - from.x, to.z - from.z);
    const dinoY = to.y + SPECIES[d.species].length * 0.2;
    const fromY = from.y + eye;
    // 自分のすぐ前と、恐竜の体の中は調べない
    const end = len - SPECIES[d.species].length * 0.4;
    for (let s = 2; s < end; s += 3) {
      const t = s / len;
      const x = from.x + (to.x - from.x) * t;
      const z = from.z + (to.z - from.z) * t;
      if (o.flora.topNear(x, z, 0) > fromY + (dinoY - fromY) * t) return true;
    }
    return false;
  }

  // まわりの恐竜を見る（1秒に1回）。初めて見た種・初めて見た様子があったら、頭の上に出して少し立ち止まる
  function look(g: Guest) {
    const onDeck = g.lift > DECK_Y * 0.8;
    const range = onDeck ? GUESTS.viewLookout : GUESTS.viewPath;
    const eye = 1.6 + g.lift;
    for (const d of o.dinos) {
      const p = d.object.position;
      const dist = Math.hypot(p.x - g.pos.x, p.z - g.pos.z);
      if (dist > range) continue;
      const act = d.activity;
      const old = g.seen.get(d.species);
      const close = dist <= GUESTS.closeView;
      const sad = o.genki(d) < GUESTS.satisfaction.sadGenki;
      // 新しく分かることが無ければ、見えるかの計算（少し重い）をしない
      const news = !old || (act === "drink" && !old.drink) || (act === "eat" && !old.eat) || (close && !old.close) || (sad && !g.sad);
      if (!news || blocked(g.pos, eye, d)) continue;
      const s = old ?? { drink: false, eat: false, close: false };
      const head = g.pos.clone().setY(g.pos.y + g.lift + 2.3);
      if (!old) float("🤩", head);
      else if (act === "drink" && !s.drink) float("💧", head);
      else if (act === "eat" && !s.eat) float("🌿", head);
      if (sad && !g.sad) float("😢", head);
      s.drink ||= act === "drink";
      s.eat ||= act === "eat";
      s.close ||= close;
      g.sad ||= sad;
      g.seen.set(d.species, s);
      // 見とれて少し立ち止まる
      if (!old) g.wait = Math.max(g.wait, 2);
    }
  }

  const tmp = new THREE.Object3D();
  function update(dt: number) {
    updateLabels(dt);
    for (let k = guests.length - 1; k >= 0; k--) {
      const g = guests[k];
      if ((g.scan -= dt) <= 0) {
        g.scan = 1;
        look(g);
      }
      // 道が変わったら、道のりを計算し直す。今いるマスが無くなった・ゲートへ戻れない人は、その場で帰ったことにする
      if (g.routeVersion !== o.park.version && g.dest) {
        const at = here(g);
        g.route = at && o.park.reach.has(cellKey(at)) ? route(at, g.dest) : [];
        g.routeVersion = o.park.version;
        if (!g.route.length && !(at && at.i === g.dest.i && at.j === g.dest.j)) {
          if (g.leaving || !at || !o.park.reach.has(cellKey(at))) {
            guests.splice(k, 1);
            continue;
          }
          leave(g);
        }
      }
      const at = here(g);
      const deck = at && o.park.isLookout(at) ? DECK_Y : 0;
      g.lift += Math.sign(deck - g.lift) * Math.min(Math.abs(deck - g.lift), dt * 2);
      if (g.wait > 0) {
        g.wait -= dt;
        continue;
      }
      if (!g.route.length) {
        // 行き先に着いた
        if (g.leaving) {
          guests.splice(k, 1);
          o.onLeave(judge(g.seen, g.sad), g.pos.clone().setY(g.pos.y + 3));
          continue;
        }
        if (g.dest) {
          // 立ち止まって見る（同じ所にもう一度来ても数える。道が短いと、行ける所がすぐ尽きるため）
          const lk = o.park.isLookout(g.dest);
          g.visited.add(cellKey(g.dest));
          g.stopsLeft--;
          const [a, b] = lk ? GUESTS.stopSec.lookout : GUESTS.stopSec.path;
          g.wait = rand(a, b);
          g.dest = null;
          continue;
        }
        if (g.stopsLeft <= 0) leave(g);
        else chooseDest(g);
        continue;
      }
      const next = g.route[0];
      const c = cellCenter(next);
      // 観察台の上では真ん中に寄る（台からはみ出さないように）
      const spread = o.park.isLookout(next) ? 0.5 : 1;
      const tx = c.x + g.ox * spread;
      const tz = c.z + g.oz * spread;
      const dx = tx - g.pos.x;
      const dz = tz - g.pos.z;
      const dist = Math.hypot(dx, dz);
      const step = g.speed * dt;
      if (dist <= step) {
        g.pos.x = tx;
        g.pos.z = tz;
        g.route.shift();
      } else {
        g.pos.x += (dx / dist) * step;
        g.pos.z += (dz / dist) * step;
        g.heading = Math.atan2(dx, dz);
        g.phase += dt * 9;
      }
      g.pos.y = heightAt(g.pos.x, g.pos.z);
    }
    // 人形の位置を写す
    const n = guests.length;
    for (let k = 0; k < n; k++) {
      const g = guests[k];
      const bob = g.wait > 0 || !g.route.length ? 0 : Math.abs(Math.sin(g.phase)) * 0.06;
      tmp.position.set(g.pos.x, g.pos.y + g.lift + bob + 0.06, g.pos.z);
      tmp.rotation.y = g.heading;
      tmp.updateMatrix();
      for (const m of [legs, body, head]) m.setMatrixAt(k, tmp.matrix);
    }
    for (const m of [legs, body, head]) {
      m.count = n;
      m.instanceMatrix.needsUpdate = true;
    }
  }

  return {
    get count() {
      return guests.length;
    },
    spawn,
    update,
    float,
    clear() {
      guests.length = 0;
      for (const m of [legs, body, head]) m.count = 0;
      for (const l of labels) l.el.remove();
      labels.length = 0;
    },
    setVisible(vis: boolean) {
      for (const m of [legs, body, head]) m.visible = vis;
      layer.hidden = !vis;
    },
    // 確かめ用（JS から中身を読む）
    list: guests,
  };
}
