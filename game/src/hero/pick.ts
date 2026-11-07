// 主人公の絵柄を比べる試作（2026-11-07。docs/hero.md）。恐竜を本当の大きさで隣に置いて、なじむかを見る。
// これまで: MakeHuman（つまみ）はかわいくない → Gemini の絵を TRELLIS.2 で3Dにした人は「微妙にこわい」
// → KayKit（CC0。ポップな2〜3頭身）は「かわいい」が、恐竜と並べると「思ったよりなじまない」
// → 今のアバター（src/avatar.ts。7頭身・角ばった形・自然な色）の方がなじむ。
// そこで、次の2つを足して比べる（オーナー「1と2両方やって」）:
//   1. 角ばった主人公（新）: 今のアバターの絵柄のまま Blender で作り直したもの（tools/blender/hero_lowpoly.py）
//   2. Quaternius の体（CC0。本物に近い頭身・髪型を組める）
// どちらも Quaternius の動き（Universal Animation Library。CC0。43種類）で動かす。骨の名前が同じなので、作り直しなしで付く。

import "./proto.css";
import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/addons/loaders/GLTFLoader.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

type Kind = "lowpoly" | "quaternius" | "kaykit" | "trellis";
type Char = { id: string; label: string; url: string; kind: Kind };
const here = (p: string) => new URL(p, import.meta.url).href;
const kay = (name: string) => here(`./kaykit/${name}.glb`);
const qt = (name: string) => here(`./quaternius/${name}.glb`);
// 選べる人。モデルは src/hero/ の中に置く（public/ は公開版に必ず送られるので置かない）
const CHARS: Char[] = [
  { id: "lowpoly", label: "角ばった主人公（新）", url: here("./lowpoly/hero-lowpoly.glb"), kind: "lowpoly" },
  { id: "q-female", label: "女性", url: qt("Superhero_Female_FullBody"), kind: "quaternius" },
  { id: "q-male", label: "男性", url: qt("Superhero_Male_FullBody"), kind: "quaternius" },
  { id: "Rogue", label: "盗賊", url: kay("Rogue"), kind: "kaykit" },
  { id: "Ranger", label: "狩人", url: kay("Ranger"), kind: "kaykit" },
  { id: "Mage", label: "魔法使い", url: kay("Mage"), kind: "kaykit" },
  { id: "Knight", label: "騎士", url: kay("Knight"), kind: "kaykit" },
  { id: "hero1-bob", label: "ボブ", url: here("./chars/hero1-bob.glb"), kind: "trellis" },
  { id: "hero3-ponytail", label: "ポニーテール", url: here("./chars/hero3-ponytail.glb"), kind: "trellis" },
];
// 動き。KayKit は KayKit の骨（23本）、角ばった主人公と Quaternius の体は Quaternius の骨（65本）
const KAY_ANIMS = [kay("Rig_Medium_MovementBasic"), kay("Rig_Medium_General")];
const UAL = qt("UAL1_Standard");
const MOVES: { label: string; kay: string; ual: string }[] = [
  { label: "立つ", kay: "Idle_A", ual: "Idle_Loop" },
  { label: "歩く", kay: "Walking_A", ual: "Walk_Loop" },
  { label: "走る", kay: "Running_A", ual: "Jog_Fwd_Loop" },
  { label: "全力で走る", kay: "Running_B", ual: "Sprint_Loop" },
  { label: "しゃがんで進む", kay: "", ual: "Crouch_Fwd_Loop" },
  { label: "ひざをついて作業（発掘）", kay: "Use_Item", ual: "Fixing_Kneeling" },
  { label: "拾う", kay: "PickUp", ual: "PickUp_Table" },
  { label: "調べる", kay: "Interact", ual: "Interact" },
  { label: "泳ぐ", kay: "", ual: "Swim_Fwd_Loop" },
  { label: "座る", kay: "", ual: "Sitting_Idle_Loop" },
  { label: "運転する", kay: "", ual: "Driving_Loop" },
  { label: "おどる", kay: "", ual: "Dance_Loop" },
];
// 角ばった主人公の選べる部品（hero_lowpoly.py の部品の名前）
const LP_HAIR = [
  { id: "hair_short", label: "短い" },
  { id: "hair_bob", label: "ボブ" },
  { id: "hair_ponytail", label: "ポニーテール" },
  { id: "hair_curly", label: "くせ毛" },
  { id: "hair_buzz", label: "坊主" },
];
const LP_HAT = [
  { id: "hat_explorer", label: "たんけん帽" },
  { id: "hat_cap", label: "キャップ" },
  { id: "none", label: "なし" },
];
// Quaternius の髪（無料版にある6つ）。頭の骨に付ける
const Q_HAIR = [
  { id: "Hair_SimpleParted", label: "分け目" },
  { id: "Hair_Long", label: "長い" },
  { id: "Hair_Buns", label: "おだんご" },
  { id: "Hair_Buzzed", label: "短い" },
  { id: "Hair_BuzzedFemale", label: "短い（女性）" },
  { id: "none", label: "なし" },
];
// 色（今のアバターの PALETTE から一部）
const SKIN = ["#f7dcc8", "#efc4a2", "#dda77e", "#c48b5f", "#a26a43", "#7d4e2f", "#58351f"];
const HAIR_COLORS = ["#1d1a17", "#3d2718", "#70452a", "#a0663a", "#d9b25f", "#9a9a9a"];
const SHIRT = ["#5d7a3d", "#c9b78a", "#c8463a", "#3f78b5", "#e0b23a", "#efeee8"];

// 比べる恐竜。大きさの合わせ方はゲームと同じ（dinos.ts は体長、flyers.ts は翼幅）
const DINOS: { id: string; label: string; url: string; size: number; by: "length" | "wingspan" }[] = [
  { id: "none", label: "なし", url: "", size: 0, by: "length" },
  { id: "triceratops", label: "トリケラトプス", url: "/models/triceratops.glb", size: 8, by: "length" },
  { id: "pteranodon", label: "プテラノドン", url: "/models/pteranodon.glb", size: 6, by: "wingspan" },
  { id: "coelophysis", label: "コエロフィシス", url: "/models/coelophysis.glb", size: 2, by: "length" },
];

// --- 3D の表示
const view = document.getElementById("view")!;
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.NeutralToneMapping;
view.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x2c3226);
// まわりから柔らかい光を当てる（部屋の映り込み）
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.9;
const sun = new THREE.DirectionalLight(0xffffff, 1.2);
sun.position.set(0.8, 3, 4);
scene.add(sun);
const ground = new THREE.Mesh(new THREE.CircleGeometry(12, 64), new THREE.MeshStandardMaterial({ color: 0x6f5a3e, roughness: 1 }));
ground.rotation.x = -Math.PI / 2;
scene.add(ground);

const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 200);
camera.position.set(0.7, 1.05, 4.6);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 0.85, 0);
controls.enableDamping = true;

function resize() {
  const w = view.clientWidth;
  const h = view.clientHeight;
  renderer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
addEventListener("resize", resize);
resize();

// --- 読み込み
const loader = new GLTFLoader();
const cache = new Map<string, Promise<GLTF>>();
const gltfOf = (url: string) => {
  if (!cache.has(url)) cache.set(url, loader.loadAsync(url));
  return cache.get(url)!;
};
const kayClips = () => Promise.all(KAY_ANIMS.map(gltfOf)).then((gs) => gs.flatMap((g) => g.animations));

type Loaded = {
  root: THREE.Object3D; // 大きさをそろえる入れ物
  rawHeight: number;
  mixer?: THREE.AnimationMixer;
  clips: THREE.AnimationClip[];
  parts: Map<string, THREE.Object3D>; // 見せる・隠すを切り替える部品
  mats: Map<string, THREE.MeshStandardMaterial[]>; // 色を変える素材（役目の名前ごと）
  headBone?: THREE.Object3D;
};
const models = new Map<string, Loaded>();
const state = {
  char: CHARS[0].id, height: 1.7, move: "立つ", dino: "triceratops",
  lpHair: "hair_short", lpHat: "hat_explorer", glasses: false, pack: true,
  qHair: "Hair_SimpleParted", beard: false,
  skin: "#dda77e", hair: "#3d2718", shirt: "#5d7a3d",
};
let shown: Loaded | null = null;

function center(obj: THREE.Object3D) {
  obj.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(obj);
  const c = box.getCenter(new THREE.Vector3());
  obj.position.set(-c.x, -box.min.y, -c.z);
  return box.max.y - box.min.y;
}

function collectMats(obj: THREE.Object3D, into: Map<string, THREE.MeshStandardMaterial[]>) {
  obj.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
    if (!m || !(o as THREE.Mesh).isMesh) return;
    const list = into.get(m.name) ?? [];
    if (!list.includes(m)) list.push(m);
    into.set(m.name, list);
  });
}

async function loadLowpoly(c: Char): Promise<Loaded> {
  // 骨は Quaternius の動きの GLB のものを使い、そのマネキンは隠す。部品は、それぞれの骨に付ける（体を曲げても部品の形は変わらない）
  const [rig, partsGltf] = await Promise.all([gltfOf(UAL), gltfOf(c.url)]);
  const body = rig.scene;
  body.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) o.visible = false;
  });
  body.updateMatrixWorld(true);
  partsGltf.scene.updateMatrixWorld(true);
  const parts = new Map<string, THREE.Object3D>();
  for (const p of [...partsGltf.scene.children]) {
    const bone = body.getObjectByName(String(p.userData.bone));
    if (!bone) {
      console.warn("[pick] 骨が見つからない", p.name, p.userData.bone);
      continue;
    }
    bone.attach(p); // 今の見た目の位置のまま、骨の子にする
    parts.set(p.name, p);
  }
  const holder = new THREE.Group();
  holder.add(body);
  const rawHeight = center(body);
  const mats = new Map<string, THREE.MeshStandardMaterial[]>();
  collectMats(body, mats);
  for (const list of mats.values()) for (const m of list) m.flatShading = true;
  return { root: holder, rawHeight, mixer: new THREE.AnimationMixer(body), clips: rig.animations, parts, mats };
}

async function loadQuaternius(c: Char): Promise<Loaded> {
  const [g, rig] = await Promise.all([gltfOf(c.url), gltfOf(UAL)]);
  const body = g.scene;
  const holder = new THREE.Group();
  holder.add(body);
  body.updateMatrixWorld(true);
  const headBone = body.getObjectByName("Head")!;
  // 髪は「Origin at 0」の版（立った姿勢の体に合う位置で作ってある）を読んで、頭の骨に付ける
  const parts = new Map<string, THREE.Object3D>();
  for (const h of [...Q_HAIR.filter((x) => x.id !== "none").map((x) => x.id), "Hair_Beard"]) {
    const hg = await gltfOf(qt(h));
    const obj = hg.scene.clone();
    obj.updateMatrixWorld(true);
    headBone.attach(obj);
    parts.set(h, obj);
  }
  const rawHeight = center(body);
  const mats = new Map<string, THREE.MeshStandardMaterial[]>();
  collectMats(body, mats);
  return { root: holder, rawHeight, mixer: new THREE.AnimationMixer(body), clips: rig.animations, parts, mats, headBone };
}

async function loadSimple(c: Char): Promise<Loaded> {
  const g = await gltfOf(c.url);
  const body = g.scene;
  const holder = new THREE.Group();
  holder.add(body);
  const rawHeight = center(body);
  const loaded: Loaded = { root: holder, rawHeight, clips: [], parts: new Map(), mats: new Map() };
  if (c.kind === "kaykit") {
    loaded.mixer = new THREE.AnimationMixer(body);
    loaded.clips = await kayClips();
  }
  return loaded;
}

async function loadChar(c: Char) {
  const hit = models.get(c.id);
  if (hit) return hit;
  const m = c.kind === "lowpoly" ? await loadLowpoly(c) : c.kind === "quaternius" ? await loadQuaternius(c) : await loadSimple(c);
  models.set(c.id, m);
  return m;
}

const dinoModels = new Map<string, { root: THREE.Object3D; mixer: THREE.AnimationMixer }>();
let shownDino: THREE.Object3D | null = null;
async function loadDino(id: string) {
  const hit = dinoModels.get(id);
  if (hit) return hit;
  const d = DINOS.find((x) => x.id === id)!;
  const gltf = await loader.loadAsync(d.url);
  const root = gltf.scene;
  const box = new THREE.Box3().setFromObject(root);
  const size = box.getSize(new THREE.Vector3());
  const s = d.size / Math.max(size.x, size.z);
  root.scale.setScalar(s);
  const holder = new THREE.Group();
  holder.add(root);
  // 人の右どなりに、体の横を見せて置く
  const half = (Math.max(size.x, size.z) * s) / 2;
  holder.position.set(0.8 + half, -box.min.y * s, -0.5);
  // 恐竜の頭は GLB の +Z。横から見て大きさを比べやすいよう、頭を人の方（-X）へ向ける
  holder.rotation.y = -Math.PI / 2;
  if (d.by === "wingspan") {
    // 翼竜は飛ぶ姿（Glide）しか無いので、向きは変えず、人の頭の少し上に浮かべて、翼を正面から見せる
    holder.rotation.y = 0;
    holder.position.set(2.2, 2.2, -1.5);
  }
  const mixer = new THREE.AnimationMixer(root);
  const idle = gltf.animations.find((a) => /idle|glide/i.test(a.name)) ?? gltf.animations[0];
  if (idle) mixer.clipAction(idle).play();
  const entry = { root: holder, mixer };
  dinoModels.set(id, entry);
  return entry;
}

function setColor(m: Loaded, name: string, hex: string) {
  for (const mat of m.mats.get(name) ?? []) mat.color.set(hex);
}

async function apply() {
  const t0 = performance.now();
  const c = CHARS.find((x) => x.id === state.char)!;
  const m = await loadChar(c);
  if (shown !== m) {
    if (shown) scene.remove(shown.root);
    scene.add(m.root);
    shown = m;
  }
  m.root.scale.setScalar(state.height / m.rawHeight);
  // 動き
  if (m.mixer) {
    m.mixer.stopAllAction();
    const mv = MOVES.find((x) => x.label === state.move)!;
    const name = c.kind === "kaykit" ? mv.kay : mv.ual;
    const clip = m.clips.find((x) => x.name === name);
    if (clip) m.mixer.clipAction(clip).play();
  }
  // 部品と色
  if (c.kind === "lowpoly") {
    for (const [name, p] of m.parts) {
      if (name.startsWith("hair_")) p.visible = name === state.lpHair;
      if (name.startsWith("hat_")) p.visible = name === state.lpHat;
      if (name === "glasses") p.visible = state.glasses;
      if (name === "pack") p.visible = state.pack;
    }
    setColor(m, "skin", state.skin);
    setColor(m, "hair", state.hair);
    setColor(m, "shirt", state.shirt);
  }
  if (c.kind === "quaternius") {
    for (const [name, p] of m.parts) {
      p.visible = name === state.qHair || (name === "Hair_Beard" && state.beard);
      // 無料版の髪の絵は灰色（色を付ける仕組みは有料の Source 版だけ）なので、素材の色を掛けて髪の色にする
      p.traverse((o) => {
        const mat = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
        if ((o as THREE.Mesh).isMesh && mat) mat.color.set(state.hair);
      });
    }
  }
  if (shownDino) scene.remove(shownDino);
  shownDino = null;
  if (state.dino !== "none") {
    const d = await loadDino(state.dino);
    scene.add(d.root);
    shownDino = d.root;
  }
  status.textContent = `読み込み ${((performance.now() - t0) / 1000).toFixed(1)}秒`;
  for (const b of panel.querySelectorAll<HTMLButtonElement>("button[data-key]")) {
    const v = (state as Record<string, unknown>)[b.dataset.key!];
    b.setAttribute("aria-pressed", String(String(v) === b.dataset.val));
  }
  for (const sec of panel.querySelectorAll<HTMLElement>("[data-for]")) sec.hidden = !sec.dataset.for!.split(" ").includes(c.kind);
  for (const b of panel.querySelectorAll<HTMLButtonElement>("button[data-key=move]")) {
    const mv = MOVES.find((x) => x.label === b.dataset.val)!;
    b.disabled = c.kind === "trellis" || (c.kind === "kaykit" && !mv.kay);
  }
  heightLabel.textContent = `身長 ${state.height.toFixed(2)}m`;
}

// --- 画面
const panel = document.getElementById("panel")!;
panel.innerHTML = `
  <h2>主人公の絵柄を比べる（試作）</h2>
  <p class="note" id="status"></p>
  <h3>角ばった主人公（新）</h3><div class="choices" id="c-lowpoly"></div>
  <h3>Quaternius の体（CC0。無料版はヒーロー体型だけ）</h3><div class="choices" id="c-quaternius"></div>
  <h3>KayKit（CC0。ポップな2〜3頭身）</h3><div class="choices" id="c-kaykit"></div>
  <h3>Gemini の絵 → TRELLIS.2（動かない）</h3><div class="choices" id="c-trellis"></div>
  <h3>動き</h3><div class="choices" id="moves"></div>
  <div data-for="lowpoly">
    <h3>髪型</h3><div class="choices" id="lp-hair"></div>
    <h3>帽子</h3><div class="choices" id="lp-hat"></div>
    <h3>持ち物</h3><div class="choices" id="lp-items"></div>
    <h3>肌の色</h3><div class="swatches" id="sw-skin"></div>
    <h3>シャツの色</h3><div class="swatches" id="sw-shirt"></div>
  </div>
  <div data-for="quaternius">
    <h3>髪型</h3><div class="choices" id="q-hair"></div>
    <h3>ひげ</h3><div class="choices" id="q-beard"></div>
  </div>
  <div data-for="lowpoly quaternius"><h3>髪の色</h3><div class="swatches" id="sw-hair"></div></div>
  <h3>体</h3>
  <div class="row"><span id="heightLabel"></span><input id="height" type="range" min="1.0" max="1.9" step="0.01" /></div>
  <h3>となりの恐竜（本当の大きさ）</h3><div class="choices" id="dinos"></div>
  <p class="note">動きは、角ばった主人公と Quaternius の体が Quaternius の動き（CC0）、KayKit が KayKit の動き（CC0）。
  KayKit に無い動きは押せない。</p>
`;
const status = panel.querySelector<HTMLElement>("#status")!;
const heightLabel = panel.querySelector<HTMLElement>("#heightLabel")!;
function choice(boxId: string, key: string, items: { id: string; label: string }[], onPick?: (id: string) => void) {
  const box = panel.querySelector<HTMLElement>(`#${boxId}`)!;
  for (const it of items) {
    const b = document.createElement("button");
    b.textContent = it.label;
    b.dataset.key = key;
    b.dataset.val = it.id;
    b.onclick = () => {
      if (onPick) onPick(it.id);
      else (state as Record<string, unknown>)[key] = it.id;
      void apply();
    };
    box.appendChild(b);
  }
}
function swatches(boxId: string, key: "skin" | "hair" | "shirt", colors: string[]) {
  const box = panel.querySelector<HTMLElement>(`#${boxId}`)!;
  for (const col of colors) {
    const b = document.createElement("button");
    b.style.background = col;
    b.setAttribute("aria-label", col);
    b.dataset.key = key;
    b.dataset.val = col;
    b.onclick = () => {
      state[key] = col;
      void apply();
    };
    box.appendChild(b);
  }
}
for (const k of ["lowpoly", "quaternius", "kaykit", "trellis"] as Kind[]) {
  choice(`c-${k}`, "char", CHARS.filter((c) => c.kind === k).map((c) => ({ id: c.id, label: c.label })));
}
choice("moves", "move", MOVES.map((m) => ({ id: m.label, label: m.label })));
choice("lp-hair", "lpHair", LP_HAIR);
choice("lp-hat", "lpHat", LP_HAT);
choice("lp-items", "pack", [{ id: "true", label: "リュック" }, { id: "false", label: "リュックなし" }], (id) => (state.pack = id === "true"));
choice("lp-items", "glasses", [{ id: "true", label: "メガネ" }, { id: "false", label: "メガネなし" }], (id) => (state.glasses = id === "true"));
choice("q-hair", "qHair", Q_HAIR);
choice("q-beard", "beard", [{ id: "true", label: "あり" }, { id: "false", label: "なし" }], (id) => (state.beard = id === "true"));
swatches("sw-skin", "skin", SKIN);
swatches("sw-hair", "hair", HAIR_COLORS);
swatches("sw-shirt", "shirt", SHIRT);
choice("dinos", "dino", DINOS);
const heightInput = panel.querySelector<HTMLInputElement>("#height")!;
heightInput.value = String(state.height);
heightInput.oninput = () => {
  state.height = Number(heightInput.value);
  void apply();
};

void apply();
const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = clock.getDelta();
  shown?.mixer?.update(dt);
  for (const d of dinoModels.values()) d.mixer.update(dt);
  controls.update();
  renderer.render(scene, camera);
});

// 確かめる用（ブラウザの開発ツールから触れるように）
Object.assign(window, { __pick: { state, apply, renderer, scene, camera, controls, models, THREE } });
