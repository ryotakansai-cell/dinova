// 主人公を「何人かから選ぶ」試作（2026-11-07。docs/hero.md の「Gemini の絵柄のまま3Dに」）。
// MakeHuman の体は、つまみで目を大きくしても本物の人に近いままで、かわいくならなかった（オーナーの感想）。
// そこで、オーナーが「かわいい」と言った Gemini の絵柄の人を、恐竜と同じ流れ（TRELLIS.2 → Blender で面を減らす）で3Dにし、
// 完成した姿から選ぶ形を試す。髪型や目を組み替える仕組みは、この見た目が使えると分かってから考える。
// まだ骨も動きも無い（立っているだけ）。

import "./proto.css";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

// 選べる人。モデルは src/hero/chars/ に置く（public/ は公開版に必ず送られるので置かない）
const CHARS: { id: string; label: string; url: string }[] = [
  { id: "hero1-bob", label: "ボブ", url: new URL("./chars/hero1-bob.glb", import.meta.url).href },
  { id: "hero3-ponytail", label: "ポニーテール", url: new URL("./chars/hero3-ponytail.glb", import.meta.url).href },
  { id: "hero4-glasses", label: "メガネ", url: new URL("./chars/hero4-glasses.glb", import.meta.url).href },
];

// --- 3D の表示
const view = document.getElementById("view")!;
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.NeutralToneMapping;
view.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x2c3226);
// TRELLIS.2 の色は、光の当たり方まで絵に焼き込まれている。まわりから柔らかい光を当てる（部屋の映り込み）と、絵の色に近く見える
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.9;
const sun = new THREE.DirectionalLight(0xffffff, 1.2);
sun.position.set(0.8, 3, 4);
scene.add(sun);
const ground = new THREE.Mesh(new THREE.CircleGeometry(1.2, 48), new THREE.MeshStandardMaterial({ color: 0x8a5a3e, roughness: 1 }));
ground.rotation.x = -Math.PI / 2;
scene.add(ground);

const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 50);
camera.position.set(0.7, 1.05, 4.6);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 0.88, 0);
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

// --- 読み込み。TRELLIS.2 の大きさはばらばら（だいたい高さ 1）なので、読み込んだあとで高さをそろえる
const loader = new GLTFLoader();
const models = new Map<string, { root: THREE.Object3D; rawHeight: number }>();
const state = { char: CHARS[0].id, height: 1.7 };
let shown: THREE.Object3D | null = null;

async function load(id: string) {
  const hit = models.get(id);
  if (hit) return hit;
  const c = CHARS.find((x) => x.id === id)!;
  const gltf = await loader.loadAsync(c.url);
  const root = gltf.scene;
  const box = new THREE.Box3().setFromObject(root);
  // 足の裏を 0、体の真ん中を原点に（decimate_glb.py で足の裏は 0 にしてあるが、念のため）
  const center = box.getCenter(new THREE.Vector3());
  root.position.set(-center.x, -box.min.y, -center.z);
  const holder = new THREE.Group();
  holder.add(root);
  const entry = { root: holder, rawHeight: box.max.y - box.min.y };
  models.set(id, entry);
  return entry;
}

async function apply() {
  const t0 = performance.now();
  const m = await load(state.char);
  if (shown !== m.root) {
    if (shown) scene.remove(shown);
    scene.add(m.root);
    shown = m.root;
  }
  m.root.scale.setScalar(state.height / m.rawHeight);
  status.textContent = `読み込み ${((performance.now() - t0) / 1000).toFixed(1)}秒`;
  for (const b of charButtons) b.setAttribute("aria-pressed", String(b.dataset.id === state.char));
  heightLabel.textContent = `身長 ${state.height.toFixed(2)}m`;
}

// --- 画面
const panel = document.getElementById("panel")!;
panel.innerHTML = `
  <h2>主人公を選ぶ（試作）</h2>
  <p class="note" id="status"></p>
  <h3>人</h3>
  <div class="choices" id="chars"></div>
  <h3>体</h3>
  <div class="row"><span id="heightLabel"></span><input id="height" type="range" min="1.5" max="1.9" step="0.01" /></div>
  <p class="note">Gemini の絵を TRELLIS.2 で3Dにしたもの。まだ骨も動きも無く、立っているだけ。
  4人目（くせ毛）は、TRELLIS.2 の1日の無料の枠が尽きたので、まだ作っていない。</p>
`;
const status = panel.querySelector<HTMLElement>("#status")!;
const heightLabel = panel.querySelector<HTMLElement>("#heightLabel")!;
const charsBox = panel.querySelector<HTMLElement>("#chars")!;
const charButtons = CHARS.map((c) => {
  const b = document.createElement("button");
  b.textContent = c.label;
  b.dataset.id = c.id;
  b.onclick = () => {
    state.char = c.id;
    void apply();
  };
  charsBox.appendChild(b);
  return b;
});
const heightInput = panel.querySelector<HTMLInputElement>("#height")!;
heightInput.value = String(state.height);
heightInput.oninput = () => {
  state.height = Number(heightInput.value);
  void apply();
};

void apply();
renderer.setAnimationLoop(() => {
  controls.update();
  renderer.render(scene, camera);
});

// 確かめる用（ブラウザの開発ツールから触れるように）
Object.assign(window, { __pick: { state, apply, renderer, scene, camera, controls } });
