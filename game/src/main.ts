// DINOVA の入口（2026-11-15 に作り直した）。恐竜として生きるゲーム。
// 前の入口（見下ろしで柵・植物・恐竜を置く「自由に作る」）は sandbox-main.ts に移した（sandbox.html。試す・撮影用）。
//
// ここは全体をつなぐだけで、中身は game/ の下に分けてある:
//   sky.ts 空と光 / post.ts 霧・光のにじみ・色の仕上げ / water.ts 水面 / creature.ts 恐竜1頭の見た目と動き
//   player.ts 自分の恐竜 / camera.ts うしろから見るカメラ / herd.ts まわりの恐竜 / input.ts 操作 / audio.ts 音 / fx.ts 土ぼこりなど / ui.ts 画面
// 大地の形（world/land.ts）・地形（terrain.ts）・植物（flora.ts）・時計（clock.ts）・図鑑（zukan/）は、前からのものを使う

import * as THREE from "three";
import { createClock } from "./clock";
import { createCredits } from "./credits";
import { inField } from "./data/field";
import { SPECIES, SPECIES_IDS, type SpeciesId } from "./dinos";
import { createFlora, floraUniforms } from "./flora";
import { createQuality } from "./quality";
import { createTerrain } from "./terrain";
import { WATER_Y, forestAt, heightAt, waterDepthAt, wetnessAt } from "./world/land";
import { createZukan } from "./zukan/zukan";
import { createAudio } from "./game/audio";
import { FollowCamera } from "./game/camera";
import { Creature, RUN_CLIP_SPEED, RUN_SPEED, YOUNG_TREX, type Variant } from "./game/creature";
import { FIND_TEXT, createFinds } from "./game/finds";
import { PLAYER_SLACK, TAKEN, bodyDist, damageOf, inReach, moveOf, pushVector, type Move } from "./game/combat";
import { createFx } from "./game/fx";
import { createFeasts } from "./game/feast";
import { DANGER_SPOTS, createHerds, type Npc } from "./game/herd";
import { createInput } from "./game/input";
import { Player } from "./game/player";
import { createPost } from "./game/post";
import { createSky } from "./game/sky";
import { createUi } from "./game/ui";
import { createWaterMaterial } from "./game/water";

// --- 描画の準備
// ふちのぎざぎざを減らす処理（MSAA）は、画面ではなく、場面を描く絵の側でする（post.ts）ので、ここでは切る
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance" });
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
// 1フレームに何回かに分けて描く（場面 → にじみ → 仕上げ）ので、描画命令の数は自分で数え直す（?fps の表示用）
renderer.info.autoReset = false;
document.getElementById("app")!.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(52, innerWidth / innerHeight, 0.4, 4500);
camera.position.set(30, 14, 80);

const gameClock = createClock();
const sky = createSky({ scene, renderer, clock: gameClock });
const quality = createQuality(renderer, sky.sun);
const post = createPost(renderer);
const water = createWaterMaterial();
const terrain = createTerrain({ waterMaterial: water.material, waterY: WATER_Y });
scene.add(terrain.group);
// 柵が無いので、植物をよける所は無い。真ん中も森にし、広葉樹・下草・花の咲く草も生やす
const flora = createFlora(() => false, { openCenter: false, lush: true });
scene.add(flora.group);
const fx = createFx(scene);
const finds = createFinds(scene, flora);
// 始める所: 森のふちの池（真ん中から東へ 92m）のそば。森と、東に広がる開けたシダの原の両方が見える
// （真ん中は、うっそうとした森で見通しがきかない。land.ts の森の濃さを数えて選んだ）
const START = { x: 106, z: -8, lookX: 92, lookZ: -24 };
// ごちそうの茂み（ティラノのなわばりの近く・水辺・森の奥）
const feasts = createFeasts(scene, { dangers: DANGER_SPOTS, start: { x: START.x, z: START.z } });
const audio = createAudio();
try {
  const v = Number(localStorage.getItem("dinova.volume"));
  if (localStorage.getItem("dinova.volume") !== null && Number.isFinite(v)) audio.volume = v;
} catch {
  // 覚えていなくても遊べる
}

const zukan = createZukan();
createCredits();

// --- 影: カメラの少し先を真ん中にした、決まった広さの四角に描く（広さを変えないので、カメラを回しても影のふちがちらつかない）
const SHADOW_HALF = 85;
const shadowCenter = new THREE.Vector3();
const lightRight = new THREE.Vector3();
const lightUp = new THREE.Vector3();
const fwd = new THREE.Vector3();
function fitShadow() {
  const sun = sky.sun;
  const dir = sky.state.lightDir;
  camera.getWorldDirection(fwd);
  fwd.y = 0;
  if (fwd.lengthSq() < 1e-4) fwd.set(0, 0, 1);
  fwd.normalize();
  shadowCenter.copy(camera.position).addScaledVector(fwd, SHADOW_HALF * 0.55);
  shadowCenter.y = 4;
  // 真ん中を、影の絵の1画素の大きさの整数倍にそろえる（動いても、画素の並びが地面に対してずれない）
  lightRight.set(0, 1, 0).cross(dir).normalize();
  lightUp.copy(dir).cross(lightRight).normalize();
  const texel = (SHADOW_HALF * 2) / sun.shadow.mapSize.x;
  const snap = (axis: THREE.Vector3) => {
    const d = shadowCenter.dot(axis);
    shadowCenter.addScaledVector(axis, Math.round(d / texel) * texel - d);
  };
  snap(lightRight);
  snap(lightUp);
  sun.target.position.copy(shadowCenter);
  sun.position.copy(shadowCenter).addScaledVector(dir, 420);
  const cam = sun.shadow.camera;
  if (cam.right !== SHADOW_HALF) {
    Object.assign(cam, { left: -SHADOW_HALF, right: SHADOW_HALF, top: SHADOW_HALF, bottom: -SHADOW_HALF, near: 1, far: 900 });
    cam.updateProjectionMatrix();
  }
  sun.shadow.normalBias = texel * 1.15;
}

// --- まわりの恐竜と、自分の恐竜
let player: Player | null = null;
const follow = new FollowCamera(camera, flora);
const everyone: Creature[] = [];
const herds = createHerds(scene, {
  flora,
  hours: () => gameClock.hours,
  player: () => player?.creature ?? null,
  all: () => everyone,
  onCall: (c) => audio.call(c.species, c.object.position.distanceTo(camera.position), panOf(c.object.position)),
  // 肉食の恐竜が、自分をねらって走り出した
  onHunted(h) {
    hunter = h;
    hunterLeft = 10;
    audio.call(h.species, h.object.position.distanceTo(camera.position), panOf(h.object.position));
    ui.toast(`${SPECIES[h.species].name}がねらっている！`, "走って逃げるか、Space で戦う。群れの中にいると、ねらわれにくい");
  },
  // まわりの恐竜が肉食の恐竜に気づいた: 同じ種の仲間が近くにいれば、鳴いて知らせてくれる（群れにいると、早く気づける）
  onAlarm(who, threat) {
    const me = player?.creature;
    if (!me || mode !== "play" || me.diet === "carnivore" || who.species !== me.species || alarmCool > 0) return;
    if (who.pos.distanceTo(me.pos) > 70) return;
    alarmCool = 25;
    audio.call(who.species, who.object.position.distanceTo(camera.position), panOf(who.object.position));
    ui.toast("仲間が鳴いて知らせた", `${SPECIES[threat.species].name}が近くにいる（${Math.round(threat.pos.distanceTo(me.pos))}m）`);
  },

  onNpcAttack: (who, target, move, rival) => npcAttacked(who, target, move, rival),
  guarding,
  onRaidEgg(r) {
    const more = loseEgg();
    ui.notice(`${SPECIES[r.species].name}が巣の卵を食べている！`);
    return more;
  },
});
// --- 戦う（2026-11-29。combat.ts）
// 体力が 0 になった: 画面を暗くして、少し前にいた安全な所からやり直す（血は見せない）。
// けがをして、命が半日ぶん縮む（前は何も失わず、逃げる理由が弱かった）
function playerDown(h: Creature) {
  if (!player) return;
  const me = player.creature;
  herds.stopFightsWith(me);
  fade = 0;
  hunter = null;
  player.spawn(safe.x, safe.y, me.heading);
  me.hp = 0.6;
  me.knock.set(0, 0);
  player.food = Math.max(0.3, player.food - 0.15);
  player.stamina = 1;
  player.age += CAUGHT_HOURS;
  follow.snapBehind(me);
  ui.toast(`${SPECIES[h.species].name}にやられた`, "けがをして、命が半日ぶん縮んだ。少し前にいた所から、やり直す");
}

// 当たった手ごたえ: 音・相手の声・土ぼこり・画面のゆれ・ほんの一瞬だけ時間が止まる
const knockTmp = new THREE.Vector2();
function hitFx(a: Creature, t: Creature, strength: number) {
  audio.bite();
  audio.call(t.species, t.object.position.distanceTo(camera.position), panOf(t.object.position));
  fx.puff((a.pos.x + t.pos.x) / 2, t.object.position.y + 0.4, (a.pos.y + t.pos.y) / 2, 0.6 + t.length * 0.1, 12);
  follow.bump(0.25 + strength * 0.4);
  hitStop = Math.max(hitStop, 0.08 + strength * 0.1);
}

// まわりの恐竜が技を出した: 自分に届いていれば、ダメージ
function npcAttacked(who: Creature, target: Creature, move: Move, rival: boolean) {
  if (!player || mode !== "play") return;
  if (target !== player.creature) {
    // まわりの恐竜どうし（自分がラプトルのとき、仲間のラプトルが獲物と戦う）
    const n = herds.npcOf(target);
    if (n && inReach(who, move, target, 1)) {
      n.hurt(damageOf(who, move, target), who);
      target.knock.add(pushVector(who, target, move, knockTmp));
    }
    return;
  }
  // まわりの恐竜の技も、ためのあいだに押し返されて空ぶりしすぎないよう、少しおまけする
  if (!inReach(who, move, target, 1.5)) return;
  let dmg = damageOf(who, move, target) * TAKEN;
  // ライバルとの戦いでは、倒れるまではやらない（体力 15% で負けになる）
  const lose = rival && target.hp - dmg < 0.15;
  if (lose) dmg = Math.max(0, target.hp - 0.15);
  target.hp -= dmg;
  target.sinceHit = 0;
  target.knock.add(pushVector(who, target, move, knockTmp));
  hitFx(who, target, dmg);
  ui.hurt(dmg);
  // 眠っていたら、起きる。食べている途中なら、やめる
  if (player.action === "lie" || player.action === "sleep") player.rest();
  player.interrupt();
  if (lose) {
    herds.npcOf(who)?.afterWin();
    pendingMate = null;
    ui.toast("ライバルに負けた", "相手は去っていった。体力が戻ったら、別の相手に求愛できる");
    return;
  }
  if (target.hp <= 0) playerDown(who);
}

// 最後に技を当てた相手（上に体力を出す）と、出しておく残りの秒
let lastFoe: Npc | null = null;
let lastFoeLeft = 0;
// 自分が技を出した: 届く所にいる、いちばん近い相手に当てる
function playerAttack(charging: boolean) {
  if (!player) return;
  const me = player.creature;
  const move = moveOf(me.species);
  let best: Npc | null = null;
  let bd = Infinity;
  for (const n of herds.npcs) {
    const c = n.creature;
    if (n.dead || n === mate || n === pendingMate || !inReach(me, move, c, PLAYER_SLACK)) continue;
    // 同じ種の仲間には当てない（ラプトルの群れで狩るとき、獲物のそばの仲間に当たって逃げ出した）。ライバルと、向かってきた相手は別
    if (c.species === me.species && !n.rival && n.fighting !== me) continue;
    const d = c.pos.distanceTo(me.pos);
    if (d < bd) {
      bd = d;
      best = n;
    }
  }
  if (!best) return;
  const t = best.creature;
  const name = SPECIES[t.species].name;
  // 気づかれる前の不意打ちは、肉食だけ（しのび足で近づく遊び）
  const ambush = me.diet === "carnivore" && best.unaware;
  const dmg = damageOf(me, move, t, { charging, ambush });
  const result = best.hurt(dmg, me, move.stun ?? 0);
  t.knock.add(pushVector(me, t, move, knockTmp).multiplyScalar(charging ? 1.6 : 1));
  hitFx(me, t, dmg);
  lastFoe = best;
  lastFoeLeft = 8;
  // 群れで狩る種（ラプトル）: 50m 以内の仲間が、同じ相手に向かっていく
  if (me.species === "dakotaraptor" && t.diet !== "carnivore") {
    for (const m of herds.npcs) {
      if (m.dead || m.fighting || m.creature.species !== me.species || m.creature.pos.distanceTo(me.pos) > 50) continue;
      m.fight(t, 12);
    }
  }
  if (charging && move.charge) ui.notice(`突進！ ${name}をはね飛ばした`);
  else if (ambush) ui.notice(`不意打ち！ ${name}に${move.name}`);
  else if (move.stun) ui.notice(`${name}がひるんだ`);
  if (result === "killed") {
    lastFoe = null;
    ui.toast(`${name}をたおした！`, me.diet === "carnivore" && t.diet !== "carnivore" ? "E で食べる" : "強い相手に勝った");
  } else if (result === "fled") {
    lastFoe = null;
    if (hunter === t) hunter = null;
    ui.toast(`${name}は逃げ出した！`, "体力が減った肉食の恐竜は、戦いをやめて逃げる");
  } else if (result === "beaten") {
    lastFoe = null;
    winCourtship();
  }
}

// 自分をねらっている肉食の恐竜（画面の上に知らせを出す）と、その残りの秒。最後に安全だった場所
let hunter: Creature | null = null;
let hunterLeft = 0;
let alarmCool = 0;
const safe = new THREE.Vector2();
let safeTimer = 0;
const mouthPos = new THREE.Vector2();

// --- 天気（2026-11-15）: 晴れと雨が、数分ごとに入れかわる。雨の間と、やんだすぐあとは、水辺の巣が流されやすい
const weather = { rain: 0, raining: false, left: 150 + Math.random() * 120, sinceRain: 999 };
function updateWeather(dt: number) {
  weather.left -= dt;
  if (weather.left <= 0) {
    weather.raining = !weather.raining;
    weather.left = weather.raining ? 70 + Math.random() * 80 : 170 + Math.random() * 200;
    if (mode === "play") ui.notice(weather.raining ? "雨がふってきた。水辺は、水があふれやすい" : "雨がやんだ");
  }
  weather.rain += ((weather.raining ? 1 : 0) - weather.rain) * Math.min(1, dt * 0.12);
  weather.sinceRain = weather.rain > 0.4 ? 0 : weather.sinceRain + dt;
  sky.state.rain = weather.rain;
}

// --- 寿命（2026-11-15）: 4日（本物の 48分）で一生が終わる。卵を残せていれば命はつながり、残せなければその家系は途絶える。
// 一生の長さはゲームの都合（本物のティラノは 28歳ごろまで。CLAUDE.md）。死んだ所が水辺なら、化石になる（docs/life.md）
const LIFE_HOURS = 96;
const CAUGHT_HOURS = 12;
function endOfLife() {
  const p = player!;
  const c = p.creature;
  const fossil = wetnessAt(c.pos.x, c.pos.y) > 0.25;
  // 卵を温めている途中で命が終わったら、巣も終わる（見届ける人がいない）
  clearNest();
  const again = () => void start(c.species, c.variant?.key === YOUNG_TREX.key || (c.species === "trex" && !!c.variant));
  ui.story("命が終わった", [
    `${c.name}として、${Math.floor(p.age / 24)}日を生きた。`,
    "卵を残せなかったので、この家系はここで途絶えた。",
    fossil
      ? "水辺で息を引きとったので、体はすぐに泥に埋まった。長い時間のあと、化石になって見つかるかもしれない。"
      : "体は土にかえった。死んだ生き物のほとんどは、化石にならない。水辺で、すぐに埋まったときだけ化石になる。",
  ], [
    { label: "同じ恐竜で、もう一度生きる", primary: true, act: () => { generation = 1; trait = { speed: 1, size: 1 }; again(); } },
    { label: "出会った別の生き物として生きる", act: () => {
      generation = 1;
      trait = { speed: 1, size: 1 };
      input.enabled = false;
      mode = "choose";
      const allowed = new Set<string>([...seen]);
      if (seen.has("trex")) allowed.add(YOUNG_TREX.key);
      ui.showChooser(allowed);
    } },
  ]);
}

// --- 命をつなぐ（2026-11-15）: 大人になる → 同じ種の相手に求愛する → 巣の場所を選んで卵を産む → 子として続けるか、別の生き物になる
// 求愛のしかた・巣の場所の危なさは、化石から分かったことではなく想像（docs/game.md）。オスとメスは、まだ分けていない
let mate: Npc | null = null;
let generation = 1;
// 自分の個体差（足の速さ・体の大きさ。1 がふつう）。子は、自分と相手の真ん中に、少しのばらつきを足した値になる
let trait = { speed: 1, size: 1 };
const traitWord = (t: { speed: number; size: number }) =>
  [t.speed > 1.04 ? "足が速い" : t.speed < 0.96 ? "足がおそい" : "", t.size > 1.03 ? "体が大きい" : t.size < 0.97 ? "体が小さい" : ""].filter(Boolean).join("・") || "ふつうの体";

// 求愛すると、同じ種のライバルが挑んでくる（2026-11-29。戦って勝てば、相手と結ばれる。近くにライバルがいなければ、そのまま結ばれる）
let pendingMate: Npc | null = null;
function winCourtship() {
  const n = pendingMate;
  pendingMate = null;
  if (!n || n.dead || !player) return;
  const me = player.creature;
  mate = n;
  n.partner = me;
  audio.call(me.species, 0);
  setTimeout(() => audio.call(n.creature.species, n.creature.object.position.distanceTo(camera.position), panOf(n.creature.object.position)), 900);
  ui.toast("相手ができた！", "巣にしたい所で B を押す");
}
function socialAction() {
  const me = player!.creature;
  if (mate || pendingMate || player!.growth < 1) return null;
  for (const n of herds.npcs) {
    const c = n.creature;
    if (n.dead || n.fighting || c.species !== me.species || c.pos.distanceTo(me.pos) > me.length * 0.7 + c.length * 0.7 + 2) continue;
    return {
      label: `求愛する（相手は ${traitWord(n.trait)}）`,
      done: () => {
        pendingMate = n;
        // ライバル: 同じ種の、ほかの1頭（120m 以内でいちばん近い）
        let rival: Npc | null = null;
        for (const o of herds.npcs) {
          if (o === n || o.dead || o.creature.species !== me.species) continue;
          if (o.creature.pos.distanceTo(me.pos) < (rival ? rival.creature.pos.distanceTo(me.pos) : 120)) rival = o;
        }
        if (!rival) {
          winCourtship();
          return { food: 0, note: "相手ができた。巣にしたい所で B を押す" };
        }
        rival.creature.hp = 1;
        rival.fight(me, 45, true);
        audio.call(rival.creature.species, rival.creature.object.position.distanceTo(camera.position), panOf(rival.creature.object.position));
        lastFoe = rival;
        lastFoeLeft = 45;
        ui.toast("ライバルが現れた！", "Space で戦って勝てば、相手と結ばれる");
        return { food: 0, note: "ライバルが割りこんできた" };
      },
    };
  }
  return null;
}

// 巣と卵の形（土を丸く盛った中に、卵を6つ）。卵は1つずつ消せるように返す
const EGGS = 6;
function makeNest(x: number, z: number, size: number): { group: THREE.Group; eggs: THREE.Mesh[] } {
  const g = new THREE.Group();
  const soil = new THREE.MeshStandardMaterial({ color: 0x5a4630, roughness: 1 });
  const shell = new THREE.MeshStandardMaterial({ color: 0xe6dcc4, roughness: 0.7 });
  const mound = new THREE.Mesh(new THREE.TorusGeometry(size, size * 0.3, 8, 20), soil);
  mound.rotation.x = Math.PI / 2;
  g.add(mound);
  const eggs: THREE.Mesh[] = [];
  for (let k = 0; k < EGGS; k++) {
    const egg = new THREE.Mesh(new THREE.SphereGeometry(size * 0.2, 12, 10), shell);
    egg.scale.set(1, 1.35, 1);
    egg.position.set(Math.cos(k * 1.05) * size * 0.45, size * 0.12, Math.sin(k * 1.05) * size * 0.45);
    egg.rotation.set(0.4 * Math.sin(k), 0, 0.4 * Math.cos(k * 2));
    g.add(egg);
    eggs.push(egg);
  }
  g.traverse((o) => (o.castShadow = o.receiveShadow = true));
  g.position.set(x, heightAt(x, z), z);
  return { group: g, eggs };
}

// --- 巣を守る（2026-11-29）: 前は B を押すと、場所ごとの確率で「かえった／かえらなかった」が一度に決まるだけだった。
// 一生の山場なのに、遊ぶ人にできることが無かったので、卵がかえるまでの2分を「守る時間」にした。
// 場所ごとに、卵をうばうものが違う（どれもゲームの目安・想像。docs/game.md）:
//   開けた所 … 目立つので、肉食の恐竜が2回やって来る。小さな生き物は少ない
//   森の奥   … 肉食の恐竜は1回だけ。でも、そばをはなれると小さな生き物が卵を持っていく
//   水辺     … 雨がふると、そばにいても卵が流される
// 肉食の恐竜は、巣のそばに自分がいれば、先に自分をねらう（herd.ts の raid）。
// だから、走って引きつける（エドモントサウルス・オルニトミムス）・角を向けて追い払う（トリケラトプス・アンキロサウルス）が、そのまま守り方になる
type Place = "open" | "forest" | "water";
const BROOD_SECONDS = 120;
const PLACE: Record<Place, { where: string; risk: string; raids: number[]; thief: number }> = {
  open: { where: "開けた所", risk: "目立つので、肉食の恐竜に見つかりやすい。来たら、巣から引きはなそう", raids: [18, 68], thief: 0.1 },
  forest: { where: "森の奥", risk: "肉食の恐竜には見つかりにくいが、そばをはなれると、小さな生き物が卵を持っていく", raids: [65], thief: 0.55 },
  water: { where: "水辺のすぐそば", risk: "水が近くて便利だが、雨がふると卵が流される", raids: [40], thief: 0.1 },
};
type Brood = {
  group: THREE.Group;
  eggs: THREE.Mesh[];
  pos: THREE.Vector2;
  place: Place;
  elapsed: number;
  sent: number; // 送った肉食の恐竜の数
  thiefIn: number;
  floodIn: number;
  child: { speed: number; size: number };
  species: SpeciesId;
  young: boolean;
};
let brood: Brood | null = null;
// かえった子どもたち（見せるだけ。次に遊び始めるときに消す）
const hatchlings: Creature[] = [];

const eggsLeft = () => (brood ? brood.eggs.filter((e) => e.visible).length : 0);
// 卵を1つなくす（残っていれば true）
function loseEgg(): boolean {
  const e = brood?.eggs.find((x) => x.visible);
  if (!e || !brood) return false;
  e.visible = false;
  fx.puff(brood.pos.x, brood.group.position.y + 0.3, brood.pos.y, 0.6, 6);
  return eggsLeft() > 0;
}
// 自分が巣を守っているか（巣のそばにいる）
function guarding(): boolean {
  if (!brood || !player) return false;
  return player.creature.pos.distanceTo(brood.pos) < 12 + player.creature.length;
}

// 家系の最長記録（ブラウザに残す）
function bestLineage(update?: number): number {
  let best = 1;
  try {
    best = Math.max(1, Number(localStorage.getItem("dinova.lineage")) || 1);
    if (update && update > best) {
      best = update;
      localStorage.setItem("dinova.lineage", String(best));
    }
  } catch {
    // 覚えられなくても遊べる
  }
  return best;
}

function clearNest() {
  if (brood) scene.remove(brood.group);
  brood = null;
  herds.callOffRaids();
}
let oldNest: THREE.Group | null = null;
function clearHatchlings() {
  for (const h of hatchlings) scene.remove(h.object);
  hatchlings.length = 0;
  if (oldNest) scene.remove(oldNest);
  oldNest = null;
}

function rebornChooser() {
  if (mate) mate.partner = null;
  mate = null;
  input.enabled = false;
  mode = "choose";
  const allowed = new Set<string>([...seen]);
  if (seen.has("trex")) allowed.add(YOUNG_TREX.key);
  ui.showChooser(allowed);
}

// B: 今いる所に巣を作って、卵を産む。ここから2分、卵を守る
function layEggs() {
  if (mode !== "play" || !player || ui.paused) return;
  const me = player.creature;
  if (brood) return ui.notice("卵を温めている。かえるまで、巣のそばで守る");
  if (player.growth < 1) return ui.notice("まだ子ども。食べて大人になると、相手を探せる");
  if (!mate) return ui.notice("まず、同じ種の相手に近づいて、求愛する");
  if (waterDepthAt(me.pos.x, me.pos.y) > 0) return ui.notice("水の中には、巣を作れない");
  const wet = wetnessAt(me.pos.x, me.pos.y);
  const forest = forestAt(me.pos.x, me.pos.y);
  const place: Place = wet > 0.3 ? "water" : forest > 0.6 ? "forest" : "open";
  const x = me.pos.x + Math.sin(me.heading) * me.length * 0.5;
  const z = me.pos.y + Math.cos(me.heading) * me.length * 0.5;
  const n = makeNest(x, z, 0.35 + me.length * 0.05);
  scene.add(n.group);
  const m = mate;
  brood = {
    ...n,
    pos: new THREE.Vector2(x, z),
    place,
    elapsed: 0,
    sent: 0,
    thiefIn: 15,
    floodIn: 8,
    child: {
      speed: (trait.speed + m.trait.speed) / 2 + (Math.random() - 0.5) * 0.04,
      size: (trait.size + m.trait.size) / 2 + (Math.random() - 0.5) * 0.03,
    },
    species: me.species,
    young: me.variant?.key === YOUNG_TREX.key || me.species === "trex",
  };
  audio.call(me.species, 0);
  ui.toast(`${PLACE[place].where}に卵を産んだ`, PLACE[place].risk);
}

// 巣の時間を進める（毎フレーム）
function updateBrood(dt: number) {
  const b = brood;
  // かえっている途中は、卵を1つずつ消していくので、「卵が残らなかった」と見まちがえないよう何もしない
  if (!b || !player || dt <= 0 || hatching) return;
  const before = b.elapsed;
  b.elapsed += dt;
  const p = PLACE[b.place];
  // 肉食の恐竜を送る（自分が草食のときだけ。400m より遠くにしかいなければ来ない）
  if (player.creature.diet !== "carnivore") {
    for (const t of p.raids) {
      if (before < t && b.elapsed >= t) {
        const r = herds.sendRaider(b.pos, 400);
        if (r) {
          b.sent++;
          audio.call(r.species, r.object.position.distanceTo(camera.position), panOf(r.object.position));
          ui.toast(`${SPECIES[r.species].name}が巣に気づいた`, "巣のそばで待ちかまえるか、引きつけて遠くへ連れ出そう");
        }
      }
    }
  }
  // 小さな生き物（見えない）: そばをはなれていると、ときどき卵を持っていく
  if ((b.thiefIn -= dt) <= 0) {
    b.thiefIn = 15;
    if (!guarding() && Math.random() < p.thief) {
      loseEgg();
      ui.notice("巣をはなれたすきに、小さな生き物が卵を1つ持っていった");
    }
  }
  // 水辺: 雨がふっている間は、そばにいても流される
  if (b.place === "water" && weather.rain > 0.5 && (b.floodIn -= dt) <= 0) {
    b.floodIn = 8;
    loseEgg();
    ui.notice("雨で水があふれ、卵が1つ流された");
  }
  if (eggsLeft() === 0) return broodLost();
  if (b.elapsed >= BROOD_SECONDS) void hatch();
}

// 卵が1つも残らなかった
function broodLost() {
  const where = PLACE[brood!.place].where;
  clearNest();
  ui.story("卵が残らなかった", [
    `${where}の巣の卵は、1つも残らなかった。`,
    "相手は、まだそばにいる。場所を選び直して、もう一度産むことができる。",
  ], [
    { label: "つづける（別の場所で、もう一度）", primary: true, act: () => {} },
    { label: "出会った別の生き物として生きる", act: rebornChooser },
  ]);
}

// 卵がかえった: 残った卵の数だけ、子どもが出てくる。少し見せてから、次をえらぶ
let hatching = false;
async function hatch() {
  const b = brood;
  if (!b || hatching || !player) return;
  hatching = true;
  herds.callOffRaids();
  const count = eggsLeft();
  const s = SPECIES[b.species];
  // 子どもの大きさは、本物より少し大きめ（大人の 15%。本物どおりの小ささだと、シダに隠れて見えなかった）
  const tiny: Variant = { key: `${b.species}-hatchling`, name: s.name, length: s.length * 0.15, runTop: 2, runClip: "Run", runClipSpeed: RUN_CLIP_SPEED[b.species] ?? 0, walkX: 4 };
  // 巣の近くにいれば、巣の方を向いて、かえるところを見せる
  const me = player.creature;
  if (me.pos.distanceTo(b.pos) < 30) {
    player.spawn(me.pos.x, me.pos.y, Math.atan2(b.pos.x - me.pos.x, b.pos.y - me.pos.y));
    follow.snapBehind(me);
    // 真うしろからだと、自分の体で巣が隠れるので、斜めうしろから少し見下ろす
    follow.look(0.55, 0.12);
  }
  for (const [k, e] of b.eggs.entries()) {
    if (!e.visible) continue;
    e.visible = false;
    const c = await Creature.create(b.species, tiny);
    const a = (k / EGGS) * Math.PI * 2;
    const r = 1.4 + Math.random() * 1.2;
    c.pos.set(b.pos.x + Math.cos(a) * r, b.pos.y + Math.sin(a) * r);
    c.heading = a + Math.PI / 2 + (Math.random() - 0.5);
    c.update(0);
    scene.add(c.object);
    hatchlings.push(c);
  }
  // 巣の土の輪は、子どもたちと一緒に、次に遊び始めるまで残す
  oldNest = b.group;
  audio.call(b.species, 0);
  ui.toast(`卵がかえった（${count}頭）`, "命がつながった");
  await new Promise((r) => setTimeout(r, 5000));
  const next = generation + 1;
  const best = bestLineage(next);
  const child = b.child;
  const at = b.pos.clone();
  brood = null;
  hatching = false;
  ui.story("命がつながった", [
    `${PLACE[b.place].where}の巣で、${EGGS}つのうち ${count}つの卵がかえった。`,
    `子どもは、親の特徴を半分ずつ受け継ぐ: ${traitWord(child)}。`,
    `これまでの最長の家系: 第${best}世代`,
  ], [
    { label: `子どもとして生きる（第${next}世代）`, primary: true, act: () => {
      if (mate) mate.partner = null;
      mate = null;
      generation = next;
      trait = child;
      void start(b.species, b.young, at);
    } },
    { label: "出会った別の生き物として生きる", act: () => {
      generation = 1;
      trait = { speed: 1, size: 1 };
      rebornChooser();
    } },
  ]);
}

// かみついた直後、ほんの一瞬だけ時間を止める残りの秒（当たった手ごたえ）
let hitStop = 0;

// いまの目標（画面の上に出す。「何をしたらよいか分からない」というオーナーの感想から）
function goalText(): string {
  const p = player!;
  if (p.growth < 1) {
    if (p.creature.diet === "carnivore") return "目標: 獲物に Space でかみついて、食べて大きく育つ";
    // 草食: いちばん近いごちそうの向きと距離も出す（危ない所にしか無い）
    const f = feasts.nearest(p.creature.pos.x, p.creature.pos.y);
    return f && f.d < 300 ? `目標: 食べて大きく育つ（光る ごちそうは一気に育つ: ${dirWord(f.p.x, f.p.z)}へ ${Math.round(f.d)}m）` : "目標: 植物を食べて、大きく育つ";
  }
  if (pendingMate) return "ライバルと戦う: Space で技を当てて、追い払う";
  if (!mate) return "目標: 同じ種の相手を探して、そばで E（求愛）";
  if (brood && hatching) return "卵がかえる……";
  if (brood) {
    const left = Math.max(0, Math.ceil(BROOD_SECONDS - brood.elapsed));
    const far = guarding() ? "" : `・巣から ${Math.round(p.creature.pos.distanceTo(brood.pos))}m`;
    return `巣を守る: 卵 ${eggsLeft()}/${EGGS}・かえるまで ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}${far}`;
  }
  return "目標: 巣にしたい所で B（開けた所が安全。水辺と森の奥は危ない）";
}

// カメラから見た向きの言葉（前・右前・右…）
function dirWord(x: number, z: number): string {
  const me = player!.creature;
  let a = Math.atan2(x - me.pos.x, z - me.pos.y) - follow.yaw;
  a = Math.atan2(Math.sin(a), Math.cos(a));
  // a が + のとき、カメラから見て左（three.js は、+Z を向くと +X が左）
  return ["うしろ", "右うしろ", "右", "右前", "前", "左前", "左", "左うしろ", "うしろ"][Math.round((a + Math.PI) / (Math.PI / 4))];
}

// 肉食の自分が、口の届く所でできること: 死体を食べる・獲物にかみつく
function preyAction() {
  const me = player!.creature;
  me.mouth(mouthPos, 0.45);
  for (const n of herds.npcs) {
    const c = n.creature;
    if (c.diet === "carnivore") continue;
    const name = SPECIES[c.species].name;
    if (n.dead) {
      if (n.meals > 0 && bodyDist(c, mouthPos) < c.length * 0.12 + 1.8) {
        return { label: `${name}の死体を食べる`, done: () => (n.meals--, { food: 0.45, note: n.meals > 0 ? "肉を食べた。肉は栄養が多いので、しばらく食べなくてよい" : "食べつくした" }) };
      }
    }
    // 生きた獲物には、Space（戦う）でかみつく（2026-11-29。前は E で1回かむと倒れた）
  }
  return null;
}
function refreshEveryone() {
  everyone.length = 0;
  everyone.push(...herds.creatures());
  if (player) everyone.push(player.creature);
}

// 音の左右（−1 左 〜 1 右）。カメラから見て、どちら側にあるか
const toObj = new THREE.Vector3();
const camRight = new THREE.Vector3();
function panOf(p: THREE.Vector3): number {
  camRight.setFromMatrixColumn(camera.matrixWorld, 0);
  toObj.subVectors(p, camera.position).normalize();
  return toObj.dot(camRight);
}

// 足が地面についた: 足音・土ぼこり（水の中は水しぶき）・近くの大きな恐竜なら画面を少しゆらす
function onStep(c: Creature, running: boolean) {
  const p = c.object.position;
  const dist = p.distanceTo(camera.position);
  if (dist > 160) return;
  const wet = waterDepthAt(c.pos.x, c.pos.y) > 0.05;
  audio.step(c.length, dist, wet, running, panOf(p));
  if (dist < 90) {
    // 足のあたり（体の左右・前後に少しずらす）
    const side = (Math.random() - 0.5) * c.length * 0.12;
    const along = (Math.random() - 0.3) * c.length * 0.2;
    const x = c.pos.x + Math.sin(c.heading) * along + Math.cos(c.heading) * side;
    const z = c.pos.y + Math.cos(c.heading) * along - Math.sin(c.heading) * side;
    fx.puff(x, wet ? WATER_Y : p.y, z, 0.25 + c.length * 0.07, wet ? 6 : running ? 4 : 2, wet);
  }
  if (mode === "play") follow.bump(((c.length * c.length) / (dist + 6) ** 2) * (running ? 0.07 : 0.04));
}

// --- 画面と操作
type Mode = "loading" | "title" | "choose" | "play";
let mode: Mode = "loading";
const playable = SPECIES_IDS.filter((id) => inField(id));
let seen = new Set<SpeciesId>();

// 種ごとの得意なこと（恐竜えらびのカードに出す）。遅い種は、遅いなりの身の守り方がある（どれも想像をふくむ。docs/game.md）
const STRENGTH: Partial<Record<SpeciesId, string>> = {
  triceratops: "角で突いて戦える。走りながら当てると突進になり、ティラノもはね飛ばす。走るのは苦手。",
  edmontosaurus: "群れで暮らし、二本足で速く走れる。しっぽで払って押し返し、そのすきに逃げる。",
  ankylosaurus: "骨のよろいと、しっぽのこん棒。うしろへ振って当てると、相手がひるむ。とても遅い。",
  ornithomimus: "いちばん足が速い。小さいので、見つかる前に逃げる。",
  dakotaraptor: "大きなラプトル。速く走り、走りながら かぎ爪でとびかかる。鳴くと仲間が集まり、一緒に狩る。",
};
// 恐竜えらびに出すもの。肉食は、速く走れる若いティラノを先に（大人も選べる）
const choices = playable.flatMap((id) => {
  const adult = { key: id as string, species: id, name: SPECIES[id].name, length: SPECIES[id].length, runTop: RUN_SPEED[id], summary: STRENGTH[id] };
  if (id !== "trex") return [adult];
  const y = YOUNG_TREX;
  return [
    { key: y.key, species: id, name: y.name, length: y.length, runTop: y.runTop, summary: "まだ若く、体が軽くて足が速い。小さな獲物を追いかけてしとめる。" },
    { ...adult, summary: "大人。重くて走れないが、力が強い。しのび足で近づくか、死体をにおいで探す。" },
  ];
});
const ui = createUi(choices, {
  begin() {
    audio.start();
    audio.ui();
    mode = "choose";
    ui.showChooser();
  },
  choose: (key) => void start(choices.find((c) => c.key === key)!.species, key === YOUNG_TREX.key),
  resume: () => setPaused(false),
  reselect() {
    setPaused(false);
    input.enabled = false;
    mode = "choose";
    ui.showChooser();
  },
  zukan() {
    setPaused(false);
    zukan.open(player?.creature.species);
  },
  credits: () => document.querySelector<HTMLDialogElement>("#credits")?.showModal(),
  setTime: (h) => gameClock.jumpTo(h),
  setQualityAuto: (auto) => quality.setAuto(auto),
  setVolume(v) {
    audio.volume = v;
    try {
      localStorage.setItem("dinova.volume", String(v));
    } catch {
      // 覚えられなくても遊べる
    }
  },
  interact: () => player?.interact(),
  rest: () => player?.rest(),
  call: () => player?.call(),
  toggleRun: () => input.toggleRun(),
  fullscreen: toggleFullscreen,
  openZukan: (id) => zukan.open(id),
}, { qualityAuto: quality.auto, volume: audio.volume });

// 全画面（ブラウザのタブやブックマークの枠を隠す）。もどるのは Esc（ブラウザの決まり）か、もう一度 F
function toggleFullscreen() {
  if (document.fullscreenElement) void document.exitFullscreen();
  else void document.documentElement.requestFullscreen?.().catch(() => ui.notice("このブラウザでは、全画面にできなかった"));
}
const raycaster = new THREE.Raycaster();
const input = createInput(ui.layer, {
  interact: () => player?.interact(),
  attack: () => player?.attack(),
  rest: () => player?.rest(),
  call: () => player?.call(),
  nest: layEggs,
  fullscreen: toggleFullscreen,
  pause() {
    if (document.body.classList.contains("zukan-open")) zukan.close();
    else if (ui.helpOpen) ui.setHelp(false);
    else if (mode === "play") setPaused(!ui.paused);
  },
  help: () => ui.setHelp(!ui.helpOpen),
  photo: () => ui.togglePhoto(),
  look: (dx, dy) => follow.look(dx, dy),
  zoom: (f) => follow.zoomBy(f),
  // 恐竜をクリック: その種の図鑑をひらく
  click(x, y) {
    raycaster.setFromCamera(new THREE.Vector2((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1), camera);
    const list = herds.creatures();
    const hit = raycaster.intersectObjects(list.map((c) => c.object), true)[0];
    const c = hit && list.find((d) => d.object.getObjectById(hit.object.id));
    // まず短いカードを出す。長い解説（研究のいま）は、カードのボタンから
    if (c) ui.info(c.species);
  },
});

function setPaused(on: boolean) {
  ui.setPause(on);
  audio.suspend(on);
}


// 恐竜を選んだ: その恐竜を置いて、遊び始める
let starting = false;
async function start(id: SpeciesId, young = false, at?: THREE.Vector2) {
  if (starting) return;
  starting = true;
  audio.start();
  // 草食は、子ども（大人の 4割の体長）から始めて、食べて育つ。若いティラノは 6m から 9m まで育つ。
  // 大人のティラノだけは、育たない（重くて走れない大人を、そのまま遊ぶ用）。
  // 小さいうちは走るのが少し遅い、という形にした目安（研究の値ではない）。
  // 子どもの歩く速さは、歩く動きの 4倍にした（小さな体は足の運びが速い。2.4倍では秒速 0.9m で、歩くのがつらかった）
  // 親から受け継いだ個体差（第1世代は、ふつうの体）
  const adult = { length: SPECIES[id].length * trait.size, run: RUN_SPEED[id] * trait.speed, walkX: 2.0 };
  const child: Variant | null = young
    ? { ...YOUNG_TREX, length: YOUNG_TREX.length * trait.size, runTop: YOUNG_TREX.runTop * trait.speed }
    : id === "trex"
      ? null
      : { key: id, name: SPECIES[id].name, length: adult.length * 0.4, runTop: adult.run * (id === "dakotaraptor" ? 0.9 : 0.7), runClip: "Run", runClipSpeed: RUN_CLIP_SPEED[id] ?? 0, walkX: 4 };
  const c = await Creature.create(id, child);
  if (player) scene.remove(player.creature.object);
  player = new Player(c, {
    flora,
    others: () => everyone,
    notify: (t) => ui.notice(t),
    onAte: () => audio.eat(),
    onDrank: () => audio.drink(),
    prey: preyAction,
    social: socialAction,
    feast() {
      const me = player!.creature;
      me.mouth(mouthPos, 0.45);
      const p = feasts.near(mouthPos.x, mouthPos.y, 2.6 + me.length * 0.1);
      return p ? () => feasts.eat(p) : null;
    },
    onAttack: playerAttack,
    onCall() {
      audio.call(c.species, 0);
      const heard = herds.playerCalled(c);
      // 草食の声は、肉食の恐竜にも聞こえる。仲間を呼べるが、ねらわれるきっかけにもなる
      const lured = c.diet === "carnivore" ? 0 : herds.lureHunters(c);
      ui.notice(
        (heard ? "仲間が鳴き返した。しばらく、まわりに集まってくる" : "鳴いた。近くに、同じ種の仲間はいない") +
          (lured ? "。でも、声は肉食の恐竜にも聞こえた" : ""),
      );
    },
  });
  c.onStep = onStep;
  if (child) player.startGrowing(young ? { length: 9 * trait.size, run: 7.5 * trait.speed, walkX: 2.2 } : adult);
  if (mate) mate.partner = null;
  mate = null;
  pendingMate = null;
  lastFoe = null;
  // 前の巣と、かえった子どもたちを片付ける（子として続けるときは、巣はもう片付いている）
  clearNest();
  clearHatchlings();
  player.onGrew = (stage) =>
    ui.toast(stage === "adult" ? "大人になった" : "若者になった", stage === "adult" ? `体長 ${c.length.toFixed(1)}m。もう、これ以上は大きくならない` : `体長 ${c.length.toFixed(1)}m。食べるほど、大きく育つ`);
  // 始める所: 真ん中の池の北の、乾いた陸。ほかの恐竜と重ならない所を、外へ広げながら探す
  // 子として続けるときは、巣のそばから
  const from = at ? { x: at.x, z: at.y } : START;
  let sx = from.x;
  let sz = from.z;
  for (let r = 0; r < 60; r += 3) {
    const a = r * 0.9;
    sx = from.x + Math.cos(a) * r;
    sz = from.z + Math.sin(a) * r;
    const clear = herds.creatures().every((o) => o.pos.distanceTo(new THREE.Vector2(sx, sz)) > (o.length + c.length) * 0.6);
    if (waterDepthAt(sx, sz) <= 0 && clear && flora.obstaclesNear(sx, sz, c.length * 0.4).length === 0) break;
  }
  // 池の方を向く
  player.spawn(sx, sz, Math.atan2(START.lookX - sx, START.lookZ - sz));
  scene.add(c.object);
  refreshEveryone();
  follow.snapBehind(c);
  // 出会った生き物の記録は、世代をこえて残る（生まれ変われる先が増えていく）
  seen.add(id);
  safe.copy(c.pos);
  hunter = null;
  mode = "play";
  ui.showHud(id, generation > 1 ? `${c.name}・第${generation}世代` : c.name);
  input.enabled = true;
  fade = 0;
  ui.toast(`${c.name}になった`, child ? "まだ小さい。食べると、大きく育つ" : "大人。重くて走れないが、力が強い");
  starting = false;
}

addEventListener("resize", () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// 地面ができるまでかぶせている画面（index.html の #loading）を、地面と恐竜がそろったら消して、タイトルを出す
let loadingEl = document.getElementById("loading");
let herdsReady = false;
void herds.populate().then(() => {
  for (const c of herds.creatures()) c.onStep = onStep;
  refreshEveryone();
  herdsReady = true;
});
function finishLoading() {
  if (!loadingEl) return;
  const e = loadingEl;
  loadingEl = null;
  e.classList.add("done");
  e.addEventListener("transitionend", () => e.remove(), { once: true });
  mode = "title";
  ui.showTitle();
}

// --- タイトルの間のカメラ: 池のまわりを、低い所からゆっくり回る
let orbit = 0.6;
function titleCamera(dt: number) {
  orbit += dt * 0.022;
  const cx = 118;
  const cz = 4;
  const r = 46;
  const x = cx + Math.cos(orbit) * r;
  const z = cz + Math.sin(orbit) * r;
  const y = Math.max(heightAt(x, z), WATER_Y) + 9;
  camera.position.set(x, y, z);
  camera.lookAt(cx, heightAt(cx, cz) + 4, cz);
  if (camera.fov !== 46) {
    camera.fov = 46;
    camera.updateProjectionMatrix();
  }
}

// --- 毎フレームの処理
const timer = new THREE.Timer();
const sunView = new THREE.Vector3();
const focus2 = new THREE.Vector2();
const size = new THREE.Vector2();
const tint = new THREE.Color();
let fade = 0; // 画面の明るさ（0 暗い 〜 1。始めるときに、暗い所から明るくなる）
let slowTimer = 0;
let windTime = 0;

function tick(dt: number) {
  const reading = document.body.classList.contains("zukan-open");
  const paused = mode === "play" && ui.paused;
  if (mode === "play") input.enabled = !paused && !reading;
  hitStop = Math.max(0, hitStop - dt);
  const sim = paused ? 0 : hitStop > 0 ? dt * 0.05 : dt;
  // 眠っている間は、時間が早く進む
  const gameHours = gameClock.update(sim * (player?.sleeping ? 14 : 1));
  updateWeather(sim);
  alarmCool = Math.max(0, alarmCool - sim);
  sky.update(sim);

  if (mode === "play" && player) {
    const move = input.poll(dt);
    player.update(sim, gameHours, { ...move, yaw: follow.yaw, pitch: follow.pitch });
    focus2.copy(player.creature.pos);
  } else {
    input.poll(dt);
    focus2.set(camera.position.x, camera.position.z);
  }
  herds.update(sim, gameHours, focus2);
  feasts.update(sim);
  if (mode === "play") updateBrood(sim);
  for (const h of hatchlings) h.update(sim);
  if (mode === "play" && player) follow.update(dt, player.creature, player.running);
  else titleCamera(dt);
  camera.updateMatrixWorld();

  terrain.update(camera);
  flora.update(camera);
  sky.follow(camera);
  fitShadow();

  // --- 見た目に渡す値
  const st = sky.state;
  windTime += sim;
  // 風の強さは、ゆっくり変わる
  const wind = 0.75 + 0.35 * Math.sin(windTime * 0.07) + 0.2 * Math.sin(windTime * 0.19 + 1.3);
  floraUniforms.wind.value.set(windTime, wind, 0.8, 0.6);
  if (player && mode === "play") {
    const p = player.creature;
    floraUniforms.push.value.set(p.pos.x, 0, p.pos.y, p.length * 0.24 + 0.7);
    // カメラと自分の恐竜の間に入った葉は、透かす（恐竜が枝に隠れないように）
    floraUniforms.focus.value.set(p.pos.x, p.object.position.y + p.height * 0.7, p.pos.y);
    floraUniforms.clear.value.set(4.5, p.length * 0.16 + 1.6);
  } else {
    floraUniforms.push.value.w = 0;
    floraUniforms.clear.value.set(6, 0);
  }
  sunView.copy(st.lightDir).transformDirection(camera.matrixWorldInverse);
  floraUniforms.sunView.value.copy(sunView);
  floraUniforms.sunColor.value.copy(st.lightColor).multiplyScalar(0.2);
  water.uniforms.uTime.value = windTime;
  water.uniforms.uLightDir.value.copy(st.lightDir);
  water.uniforms.uSunColor.value.copy(st.lightColor);
  tint.copy(sky.hemi.color).multiplyScalar(sky.hemi.intensity * 0.45);
  water.uniforms.uLight.value.copy(st.lightColor).multiplyScalar(0.3 * Math.max(0, st.lightDir.y)).add(tint);
  fade = Math.min(1, fade + dt * (mode === "loading" ? 0 : 0.8));
  post.uniforms.uFade.value = fade;
  post.uniforms.uExposure.value = st.exposure;
  post.uniforms.uFogDensity.value = st.fogDensity;

  renderer.getDrawingBufferSize(size);
  const ground = heightAt(camera.position.x, camera.position.z);
  fx.update(sim, camera, st.lightColor, 1 - st.night, sunView, ground, size.y, weather.rain);
  // 見つけるもの: 近づいたら、短いカードを出す
  if (mode === "play" && player && sim > 0) {
    const f = finds.update(sim, player.creature.pos, player.creature.length * 0.5 + 3.5);
    if (f) {
      const t = FIND_TEXT[f.kind];
      audio.ui();
      ui.find(t.name, t.lines, `見つけた種類 ${finds.known}/${finds.total}`);
    }
  } else finds.update(sim, focus2, -1);

  // --- ゆっくりでよいもの（0.2秒ごと）: 音の大きさ・画面の数字・「見つけた」の知らせ
  slowTimer -= dt;
  if (slowTimer <= 0) {
    slowTimer = 0.2;
    const cx = camera.position.x;
    const cz = camera.position.z;
    audio.ambient({ wind: Math.min(1, wind), forest: forestAt(cx, cz), water: wetnessAt(cx, cz), night: st.night, rain: weather.rain });
    if (mode === "play" && player) {
      ui.vitals(player.food, player.water, player.stamina, player.tired);
      ui.hp(player.creature.hp);
      // 戦っている相手（向こうから戦いに来た相手か、最後に技を当てた相手）の体力
      lastFoeLeft -= 0.2;
      const f = herds.foeOf(player.creature) ?? (lastFoe && lastFoeLeft > 0 && !lastFoe.dead ? lastFoe : null);
      ui.foe(f ? `${f.rival ? "ライバルの" : ""}${SPECIES[f.creature.species].name}` : null, f?.creature.hp ?? 0);
      // ライバルがあきらめた（戦う時間が切れた・遠くへ離れた）: 最後まで負けなかったので、相手と結ばれる
      if (pendingMate && !herds.npcs.some((n) => n.rival)) winCourtship();
      ui.growth(player.growth, player.creature.length);
      ui.life(1 - player.age / LIFE_HOURS, Math.floor(player.age / 24) + 1);
      if (player.age >= LIFE_HOURS && !ui.storyOpen) endOfLife();
      ui.clock(gameClock.hours);
      ui.prompt(input.enabled ? (player.prompt()?.label ?? null) : null);
      const me = player.creature;
      // ねらわれている間の知らせ。ねらわれていなければ、10秒ごとに「安全だった所」を覚える
      hunterLeft -= 0.2;
      if (hunter && (hunterLeft <= 0 || hunter.pos.distanceTo(me.pos) > 90)) hunter = null;
      safeTimer -= 0.2;
      if (!hunter && safeTimer <= 0) {
        safeTimer = 10;
        if (herds.creatures().every((c) => c.diet !== "carnivore" || c.pos.distanceTo(me.pos) > 70)) safe.copy(me.pos);
      }
      const fightingMe = herds.foeOf(me);
      if (fightingMe && !fightingMe.rival) ui.sense(`${SPECIES[fightingMe.creature.species].name}と戦っている: Space で反撃するか、走って逃げる`, true);
      else if (hunter) ui.sense(`${SPECIES[hunter.species].name}が追ってくる（${Math.round(hunter.pos.distanceTo(me.pos))}m）`, true);
      else if (brood) {
        // 巣を守っている間は、残りの卵と時間。肉食の恐竜が巣に近いときは赤く
        const b = brood;
        const near = herds.creatures().some((c) => c.diet === "carnivore" && !c.dead && c.pos.distanceTo(b.pos) < 60);
        ui.sense(goalText(), near);
      } else if (me.diet === "carnivore") {
        // 肉食: いちばん近い死体を、においで知る（ティラノは、においを感じる脳の部分が大きかった。docs/life.md の遊びの原則）
        let best = Infinity;
        let dir = "";
        for (const n of herds.npcs) {
          if (!n.dead || n.meals <= 0) continue;
          const d = n.creature.pos.distanceTo(me.pos);
          if (d >= best || d > 400) continue;
          best = d;
          // カメラから見た向き（前・右前・右…）
          let a = Math.atan2(n.creature.pos.x - me.pos.x, n.creature.pos.y - me.pos.y) - follow.yaw;
          a = Math.atan2(Math.sin(a), Math.cos(a));
          // a が + のとき、カメラから見て左（three.js は、+Z を向くと +X が左）
          dir = ["うしろ", "右うしろ", "右", "右前", "前", "左前", "左", "左うしろ", "うしろ"][Math.round((a + Math.PI) / (Math.PI / 4))];
        }
        ui.sense(best < Infinity ? `肉のにおいがする: ${dir}へ ${Math.round(best)}m` : goalText());
      } else ui.sense(goalText());
      for (const c of herds.creatures()) {
        if (seen.has(c.species) || c.pos.distanceTo(me.pos) > 45) continue;
        seen.add(c.species);
        ui.toast(`${SPECIES[c.species].name}がいる`, "右クリックすると、図鑑のカードをひらく");
      }
    }
  }
  ui.update(dt);

  renderer.info.reset();
  post.render(scene, camera);
  quality.update();
  if (mode === "loading" && terrain.ready && herdsReady) finishLoading();
}

renderer.setAnimationLoop(() => {
  timer.update();
  // タブを切り替えて戻ったときに、恐竜が一気にワープしないよう、1フレームの時間に上限を付ける
  tick(Math.min(timer.getDelta(), 0.1));
});

// 開発中に、ブラウザの操作ツールから状態を読めるようにする
Object.assign(window, {
  __dinova: {
    renderer, scene, camera, clock: gameClock, sky, post, water, terrain, flora, herds, fx, audio, ui, input, follow, quality, zukan,
    get player() {
      return player;
    },
    get mode() {
      return mode;
    },
    get brood() {
      return brood;
    },
    get mate() {
      return mate;
    },
    socialAction,
    layEggs,
    hatchlings,
    feasts,
    start,
    tick,
    land: { heightAt, forestAt, waterDepthAt },
    weather,
    finds,
  },
});
