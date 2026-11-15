// うしろから見るカメラ（2026-11-15）。試作（life/play.ts）のカメラは、体の上の点から決まった距離だけ下がるだけで、
// 木の幹や丘の向こうに回り込んで、自分の恐竜が見えなくなった。作り直した所:
// - さえぎる物（地面・水面・木の幹・岩）があれば、その手前まで寄る。寄るのは速く、離れるのはゆっくり（がくがくしない）
// - 歩いている間、さわっていなければ、ゆっくり体のうしろへ回る（キーボードだけでも遊べる）
// - 走ると少し引いて視野が広がり、速さを感じる。大きな恐竜の足音で、ほんの少しゆれる
// - 見る点は、なめらかに追う（地面のでこぼこで画面が細かくゆれない）

import * as THREE from "three";
import type { Flora } from "../flora";
import { WATER_Y, heightAt } from "../world/land";
import type { Creature } from "./creature";

const PITCH_MIN = -1.25;
const PITCH_MAX = 0.32;
const PITCH_REST = -0.2;
const ZOOM_MIN = 0.55;
const ZOOM_MAX = 2.4;
const FOV = 52;

const back = new THREE.Vector3();
const want = new THREE.Vector3();
const probe = new THREE.Vector3();

export class FollowCamera {
  yaw = 0; // 見ている向き（0 で +Z）
  pitch = PITCH_REST; // マイナスで見下ろす
  zoom = 1;
  private camera: THREE.PerspectiveCamera;
  private flora: Flora;
  private focus = new THREE.Vector3();
  private dist = 10;
  private idle = 10; // 最後に手で見回してからの秒
  private shake = 0;
  private fov = FOV;
  private started = false;

  constructor(camera: THREE.PerspectiveCamera, flora: Flora) {
    this.camera = camera;
    this.flora = flora;
  }

  // 手で見回した（ドラッグ・右スティック）。dx・dy はラジアン
  look(dx: number, dy: number) {
    this.yaw -= dx;
    this.pitch = Math.max(PITCH_MIN, Math.min(PITCH_MAX, this.pitch - dy));
    this.idle = 0;
  }
  zoomBy(factor: number) {
    this.zoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, this.zoom * factor));
  }
  // 足音などで、画面を少しゆらす
  bump(amount: number) {
    this.shake = Math.min(0.5, this.shake + amount);
  }
  // 体のうしろへ、すぐに回る（始めるとき）
  snapBehind(c: Creature) {
    this.yaw = c.heading;
    this.pitch = PITCH_REST;
    this.started = false;
  }

  update(dt: number, c: Creature, running: boolean) {
    const L = c.length;
    this.idle += dt;
    // 歩いている間は、ゆっくり体のうしろへ回る。真正面へ歩いてくるとき（カメラの方へ向かうとき）は回さない
    if (this.idle > 1.6 && c.speed > 0.4) {
      let diff = c.heading - this.yaw;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      if (Math.abs(diff) < 2.5) this.yaw += diff * Math.min(1, dt * 0.9 * Math.min(1, c.speed / c.walkTop));
      this.pitch += (PITCH_REST - this.pitch) * Math.min(1, dt * 0.25);
    }

    // 見る点: 体の上のあたり。少し進む先へずらす（進む方が広く見える）
    const o = c.object.position;
    const lead = Math.min(1, c.speed / Math.max(1, c.runTop)) * L * 0.25;
    want.set(o.x + Math.sin(c.heading) * lead, o.y + c.height * 0.92, o.z + Math.cos(c.heading) * lead);
    if (!this.started) {
      this.focus.copy(want);
      this.started = true;
    } else {
      const k = 1 - Math.exp(-dt * 9);
      this.focus.x += (want.x - this.focus.x) * k;
      this.focus.z += (want.z - this.focus.z) * k;
      this.focus.y += (want.y - this.focus.y) * (1 - Math.exp(-dt * 4)); // 上下はゆっくり（地面のでこぼこ）
    }

    // カメラを置きたい所
    const far = (L * 1.05 + 3.6) * this.zoom * (running ? 1.1 : 1);
    back.set(-Math.sin(this.yaw) * Math.cos(this.pitch), -Math.sin(this.pitch), -Math.cos(this.yaw) * Math.cos(this.pitch));
    // さえぎる物までの距離: 見る点からカメラの方へ少しずつ進み、最初にぶつかる所を探す
    const near = Math.max(1.2, L * 0.3);
    const trunks = this.flora.obstaclesNear(this.focus.x, this.focus.z, far + 1);
    let free = far;
    const steps = 28;
    for (let i = 1; i <= steps; i++) {
      const t = (far * i) / steps;
      probe.copy(this.focus).addScaledVector(back, t);
      const ground = Math.max(heightAt(probe.x, probe.z), WATER_Y) + 0.45;
      let hit = probe.y < ground;
      if (!hit) {
        for (const tr of trunks) {
          // 幹や岩の、太さ＋少しの余裕の中（そのてっぺんより下）に入ったら、さえぎられている
          if (Math.hypot(probe.x - tr.x, probe.z - tr.z) < tr.r + 0.35 && probe.y < heightAt(tr.x, tr.z) + tr.top) {
            hit = true;
            break;
          }
        }
      }
      if (hit) {
        free = Math.max(near, t - far / steps);
        break;
      }
    }
    // 寄るのは速く（さえぎられたまま見えなくなる時間を短く）、離れるのはゆっくり
    this.dist += (free - this.dist) * (1 - Math.exp(-dt * (free < this.dist ? 18 : 2.5)));
    const cam = this.camera;
    cam.position.copy(this.focus).addScaledVector(back, this.dist);
    // 最後の守り: 地面と水面より下へは行かない
    const floor = Math.max(heightAt(cam.position.x, cam.position.z), WATER_Y) + 0.4;
    if (cam.position.y < floor) cam.position.y = floor;

    // ゆれ
    if (this.shake > 0.0005) {
      const s = this.shake;
      cam.position.x += (Math.random() - 0.5) * s;
      cam.position.y += (Math.random() - 0.5) * s;
      this.shake *= Math.exp(-dt * 9);
    }
    probe.copy(this.focus);
    probe.y += L * 0.06;
    cam.lookAt(probe);
    // 走ると視野が少し広がる
    this.fov += ((running ? FOV + 9 : FOV) - this.fov) * (1 - Math.exp(-dt * 3));
    if (Math.abs(cam.fov - this.fov) > 0.01) {
      cam.fov = this.fov;
      cam.updateProjectionMatrix();
    }
  }
}
