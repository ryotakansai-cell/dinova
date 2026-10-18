import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/addons/loaders/GLTFLoader.js";
import * as SkeletonUtils from "three/addons/utils/SkeletonUtils.js";
import type { FenceSystem } from "./fences";
import { cellAt, cellCenter, cellKey, type Cell } from "./grid";
import { heightAt } from "./terrain";

export type SpeciesId = "triceratops" | "trex";

type Species = {
  name: string;
  url: string;
  // モデルは体長 1 で作ってあるので、本物の体長（m）を掛けて大きくする
  length: number;
  // 歩く速さ（m/秒）。動きはその場で足踏みする形なので、足の振り幅と1歩の時間から計算した値で前へ進める。
  // ずれると足が地面をすべって見える
  //   トリケラトプス: 後ろ足の長さ 0.2 × 振り幅 ±16° → 1歩で 0.11、地面についている 0.78秒 → 0.14/秒 × 体長 8m ＝ 1.1m/秒
  //   ティラノ: 足の長さ 0.28 × 振り幅 ±18° → 1歩で 0.17、地面についている 0.84秒 → 0.21/秒 × 体長 12m ＝ 2.5m/秒
  speed: number;
  restClips: string[]; // 着いたあとに、どれかをしばらく再生する
};

export const SPECIES: Record<SpeciesId, Species> = {
  triceratops: { name: "トリケラトプス", url: "/models/triceratops.glb", length: 8, speed: 1.1, restClips: ["Idle", "Eat", "Eat"] },
  trex: { name: "ティラノサウルス", url: "/models/trex.glb", length: 12, speed: 2.5, restClips: ["Idle"] },
};

const loader = new GLTFLoader();
const cache = new Map<SpeciesId, Promise<GLTF>>();
function loadSpecies(id: SpeciesId): Promise<GLTF> {
  // 同じ種類を何体置いても、ファイルの読み込みは1回だけにする
  if (!cache.has(id)) cache.set(id, loader.loadAsync(SPECIES[id].url));
  return cache.get(id)!;
}

export class Dino {
  readonly species: SpeciesId;
  readonly object: THREE.Object3D;
  private mixer: THREE.AnimationMixer;
  private clips: THREE.AnimationClip[];
  private current: THREE.AnimationAction | null = null;
  private path: Cell[] = [];
  private target: Cell | null = null;
  // 道を決めたときの柵の番号（FenceSystem.version）。柵が変わったら道を計算し直すために覚えておく
  private planVersion = -1;
  private wait = 0;

  constructor(species: SpeciesId, gltf: GLTF, cell: Cell) {
    this.species = species;
    // SkeletonUtils.clone は骨付きのモデルを正しく複製できる（普通の clone だと骨のつながりが壊れる）
    this.object = SkeletonUtils.clone(gltf.scene);
    this.object.scale.setScalar(SPECIES[species].length);
    this.object.traverse((o) => (o.castShadow = o.receiveShadow = true));
    const p = cellCenter(cell);
    this.object.position.set(p.x, 0, p.z);
    // 向き（y）を先に、坂の傾き（x）をあとにかける順番にする。逆だと、坂の上で横を向いたときに体が横に倒れる
    this.object.rotation.order = "YXZ";
    this.object.rotation.y = Math.random() * Math.PI * 2;
    this.followGround();
    this.mixer = new THREE.AnimationMixer(this.object);
    this.clips = gltf.animations;
    this.rest();
  }

  static async create(species: SpeciesId, cell: Cell): Promise<Dino> {
    return new Dino(species, await loadSpecies(species), cell);
  }

  get cell(): Cell | null {
    return cellAt(this.object.position.x, this.object.position.z);
  }

  // 区画の外にいるか（柵を壊したすきに出ると、ふさいでも外に取り残される）。今いるマスで毎回判定する
  isEscaped(fences: FenceSystem): boolean {
    const c = this.cell;
    return !c || !fences.regionOf.has(cellKey(c));
  }

  // 動きを切り替える。急に切り替えると姿勢が飛ぶので、0.4秒かけて混ぜる
  private play(name: string) {
    const clip = this.clips.find((c) => c.name === name);
    if (!clip) return;
    const next = this.mixer.clipAction(clip);
    if (next === this.current) return;
    next.reset().fadeIn(0.4).play();
    this.current?.fadeOut(0.4);
    this.current = next;
  }

  private rest() {
    const clips = SPECIES[this.species].restClips;
    this.play(clips[Math.floor(Math.random() * clips.length)]);
    this.wait = 3 + Math.random() * 5;
  }

  private pickTarget(fences: FenceSystem) {
    const here = this.cell;
    if (!here) return;
    const region = fences.regionOf.get(cellKey(here));
    let target: Cell;
    if (region === undefined) {
      // 区画の外: 近くのマスへふらふら歩く（脱走している状態）
      target = { i: here.i + Math.round((Math.random() - 0.5) * 8), j: here.j + Math.round((Math.random() - 0.5) * 8) };
    } else {
      const cells = fences.regions[region];
      target = cells[Math.floor(Math.random() * cells.length)];
    }
    this.target = target;
    this.planPath(fences);
  }

  // 今いるマスから行き先までの道を、今の柵で計算する。たどり着けなければ休む
  private planPath(fences: FenceSystem) {
    const here = this.cell;
    this.planVersion = fences.version;
    this.path = here && this.target ? fences.path(here, this.target).slice(1) : [];
    if (this.path.length) this.play("Walk");
    else this.rest();
  }

  // 今の位置から a まで、柵をまたがずにまっすぐ歩けるか（0.5m ごとに、通るマスがとなり合っているかを見る）
  private canGoStraight(fences: FenceSystem, to: Cell): boolean {
    const from = this.object.position;
    const t = cellCenter(to);
    const dist = Math.hypot(t.x - from.x, t.z - from.z);
    let prev = this.cell;
    if (!prev) return false;
    for (let s = 0.5; s < dist; s += 0.5) {
      const c = cellAt(from.x + ((t.x - from.x) * s) / dist, from.z + ((t.z - from.z) * s) / dist);
      if (!c) return false;
      if (c.i === prev.i && c.j === prev.j) continue;
      if (!fences.neighbors(prev).some((n) => n.i === c.i && n.j === c.j)) return false;
      prev = c;
    }
    return true;
  }

  update(dt: number, fences: FenceSystem) {
    this.mixer.update(dt);
    if (this.path.length === 0) {
      this.wait -= dt;
      if (this.wait <= 0) this.pickTarget(fences);
      return;
    }
    // 歩いている途中で柵が置かれた・壊されたら、今の柵で道を計算し直す
    if (this.planVersion !== fences.version) {
      this.planPath(fences);
      if (this.path.length === 0) return;
    }
    // マスの真ん中を1つずつたどるとカクカク曲がるので、まっすぐ行ける一番先のマスを目指す
    while (this.path.length > 1 && this.canGoStraight(fences, this.path[1])) this.path.shift();
    const goal = cellCenter(this.path[0]);
    const pos = this.object.position;
    const dx = goal.x - pos.x;
    const dz = goal.z - pos.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.3) {
      this.path.shift();
      if (this.path.length === 0) this.rest();
      return;
    }
    // 向きを少しずつ変える（その場でくるっと回ると不自然なため）。モデルは +Z が正面
    const heading = Math.atan2(dx, dz);
    let diff = heading - this.object.rotation.y;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    this.object.rotation.y += Math.sign(diff) * Math.min(Math.abs(diff), dt * 1.5);
    // 向きが大きくずれている間は、ゆっくり進む（横歩きや、目標の周りをぐるぐる回るのを防ぐ）
    const speed = SPECIES[this.species].speed * Math.max(0, Math.cos(diff));
    const step = Math.min(dist, speed * dt);
    const nx = pos.x + Math.sin(this.object.rotation.y) * step;
    const nz = pos.z + Math.cos(this.object.rotation.y) * step;
    // 最後の守り: 別のマスへ入る瞬間に、間に柵が無いかを確かめる。向きを変えながら進むので、
    // 道どおりでも柵のあるとなりのマスへはみ出しそうになることがあるため
    const from = this.cell;
    const to = cellAt(nx, nz);
    if (from && (!to || to.i !== from.i || to.j !== from.j)) {
      if (!to || !fences.neighbors(from).some((n) => n.i === to.i && n.j === to.j)) {
        this.path = [];
        this.rest();
        return;
      }
    }
    pos.x = nx;
    pos.z = nz;
    this.followGround();
  }

  // 足元の高さに合わせ、体を坂の向きに少し傾ける（前足と後ろ足のあたりの高さの差から）
  private followGround() {
    const pos = this.object.position;
    const half = SPECIES[this.species].length * 0.3;
    const sx = Math.sin(this.object.rotation.y) * half;
    const sz = Math.cos(this.object.rotation.y) * half;
    const front = heightAt(pos.x + sx, pos.z + sz);
    const back = heightAt(pos.x - sx, pos.z - sz);
    pos.y = (front + back) / 2;
    // 前が高い（上り坂）ときは頭を上げる。傾けすぎると不自然なので 0.25 ラジアン（約14度）まで
    this.object.rotation.x = Math.max(-0.25, Math.min(0.25, -Math.atan2(front - back, half * 2)));
  }
}
