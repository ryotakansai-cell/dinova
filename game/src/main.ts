import "./style.css";
import * as THREE from "three";
import { MapControls } from "three/addons/controls/MapControls.js";
import { Dino, SPECIES, type SpeciesId } from "./dinos";
import { FenceSystem, edgeKey, type EdgeKey } from "./fences";
import { CELL, GRID, HALF, cellAt, cellCenter, cellKey, cornerPos, nearestCorner } from "./grid";
import { createToolbar, setStatus, type Tool } from "./ui";

// --- 描画の準備
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.getElementById("app")!.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xa9c4d8);
// 遠くをかすませて、地図の端が目立たないようにする
scene.fog = new THREE.Fog(0xa9c4d8, 180, 420);

// パークを斜め上から見下ろすカメラ
const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.5, 1000);
camera.position.set(0, 70, 80);
const controls = new MapControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.screenSpacePanning = false; // 左ドラッグで地面に沿って動く（上下には動かない）
controls.maxPolarAngle = 1.3; // 地面より下に回り込まないように
controls.minDistance = 12;
controls.maxDistance = 240;

scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x4a5a2a, 1.1));
const sun = new THREE.DirectionalLight(0xffffff, 2.4);
sun.position.set(60, 100, 40);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -HALF, right: HALF, top: HALF, bottom: -HALF, near: 1, far: 300 });
scene.add(sun);

const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(GRID * CELL, GRID * CELL),
  new THREE.MeshStandardMaterial({ color: 0x5e7a3a, roughness: 1 }),
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);
const grid = new THREE.GridHelper(GRID * CELL, GRID, 0x000000, 0x000000);
(grid.material as THREE.Material).transparent = true;
(grid.material as THREE.Material).opacity = 0.12;
grid.position.y = 0.02; // 地面とぴったり重なるとちらつくので、少し浮かせる
scene.add(grid);

// --- 柵と恐竜
const fences = new FenceSystem();
scene.add(fences.group);
const dinos: Dino[] = [];

function addRect(i0: number, j0: number, i1: number, j1: number) {
  // マス (i0, j0)〜(i1, j1) を囲む四角の柵
  for (let i = i0; i <= i1; i++) {
    fences.add(edgeKey("h", i, j0));
    fences.add(edgeKey("h", i, j1 + 1));
  }
  for (let j = j0; j <= j1; j++) {
    fences.add(edgeKey("v", i0, j));
    fences.add(edgeKey("v", i1 + 1, j));
  }
}

async function spawn(species: SpeciesId, i: number, j: number) {
  const d = await Dino.create(species, { i, j });
  scene.add(d.object);
  dinos.push(d);
  refreshStatus();
}

function refreshStatus() {
  const count = (s: SpeciesId) => dinos.filter((d) => d.species === s).length;
  const escaped = dinos.filter((d) => d.isEscaped(fences)).length;
  setStatus(
    `区画: ${fences.regions.length}\n` +
      `${SPECIES.triceratops.name}: ${count("triceratops")} / ${SPECIES.trex.name}: ${count("trex")}` +
      (escaped ? `\n⚠ 脱走中: ${escaped}` : ""),
  );
}

// 最初から区画を2つ用意しておく（何も無い画面から始めると、何をすればよいか分かりにくいため）
addRect(10, 14, 17, 21);
addRect(21, 13, 29, 23);
fences.updateRegions();
spawn("triceratops", 13, 17);
spawn("triceratops", 15, 19);
spawn("trex", 25, 18);

// --- 操作
const raycaster = new THREE.Raycaster();
const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
function groundPoint(e: PointerEvent): THREE.Vector3 | null {
  const ndc = new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  return raycaster.ray.intersectPlane(groundPlane, new THREE.Vector3());
}

// 置く前の見本（半透明）: 柵の線、選んでいるマス、壊す柵の印
const previewMat = new THREE.LineBasicMaterial({ color: 0xffe066 });
const previewLine = new THREE.Line(new THREE.BufferGeometry(), previewMat);
previewLine.visible = false;
scene.add(previewLine);
const cellMarker = new THREE.Mesh(
  new THREE.PlaneGeometry(CELL * 0.95, CELL * 0.95),
  new THREE.MeshBasicMaterial({ color: 0x66ff66, transparent: true, opacity: 0.35, depthWrite: false }),
);
cellMarker.rotation.x = -Math.PI / 2;
cellMarker.position.y = 0.05;
cellMarker.visible = false;
scene.add(cellMarker);
const eraseMarker = new THREE.Mesh(
  new THREE.BoxGeometry(CELL, 4, 0.6),
  new THREE.MeshBasicMaterial({ color: 0xff4444, transparent: true, opacity: 0.4, depthWrite: false }),
);
eraseMarker.visible = false;
scene.add(eraseMarker);

let tool: Tool = "view";
createToolbar((t) => {
  tool = t;
  // 「見る」以外では、左ドラッグを柵や恐竜を置く操作に使うので、カメラの移動は右ドラッグ・キーに任せる
  controls.mouseButtons.LEFT = t === "view" ? THREE.MOUSE.PAN : null;
  previewLine.visible = cellMarker.visible = eraseMarker.visible = false;
})("view");

// 地面の点に一番近い柵の辺（マス目の線）。線から 0.3 マス以内なら返す
function nearestEdge(p: THREE.Vector3): EdgeKey | null {
  const u = (p.x + HALF) / CELL;
  const v = (p.z + HALF) / CELL;
  const h = { key: edgeKey("h", Math.floor(u), Math.round(v)), d: Math.abs(v - Math.round(v)) };
  const vv = { key: edgeKey("v", Math.round(u), Math.floor(v)), d: Math.abs(u - Math.round(u)) };
  const best = h.d < vv.d ? h : vv;
  return best.d < 0.3 ? best.key : null;
}

let dragStart: { i: number; j: number } | null = null;
function dragEnd(p: THREE.Vector3) {
  // 縦か横の、長く動かした方の向きにだけ柵を伸ばす（斜めの柵は作らない）
  const s = dragStart!;
  const c = nearestCorner(p.x, p.z);
  return Math.abs(c.i - s.i) >= Math.abs(c.j - s.j) ? { i: c.i, j: s.j } : { i: s.i, j: c.j };
}

renderer.domElement.addEventListener("pointerdown", (e) => {
  if (e.button !== 0 || tool === "view") return;
  const p = groundPoint(e);
  if (!p) return;
  if (tool === "fence") {
    dragStart = nearestCorner(p.x, p.z);
  } else if (tool === "erase") {
    const key = nearestEdge(p);
    if (key && fences.edges.has(key)) {
      fences.remove(key);
      fences.updateRegions();
      refreshStatus();
    }
  } else {
    const cell = cellAt(p.x, p.z);
    if (cell && fences.regionOf.has(cellKey(cell))) spawn(tool, cell.i, cell.j);
  }
});

renderer.domElement.addEventListener("pointermove", (e) => {
  const p = groundPoint(e);
  if (!p) return;
  if (tool === "fence" && dragStart) {
    const a = cornerPos(dragStart.i, dragStart.j);
    const end = dragEnd(p);
    const b = cornerPos(end.i, end.j);
    previewLine.geometry.setFromPoints([new THREE.Vector3(a.x, 0.2, a.z), new THREE.Vector3(b.x, 0.2, b.z)]);
    previewLine.visible = true;
  } else if (tool === "erase") {
    const key = nearestEdge(p);
    eraseMarker.visible = !!key && fences.edges.has(key);
    if (key && eraseMarker.visible) {
      const [dir, i, j] = key.split(":");
      const a = cornerPos(Number(i), Number(j));
      eraseMarker.position.set(a.x + (dir === "h" ? CELL / 2 : 0), 2, a.z + (dir === "v" ? CELL / 2 : 0));
      eraseMarker.rotation.y = dir === "v" ? Math.PI / 2 : 0;
    }
  } else if (tool === "triceratops" || tool === "trex") {
    const cell = cellAt(p.x, p.z);
    cellMarker.visible = !!cell;
    if (cell) {
      const c = cellCenter(cell);
      cellMarker.position.x = c.x;
      cellMarker.position.z = c.z;
      // 区画の中なら緑、外なら赤（置けない）
      (cellMarker.material as THREE.MeshBasicMaterial).color.set(fences.regionOf.has(cellKey(cell)) ? 0x66ff66 : 0xff4444);
    }
  }
});

renderer.domElement.addEventListener("pointerup", (e) => {
  if (tool !== "fence" || !dragStart) return;
  const p = groundPoint(e);
  if (p) {
    const s = dragStart;
    const end = dragEnd(p);
    for (let i = Math.min(s.i, end.i); i < Math.max(s.i, end.i); i++) fences.add(edgeKey("h", i, s.j));
    for (let j = Math.min(s.j, end.j); j < Math.max(s.j, end.j); j++) fences.add(edgeKey("v", s.i, j));
    fences.updateRegions();
    refreshStatus();
  }
  dragStart = null;
  previewLine.visible = false;
});

// WASD で地面に沿って移動、Q/E で回転。カメラの向きに合わせて動かす
const keys = new Set<string>();
addEventListener("keydown", (e) => keys.add(e.key.toLowerCase()));
addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));
function keyboardMove(dt: number) {
  const forward = new THREE.Vector3().subVectors(controls.target, camera.position).setY(0).normalize();
  const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0));
  const move = new THREE.Vector3();
  if (keys.has("w")) move.add(forward);
  if (keys.has("s")) move.sub(forward);
  if (keys.has("d")) move.add(right);
  if (keys.has("a")) move.sub(right);
  // 遠くから見ているときほど速く動かす
  move.multiplyScalar(dt * camera.position.distanceTo(controls.target) * 0.8);
  camera.position.add(move);
  controls.target.add(move);
  const turn = (keys.has("q") ? 1 : 0) - (keys.has("e") ? 1 : 0);
  if (turn) {
    const offset = camera.position.clone().sub(controls.target).applyAxisAngle(new THREE.Vector3(0, 1, 0), turn * dt);
    camera.position.copy(controls.target).add(offset);
  }
}

addEventListener("resize", () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// --- 毎フレームの処理
const clock = new THREE.Clock();
let statusTimer = 0;
renderer.setAnimationLoop(() => {
  // タブを切り替えて戻ったときに、恐竜が一気にワープしないよう、1フレームの時間に上限を付ける
  const dt = Math.min(clock.getDelta(), 0.1);
  keyboardMove(dt);
  controls.update();
  for (const d of dinos) d.update(dt, fences);
  statusTimer -= dt;
  if (statusTimer <= 0) {
    refreshStatus();
    statusTimer = 0.5;
  }
  renderer.render(scene, camera);
});

// 開発中に、ブラウザの操作ツールから状態を読めるようにする
Object.assign(window, { __dinova: { fences, dinos, camera, controls } });
