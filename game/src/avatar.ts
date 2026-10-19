import * as THREE from "three";

// 歩くモードの「自分の姿」（アバター）。化石の調査員／パークのレンジャーを、three.js の形（箱・カプセル・球）だけで作る。
// 生成 AI の枠は恐竜に使うので、人はコードで作る。見た目は角ばった低ポリゴン（flatShading）にして、恐竜のリアルな形と
// ぶつからず、子どもにも分かりやすい形にした。既存のゲームのキャラクターには似せない（頭身は本物の人に近い 7 頭身）。
// 大きさは本物の人（帽子なしで 1.70m）。恐竜の大きさが比べて分かるように。
// 決めたことと確かめた数字は docs/walk.md の「自分の姿（アバター）」

// --- 見た目の設定（パネルで選ぶ。localStorage に保存する）
export type HatId = "none" | "explorer" | "cap" | "beanie";
export type AvatarLook = {
  skin: string;
  hair: string;
  shirt: string;
  pants: string;
  hat: HatId;
  hatColor: string;
  pack: boolean;
  packColor: string;
};

// 色の候補。名前は、色の丸いボタンの読み上げ（aria-label）とマウスを乗せたときの説明に使う。
// 肌は、明るい色から暗い色まで本物の人の肌の幅をそろえた（どの子も自分に近い色を選べるように）。
// 名前は明るさだけで呼ぶ（「ふつう」のような名前は、ほかの色がふつうでないように読めるので使わない）。
// どの色の行にも、最後に「じぶんで選ぶ」（input type=color）を付けるので、ここに無い色も選べる
export const PALETTE: Record<"skin" | "hair" | "shirt" | "pants" | "hatColor" | "packColor", { name: string; color: string }[]> = {
  skin: [
    { name: "とても明るい", color: "#f7dcc8" },
    { name: "明るい", color: "#efc4a2" },
    { name: "やや明るい", color: "#dda77e" },
    { name: "中くらい", color: "#c48b5f" },
    { name: "やや濃い", color: "#a26a43" },
    { name: "濃い", color: "#7d4e2f" },
    { name: "とても濃い", color: "#58351f" },
    { name: "いちばん濃い", color: "#3c2416" },
  ],
  hair: [
    { name: "黒", color: "#1d1a17" },
    { name: "こげ茶", color: "#3d2718" },
    { name: "茶色", color: "#70452a" },
    { name: "金色", color: "#d9b45c" },
    { name: "赤毛", color: "#a5462a" },
    { name: "灰色", color: "#9b9890" },
  ],
  shirt: [
    { name: "レンジャーの緑", color: "#5d7838" },
    { name: "カーキ", color: "#bfa36a" },
    { name: "赤", color: "#c2382c" },
    { name: "オレンジ", color: "#e27a26" },
    { name: "黄色", color: "#ecc232" },
    { name: "水色", color: "#4fa3d9" },
    { name: "紺", color: "#2c3d6e" },
    { name: "むらさき", color: "#8a4bab" },
    { name: "ピンク", color: "#e58fb2" },
    { name: "白", color: "#ecebe6" },
  ],
  pants: [
    { name: "茶色", color: "#6b4a2c" },
    { name: "カーキ", color: "#a3895b" },
    { name: "オリーブ", color: "#55602f" },
    { name: "ジーンズ", color: "#3d5a80" },
    { name: "紺", color: "#26324d" },
    { name: "黒", color: "#2a2a2a" },
  ],
  hatColor: [
    { name: "カーキ", color: "#c7ad78" },
    { name: "レンジャーの緑", color: "#55702f" },
    { name: "茶色", color: "#7a5532" },
    { name: "赤", color: "#c2382c" },
    { name: "水色", color: "#4fa3d9" },
    { name: "黄色", color: "#ecc232" },
  ],
  packColor: [
    { name: "オレンジ", color: "#d06a25" },
    { name: "茶色", color: "#7a5532" },
    { name: "緑", color: "#4d6a32" },
    { name: "青", color: "#35629a" },
    { name: "赤", color: "#b33a2e" },
  ],
};

export const HATS: { id: HatId; name: string }[] = [
  { id: "explorer", name: "たんけん帽" },
  { id: "cap", name: "キャップ" },
  { id: "beanie", name: "ニット帽" },
  { id: "none", name: "なし" },
];

// はじめの姿: パークのレンジャー（緑のシャツ・カーキの探検帽・オレンジのリュック）
export const DEFAULT_LOOK: AvatarLook = {
  skin: PALETTE.skin[3].color,
  hair: PALETTE.hair[1].color,
  shirt: PALETTE.shirt[0].color,
  pants: PALETTE.pants[1].color,
  hat: "explorer",
  hatColor: PALETTE.hatColor[0].color,
  pack: true,
  packColor: PALETTE.packColor[0].color,
};

const STORAGE_KEY = "dinova.avatar";
const isColor = (v: unknown): v is string => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v);

// 保存した姿を読む。読めない・壊れている・知らない値は、その項目だけはじめの姿にする
// （プライベートブラウズなどで localStorage が使えなくても、はじめの姿で遊べる）
export function loadLook(): AvatarLook {
  const look = { ...DEFAULT_LOOK };
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as Partial<Record<keyof AvatarLook, unknown>> | null;
    if (!raw || typeof raw !== "object") return look;
    for (const k of ["skin", "hair", "shirt", "pants", "hatColor", "packColor"] as const) if (isColor(raw[k])) look[k] = raw[k];
    if (HATS.some((h) => h.id === raw.hat)) look.hat = raw.hat as HatId;
    if (typeof raw.pack === "boolean") look.pack = raw.pack;
  } catch {
    // 読めなくても遊べる
  }
  return look;
}

export function saveLook(look: AvatarLook) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(look));
  } catch {
    // 保存できなくても、今の間はその姿で遊べる
  }
}

// --- 体の寸法（m）。本物の大人の割合に近づけた（頭の高さ ≒ 身長の 1/7）
const FOOT_H = 0.08; // 足首の高さ（地面から）
const THIGH = 0.43; // 太もも（股関節〜ひざ）
const SHIN = 0.4; // すね（ひざ〜足首）
const LEG = THIGH + SHIN;
const HIP_Y = FOOT_H + LEG; // 立っているときの股関節の高さ 0.91m
const HIP_X = 0.095; // 股関節の左右の位置
const SHOULDER = { x: 0.225, y: 0.49 }; // 肩の位置（股関節の高さから）
const UPPER_ARM = 0.29;
const FOREARM = 0.25;
const HEAD = { y: 0.67, r: 0.112, sy: 1.08 }; // 頭の中心（股関節の高さから）。てっぺんが地面から 1.70m
const TOE = 0.17; // 足首からつま先まで（つま先で地面をけるときの回る半径）
const HEEL = 0.06; // 足首からかかとまで

// --- 歩き方の数字。歩く 1.4m/秒・走る 4.5m/秒 のときの人の測った値に近づけた（docs/walk.md）
// 1歩の長さ（m）。歩く 1.4m/秒で 0.72m（1秒に約 1.9 歩）、走る 4.5m/秒で 1.53m（1秒に約 2.9 歩）
export const stepLength = (v: number) => 0.36 + 0.26 * v;
const RUN_FROM = 1.6; // この速さから走り方に変わり始め、
const RUN_FULL = 3.8; // この速さで完全に走り方になる

type Leg = { hip: THREE.Group; knee: THREE.Group; ankle: THREE.Group; side: 1 | -1 };
type Arm = { shoulder: THREE.Group; elbow: THREE.Group; side: 1 | -1 };

export type AvatarModel = {
  object: THREE.Group;
  setLook(look: AvatarLook): void;
  // 毎フレーム呼ぶ。moved はこのフレームに実際に進んだ距離（m）。
  // 足の動きの進み具合（位相）を時間ではなく進んだ距離で進めるので、柵に向かって足踏みしているときは足も止まる。
  // slope は、体の向きに沿った地面の傾き（1m 前へ進むと何 m 上がるか）。足を置く高さと靴の傾きを坂に合わせる
  update(dt: number, moved: number, slope?: number): void;
  // 確かめるための値: 今の速さ（なめらかにした値）と、足の動きの位相（0〜1）
  readonly speed: number;
  readonly phase: number;
};

export function createAvatar(look: AvatarLook = DEFAULT_LOOK): AvatarModel {
  // 材質は部位ごとに1つずつ持ち、色を変えるときは色だけ変える（形を作り直さない）
  const mat = (color: string | number, rough = 0.85) =>
    new THREE.MeshStandardMaterial({ color, roughness: rough, flatShading: true });
  const M = {
    skin: mat(look.skin, 0.7),
    hair: mat(look.hair, 0.9),
    shirt: mat(look.shirt),
    pants: mat(look.pants),
    hat: mat(look.hatColor),
    hatDark: mat(look.hatColor),
    pack: mat(look.packColor),
    packDark: mat(look.packColor),
    boot: mat(0x4a3222, 0.75),
    belt: mat(0x3a2a1c, 0.6),
    eye: mat(0x1a1a1a, 0.4),
    mouth: mat(0x7a2e26, 0.6),
  };

  const part = (geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    return mesh;
  };
  // 手足はカプセル。長さ len の分だけ下へ伸びる（上の端が関節の位置）
  const limb = (r: number, len: number, m: THREE.Material) => part(new THREE.CapsuleGeometry(r, len - 2 * r, 2, 7), m, 0, -len / 2);

  const root = new THREE.Group();
  root.name = "avatar";
  // 股関節の高さの台。歩くと上下する。脚は胴の傾きにつられないよう、ここに付ける
  const hips = new THREE.Group();
  hips.position.y = HIP_Y;
  root.add(hips);
  hips.add(part(new THREE.BoxGeometry(0.33, 0.18, 0.21), M.pants, 0, 0.04, 0)); // 腰

  function makeLeg(side: 1 | -1): Leg {
    const hip = new THREE.Group();
    hip.position.set(side * HIP_X, 0, 0);
    hip.add(limb(0.085, THIGH + 0.04, M.pants)); // ひざで すねと重ねて、曲げてもすき間が出ないように
    const knee = new THREE.Group();
    knee.position.y = -THIGH;
    hip.add(knee);
    knee.add(limb(0.07, SHIN + 0.02, M.pants));
    const ankle = new THREE.Group();
    ankle.position.y = -SHIN;
    knee.add(ankle);
    // 靴: 足首から前（つま先 TOE）と後ろ（かかと HEEL）へ。底がちょうど地面（足首の FOOT_H 下）に来るように
    const boot = new THREE.BoxGeometry(0.115, FOOT_H + 0.02, TOE + HEEL);
    ankle.add(part(boot, M.boot, 0, -FOOT_H / 2 + 0.01, (TOE - HEEL) / 2));
    ankle.add(part(new THREE.CylinderGeometry(0.066, 0.066, 0.12, 7), M.boot, 0, 0.03, 0)); // 靴の筒
    hips.add(hip);
    return { hip, knee, ankle, side };
  }
  const legs = [makeLeg(1), makeLeg(-1)] as const;

  // 胴より上（前かがみ・ひねりはここを回す）
  const spine = new THREE.Group();
  spine.position.y = 0.1;
  hips.add(spine);
  // 胴: 上が少し広い四角すい台（角ばった形にして、低ポリゴンの見た目にそろえる）
  const torsoGeo = new THREE.CylinderGeometry(0.27, 0.23, 0.44, 4, 1);
  torsoGeo.rotateY(Math.PI / 4);
  torsoGeo.scale(1, 1, 0.62);
  spine.add(part(torsoGeo, M.shirt, 0, 0.21, 0));
  spine.add(part(new THREE.BoxGeometry(0.34, 0.05, 0.215), M.belt, 0, -0.03, 0)); // ベルト
  spine.add(part(new THREE.CylinderGeometry(0.05, 0.055, 0.1, 7), M.skin, 0, 0.47, 0)); // 首

  const head = new THREE.Group();
  head.position.y = HEAD.y - 0.1;
  spine.add(head);
  const skull = part(new THREE.IcosahedronGeometry(HEAD.r, 1), M.skin);
  skull.scale.set(1, HEAD.sy, 1);
  head.add(skull);
  // 髪: 頭より少し大きい半球を、後ろへ傾けてかぶせる。生えぎわは おでこ（目の上）→ 耳の高さ → えり足 と下がる。
  // 半球より深くすると、ほおまで髪で隠れて、顔がひげのように暗く見えた
  const hairGeo = new THREE.SphereGeometry(HEAD.r + 0.012, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2);
  const hair = part(hairGeo, M.hair, 0, 0.005, -0.006);
  hair.rotation.x = -0.55;
  hair.scale.set(1, HEAD.sy, 1);
  head.add(hair);
  // 目・まゆ・鼻・口（どちらを向いているかが遠くからでも分かるように。表情は、にこやかに少し口角を上げる）
  for (const s of [1, -1]) {
    head.add(part(new THREE.SphereGeometry(0.019, 6, 4), M.eye, s * 0.042, 0.012, HEAD.r - 0.014));
    const brow = part(new THREE.BoxGeometry(0.042, 0.011, 0.014), M.hair, s * 0.043, 0.045, HEAD.r - 0.012);
    brow.rotation.z = s * -0.12;
    head.add(brow);
    const lip = part(new THREE.BoxGeometry(0.026, 0.009, 0.01), M.mouth, s * 0.017, -0.046, HEAD.r - 0.012);
    lip.rotation.z = s * 0.3;
    head.add(lip);
  }
  const nose = part(new THREE.ConeGeometry(0.022, 0.05, 4), M.skin, 0, -0.012, HEAD.r + 0.01);
  nose.rotation.x = Math.PI / 2;
  head.add(nose);

  // 帽子。種類ごとに作っておき、選んだものだけ見せる
  const hats: Record<HatId, THREE.Group> = { none: new THREE.Group(), explorer: new THREE.Group(), cap: new THREE.Group(), beanie: new THREE.Group() };
  {
    const top = HEAD.r * HEAD.sy; // 頭の中心からてっぺんまで
    // 探検帽: 丸い山と、日よけの広いつば
    const e = hats.explorer;
    // 頭にのせる高さは、つばが まゆの上に来るくらい（低いと、つばの影で顔が暗くなった）
    e.add(part(new THREE.CylinderGeometry(0.1, 0.126, 0.12, 10), M.hat, 0, top, 0));
    e.add(part(new THREE.CylinderGeometry(0.128, 0.128, 0.03, 10), M.hatDark, 0, top - 0.04, 0)); // 帯
    e.add(part(new THREE.CylinderGeometry(0.21, 0.22, 0.014, 14), M.hat, 0, top - 0.055, 0)); // つば
    // キャップ: 丸い山と、前にだけ出るつば
    const c = hats.cap;
    const capCrown = part(new THREE.SphereGeometry(HEAD.r + 0.014, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), M.hat, 0, 0.03, 0);
    capCrown.scale.set(1, 0.95, 1.04);
    c.add(capCrown);
    const visor = part(new THREE.BoxGeometry(0.17, 0.012, 0.11), M.hatDark, 0, 0.04, HEAD.r + 0.035);
    visor.rotation.x = 0.12;
    c.add(visor);
    c.add(part(new THREE.SphereGeometry(0.014, 6, 4), M.hatDark, 0, 0.03 + (HEAD.r + 0.01) * 0.95, 0));
    // ニット帽: 頭を深く包む山と、折り返し、てっぺんのぼんぼり
    const b = hats.beanie;
    const beanieCrown = part(new THREE.SphereGeometry(HEAD.r + 0.016, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), M.hat, 0, 0.02, 0);
    beanieCrown.scale.set(1, 1.15, 1);
    b.add(beanieCrown);
    b.add(part(new THREE.CylinderGeometry(HEAD.r + 0.02, HEAD.r + 0.022, 0.05, 10), M.hatDark, 0, 0.035, 0));
    b.add(part(new THREE.IcosahedronGeometry(0.035, 0), M.hatDark, 0, 0.02 + (HEAD.r + 0.016) * 1.15 + 0.02, 0));
    for (const g of Object.values(hats)) head.add(g);
  }

  function makeArm(side: 1 | -1): Arm {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * SHOULDER.x, SHOULDER.y - 0.1, 0);
    shoulder.add(part(new THREE.IcosahedronGeometry(0.068, 0), M.shirt)); // 肩の丸み
    shoulder.add(limb(0.064, 0.16, M.shirt)); // 半そで
    const upper = limb(0.052, UPPER_ARM + 0.03, M.skin);
    shoulder.add(upper);
    const elbow = new THREE.Group();
    elbow.position.y = -UPPER_ARM;
    shoulder.add(elbow);
    elbow.add(limb(0.048, FOREARM, M.skin));
    elbow.add(part(new THREE.IcosahedronGeometry(0.055, 0), M.skin, 0, -FOREARM - 0.02, 0)); // 手
    spine.add(shoulder);
    return { shoulder, elbow, side };
  }
  const arms = [makeArm(1), makeArm(-1)] as const;

  // リュック: 背中の箱、ふた、横のポケット、肩ひも
  const pack = new THREE.Group();
  {
    const back = -0.075; // 胴の背中の面
    pack.add(part(new THREE.BoxGeometry(0.3, 0.36, 0.15), M.pack, 0, 0.21, back - 0.075));
    pack.add(part(new THREE.BoxGeometry(0.31, 0.1, 0.16), M.packDark, 0, 0.36, back - 0.078)); // ふた
    pack.add(part(new THREE.BoxGeometry(0.2, 0.13, 0.05), M.packDark, 0, 0.12, back - 0.17)); // 前ポケット
    for (const s of [1, -1]) {
      // 肩ひも: 肩の上を通って、胸の前へ下りる
      pack.add(part(new THREE.BoxGeometry(0.045, 0.05, 0.2), M.packDark, s * 0.1, 0.45, 0));
      // 胸の面（上ほど前に出ている）に沿わせる
      const strap = part(new THREE.BoxGeometry(0.045, 0.3, 0.02), M.packDark, s * 0.1, 0.3, 0.122);
      strap.rotation.x = 0.045;
      pack.add(strap);
    }
  }
  spine.add(pack);

  function setLook(l: AvatarLook) {
    M.skin.color.set(l.skin);
    M.hair.color.set(l.hair);
    M.shirt.color.set(l.shirt);
    M.pants.color.set(l.pants);
    M.hat.color.set(l.hatColor);
    // 帽子の帯・つば・リュックのふたは、同じ色を少し暗くして、形の区切りが見えるようにする
    M.hatDark.color.set(l.hatColor).multiplyScalar(0.72);
    M.pack.color.set(l.packColor);
    M.packDark.color.set(l.packColor).multiplyScalar(0.7);
    for (const [id, g] of Object.entries(hats)) g.visible = id === l.hat;
    pack.visible = l.pack;
  }
  setLook(look);

  // --- 動き
  // 足は「どこに足首を置きたいか」を決めてから、太ももとすねの角度を逆算する（2本の骨の IK。余弦定理）。
  // 地面についている間の足首は、体が進んだ分だけちょうど後ろへ下がる位置にするので、作りの上で足が地面をすべらない
  let speed = 0; // なめらかにした速さ（m/秒）
  let phase = 0; // 足の動きの位相（0〜1 で2歩。左足が地面についた瞬間が 0）
  let time = 0;
  const smooth = (x: number) => x * x * (3 - 2 * x);
  const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
  const lerp = THREE.MathUtils.lerp;

  // 靴を傾けたときの足首の位置。c は靴を平らに置いたときの足首の位置（前後）。
  // p > 0（つま先が下がる）はつま先の底、p < 0（つま先が上がる）はかかとの底を地面の同じ所に残したまま回す
  // （支点は靴の底なので、足首の高さ FOOT_H の分も回る。これを入れないと、回すたびに支点が数 cm 動いて、足がすべった）
  function anklePose(c: number, p: number) {
    const sin = Math.sin(p);
    const cos = Math.cos(p);
    if (p >= 0) return { z: c + TOE * (1 - cos) + FOOT_H * sin, y: FOOT_H * cos + TOE * sin };
    return { z: c - HEEL + FOOT_H * sin + HEEL * cos, y: FOOT_H * cos - HEEL * sin };
  }
  const STRIKE = -0.25; // かかとから着くときの靴の傾き（つま先を約 14 度上げる）

  // 片方の足の足首を置く所（体の真下を原点に、前が +z）と、靴の傾き（+ でつま先が下がる）。stance: 地面についているか
  function footTarget(u: number, S: number, front: number, duty: number, g: number, m: number) {
    let z: number;
    let y: number;
    let pitch: number;
    let stance: boolean;
    const toeOff = lerp(0.85, 1.0, g); // けり出すときに、靴をどこまで立てるか（ラジアン）
    if (u < duty) {
      // 地面についている: 足の位置（地面の上の点）は、体から見て、体が進むのと同じ速さで後ろへ下がる
      stance = true;
      const s = u / duty;
      const c = front - S * s;
      // 着いた直後はかかとを支点につま先を下ろし、後半はかかとを上げてつま先を支点に回る
      pitch = s < 0.5 ? STRIKE * (1 - smooth(clamp01(s / 0.15))) : smooth(clamp01((s - 0.55) / 0.45)) * toeOff;
      ({ z, y } = anklePose(c, pitch));
    } else {
      // 浮いている: けり出した所から、次に着く所（前）へ。上へ持ち上げ、走るときは高く上げる
      stance = false;
      const s = (u - duty) / (1 - duty);
      const k = smooth(s);
      const from = anklePose(front - S, toeOff);
      const to = anklePose(front, STRIKE);
      z = lerp(from.z, to.z, k);
      y = lerp(from.y, to.y, k) + lerp(0.1, 0.32, g) * Math.sin(Math.PI * s);
      pitch = lerp(toeOff, STRIKE, k);
    }
    // 止まっているときは、足を体の真下にそろえる（m が 0 のとき）
    return { z: z * m, y: lerp(FOOT_H, y, m), pitch: pitch * m, stance };
  }

  // 太もも・すね・足首の角度を、足首を置きたい所から決める。hipY は股関節の高さ
  function solveLeg(leg: Leg, tz: number, ty: number, pitch: number, hipY: number) {
    const dz = tz;
    const dy = ty - hipY; // マイナス（下）
    const d = Math.min(LEG - 0.001, Math.max(Math.abs(THIGH - SHIN) + 0.01, Math.hypot(dz, dy)));
    const toTarget = Math.atan2(dz, -dy); // 真下から前へ何ラジアンか
    const atHip = Math.acos(clamp01((THIGH * THIGH + d * d - SHIN * SHIN) / (2 * THIGH * d)));
    const atKnee = Math.acos(Math.max(-1, Math.min(1, (THIGH * THIGH + SHIN * SHIN - d * d) / (2 * THIGH * SHIN))));
    // ひざは前に出る向きに曲げる（人のひざ）。太ももは目標の向きより atHip だけ前へ
    const thigh = toTarget + atHip;
    const bend = Math.PI - atKnee;
    leg.hip.rotation.x = -thigh;
    leg.knee.rotation.x = bend;
    // 靴の向きは地面に対して決める（太もも・すねの角度を打ち消してから pitch だけ傾ける）
    leg.ankle.rotation.x = pitch + thigh - bend;
  }

  function update(dt: number, moved: number, slope = 0) {
    time += dt;
    // 速さは、実際に進んだ距離からなめらかに求める（柵に当たって止まったら、足も止まる）
    const now = dt > 0 ? moved / dt : 0;
    speed += (now - speed) * Math.min(1, dt * 8);
    const v = Math.max(0, speed);
    const m = smooth(clamp01(v / 0.6)); // 歩いている度合い（止まると 0）
    const g = smooth(clamp01((v - RUN_FROM) / (RUN_FULL - RUN_FROM))); // 走っている度合い
    const step = stepLength(v);
    phase = (phase + moved / (2 * step)) % 1;
    // 地面についている割合: 歩くと 6割（両足がつく時がある）、走ると 36%（両足が浮く時がある）
    const duty = lerp(0.6, 0.36, g);
    const S = duty * 2 * step; // 片足が地面についている間に体が進む距離
    // 足を着く所は体の少し前、けり出す所は体の後ろ（後ろの方が長い。人の歩き方の測った値に近い割合）
    const front = S * lerp(0.44, 0.41, g);
    // 坂: 足の動きを「坂に沿った向き」で作ってから、坂の角度だけ回す（前に置く足は高く、靴の底は坂と平行になる）。
    // 平らな地面のつもりで置くと、上り坂で足が 10cm ほど地面にもぐった。高さだけ足すと、かかと・つま先の支点がずれてすべった
    const tilt = Math.atan(slope);
    const tc = Math.cos(tilt);
    const ts = Math.sin(tilt);
    const feet = [footTarget(phase, S, front, duty, g, m), footTarget((phase + 0.5) % 1, S, front, duty, g, m)].map((f) => ({
      ...f, z: f.z * tc - f.y * ts, y: f.z * ts + f.y * tc, pitch: f.pitch - tilt,
    }));
    // 股関節の高さ: 走るとひざを曲げて少し低く、地面についている足が一番体の下に来た時に沈む。
    // さらに、地面についている足に届く高さまでしか上げない（届かないと、足が地面から浮いてすべって見えるため）
    let hipY = HIP_Y - 0.015 * m - 0.05 * g;
    for (const [k, f] of feet.entries()) {
      if (!f.stance || m < 0.01) continue;
      const u = ((phase + k * 0.5) % 1) / duty;
      hipY -= 0.035 * g * Math.sin(Math.PI * u); // 走るときの沈み込み
      hipY = Math.min(hipY, f.y + Math.sqrt(Math.max(0, (LEG * 0.995) ** 2 - f.z * f.z)));
    }
    if (m < 0.01) hipY = HIP_Y - 0.004 * (1 + Math.sin(time * 1.7)); // 止まっているときは、息をする小さな上下
    hips.position.y = hipY;
    legs.forEach((leg, k) => solveLeg(leg, feet[k].z, feet[k].y, feet[k].pitch, hipY));

    // 腕: 反対側の足と一緒に前へ出る（右足が前のとき左腕が前）。走るとひじを曲げて大きく振る
    const reach = Math.max(0.2, front);
    arms.forEach((arm, k) => {
      const swing = (-feet[k].z / reach) * lerp(0.32, 0.75, g) * m;
      arm.shoulder.rotation.x = -swing + 0.03 * Math.sin(time * 1.7) * (1 - m);
      arm.shoulder.rotation.z = arm.side * (0.07 + 0.05 * g);
      arm.elbow.rotation.x = -(0.15 + lerp(0.15, 1.25, g) * m + Math.max(0, swing) * 0.4);
    });
    // 胴: 走ると前へ傾ける。歩くと腕に合わせて少しひねる。頭は前を向いたまま
    const lean = lerp(0.03, 0.17, g) * m;
    spine.rotation.x = lean;
    spine.rotation.y = (feet[0].z / reach) * 0.08 * m;
    head.rotation.x = -lean * 0.7;
    head.rotation.y = -spine.rotation.y + (1 - m) * 0.25 * Math.sin(time * 0.35) * Math.sin(time * 0.13); // 止まると、ときどき左右を見る
  }

  return {
    object: root,
    setLook,
    update,
    get speed() {
      return speed;
    },
    get phase() {
      return phase;
    },
  };
}
