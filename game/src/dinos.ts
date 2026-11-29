import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/addons/loaders/GLTFLoader.js";
import * as SkeletonUtils from "three/addons/utils/SkeletonUtils.js";
import { SPECIES_INFO } from "./data/species";
import type { Area, FenceSystem } from "./fences";
import { CELL, GRID, cellAt, cellCenter, cellKey, type Cell } from "./grid";
import { heightAt } from "./terrain";
import { isWaterCell } from "./water";

export type SpeciesId =
  | "triceratops" | "edmontosaurus" | "trex" | "maiasaura" | "einiosaurus" | "stegosaurus" | "allosaurus" | "coelophysis" | "plateosaurus"
  | "ankylosaurus" | "ornithomimus" | "effigia" | "hesperosuchus" | "dakotaraptor";

type Species = {
  name: string;
  url: string;
  // モデルは体長 1 で作ってあるので、本物の体長（m）を掛けて大きくする
  length: number;
  // 歩く速さ（m/秒）。動きはその場で足踏みする形なので、足の振り幅と1歩の時間から計算した値で前へ進める。
  // ずれると足が地面をすべって見える
  //   トリケラトプス: 後ろ足の長さ 0.2 × 振り幅 ±16° → 1歩で 0.11、地面についている 0.78秒 → 0.14/秒 × 体長 8m ＝ 1.1m/秒
  //   ティラノ: 足の長さ 0.28 × 振り幅 ±18° → 1歩で 0.17、地面についている 0.84秒 → 0.21/秒 × 体長 12m ＝ 2.5m/秒
  //   エドモントサウルス: 足先を地面についている 1.66秒で 0.14 動かす（hadrosaur_motions.py。足先の位置から関節の角度を
  //   計算するので、この速さなら足はすべらない）→ 0.084/秒 × 体長 11m ＝ 0.92m/秒
  //   マイアサウラ・エイニオサウルス: エドモントサウルスと同じ動きの数式（歩幅だけ体に合わせた）→ 0.0908/秒 × 9m ＝ 0.82m/秒、
  //   0.1395/秒 × 5m ＝ 0.70m/秒（tools/blender/species/maiasaura.py・einiosaurus.py が出す値）
  //   ステゴサウルス: 同じ動きの数式 → 0.0938/秒 × 9m ＝ 0.84m/秒（tools/blender/species/stegosaurus.py が出す値）
  //   アロサウルス: ティラノと同じ二足の動き。足の長さ 0.29 × 振り幅 ±18° → 1歩で 0.179、地面についている 1.26秒
  //   → 0.142/秒 × 体長 9.7m ＝ 1.38m/秒（1周期は Alexander 1976 の式で決めた。tools/blender/species/allosaurus.py）
  //   プラテオサウルス・コエロフィシス: 同じ二足の動き。1歩 0.179・0.167、地面についている 1.08秒・0.56秒
  //   → 0.166/秒 × 7m ＝ 1.16m/秒、0.298/秒 × 2m ＝ 0.60m/秒（tools/blender/species/plateosaurus.py・coelophysis.py）
  //   アンキロサウルス: エドモントサウルスと同じ四足の動きの数式（歩幅は短い前足に合わせた）→ 0.0855/秒 × 7m ＝ 0.60m/秒
  //   （tools/blender/species/ankylosaurus.py が出す値）
  //   オルニトミムス: 同じ二足の動き。足の長さ 0.293 × 振り幅 ±18° → 1歩で 0.181、地面についている 0.82秒
  //   → 0.221/秒 × 体長 4m ＝ 0.88m/秒（tools/blender/species/ornithomimus.py）
  //   ダコタラプトル: 同じ二足の動き。足の長さ 0.25 × 振り幅 ±18° → 1歩で 0.155、地面についている 0.88秒（44フレームの 6割）
  //   → 0.176/秒 × 体長 5.5m ＝ 0.97m/秒（tools/blender/species/dakotaraptor.py。オルニトミムスの数字から足の長さの比で出した目安）
  //   エフィギア: 同じ二足の動き（1周期はコエロフィシスと同じ 28フレーム）→ 0.298/秒 × 体長 1.8m ＝ 0.54m/秒（tools/blender/species/effigia.py）
  //   ヘスペロスクス: エドモントサウルスと同じ四足の動きの数式 → 0.2809/秒 × 1.2m ＝ 0.34m/秒（tools/blender/species/hesperosuchus.py が出す値）
  speed: number;
  restClips: string[]; // 着いたあとに、どれかをしばらく再生する
  // 水を飲むときの動き。トリケラトプスは食べる動き（頭を地面の近くまで下げる）を使い回す。
  // ティラノは食べる動きが無いので、biped_motions.py に Drink を足した。エドモントサウルスは専用の Drink がある
  drinkClip: string;
};

export const SPECIES: Record<SpeciesId, Species> = {
  triceratops: {
    name: "トリケラトプス", url: "/models/triceratops.glb", length: 8, speed: 1.1, restClips: ["Idle", "Eat", "Eat"], drinkClip: "Eat",
  },
  // 体長 11m: 大人は約 9.8〜10.7m、大きいものは 11〜12m（Wosik & Evans 2022。docs/edmontosaurus.md）の真ん中
  edmontosaurus: {
    name: "エドモントサウルス", url: "/models/edmontosaurus.glb", length: 11, speed: 0.92, restClips: ["Idle", "Eat", "Eat"], drinkClip: "Drink",
  },
  trex: { name: "ティラノサウルス", url: "/models/trex.glb", length: 12, speed: 2.5, restClips: ["Idle"], drinkClip: "Drink" },
  // トゥー・メディスン層の2種（docs/two-medicine.md）。体長 9m はロンドン自然史博物館の値
  maiasaura: {
    name: "マイアサウラ", url: "/models/maiasaura.glb", length: 9, speed: 0.82, restClips: ["Idle", "Eat", "Eat"], drinkClip: "Drink",
  },
  // 体長 5m: Paul 2010 の 4.5m と、ロンドン自然史博物館の 6m の間
  einiosaurus: {
    name: "エイニオサウルス", url: "/models/einiosaurus.glb", length: 5, speed: 0.7, restClips: ["Idle", "Eat", "Eat"], drinkClip: "Drink",
  },
  // モリソン層（ジュラ紀）の2種（docs/morrison.md）。体長はロンドン自然史博物館の値
  stegosaurus: {
    name: "ステゴサウルス", url: "/models/stegosaurus.glb", length: 9, speed: 0.84, restClips: ["Idle", "Eat", "Eat"], drinkClip: "Drink",
  },
  // 肉食なので食べる動きは無い（ティラノと同じ）
  allosaurus: { name: "アロサウルス", url: "/models/allosaurus.glb", length: 9.7, speed: 1.38, restClips: ["Idle"], drinkClip: "Drink" },
  // 三畳紀の2種（docs/triassic.md）。体長はロンドン自然史博物館の値
  coelophysis: { name: "コエロフィシス", url: "/models/coelophysis.glb", length: 2, speed: 0.6, restClips: ["Idle"], drinkClip: "Drink" },
  // 二足の動きには食べる動きが無いので、頭を地面まで下げる Drink を、草を食べる動きにも使う
  plateosaurus: {
    name: "プラテオサウルス", url: "/models/plateosaurus.glb", length: 7, speed: 1.16, restClips: ["Idle", "Drink", "Drink"], drinkClip: "Drink",
  },
  // 白亜紀の終わりの2種（docs/maastrichtian.md）。体長 7m は Arbour & Mallon 2017 の 6〜8m の真ん中、4m はロンドン自然史博物館の値
  ankylosaurus: {
    name: "アンキロサウルス", url: "/models/ankylosaurus.glb", length: 7, speed: 0.6, restClips: ["Idle", "Eat", "Eat"], drinkClip: "Drink",
  },
  // 二足の動きには食べる動きが無いので、プラテオサウルスと同じく、頭を地面まで下げる Drink を草を食べる動きにも使う
  ornithomimus: {
    name: "オルニトミムス", url: "/models/ornithomimus.glb", length: 4, speed: 0.88, restClips: ["Idle", "Drink", "Drink"], drinkClip: "Drink",
  },
  // ゴースト・ランチのワニの側の仲間（docs/ghost-ranch.md）。エフィギアの体長 1.8m は AP通信 2006 の「約6フィート」。
  // 二足の動きには食べる動きが無いので、プラテオサウルスと同じく、頭を地面まで下げる Drink を草を食べる動きにも使う
  effigia: { name: "エフィギア", url: "/models/effigia.glb", length: 1.8, speed: 0.54, restClips: ["Idle", "Drink", "Drink"], drinkClip: "Drink" },
  // ヘスペロスクスの体長 1.2m は「ジャッカルくらい」（Margulis-Ohnuma ら 2026 の報道）から決めた目安。肉食なので食べる動きは使わない
  // ヘル・クリーク層の大きなラプトル（2026-11-29）。体長 5.5m は DePalma ら 2015 の見積もり。肉食なので食べる動きは使わない
  dakotaraptor: { name: "ダコタラプトル", url: "/models/dakotaraptor.glb", length: 5.5, speed: 0.97, restClips: ["Idle"], drinkClip: "Drink" },
  hesperosuchus: { name: "ヘスペロスクス", url: "/models/hesperosuchus.glb", length: 1.2, speed: 0.34, restClips: ["Idle"], drinkClip: "Drink" },
};

// 種の一覧（並べる順番）。ボタンや保存など、全部の種をくり返す所はこれを使う
export const SPECIES_IDS = Object.keys(SPECIES) as SpeciesId[];

// のどの渇き（0〜1）が、ゲームの時計（clock.ts）の1時間に増える量。ゲームの中の半日（12時間）で 1 になる。
// 本物の秒ではなくゲームの時間で数えるのは、時計を止めている間は渇きも止め、昼と夜の流れと恐竜の暮らしをそろえるため。
// 半日にしたのは、大きな動物が1日に1〜2回水場へ行くくらいの見え方にするため（1日 12分なので、本物の6分。
// 0.6 で水を飲みに行くので、1頭が約4分に1回飲み、3頭いれば1分あまりに1回は水辺へ歩く様子が見える）
const THIRST_PER_GAME_HOUR = 1 / 12;
// これより渇いたら、休み終わったときに水を飲みに行く
const THIRSTY = 0.6;

// なわばりの半径（m）。放した場所（巣）を中心に、この中を歩き回り、水と食べ物をさがす（2026-10-25。サファリ形式。docs/safari.md）。
// 恐竜のなわばりの広さは、化石からは分かっていない。ゲームの目安として、体が大きいほど広く（40m ＋ 体長の 3倍）、
// 肉食は獲物を探して歩くので草食の 2倍にした（今の動物でも、肉食の方が行動する範囲が広い）
export function homeRange(species: SpeciesId): number {
  const diet = SPECIES_INFO.find((s) => s.id === species)?.diet;
  const r = 40 + 3 * SPECIES[species].length;
  return diet === "herbivore" ? r : r * 2;
}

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
  // のどの渇き。1 になったまま飲めない恐竜は「のどが渇いている」と画面に出す（あとで元気が減る仕組みにつなげる）
  thirst = Math.random() * 0.5;
  // 巣（放したマス）。なわばりの中心
  readonly home: Cell;
  // 飲みに行く水のマス。水辺のマスに着いたら、このマスの方を向いてから飲む
  private drinkAt: Cell | null = null;
  private facingWater = false;
  private drinking = false;

  constructor(species: SpeciesId, gltf: GLTF, cell: Cell) {
    this.species = species;
    this.home = { i: cell.i, j: cell.j };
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
  // 柵の区画に放した恐竜だけが「脱走」する（巣の区画の外にいる）。区画の外に放した恐竜は、なわばりの中を自由に歩く
  isEscaped(fences: FenceSystem): boolean {
    const home = fences.regionOf.get(cellKey(this.home));
    if (home === undefined) return false;
    const c = this.cell;
    return !c || fences.regionOf.get(cellKey(c)) !== home;
  }

  // 今していること。お客さん（経営モード。今は archive/manage-mode/craft/guests.ts）が「水を飲むところを見た」などを数えるのに使う。
  // 食べる動きは、休むときの動き（restClips）のうち Idle 以外（二足の草食は Drink の動きで草を食べる）
  get activity(): "walk" | "drink" | "eat" | "rest" {
    if (this.drinking || this.facingWater) return "drink";
    if (this.path.length) return "walk";
    const clip = this.current?.getClip().name;
    return clip && clip !== "Idle" && clip !== "Walk" ? "eat" : "rest";
  }

  // 飲めないまま、のどが渇ききっているか
  get parched(): boolean {
    return this.thirst >= 1;
  }

  // 動きを切り替える。急に切り替えると姿勢が飛ぶので、0.4秒かけて混ぜる。
  // restart: 同じ動きを再生中でも最初からやり直す（飲む動きを途中から始めないように）
  private play(name: string, restart = false) {
    const clip = this.clips.find((c) => c.name === name);
    if (!clip) return;
    const next = this.mixer.clipAction(clip);
    if (next === this.current && !restart) return;
    if (next === this.current) {
      next.reset();
      return;
    }
    next.reset().fadeIn(0.4).play();
    this.current?.fadeOut(0.4);
    this.current = next;
  }

  private rest() {
    const clips = SPECIES[this.species].restClips;
    this.play(clips[Math.floor(Math.random() * clips.length)]);
    this.wait = 3 + Math.random() * 5;
  }

  // なわばり（巣を中心にした円）。道のりや水辺は、この中だけを探す（1km 四方の地図を全部探すと重いため）
  territory(): Area {
    return { center: this.home, r: Math.ceil(homeRange(this.species) / CELL) };
  }

  private pickTarget(fences: FenceSystem) {
    const here = this.cell;
    if (!here) return;
    const area = this.territory();
    // 渇いていたら、歩いて行けるいちばん近い水辺へ行く。行ける水辺が無ければ、ふだんどおり歩き回る
    if (this.thirst >= THIRSTY) {
      const shore = fences.nearestShore(here, area);
      if (shore) {
        this.target = shore.shore;
        this.drinkAt = shore.water;
        this.planPath(fences);
        return;
      }
    }
    this.drinkAt = null;
    const region = fences.regionOf.get(cellKey(here));
    let target: Cell = here;
    if (region !== undefined && region === fences.regionOf.get(cellKey(this.home))) {
      // 巣の区画の中: 区画の陸のマスから選ぶ（水のマスは歩いて入れない）
      const cells = fences.regions[region].filter((c) => !isWaterCell(c));
      if (cells.length) target = cells[Math.floor(Math.random() * cells.length)];
    } else {
      // なわばりの中の陸のマスから選ぶ（何回か試して、陸に当たったもの）。脱走した恐竜も、巣のまわりへ戻ろうとする
      for (let k = 0; k < 8; k++) {
        const a = Math.random() * Math.PI * 2;
        const d = Math.sqrt(Math.random()) * area.r; // 円の中に、かたよりなく散らす
        const c = { i: Math.round(this.home.i + Math.cos(a) * d), j: Math.round(this.home.j + Math.sin(a) * d) };
        if (c.i < 0 || c.j < 0 || c.i >= GRID || c.j >= GRID || isWaterCell(c)) continue;
        target = c;
        break;
      }
    }
    this.target = target;
    this.planPath(fences);
  }

  // 今いるマスから行き先までの道を、今の柵で計算する。たどり着けなければ休む
  private planPath(fences: FenceSystem) {
    const here = this.cell;
    this.planVersion = fences.version;
    // 区画の中なら柵が道をさえぎるので、範囲は決めなくてよい。区画の外は、なわばりの中だけを探す（少し広めに）
    const inRegion = here && fences.regionOf.has(cellKey(here));
    const area = this.territory();
    this.path = here && this.target ? fences.path(here, this.target, inRegion ? undefined : { center: area.center, r: area.r + 4 }).slice(1) : [];
    if (this.path.length) this.play("Walk");
    else this.arrive();
  }

  // 道の終わりに着いたとき。水を飲みに来ていて、本当に水辺のマスにいれば、水の方を向き始める
  private arrive() {
    const here = this.cell;
    const t = this.target;
    if (this.drinkAt && here && t && here.i === t.i && here.j === t.j) {
      this.facingWater = true;
      this.play("Walk"); // その場で向きを変える間は足を動かす（止まったままくるっと回ると、すべって見えるため）
    } else {
      this.drinkAt = null;
      this.rest();
    }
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
      if (!fences.walkNeighbors(prev).some((n) => n.i === c.i && n.j === c.j)) return false;
      prev = c;
    }
    return true;
  }

  // dt は本物の秒（歩く速さと動きの再生に使う。ゲームの時間で動かすと足がすべって見える）。
  // gameHours はこのフレームで過ぎたゲームの時間（時。時計を止めている間は 0）で、のどの渇きに使う
  update(dt: number, fences: FenceSystem, gameHours: number) {
    this.mixer.update(dt);
    if (!this.drinking) this.thirst = Math.min(1, this.thirst + gameHours * THIRST_PER_GAME_HOUR);
    if (this.facingWater) {
      this.faceWater(dt);
      return;
    }
    if (this.path.length === 0) {
      this.wait -= dt;
      if (this.wait > 0) return;
      if (this.drinking) {
        // 飲み終わった
        this.drinking = false;
        this.drinkAt = null;
        this.thirst = 0;
        this.rest();
      } else {
        this.pickTarget(fences);
      }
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
      if (this.path.length === 0) this.arrive();
      return;
    }
    const diff = this.turnToward(goal.x, goal.z, dt);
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
      if (!to || !fences.walkNeighbors(from).some((n) => n.i === to.i && n.j === to.j)) {
        this.path = [];
        this.drinkAt = null;
        this.rest();
        return;
      }
    }
    pos.x = nx;
    pos.z = nz;
    this.followGround();
  }

  // (x, z) の方へ少しずつ向きを変える（その場でくるっと回ると不自然なため）。モデルは +Z が正面。
  // 戻り値は、向きを変える前の、行きたい向きとのずれ（ラジアン）
  private turnToward(x: number, z: number, dt: number): number {
    const pos = this.object.position;
    let diff = Math.atan2(x - pos.x, z - pos.z) - this.object.rotation.y;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    this.object.rotation.y += Math.sign(diff) * Math.min(Math.abs(diff), dt * 1.5);
    return diff;
  }

  // 水辺のマスで、水のマスの方を向く。向き終わったら飲む動きを1回再生する
  private faceWater(dt: number) {
    const w = cellCenter(this.drinkAt!);
    const diff = this.turnToward(w.x, w.z, dt);
    this.followGround();
    if (Math.abs(diff) > 0.05) return;
    this.facingWater = false;
    this.drinking = true;
    const clip = SPECIES[this.species].drinkClip;
    this.play(clip, true);
    this.wait = this.clips.find((c) => c.name === clip)?.duration ?? 4;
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
