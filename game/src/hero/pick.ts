// 主人公を「何人かから選ぶ」試作（2026-11-07。docs/hero.md）。
// MakeHuman の体は、つまみで目を大きくしても本物の人に近いままで、かわいくならなかった（オーナーの感想）。
// Gemini の絵柄の人を TRELLIS.2 で3Dにしたもの（TRELLIS）は「微妙にこわい」。
// オーナーが「かわいい。プテラノドンに乗っても違和感がない」と言った KayKit（CC0。2〜3頭身のポップな人）を並べて比べる。
// KayKit の人は全員が同じ骨（Rig_Medium。23本）なので、KayKit の動き（歩く・走るなど）がそのまま使える。
// 恐竜を本当の大きさで隣に置けるようにした（ポップな人とリアルな恐竜が合うかを見るのが、この試作の一番の目的）。

import "./proto.css";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

type Char = { id: string; label: string; url: string; kind: "trellis" | "kaykit" };
const kay = (name: string) => new URL(`./kaykit/${name}.glb`, import.meta.url).href;
// 選べる人。モデルは src/hero/ の中に置く（public/ は公開版に必ず送られるので置かない）
const CHARS: Char[] = [
  { id: "Rogue", label: "盗賊", url: kay("Rogue"), kind: "kaykit" },
  { id: "Rogue_Hooded", label: "盗賊（フード）", url: kay("Rogue_Hooded"), kind: "kaykit" },
  { id: "Ranger", label: "狩人", url: kay("Ranger"), kind: "kaykit" },
  { id: "Mage", label: "魔法使い", url: kay("Mage"), kind: "kaykit" },
  { id: "Knight", label: "騎士", url: kay("Knight"), kind: "kaykit" },
  { id: "Barbarian", label: "戦士", url: kay("Barbarian"), kind: "kaykit" },
  { id: "hero1-bob", label: "ボブ", url: new URL("./chars/hero1-bob.glb", import.meta.url).href, kind: "trellis" },
  { id: "hero3-ponytail", label: "ポニーテール", url: new URL("./chars/hero3-ponytail.glb", import.meta.url).href, kind: "trellis" },
  { id: "hero4-glasses", label: "メガネ", url: new URL("./chars/hero4-glasses.glb", import.meta.url).href, kind: "trellis" },
];
// KayKit の動き（Rig_Medium の骨の名前で動くので、どの KayKit の人にも付けられる）
const ANIM_URLS = [kay("Rig_Medium_MovementBasic"), kay("Rig_Medium_General")];
const MOVES: { clip: string; label: string }[] = [
  { clip: "Idle_A", label: "立つ" },
  { clip: "Walking_A", label: "歩く" },
  { clip: "Running_A", label: "走る" },
  { clip: "Jump_Full_Short", label: "跳ぶ" },
  { clip: "PickUp", label: "拾う" },
  { clip: "Use_Item", label: "道具を使う" },
  { clip: "Interact", label: "調べる" },
];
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
// まわりから柔らかい光を当てる（部屋の映り込み）。TRELLIS.2 の色は光の当たり方まで絵に焼き込まれているので、強い陰を足さない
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
controls.target.set(0, 0.8, 0);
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

// --- 読み込み。大きさはモデルごとにばらばらなので、読み込んだあとで高さをそろえる
const loader = new GLTFLoader();
type Loaded = { root: THREE.Object3D; rawHeight: number; mixer?: THREE.AnimationMixer };
const models = new Map<string, Loaded>();
// KayKit の人は、2〜3頭身のまま 1.7m にすると頭が 60cm を超えて変なので、少し低めを最初の値にする
const state = { char: CHARS[0].id, height: 1.4, move: "Idle_A", dino: "triceratops" };
let shown: Loaded | null = null;
let clips: THREE.AnimationClip[] = [];
const animsReady = Promise.all(ANIM_URLS.map((u) => loader.loadAsync(u))).then((gs) => {
  clips = gs.flatMap((g) => g.animations);
});

async function loadChar(c: Char): Promise<Loaded> {
  const hit = models.get(c.id);
  if (hit) return hit;
  const gltf = await loader.loadAsync(c.url);
  const root = gltf.scene;
  const box = new THREE.Box3().setFromObject(root);
  const center = box.getCenter(new THREE.Vector3());
  root.position.set(-center.x, -box.min.y, -center.z);
  const holder = new THREE.Group();
  holder.add(root);
  const entry: Loaded = { root: holder, rawHeight: box.max.y - box.min.y };
  if (c.kind === "kaykit") {
    await animsReady;
    entry.mixer = new THREE.AnimationMixer(root);
  }
  models.set(c.id, entry);
  return entry;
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
  // 体長は前後のいちばん長い所、翼幅は左右のいちばん長い所
  const s = d.size / (d.by === "wingspan" ? Math.max(size.x, size.z) : Math.max(size.x, size.z));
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
  if (m.mixer) {
    m.mixer.stopAllAction();
    const clip = clips.find((x) => x.name === state.move);
    if (clip) m.mixer.clipAction(clip).play();
  }
  if (shownDino) scene.remove(shownDino);
  shownDino = null;
  if (state.dino !== "none") {
    const d = await loadDino(state.dino);
    scene.add(d.root);
    shownDino = d.root;
  }
  status.textContent = `読み込み ${((performance.now() - t0) / 1000).toFixed(1)}秒`;
  for (const b of charButtons) b.setAttribute("aria-pressed", String(b.dataset.id === state.char));
  for (const b of moveButtons) b.setAttribute("aria-pressed", String(b.dataset.id === state.move));
  for (const b of dinoButtons) b.setAttribute("aria-pressed", String(b.dataset.id === state.dino));
  moveBox.parentElement!.hidden = c.kind !== "kaykit";
  heightLabel.textContent = `身長 ${state.height.toFixed(2)}m`;
}

// --- 画面
const panel = document.getElementById("panel")!;
panel.innerHTML = `
  <h2>主人公を選ぶ（試作）</h2>
  <p class="note" id="status"></p>
  <h3>KayKit（CC0。ポップな2〜3頭身）</h3>
  <div class="choices" id="kaykit"></div>
  <h3>Gemini の絵 → TRELLIS.2</h3>
  <div class="choices" id="trellis"></div>
  <div><h3>動き（KayKit だけ）</h3><div class="choices" id="moves"></div></div>
  <h3>体</h3>
  <div class="row"><span id="heightLabel"></span><input id="height" type="range" min="1.0" max="1.9" step="0.01" /></div>
  <h3>となりの恐竜（本当の大きさ）</h3>
  <div class="choices" id="dinos"></div>
  <p class="note">KayKit の人は剣士や魔法使いなので、そのままでは使わない。絵柄と、恐竜と並べたときの釣り合いを見るためのもの。
  TRELLIS.2 の人は、まだ骨も動きも無い。</p>
`;
const status = panel.querySelector<HTMLElement>("#status")!;
const heightLabel = panel.querySelector<HTMLElement>("#heightLabel")!;
const moveBox = panel.querySelector<HTMLElement>("#moves")!;
function buttons<T>(box: HTMLElement, items: T[], id: (t: T) => string, label: (t: T) => string, pick: (t: T) => void) {
  return items.map((t) => {
    const b = document.createElement("button");
    b.textContent = label(t);
    b.dataset.id = id(t);
    b.onclick = () => {
      pick(t);
      void apply();
    };
    box.appendChild(b);
    return b;
  });
}
const charButtons = [
  ...buttons(panel.querySelector<HTMLElement>("#kaykit")!, CHARS.filter((c) => c.kind === "kaykit"), (c) => c.id, (c) => c.label, (c) => (state.char = c.id)),
  ...buttons(panel.querySelector<HTMLElement>("#trellis")!, CHARS.filter((c) => c.kind === "trellis"), (c) => c.id, (c) => c.label, (c) => (state.char = c.id)),
];
const moveButtons = buttons(moveBox, MOVES, (m) => m.clip, (m) => m.label, (m) => (state.move = m.clip));
const dinoButtons = buttons(panel.querySelector<HTMLElement>("#dinos")!, DINOS, (d) => d.id, (d) => d.label, (d) => (state.dino = d.id));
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
Object.assign(window, { __pick: { state, apply, renderer, scene, camera, controls, clips: () => clips } });
