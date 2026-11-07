// 主人公の見た目のパターンを並べて比べる試作（2026-11-08。docs/hero.md の「いろいろなパターンで作ってみる」）。
// パターンは variants.ts。押すとその人に寄り、「全員」で並びに戻る。恐竜を後ろに置いて、なじむかも見られる。

import "./proto.css";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { CSS2DObject, CSS2DRenderer } from "three/addons/renderers/CSS2DRenderer.js";
import { buildVariant, VARIANTS } from "./variants";

const view = document.getElementById("view")!;
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.shadowMap.enabled = true;
view.appendChild(renderer.domElement);
// 名前の札（HTML を 3D の位置に重ねる）
const labels = new CSS2DRenderer();
labels.domElement.style.cssText = "position:absolute;inset:0;pointer-events:none";
view.appendChild(labels.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9cc3dc);
// 光はゲームの昼に近く（空の色の柔らかい光と、斜め上からの日の光）
scene.add(new THREE.HemisphereLight(0xcfe3f2, 0x5a6b3a, 1.6));
const sun = new THREE.DirectionalLight(0xfff2dc, 2.4);
sun.position.set(4, 8, 6);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 8, bottom: -4 });
scene.add(sun);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 30), new THREE.MeshStandardMaterial({ color: 0x5f7a3a, roughness: 1 }));
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 200);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;

function resize() {
  const w = view.clientWidth;
  const h = view.clientHeight;
  renderer.setSize(w, h);
  labels.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
addEventListener("resize", resize);
resize();

// 10人を、少しずつ間を空けて1列に並べる（正面を向けて）
const GAP = 0.85;
const people = VARIANTS.map((v, i) => {
  const obj = buildVariant(v);
  obj.position.x = (i - (VARIANTS.length - 1) / 2) * GAP;
  scene.add(obj);
  const tag = document.createElement("div");
  tag.textContent = String(i + 1);
  tag.style.cssText = "font:bold 14px system-ui;color:#fff;background:#0008;border-radius:10px;padding:1px 7px";
  const label = new CSS2DObject(tag);
  label.position.set(0, -0.08, 0.3);
  obj.add(label);
  return obj;
});

function showAll() {
  // 10人の幅（約 8.7m）が横に入る距離。画面の縦横の比で変わるので、そのつど計算する
  const width = (VARIANTS.length - 1) * GAP + 1.0;
  const halfH = Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect);
  const d = Math.max(6, width / 2 / Math.tan(halfH));
  camera.position.set(0, 1.4 + d * 0.06, d);
  controls.target.set(0, 0.85, 0);
}
function focus(i: number, close: boolean) {
  const x = people[i].position.x;
  if (close) {
    camera.position.set(x + 0.15, 1.6, 1.25);
    controls.target.set(x, 1.52, 0);
  } else {
    camera.position.set(x + 0.9, 1.2, 4.2);
    controls.target.set(x, 0.88, 0);
  }
}
showAll();

// 恐竜を後ろに（大きさはゲームと同じ。トリケラトプスは体長 8m）
let dino: THREE.Object3D | null = null;
async function toggleDino(on: boolean) {
  if (on && !dino) {
    const g = await new GLTFLoader().loadAsync("/models/triceratops.glb");
    const root = g.scene;
    const box = new THREE.Box3().setFromObject(root);
    const size = box.getSize(new THREE.Vector3());
    const s = 8 / Math.max(size.x, size.z);
    root.scale.setScalar(s);
    root.traverse((o) => ((o as THREE.Mesh).castShadow = true));
    dino = new THREE.Group();
    dino.add(root);
    dino.position.set(0, -box.min.y * s, -3.2);
    dino.rotation.y = -Math.PI / 2;
    const mixer = new THREE.AnimationMixer(root);
    if (g.animations[0]) mixer.clipAction(g.animations.find((a) => /idle/i.test(a.name)) ?? g.animations[0]).play();
    dinoMixer = mixer;
  }
  if (dino) dino.visible = on;
  if (on && dino && !dino.parent) scene.add(dino);
}
let dinoMixer: THREE.AnimationMixer | null = null;

// --- 画面
const panel = document.getElementById("panel")!;
panel.innerHTML = `
  <h2>主人公の見た目のパターン（試作）</h2>
  <p class="note">今のアバターと同じ単純さ（箱・球・カプセル・点の目）のまま、頭・顔・髪型・服・小物・体つきを変えた。
  まだ動かない。気に入った番号と、気に入った所（髪型だけ、など）を教えてほしい。</p>
  <div class="choices"><button id="all">全員</button><label class="note"><input type="checkbox" id="dino"> 後ろに恐竜</label></div>
  <div id="list"></div>
`;
panel.querySelector<HTMLButtonElement>("#all")!.onclick = showAll;
panel.querySelector<HTMLInputElement>("#dino")!.onchange = (e) => void toggleDino((e.target as HTMLInputElement).checked);
const list = panel.querySelector<HTMLElement>("#list")!;
VARIANTS.forEach((v, i) => {
  const box = document.createElement("div");
  box.innerHTML = `<h3>${v.name}</h3><p class="note">${v.note}</p>`;
  const row = document.createElement("div");
  row.className = "choices";
  for (const [label, close] of [["全身", false], ["顔", true]] as const) {
    const b = document.createElement("button");
    b.textContent = label;
    b.onclick = () => focus(i, close);
    row.appendChild(b);
  }
  box.appendChild(row);
  list.appendChild(box);
});

const clock = new THREE.Timer();
renderer.setAnimationLoop((t) => {
  clock.update(t);
  dinoMixer?.update(clock.getDelta());
  controls.update();
  renderer.render(scene, camera);
  labels.render(scene, camera);
});

Object.assign(window, { __gallery: { scene, camera, controls, people, focus, showAll, toggleDino, renderer } });
