import "./style.css";
import * as THREE from "three";
import { MapControls } from "three/addons/controls/MapControls.js";
import { Dino, type SpeciesId } from "./dinos";
import { FLYER_SPECIES, Flyer, type FlyerSpeciesId } from "./flyers";
import { FenceSystem, edgeKey, type EdgeKey } from "./fences";
import { createFlora, distToSegment, type PlantableKind } from "./flora";
import { CELL, GRID, HALF, cellAt, cellCenter, cellKey, cornerPos, nearestCorner, type Cell } from "./grid";
import { createTerrain, heightAt } from "./terrain";
import { createToolbar, isDinoTool, setStatus, type Tool } from "./ui";
import { createWater, isWaterAt, isWaterCell } from "./water";
import { createGenki } from "./genki";
import { createGenkiView, type GenkiView } from "./genki-view";
import { PLANT } from "./data/economy";
import { createZukan } from "./zukan/zukan";
import { createCredits } from "./credits";
import { fitShadowToView } from "./shadow";
import { createQuality } from "./quality";
import { createDaytime } from "./daytime";
import { NEW_LOOK, OLD_LOOK, createLook } from "./look";
import { currentFieldId } from "./world/fields";
import { createCraft, type Craft } from "./craft/craft";
import { createClock } from "./clock";
import { createWalk } from "./walk";

// --- 描画の準備
// 画面の細かさ（setPixelRatio）は、下で作る画質の自動調整（quality.ts）が決める
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
// 影のふちのぼかし方は three.js の初期値（PCF）のまま。前は PCFSoftShadowMap を指定していたが、three.js 0.186 では無くなっていて、
// 指定しても PCF に置き換わり、警告が出るだけだった（node_modules/three の WebGLShadowMap.js）
document.getElementById("app")!.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xa9c4d8);
// 遠くをかすませて、地平線が空に溶けるようにする。
// 2026-10-25 に、地形をカメラのまわりにどこまでも作るようにしたので、霧は端を隠すためではなく、遠くの空気のかすみ。
// 平原がずっと遠くまで見えると気持ちがよいので、かすみ始めは遠め（600m）、真っ白になるのは 3.8km 先
// （前は 256m 四方の地図で 260〜600m、512m 四方とまわりの景色で 450〜2000m。地図の端の外に何も無いのを、霧で隠していた）
scene.fog = new THREE.Fog(0xa9c4d8, 600, 3800);

// パークを斜め上から見下ろすカメラ
// 描く距離の上限は、霧で真っ白になる距離（3800m）より遠く
const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.5, 4500);
camera.position.set(0, 70, 80);
const controls = new MapControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.screenSpacePanning = false; // 左ドラッグで地面に沿って動く（上下には動かない）
controls.maxPolarAngle = 1.3; // 地面より下に回り込まないように
controls.minDistance = 12;
controls.maxDistance = 800; // 遊べる範囲（1km 四方）の大部分を見渡せるまで引ける。512m 四方のときは 560、256m 四方のときは 330

// 光と空の色は、時間帯（daytime.ts）が決める。ここで入れる値は、時間帯を作る前の昼の見た目
const hemi = new THREE.HemisphereLight(0xdfe8ff, 0x4a5a2a, 1.1);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffffff, 2.4);
sun.position.set(60, 100, 40);
sun.castShadow = true;
// 影の絵の細かさ（画素数）は、画質の自動調整（quality.ts）が決める（PC は 4096 から始める）。
// 影を描く範囲は、カメラに映っている所に毎フレーム合わせる（下の毎フレームの処理。shadow.ts）。
// 前は地図全体にしていたので、地図を広げるほど影がにじんだ（docs/performance.md）
const quality = createQuality(renderer, sun);
// 影を落とす・受ける物の高さの範囲（地面の低い所 −6m 〜 木のてっぺん 32m）
const SHADOW_MIN_Y = -6;
const SHADOW_MAX_Y = 32;
// 影を描く距離（m）。見下ろしているときは、見ている所までの距離の2倍（画面の奥の端あたりまで）。
// 寄るほど範囲が狭くなり、影が細かくなる。歩くモードは目の高さから遠くまで見えるので、決まった距離にする
function shadowDistance(): number {
  return walk.active ? 120 : Math.max(90, 2 * camera.position.distanceTo(controls.target));
}
// 影の深さを少しずらす。ずらさないと、葉が自分の影を細かい縞のように落とし（shadow acne）、カメラを動かすとちらついた
sun.shadow.bias = -0.0005;
scene.add(sun);

// 地形。カメラのまわりに、近くは細かく・遠くは粗い塊で、どこまでも作る（terrain.ts）。
// マス目の線は普段は出さず、柵を置く・壊すときだけマウスの周りに出す（下の cursorGrid）
const terrain = createTerrain();
scene.add(terrain.group);
// 水面（地形のくぼみは world/land.ts の heightAt に入っている。水面は1枚の板で、カメラについて動く）
const water = createWater();
scene.add(water.mesh);

// --- 柵と恐竜
const fences = new FenceSystem();
scene.add(fences.group);
const dinos: Dino[] = [];
// 空を飛ぶ翼竜。柵の区画とは関係なく、パークの空を飛ぶ（flyers.ts）
const flyers: Flyer[] = [];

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

// パークを片づけるたびに1つ増やす番号。読み込み中に片づけた恐竜が、あとから出てこないようにする（経営と自由の切り替え）
let worldGen = 0;
async function spawn(species: SpeciesId, i: number, j: number) {
  const gen = worldGen;
  const d = await Dino.create(species, { i, j });
  if (gen !== worldGen) return;
  scene.add(d.object);
  dinos.push(d);
  refreshStatus();
}

async function spawnFlyer(species: FlyerSpeciesId, x: number, z: number) {
  const gen = worldGen;
  const f = await Flyer.create(species, x, z, { flora, version: fences.version });
  if (gen !== worldGen) return;
  scene.add(f.object);
  flyers.push(f);
  refreshStatus();
}

// 経営モード（craft/）。下で作る。作る前に refreshStatus が呼ばれることがあるので undefined も許す
let craft: Craft | undefined;
// 元気の見せ方（genki-view.ts）。道具の列のあとで作るので、それまでは undefined
let genkiView: GenkiView | undefined;

// 左上の状態。2026-10-25 に短くした（前は種ごとの頭数を全部並べていて、種が増えるたびに長くなった。頭数は「🦕 恐竜」の一覧で見られる）
function refreshStatus() {
  const escaped = dinos.filter((d) => d.isEscaped(fences)).length;
  // 水場が無い区画
  const dry = fences.regionHasWater.filter((w) => !w).length;
  const parched = dinos.filter((d) => d.parched).length;
  // 元気の顔ごとの頭数（😊3 😐1 のように）
  const faces = new Map<string, number>();
  for (const d of dinos) {
    const f = genki.careOf(d, dinos).face;
    faces.set(f, (faces.get(f) ?? 0) + 1);
  }
  const genkiLine = ["😊", "😐", "😢"].filter((f) => faces.has(f)).map((f) => `${f}${faces.get(f)}`).join(" ");
  genkiView?.refresh();
  setStatus(
    (craft?.statusText() ?? "") +
      `🦕 恐竜 ${dinos.length}頭` + (flyers.length ? `・${FLYER_SPECIES.pteranodon.name} ${flyers.length}（空）` : "") +
      (fences.regions.length ? `・区画 ${fences.regions.length}` : "") +
      (genkiLine ? `\n元気: ${genkiLine}（恐竜を${matchMedia("(pointer: coarse)").matches ? "タップ" : "クリック"}で様子）` : "") +
      (escaped ? `\n⚠ 脱走中: ${escaped}` : "") +
      (dry ? `\n⚠ 水場が無い区画: ${dry}` : "") +
      (parched ? `\n⚠ のどが渇いている: ${parched}` : ""),
  );
}

// 最初から区画を2つ用意しておく（何も無い画面から始めると、何をすればよいか分かりにくいため）
// 位置は地図の真ん中のマス（mid）から数える。地図の広さ（GRID）を変えても真ん中に残り、
// 池（water.ts。真ん中からの m で決めている）とも重なり方が変わらないように
const mid = GRID / 2;
// 最初のパークの区画。ここで先に柵を置くのは、下の植物（createFlora）が区画の中と柵のそばを避けて生えるようにするため
function addFreeRects() {
  addRect(mid - 10, mid - 6, mid - 3, mid + 1);
  addRect(mid + 1, mid - 7, mid + 9, mid + 3);
  // トゥー・メディスン層の2種。生きていた時代が約270万年はなれているので、別々の区画にする。
  // どちらの区画にも池が入るようにした（水を飲みに行けるように）
  addRect(mid - 8, mid + 5, mid + 1, mid + 11);
  addRect(mid + 5, mid + 6, mid + 13, mid + 12);
  // モリソン層（ジュラ紀）の2種。地図の奥の川をまたぐ区画にして、川を水場にした（モリソン層も川のある平原だった）。
  // アロサウルスは肉食なので、ステゴサウルスとは別の区画にする（肉食が草食をおそう仕組みはまだ無いが、ティラノと同じ扱い）
  addRect(mid - 14, mid - 16, mid - 6, mid - 10);
  addRect(mid - 2, mid - 19, mid + 6, mid - 13);
  // 三畳紀の2種。地層も国もちがうので、別々の区画にする。コエロフィシスは地図の奥の川を（化石も川の跡から出る）、
  // プラテオサウルスは西の池をまたぐ区画にした（どちらも水を飲みに行けるように）
  addRect(mid - 24, mid - 17, mid - 17, mid - 11);
  addRect(mid - 18, mid + 4, mid - 11, mid + 10);
}
addFreeRects();
fences.updateRegions();
// 最初の区画の中と、そのまわり1マス以内（柵のそば）には、木・ソテツ・岩を生やさない。
// 植物はカメラが近づいたときにその場で作るので、作るときの柵ではなく、ここで覚えた最初の区画で決める
// （経営か自由に作るかや、遊んでいる間の柵で、生える場所が変わらないように）
const noTrees = new Set<string>();
for (const key of fences.regionOf.keys()) {
  const [i, j] = key.split(",").map(Number);
  for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) noTrees.add(cellKey({ i: i + di, j: j + dj }));
}
const flora = createFlora((x, z) => {
  const c = cellAt(x, z);
  return !!c && noTrees.has(cellKey(c));
});
scene.add(flora.group);
// 柵の1区間のまわりの植物と岩を取り除く（柵が岩や木を突き抜けて見えないように）
function clearAroundFence(key: EdgeKey) {
  const [dir, i, j] = key.split(":");
  const a = cornerPos(Number(i), Number(j));
  const b = dir === "h" ? cornerPos(Number(i) + 1, Number(j)) : cornerPos(Number(i), Number(j) + 1);
  flora.clearAlongSegment(a.x, a.z, b.x, b.z);
}
for (const key of fences.edges) clearAroundFence(key);
// 恐竜の元気（genki.ts）。区画の中の水と、食べる植物の数で決める
const genki = createGenki(fences, flora);

// 柵の区間（マス目の1辺）から、m より近いか。植物を植えるときに使う。
// 柵を置いたときに植物を片づける決まり（clearAroundFence。枝や葉の先から 1.5m）と同じにして、植えたすぐあとに消えないようにする
function nearFence(x: number, z: number, m: number): boolean {
  const c = cellAt(x, z);
  if (!c) return true;
  // まわり 5×5 マスの柵だけを調べる（植える植物の枝は、いちばん大きな針葉樹でも約4.4m なので、2マス先まで見れば足りる）
  for (let i = c.i - 2; i <= c.i + 3; i++) {
    for (let j = c.j - 2; j <= c.j + 3; j++) {
      const a = cornerPos(i, j);
      if (fences.edges.has(edgeKey("h", i, j))) {
        const b = cornerPos(i + 1, j);
        if (distToSegment(x, z, a.x, a.z, b.x, b.z) < m) return true;
      }
      if (fences.edges.has(edgeKey("v", i, j))) {
        const b = cornerPos(i, j + 1);
        if (distToSegment(x, z, a.x, a.z, b.x, b.z) < m) return true;
      }
    }
  }
  return false;
}
// (x, z) が遊べる範囲（地図）の中の陸か。2026-10-25 にサファリ形式にしたので、区画の外にも植えられる
function landInMap(x: number, z: number): boolean {
  return !!cellAt(x, z) && !isWaterAt(x, z);
}
// 1本植える。区画の外・水の中・柵の近くには植えない
function tryPlant(kind: PlantableKind, x: number, z: number): boolean {
  if (!landInMap(x, z)) return false;
  return flora.plant(kind, x, z, (reach) => !nearFence(x, z, 1.5 + reach));
}
// 植える道具で、p をタップした。シダは5本をまわりに散らして植える。植えられた本数だけ払う
function plantAt(p: THREE.Vector3) {
  const kind = genkiView!.plantKind;
  const want = PLANT[kind].perTap;
  if (!landInMap(p.x, p.z)) return craft!.notify("水の中や、遊べる範囲の外には植えられない");
  // 先に置ける所を決めてから払う（払ったのに植えられない、が起きないように）
  const spots: { x: number; z: number }[] = [];
  for (let tries = 0; spots.length < want && tries < want * 6; tries++) {
    const r = want > 1 ? 0.6 + Math.random() * 1.6 : 0;
    const a = Math.random() * Math.PI * 2;
    const s = { x: p.x + Math.cos(a) * r, z: p.z + Math.sin(a) * r };
    if (landInMap(s.x, s.z) && !nearFence(s.x, s.z, 1.5)) spots.push(s);
  }
  if (!spots.length) return craft!.notify("柵に近すぎて植えられない");
  // 全部植えられるだけのお金があるかを先に確かめ、植えた本数だけ払う（枝が柵にかかって植えられない分は払わない）
  if (!craft!.payPlants(kind, spots.length, true)) return;
  let planted = 0;
  for (const s of spots) if (tryPlant(kind, s.x, s.z)) planted++;
  craft!.payPlants(kind, planted);
  if (!planted) craft!.notify("柵に近すぎて植えられない（大きな植物ほど、柵から離して植える）");
  craft!.changed();
  refreshStatus();
}
// w×h マスの四角の中に、真ん中に近いマスから n 本植える（「自由に作る」の最初のパーク用）
function plantInRect(kind: PlantableKind, n: number, i0: number, j0: number, i1: number, j1: number) {
  const ci = (i0 + i1) / 2;
  const cj = (j0 + j1) / 2;
  const cells: { i: number; j: number }[] = [];
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) cells.push({ i, j });
  cells.sort((a, b) => Math.hypot(a.i - ci, a.j - cj) - Math.hypot(b.i - ci, b.j - cj));
  let done = 0;
  for (const c of cells) {
    if (done >= n) break;
    const q = cellCenter(c);
    if (tryPlant(kind, q.x, q.z)) done++;
  }
}

// 「自由に作る」の最初のパーク。経営モードでは使わず、保存した柵と恐竜を組み立てる（craft/craft.ts）
function buildFreeLayout() {
  // 白亜紀の終わり以外のフィールドは、柵を置かず、そのフィールドの生き物だけを放す。
  // 下の区画は、時代のちがう恐竜を区画に分けて見せていたころ（柵の動物園）の形なので
  if (currentFieldId() === "rhaetian") {
    // コエロフィシスは1か所から千頭近く見つかっているので、群れに見えるよう4頭
    spawn("coelophysis", mid - 2, mid + 3);
    spawn("coelophysis", mid, mid + 4);
    spawn("coelophysis", mid + 2, mid + 2);
    spawn("coelophysis", mid - 1, mid + 6);
    return;
  }
  addFreeRects();
  fences.updateRegions();
  spawn("triceratops", mid - 7, mid - 3);
  spawn("triceratops", mid - 5, mid - 1);
  // エドモントサウルスは、トリケラトプスと同じ区画に入れる（同じ時代・同じ場所にすんでいた草食の恐竜どうし）
  spawn("edmontosaurus", mid - 9, mid - 4);
  spawn("trex", mid + 5, mid - 2);
  // マイアサウラは巣の集団をつくったと考えられているので2頭
  spawn("maiasaura", mid - 6, mid + 6);
  spawn("maiasaura", mid - 4, mid + 9);
  spawn("einiosaurus", mid + 7, mid + 8);
  spawn("stegosaurus", mid - 11, mid - 11);
  spawn("allosaurus", mid + 3, mid - 14);
  // コエロフィシスは1か所から千頭近く見つかっているので2頭
  // 区画の上半分は川なので、2頭とも下半分の陸のマスに出す（最初は (mid-21, mid-14) にして、川の上に出てしまった）
  spawn("coelophysis", mid - 22, mid - 12);
  spawn("coelophysis", mid - 19, mid - 12);
  spawn("plateosaurus", mid - 16, mid + 6);
  // トゥー・メディスン層の2種は針葉樹しか食べない（ふんの化石の中身から。species.ts の needs）が、
  // 地図の真ん中には針葉樹が生えていない（パークが隠れないよう、森に集めたため）。植えて、最初から元気にしておく。
  // マイアサウラ2頭の食べ物は約27、エイニオサウルス1頭は約7（genki.ts）で、針葉樹は1本 10
  plantInRect("conifer", 3, mid - 8, mid + 5, mid + 1, mid + 11);
  plantInRect("conifer", 1, mid + 5, mid + 6, mid + 13, mid + 12);
  // 空を飛ぶプテラノドンも1頭。空にも生き物がいると分かるように（ボタンで何頭でも足せる）
  spawnFlyer("pteranodon", 0, 10);
}
// 柵と恐竜を全部片づける
function clearWorld() {
  worldGen++;
  for (const key of [...fences.edges]) fences.remove(key);
  fences.updateRegions();
  for (const d of dinos) scene.remove(d.object);
  dinos.length = 0;
  for (const f of flyers) scene.remove(f.object);
  flyers.length = 0;
  flora.removePlanted();
  genkiView?.close();
}

// --- 操作
const raycaster = new THREE.Raycaster();
function groundPoint(e: PointerEvent): THREE.Vector3 | null {
  const ndc = new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  // 丘があるので、平らな面ではなく地形の高さの数式にマウスの光線を当てる（見えている地形の塊は、遠いほど粗いため）
  return terrain.pick(raycaster.ray);
}

// 柵を置く・壊すときだけ、マウスのまわりに地形に沿ったマス目を出す（普段はマス目を見せず、自然な地面に見せるため）
const GRID_R = 4; // マウスのまわり ±4 マス
const cursorGrid = new THREE.LineSegments(
  new THREE.BufferGeometry(),
  new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, depthWrite: false }),
);
cursorGrid.visible = false;
scene.add(cursorGrid);
function updateCursorGrid(p: THREE.Vector3) {
  const c = nearestCorner(p.x, p.z);
  const pts: THREE.Vector3[] = [];
  const at = (i: number, j: number) => {
    const q = cornerPos(i, j);
    return new THREE.Vector3(q.x, heightAt(q.x, q.z) + 0.15, q.z);
  };
  // 1マスの辺を4つに分けて高さを取る（丘の上で線が地面に埋もれないように）
  const line = (i0: number, j0: number, i1: number, j1: number) => {
    for (let k = 0; k < 4; k++) {
      const a = at(i0 + ((i1 - i0) * k) / 4, j0 + ((j1 - j0) * k) / 4);
      const b = at(i0 + ((i1 - i0) * (k + 1)) / 4, j0 + ((j1 - j0) * (k + 1)) / 4);
      pts.push(a, b);
    }
  };
  for (let di = -GRID_R; di <= GRID_R; di++) {
    for (let dj = -GRID_R; dj <= GRID_R; dj++) {
      const i = c.i + di;
      const j = c.j + dj;
      if (di < GRID_R) line(i, j, i + 1, j);
      if (dj < GRID_R) line(i, j, i, j + 1);
    }
  }
  cursorGrid.geometry.setFromPoints(pts);
  cursorGrid.visible = true;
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
// 指で柵を置くときの、始まりの角の印（黄色の柱）。指では見本の線がずっと出せないので、どこから引くかを見せる
const tapStartMarker = new THREE.Mesh(
  new THREE.CylinderGeometry(0.5, 0.5, 4, 12),
  new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0.7, depthWrite: false }),
);
tapStartMarker.visible = false;
scene.add(tapStartMarker);

let tool: Tool = "view";
// 指で柵を置くときの始まりの角。線を指でなぞると、ぶれたり画面が動いたりして狙った所に置けなかった（スマホで遊んだ感想）ので、
// 指では「角をタップ → 次の角をタップ」で置く。2本指で画面を動かしても消えないよう、dragStart とは別に持つ
let tapFenceStart: { i: number; j: number } | null = null;
function setTapFenceStart(c: { i: number; j: number } | null) {
  tapFenceStart = c;
  tapStartMarker.visible = !!c;
  if (c) {
    const q = cornerPos(c.i, c.j);
    tapStartMarker.position.set(q.x, heightAt(q.x, q.z) + 2, q.z);
  }
}
// 柵を引き始めたマスの角。道具を切り替えたときに取り消すので、道具の列より前に置く（あとで宣言すると、起動時の selectTool で使えない）
let dragStart: { i: number; j: number } | null = null;
// 柵を引き始めた指（またはマウス）の id。ほかの指を離しても柵が確定しないように
let dragPointer: number | null = null;
// 指では、柵を壊す・恐竜を置くのを、離したとき（タップ）にする。触れた瞬間にすると、2本指の操作の1本目でも壊したり置いたりしてしまうため
let pendingTap: { id: number; x: number; y: number } | null = null;
// 道をなぞっている指（またはマウス）の id と、最後に通ったマス（2026-10-26。docs/guests.md）
let pathStroke: { id: number; last: Cell | null } | null = null;
function cancelTouchAction() {
  // なぞっている途中で2本目の指が触れたら、そこまでの道は残して終わる（払ったお金と合うように）
  if (pathStroke) craft?.changed();
  pathStroke = null;
  dragStart = null;
  dragPointer = null;
  pendingTap = null;
  previewLine.visible = false;
}
const selectTool = createToolbar((t) => {
  tool = t;
  // 「見る」以外では、左ドラッグを柵や恐竜を置く操作に使うので、カメラの移動は右ドラッグ・キーに任せる
  controls.mouseButtons.LEFT = t === "view" ? THREE.MOUSE.PAN : null;
  // 指も同じ。mouseButtons はマウスにしか効かず、前は指の1本ドラッグで柵を引くとカメラも一緒に動いていた（スマホで遊んだ感想）。
  // 1本指を柵や恐竜に使う間は、2本指で移動とズーム（回転は「見る」に戻ってから）
  controls.touches.ONE = t === "view" ? THREE.TOUCH.PAN : null;
  controls.touches.TWO = t === "view" ? THREE.TOUCH.DOLLY_ROTATE : THREE.TOUCH.DOLLY_PAN;
  cancelTouchAction();
  setTapFenceStart(null);
  previewLine.visible = cellMarker.visible = eraseMarker.visible = cursorGrid.visible = false;
  genkiView?.showPicker(t === "plant", craft?.mode === "manage");
  genkiView?.setShowAll(t === "plant");
});
selectTool("view");

// 歩くモード（人の目の高さでフィールドを歩く。walk.ts）。ボタンは道具の列のすぐあと。
// 図鑑はこのあとで作るが、開くのは恐竜を選んだときなので間に合う
const walk = createWalk({ camera, controls, scene, fences, dinos, flora, onPickDino: (d) => zukan.open(d.species) });

// ゲームの時計（clock.ts）と、時刻で変わる光と空（daytime.ts）。時間帯のボタンと、時間を止めるボタンは道具の列のすぐあとに置く
const gameClock = createClock();
const daytime = createDaytime({ scene, sun, hemi, water: water.material, clock: gameClock });
// 画面の仕上げ（トーンマッピングと空の映り込み。look.ts）。URL に ?look=old で前の見た目に戻せる（見比べる用）
const look = createLook({ renderer, scene, camera, hemi }, new URLSearchParams(location.search).get("look") === "old" ? OLD_LOOK : NEW_LOOK);

// 図鑑。道具の列のあとに作る（「図鑑」のボタンを列の最後に足すため）
const zukan = createZukan();
// クレジットのボタンは、図鑑のさらに後ろ（いちばん右）に置く
createCredits();

craft = createCraft({
  scene, camera, fences, dinos, flora, zukan, quality, spawn, selectTool, buildFreeLayout, clear: clearWorld, clock: gameClock,
  addFence(key) {
    fences.add(key);
    clearAroundFence(key);
  },
  refresh() {
    fences.updateRegions();
    refreshStatus();
  },
  genki: (d) => genki.careOf(d, dinos).genki,
});
genkiView = createGenkiView({
  scene,
  careOf: (d) => genki.careOf(d, dinos),
  guestNote: (d, g) => craft!.guestNote(d, g),
  openZukan: (id) => zukan.open(id),
  selectPlantTool: () => selectTool("plant"),
});
refreshStatus(); // 作っている途中の refreshStatus では、まだ craft が入っていないため

// 「見る」のとき、恐竜をクリックすると、その種の図鑑の解説を開く。
// 左ドラッグはカメラの移動にも使うので、押してから離すまでにほとんど動かなかったときだけをクリックとみなす
let clickFrom: { x: number; y: number } | null = null;
renderer.domElement.addEventListener("pointerdown", (e) => {
  clickFrom = e.button === 0 && tool === "view" ? { x: e.clientX, y: e.clientY } : null;
});
renderer.domElement.addEventListener("pointerup", (e) => {
  if (!clickFrom || Math.hypot(e.clientX - clickFrom.x, e.clientY - clickFrom.y) > 6) return;
  clickFrom = null;
  const ndc = new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  if (craft!.click(raycaster)) return; // 発掘場をクリックしたら、発掘の画面を開く
  const hit = raycaster.intersectObjects([...dinos, ...flyers].map((d) => d.object), true)[0];
  // 当たったのは恐竜の中の部品（メッシュ）なので、どの恐竜の部品かを探す
  const dino = hit && [...dinos, ...flyers].find((d) => d.object.getObjectById(hit.object.id));
  // 区画の恐竜は、まず様子（元気・水・食べ物）のカードを出す。図鑑はカードのボタンから開く。
  // 空を飛ぶ翼竜は区画に住まない（元気を測らない）ので、今までどおり図鑑を開く
  if (dino instanceof Dino) genkiView!.open(dino);
  else if (dino) zukan.open(dino.species);
  else genkiView!.close();
});

// 地面の点に一番近い柵の辺（マス目の線）。線から 0.3 マス以内なら返す
function nearestEdge(p: THREE.Vector3): EdgeKey | null {
  const u = (p.x + HALF) / CELL;
  const v = (p.z + HALF) / CELL;
  const h = { key: edgeKey("h", Math.floor(u), Math.round(v)), d: Math.abs(v - Math.round(v)) };
  const vv = { key: edgeKey("v", Math.round(u), Math.floor(v)), d: Math.abs(u - Math.round(u)) };
  const best = h.d < vv.d ? h : vv;
  return best.d < 0.3 ? best.key : null;
}

// ドラッグの始めから終わりまでの柵の区間
function fenceKeysBetween(s: { i: number; j: number }, end: { i: number; j: number }): EdgeKey[] {
  const keys: EdgeKey[] = [];
  for (let i = Math.min(s.i, end.i); i < Math.max(s.i, end.i); i++) keys.push(edgeKey("h", i, s.j));
  for (let j = Math.min(s.j, end.j); j < Math.max(s.j, end.j); j++) keys.push(edgeKey("v", s.i, j));
  return keys;
}
function dragEnd(s: { i: number; j: number }, p: THREE.Vector3) {
  // 縦か横の、長く動かした方の向きにだけ柵を伸ばす（斜めの柵は作らない）
  const c = nearestCorner(p.x, p.z);
  return Math.abs(c.i - s.i) >= Math.abs(c.j - s.j) ? { i: c.i, j: s.j } : { i: s.i, j: c.j };
}

// 始まりの角から p まで柵を置く（マウスのドラッグと、指の2回目のタップで使う）。置いた終わりの角を返す。お金が足りなければ null
function placeFences(start: { i: number; j: number }, p: THREE.Vector3): { i: number; j: number } | null {
  const end = dragEnd(start, p);
  const keys = fenceKeysBetween(start, end);
  // 経営では、新しく置く区間の分だけお金を払う。足りなければ1区間も置かない
  if (!craft!.payFences(keys.filter((k) => !fences.edges.has(k)).length)) return null;
  for (const key of keys) {
    fences.add(key);
    clearAroundFence(key);
  }
  fences.updateRegions();
  craft!.changed();
  refreshStatus();
  return end;
}

// 指で柵の道具を使ったとき、指を離した所で呼ぶ。moved は、押してから離すまでに指が動いたか
function tapFence(p: THREE.Vector3, moved: boolean) {
  if (!tapFenceStart) {
    // 1回目は始まりの角を決めるだけ。なぞっただけ（動いた）なら何もしない
    if (!moved) setTapFenceStart(nearestCorner(p.x, p.z));
    return;
  }
  const end = dragEnd(tapFenceStart, p);
  if (end.i === tapFenceStart.i && end.j === tapFenceStart.j) {
    // 始まりの角をもう一度タップしたら、やめる
    setTapFenceStart(null);
    return;
  }
  // 置いたら、終わりの角を次の始まりにする（続けてタップすると、柵がつながって区画を囲める）
  const placed = placeFences(tapFenceStart, p);
  if (placed) setTapFenceStart(placed);
}

// 指で触っている数。2本目が触れたら、カメラを動かす操作なので、1本目で始めた柵や置く操作を取り消す
const touchesDown = new Set<number>();

// 柵を壊す・恐竜を置く（マウスなら押したとき、指ならタップしたとき）
function applyTool(p: THREE.Vector3) {
  if (tool === "erase") {
    const key = nearestEdge(p);
    if (key && fences.edges.has(key)) {
      fences.remove(key);
      fences.updateRegions();
      craft!.refundFence();
      craft!.changed();
      refreshStatus();
    }
  } else if (tool === "plant") {
    plantAt(p);
  } else if (tool === "cut") {
    // 押した光線にいちばん近い植物を1本切る（raycaster は、この押した点を出すときに groundPoint が合わせてある）
    const hit = flora.pick(raycaster.ray.origin, raycaster.ray.direction, p);
    if (!hit) return craft!.notify("ここには切る植物が無い（木・ソテツ・シダ・岩を押そう）");
    if (!cellAt(hit.x, hit.z)) return craft!.notify("遊べる範囲の外は切れない");
    flora.cutAt(hit.x, hit.z);
    craft!.recordCut(hit.x, hit.z);
    refreshStatus();
  } else if (tool === "lookout" || tool === "unbuild") {
    const cell = cellAt(p.x, p.z);
    if (!cell) return;
    if (tool === "lookout") craft!.placeLookout(cell);
    else craft!.unbuildAt(cell);
    refreshStatus();
  } else if (tool === "pteranodon") {
    // 空を飛ぶので、区画の外でも水の上でも放せる
    spawnFlyer(tool, p.x, p.z);
  } else if (isDinoTool(tool)) {
    const cell = cellAt(p.x, p.z);
    // 2026-10-25 にサファリ形式にしたので、区画の外にも放せる（放した所が巣になる。dinos.ts の home）。区画の中に放すと、今までどおり区画の中で暮らす
    if (cell && !isWaterCell(cell) && craft!.canPlace(tool)) craft!.place(tool, cell.i, cell.j);
  }
}

renderer.domElement.addEventListener("pointerdown", (e) => {
  if (e.pointerType === "touch") {
    touchesDown.add(e.pointerId);
    if (touchesDown.size > 1) return cancelTouchAction();
  }
  if (e.button !== 0 || tool === "view") return;
  const p = groundPoint(e);
  if (!p) return;
  if (tool === "path") {
    // 道は、マウスでも指でもなぞって引く（柵とちがい、マスの角をねらわなくてよいので、指でもずれにくい）
    pathStroke = { id: e.pointerId, last: null };
    paintPathTo(p);
  } else if (tool === "fence" && e.pointerType === "touch") {
    pendingTap = { id: e.pointerId, x: e.clientX, y: e.clientY };
    // 始まりの角が決まっていれば、指を置いている間は見本の線を出す（離す前に、指をずらして終わりを直せる）
    dragStart = tapFenceStart;
    drawFencePreview(p);
  } else if (tool === "fence") {
    dragStart = nearestCorner(p.x, p.z);
    dragPointer = e.pointerId;
  } else if (e.pointerType === "touch") {
    pendingTap = { id: e.pointerId, x: e.clientX, y: e.clientY };
  } else {
    applyTool(p);
  }
});

// なぞっている道を p のマスまで伸ばす。速くなぞるとマスを飛ばすので、前のマスから今のマスまで、となり合うマスを1つずつたどる
// （道は、となりのマスとつながっていないと引けないため）
function paintPathTo(p: THREE.Vector3) {
  const c = cellAt(p.x, p.z);
  if (!c || !pathStroke) return;
  const cells: Cell[] = [];
  if (!pathStroke.last) cells.push(c);
  else {
    let { i, j } = pathStroke.last;
    while (i !== c.i || j !== c.j) {
      const di = c.i - i;
      const dj = c.j - j;
      if (Math.abs(di) >= Math.abs(dj)) i += Math.sign(di);
      else j += Math.sign(dj);
      cells.push({ i, j });
    }
  }
  for (const cell of cells) {
    pathStroke.last = cell;
    // お金が足りなくなったら、そこでやめる
    if (craft!.paintPath(cell) === "stop") {
      cancelTouchAction();
      break;
    }
  }
  refreshStatus();
}

// 指が画面から離れた・ブラウザに取り消された
function releaseTouch(e: PointerEvent) {
  touchesDown.delete(e.pointerId);
  if (e.type === "pointercancel") cancelTouchAction();
}
renderer.domElement.addEventListener("pointercancel", releaseTouch);
renderer.domElement.addEventListener("pointerup", (e) => {
  const tap = pendingTap;
  pendingTap = null;
  if (!tap || tap.id !== e.pointerId) return;
  // 少しでもずれたら、タップではなく、なぞっただけとみなす（クリックの判定と同じ 6px より少しゆるい 10px。指はマウスよりぶれるため）
  const moved = Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 10;
  const p = groundPoint(e);
  if (!p) return;
  if (tool === "fence") {
    tapFence(p, moved);
    cancelTouchAction();
  } else if (!moved) {
    applyTool(p);
  }
});

// 柵の見本の線を、dragStart から p まで引く
function drawFencePreview(p: THREE.Vector3) {
  if (!dragStart) return;
  const end = dragEnd(dragStart, p);
  const n = Math.max(Math.abs(end.i - dragStart.i), Math.abs(end.j - dragStart.j)) * 4 + 1;
  const pts: THREE.Vector3[] = [];
  for (let k = 0; k <= n; k++) {
    const q = cornerPos(dragStart.i + ((end.i - dragStart.i) * k) / n, dragStart.j + ((end.j - dragStart.j) * k) / n);
    pts.push(new THREE.Vector3(q.x, heightAt(q.x, q.z) + 0.3, q.z));
  }
  previewLine.geometry.setFromPoints(pts);
  previewLine.visible = true;
  // 経営で、お金が足りない長さなら赤くする
  const newEdges = fenceKeysBetween(dragStart, end).filter((k) => !fences.edges.has(k)).length;
  previewMat.color.set(craft!.canAffordFences(newEdges) ? 0xffe066 : 0xff4444);
}

renderer.domElement.addEventListener("pointermove", (e) => {
  const p = groundPoint(e);
  if (!p) return;
  if (tool === "fence" || tool === "erase") updateCursorGrid(p);
  if (pathStroke && e.pointerId === pathStroke.id) paintPathTo(p);
  if (tool === "path" || tool === "lookout" || tool === "unbuild") {
    const cell = cellAt(p.x, p.z);
    cellMarker.visible = !!cell;
    if (cell) {
      const c = cellCenter(cell);
      cellMarker.position.set(c.x, heightAt(c.x, c.z) + 0.3, c.z);
      // 緑: 引ける・建てられる、赤: できない。取り除くは、取り除ける所だけ橙
      const ok = craft!.canBuild(tool, cell);
      (cellMarker.material as THREE.MeshBasicMaterial).color.set(tool === "unbuild" ? (ok ? 0xffaa33 : 0xff4444) : ok ? 0x66ff66 : 0xff4444);
    }
  } else if (tool === "fence" && dragStart) {
    drawFencePreview(p);
  } else if (tool === "erase") {
    const key = nearestEdge(p);
    eraseMarker.visible = !!key && fences.edges.has(key);
    if (key && eraseMarker.visible) {
      const [dir, i, j] = key.split(":");
      const a = cornerPos(Number(i), Number(j));
      const mx = a.x + (dir === "h" ? CELL / 2 : 0);
      const mz = a.z + (dir === "v" ? CELL / 2 : 0);
      eraseMarker.position.set(mx, heightAt(mx, mz) + 2, mz);
      eraseMarker.rotation.y = dir === "v" ? Math.PI / 2 : 0;
    }
  } else if (isDinoTool(tool) || tool === "plant" || tool === "cut") {
    const cell = cellAt(p.x, p.z);
    cellMarker.visible = !!cell;
    if (cell) {
      const c = cellCenter(cell);
      cellMarker.position.set(c.x, heightAt(c.x, c.z) + 0.3, c.z);
      // 陸なら緑、水の中なら赤（置けない）。植えるときは、柵の近くも赤。切るときは、いつも橙
      const ok = tool === "plant"
        ? landInMap(p.x, p.z) && !nearFence(p.x, p.z, 1.5)
        : tool === "cut" || (!isWaterCell(cell) && craft!.canPlace(tool));
      (cellMarker.material as THREE.MeshBasicMaterial).color.set(tool === "cut" ? 0xffaa33 : ok ? 0x66ff66 : 0xff4444);
    }
  }
});

renderer.domElement.addEventListener("pointerup", (e) => {
  if (e.pointerType === "touch") touchesDown.delete(e.pointerId);
  if (pathStroke && e.pointerId === pathStroke.id) {
    // なぞり終わったら保存する
    pathStroke = null;
    craft!.changed();
    refreshStatus();
    return;
  }
  if (tool !== "fence" || !dragStart || e.pointerId !== dragPointer) return;
  const p = groundPoint(e);
  if (p) placeFences(dragStart, p);
  cancelTouchAction();
});

// 見ている所（カメラが回る中心）が地図の外へ出ないようにする。外は見るだけの景色なので、そこまで動けると迷子になるため
function keepTargetInMap() {
  const t = controls.target;
  const dx = Math.max(-HALF, Math.min(HALF, t.x)) - t.x;
  const dz = Math.max(-HALF, Math.min(HALF, t.z)) - t.z;
  if (!dx && !dz) return;
  t.x += dx;
  t.z += dz;
  camera.position.x += dx;
  camera.position.z += dz;
}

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

// 地面ができるまでかぶせている画面（index.html の #loading）を、地面がそろった最初の1回だけ消す
let loadingEl = document.getElementById("loading");
function hideLoading() {
  if (!loadingEl) return;
  const el = loadingEl;
  loadingEl = null;
  el.classList.add("done");
  // 消えていく動き（0.6秒）が終わったら取り除く
  el.addEventListener("transitionend", () => el.remove(), { once: true });
}

// --- 毎フレームの処理
const clock = new THREE.Clock();
let statusTimer = 0;
renderer.setAnimationLoop(() => {
  // タブを切り替えて戻ったときに、恐竜が一気にワープしないよう、1フレームの時間に上限を付ける
  const dt = Math.min(clock.getDelta(), 0.1);
  // 歩いている間は、見下ろしのカメラを動かさない（同じカメラを walk.ts が動かす）
  if (walk.active) walk.update(dt);
  else {
    keyboardMove(dt);
    controls.update();
    keepTargetInMap();
  }
  // ゲームの時計を進める。恐竜の歩き・動きは本物の秒（dt）、のどの渇きはゲームの時間（gameHours）で進める
  const gameHours = gameClock.update(dt);
  for (const d of dinos) d.update(dt, fences, gameHours);
  // 頭の上の元気の顔。歩くモードでは出さない（人の目の高さで見るときは、景色に集中できるように）
  genkiView!.syncFaces(dinos, !walk.active);
  const sky = { flora, version: fences.version };
  for (const f of flyers) f.update(dt, sky);
  terrain.update(camera);
  flora.update(camera);
  water.update(clock.elapsedTime, camera);
  // 読み込んだ直後、地形の塊がまだ届いていない間は、水面を隠す（地面が無い所に水面だけが広がって見えたため）
  water.mesh.visible = terrain.ready;
  if (terrain.ready) hideLoading();
  daytime.update();
  look.update(dt);
  // 太陽とカメラを動かしたあとで、影の範囲を合わせる
  fitShadowToView(sun, camera, HALF, SHADOW_MIN_Y, SHADOW_MAX_Y, shadowDistance());
  craft!.update(dt);
  statusTimer -= dt;
  if (statusTimer <= 0) {
    refreshStatus();
    statusTimer = 0.5;
  }
  renderer.render(scene, camera);
  quality.update();
});

// 開発中に、ブラウザの操作ツールから状態を読めるようにする
Object.assign(window, { __dinova: { fences, dinos, flyers, camera, controls, renderer, scene, flora, isWaterCell, daytime, craft, clock: gameClock, walk, quality, look, genki, genkiView, terrain, water } });
