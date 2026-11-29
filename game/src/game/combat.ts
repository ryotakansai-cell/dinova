// 戦う（2026-11-29）。オーナー「学びより遊びにシフトしよう。戦う要素を足して。遊んで楽しいを第一に」。
// 種ごとに技が1つずつある。数字は全部、遊んで気持ちよくするためのゲームの目安（研究の値ではない）。
//   ティラノ        … かみつき（前。気づかれる前の不意打ちは 1.6倍）
//   トリケラトプス  … 角で突く（前。走りながら当てると突進で 1.8倍、相手をはね飛ばす）
//   アンキロサウルス … しっぽのこん棒（うしろと横。当たると相手がひるんで止まる）
//   エドモントサウルス … しっぽで払う（うしろと横。弱いが、相手を押し返す）
//   オルニトミムス  … けり（前。弱い。この種は逃げるのが本業）
// 体力（hp）は 0〜1。ダメージは「技の強さ ×（自分の体長 ÷ 相手の体長）^0.8」。大きな相手ほど、何回も当てないと倒せない

import * as THREE from "three";
import type { SpeciesId } from "../dinos";
import type { Creature } from "./creature";

export type Arc = "front" | "rear";
export type Move = { name: string; power: number; arc: Arc; reach: number; stun?: number; push?: number; charge?: number };

export const MOVES: Partial<Record<SpeciesId, Move>> = {
  trex: { name: "かみつく", power: 0.45, arc: "front", reach: 0.12, push: 0.6 },
  triceratops: { name: "角で突く", power: 0.3, arc: "front", reach: 0.14, push: 1.2, charge: 1.8 },
  ankylosaurus: { name: "しっぽのこん棒", power: 0.5, arc: "rear", reach: 0.28, stun: 1.1, push: 1 },
  edmontosaurus: { name: "しっぽで払う", power: 0.14, arc: "rear", reach: 0.22, push: 1.8 },
  ornithomimus: { name: "けり", power: 0.16, arc: "front", reach: 0.12, push: 0.8 },
  // 走りながら当てると、とびかかる（1.6倍）。1回は弱いが、群れで何度も当てる
  dakotaraptor: { name: "かぎ爪でとびかかる", power: 0.3, arc: "front", reach: 0.18, push: 0.6, charge: 1.6 },
};
const FALLBACK: Move = { name: "体当たり", power: 0.2, arc: "front", reach: 0.12, push: 1 };
export const moveOf = (id: SpeciesId): Move => MOVES[id] ?? FALLBACK;

export const ATTACK_COOL = 1.0; // 技を出してから、次に出せるまでの秒
export const ATTACK_STAMINA = 0.1; // 1回で使う走る力
export const REGEN_DELAY = 6; // 最後に当てられてから、体力が戻り始めるまでの秒
export const REGEN = 0.025; // 1秒に戻る体力

// 点 p と、恐竜 c の体（頭からしっぽまでの線分）の距離
export function bodyDist(c: Creature, p: THREE.Vector2): number {
  const hx = Math.sin(c.heading) * c.length * 0.45;
  const hz = Math.cos(c.heading) * c.length * 0.45;
  const t = Math.max(-1, Math.min(1, ((p.x - c.pos.x) * hx + (p.y - c.pos.y) * hz) / (hx * hx + hz * hz)));
  return Math.hypot(p.x - c.pos.x - hx * t, p.y - c.pos.y - hz * t);
}

const hitPoint = new THREE.Vector2();
// 技の当たる所（前の技は口の先、うしろの技はしっぽの先のあたり）
export function strikePoint(a: Creature, move: Move, out = hitPoint): THREE.Vector2 {
  const s = move.arc === "front" ? 0.5 : -0.5;
  return out.set(a.pos.x + Math.sin(a.heading) * a.length * s, a.pos.y + Math.cos(a.heading) * a.length * s);
}

// 技が target に届くか（届く距離は、自分の体の大きさと相手の太さで決まる）。
// slack は おまけの距離（m）。自分の恐竜の技は少し遠くまで届くようにする（大きなティラノの口の方が先に届いて、角が一度も当たらなかった）
export function inReach(a: Creature, move: Move, target: Creature, slack = 0): boolean {
  const p = strikePoint(a, move);
  return bodyDist(target, p) < a.length * move.reach + target.length * 0.1 + 1.2 + slack;
}
export const PLAYER_SLACK = 2.5;
// 自分が受けるダメージの倍率（主人公が戦えるように。1 だと、トリケラトプスの大人がティラノに2回かまれて倒れた）
export const TAKEN = 0.45;
// まわりの恐竜が技を出す前の「ため」（秒）。この間に下がれば、よけられる
export const WINDUP = 0.5;

// ダメージの大きさ
export function damageOf(a: Creature, move: Move, target: Creature, opts: { charging?: boolean; ambush?: boolean } = {}): number {
  let d = move.power * Math.pow(a.length / Math.max(0.5, target.length), 0.8);
  if (opts.charging && move.charge) d *= move.charge;
  if (opts.ambush) d *= 1.6;
  return Math.min(1.5, Math.max(0.04, d));
}

// 相手を押し返す速さ（当たった向きへ。creature.ts の knock に足すと、少しずつ弱まりながら 速さ÷6 m ほど動く）。
// すぐに位置を変えると瞬間移動に見えるので、速さとして渡す
export function pushVector(a: Creature, target: Creature, move: Move, out: THREE.Vector2): THREE.Vector2 {
  out.subVectors(target.pos, a.pos);
  if (out.lengthSq() < 1e-4) out.set(Math.sin(a.heading), Math.cos(a.heading));
  out.normalize().multiplyScalar((move.push ?? 0.8) * Math.sqrt(a.length / Math.max(1, target.length)) * 12);
  return out;
}
