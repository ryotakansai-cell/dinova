// 主人公を作る画面の試作（2026-11-05。docs/hero.md）。
// 体は MakeHuman（MPFB 2）の CC0 の体を tools/blender/hero_export.py で書き出したもの（src/hero/hero-proto.glb）。
// 体つきと顔は、書き出したシェイプキー（three.js の morphTargetInfluences）を混ぜて変える。
// 髪・まゆ毛は何種類も入っていて、見せる・隠すで切り替える。身長は全体の大きさで変える（キーにすると骨と合わなくなるため）。
// 声は、主人公はしゃべらない（docs/story.md）ので、言葉ではなく短い声（わあ！・はっ！）の高さと種類を選ぶ。試作では音を作って鳴らすだけ

import "./proto.css";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

// --- 3D の表示
const view = document.getElementById("view")!;
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.NeutralToneMapping;
view.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x2c3226);
const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 50);
// 足元から頭まで入る距離（1.70m の人で、画面の高さの約8割）
camera.position.set(0.7, 1.05, 4.6);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 0.88, 0);
controls.enableDamping = true;
// 光は正面の少し上から（横から当てると、アニメ風の陰で顔の半分が暗くなったため）
scene.add(new THREE.HemisphereLight(0xe8eeff, 0x5a5040, 2.0));
const sun = new THREE.DirectionalLight(0xffffff, 2.0);
sun.position.set(0.8, 3, 4);
scene.add(sun);
const ground = new THREE.Mesh(new THREE.CircleGeometry(1.2, 48), new THREE.MeshStandardMaterial({ color: 0x8a5a3e, roughness: 1 }));
ground.rotation.x = -Math.PI / 2;
scene.add(ground);

function resize() {
  const w = view.clientWidth;
  const h = view.clientHeight;
  renderer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
addEventListener("resize", resize);
resize();

// --- 選べる項目
// 体つき・顔: 左右に動くつまみ。左の端で left のキー、右の端で right のキーが 1 になる
const SLIDERS: { id: string; label: string; left: string; right: string; leftLabel: string; rightLabel: string; group: string }[] = [
  { id: "gender", label: "体つき", left: "female", right: "male", leftLabel: "女性らしい", rightLabel: "男性らしい", group: "体" },
  { id: "weight", label: "体重", left: "thin", right: "heavy", leftLabel: "やせ", rightLabel: "がっしり", group: "体" },
  { id: "muscle", label: "筋肉", left: "weak", right: "strong", leftLabel: "少ない", rightLabel: "多い", group: "体" },
  { id: "eyes", label: "目の大きさ", left: "eyesSmall", right: "eyesBig", leftLabel: "小さい", rightLabel: "大きい", group: "顔" },
  { id: "nose", label: "鼻の大きさ", left: "noseSmall", right: "noseBig", leftLabel: "小さい", rightLabel: "大きい", group: "顔" },
  { id: "mouth", label: "口の幅", left: "mouthNarrow", right: "mouthWide", leftLabel: "せまい", rightLabel: "広い", group: "顔" },
  { id: "face", label: "顔の形", left: "faceThin", right: "faceRound", leftLabel: "ほっそり", rightLabel: "まるい", group: "顔" },
  { id: "ears", label: "耳の大きさ", left: "earsSmall", right: "earsBig", leftLabel: "小さい", rightLabel: "大きい", group: "顔" },
];
const HAIR: { id: string; label: string }[] = [
  { id: "short02", label: "短い" },
  { id: "bob01", label: "ボブ" },
  { id: "ponytail01", label: "ポニーテール" },
  { id: "afro01", label: "アフロ" },
  { id: "none", label: "なし" },
];
// 太いまゆ毛を最初に（細く薄いと、顔がさびしく見えた。2026-11-07）
const EYEBROWS: { id: string; label: string }[] = [
  { id: "eyebrow010", label: "太い" },
  { id: "eyebrow001", label: "ふつう" },
  { id: "eyebrow005", label: "細い" },
];
// 目の色（目の絵はゲームで描くので、どの色でも選べる）
const EYE_COLORS = ["#5a3a22", "#8a5a2b", "#3d6b3a", "#3a6e9e", "#6b7f8a", "#2a2a2a", "#9a6abf"];
const SKIN = ["#f7dcc8", "#efc4a2", "#dda77e", "#c48b5f", "#a26a43", "#7d4e2f", "#58351f", "#3c2416"];
const HAIR_COLORS = ["#1d1a17", "#3d2718", "#70452a", "#a0663a", "#c9a05a", "#e3d2a6", "#8a8a8a", "#b0442c", "#3b5ea8"];
const CLOTHES_COLORS = ["#8a7a55", "#5d6b3a", "#3f5368", "#7a4f35", "#a8a29a", "#2f2f2f"];

// --- 読み込み
const meshes: THREE.Mesh[] = [];
const byName = new Map<string, THREE.Mesh>();
let model: THREE.Object3D | null = null;
let baseHeight = 1.7; // 書き出した体の高さ（読み込んだあとに測る）

// 髪・まゆ毛・服の絵を、明るさだけの絵にする（色はあとから掛ける。元の絵の茶色のままだと、明るい色に変えられないため）
function grayTexture(tex: THREE.Texture): THREE.Texture {
  const img = tex.image as CanvasImageSource & { width: number; height: number };
  const c = document.createElement("canvas");
  c.width = img.width;
  c.height = img.height;
  const ctx = c.getContext("2d")!;
  ctx.drawImage(img, 0, 0);
  const d = ctx.getImageData(0, 0, c.width, c.height);
  // いちばん明るい所が白になるように伸ばす
  let max = 1;
  for (let i = 0; i < d.data.length; i += 4) if (d.data[i + 3] > 128) max = Math.max(max, 0.3 * d.data[i] + 0.59 * d.data[i + 1] + 0.11 * d.data[i + 2]);
  for (let i = 0; i < d.data.length; i += 4) {
    const y = Math.min(255, ((0.3 * d.data[i] + 0.59 * d.data[i + 1] + 0.11 * d.data[i + 2]) / max) * 255);
    d.data[i] = d.data[i + 1] = d.data[i + 2] = y;
  }
  ctx.putImageData(d, 0, 0);
  const out = new THREE.CanvasTexture(c);
  out.colorSpace = THREE.SRGBColorSpace;
  out.flipY = tex.flipY;
  return out;
}

// --- 愛嬌を出す見た目（2026-11-07。docs/hero.md）。MakeHuman の材質はリアルな作りなので、読み込んだあとに差し替える
// アニメ風の陰: 明るさを 2段に分ける（なめらかなリアルな陰の代わりに、はっきりした段の陰）。
// 3段（110・190・255）にしたら、顔の鼻や口のまわりにまだらな影が出たので、2段にした
const TOON_RAMP = (() => {
  const t = new THREE.DataTexture(new Uint8Array([185, 255]), 2, 1, THREE.RedFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return t;
})();
function toToon(src: THREE.MeshStandardMaterial): THREE.MeshToonMaterial {
  return new THREE.MeshToonMaterial({ color: src.color, map: src.map, gradientMap: TOON_RAMP, alphaTest: src.alphaTest, side: src.side });
}

// 輪郭線: 同じ形を少しふくらませて裏側だけを暗い色で描く（よく使う「裏返した殻」の方法）。
// 骨とシェイプキーは元の部品と同じものを使うので、体つきを変えても輪郭線が付いてくる
const OUTLINE = 0.0035; // 線の太さ（m）
function addOutline(m: THREE.SkinnedMesh, map?: THREE.Texture | null) {
  const mat = new THREE.MeshBasicMaterial({ color: 0x2b1f17, side: THREE.BackSide, map: map ?? null, alphaTest: map ? 0.5 : 0 });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>\ntransformed += normalize(objectNormal) * ${OUTLINE.toFixed(4)};`);
  };
  const o = new THREE.SkinnedMesh(m.geometry, mat);
  o.bind(m.skeleton, m.bindMatrix);
  o.morphTargetInfluences = m.morphTargetInfluences;
  o.morphTargetDictionary = m.morphTargetDictionary;
  o.position.copy(m.position);
  o.quaternion.copy(m.quaternion);
  o.scale.copy(m.scale);
  o.frustumCulled = false;
  o.name = `${m.name}_outline`;
  m.parent!.add(o);
  outlines.set(m, o);
}
const outlines = new Map<THREE.Mesh, THREE.Mesh>();

// 目の絵を描き直す。MakeHuman の目の絵は本物の目の写真のような作りで、赤茶の虹彩と白目の血管まで描かれていて、
// 小さく見ると暗く不気味だった。白い白目・大きめの虹彩・光の点（キャッチライト）の、アニメ風の目にする。
// 虹彩の中心と大きさは、元の絵（data/eyes/materials/brown_eye.png。1024px）の位置に合わせた
const EYE_CENTERS: [number, number][] = [[723, 303], [297, 727]];
function eyeTexture(iris: string): THREE.Texture {
  const c = document.createElement("canvas");
  c.width = c.height = 1024;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#f6f3ee";
  ctx.fillRect(0, 0, 1024, 1024);
  const col = new THREE.Color(iris);
  const dark = col.clone().multiplyScalar(0.45).getStyle();
  for (const [x, y] of EYE_CENTERS) {
    // 虹彩: ふちが濃く、真ん中へ明るい
    const g = ctx.createRadialGradient(x, y, 20, x, y, 140);
    g.addColorStop(0, col.clone().lerp(new THREE.Color("#ffffff"), 0.25).getStyle());
    g.addColorStop(0.75, col.getStyle());
    g.addColorStop(1, dark);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, 140, 0, Math.PI * 2);
    ctx.fill();
    // ひとみ
    ctx.fillStyle = "#15110e";
    ctx.beginPath();
    ctx.arc(x, y, 55, 0, Math.PI * 2);
    ctx.fill();
    // 光の点（大きいのと小さいの）
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(x - 48, y - 48, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x + 42, y + 44, 10, 0, Math.PI * 2);
    ctx.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.flipY = false; // glTF の絵と同じ向き
  return t;
}

const started = performance.now();
// モデルは public/ ではなく、このページの横に置く（public/ は公開版に必ず送られるため。このページはビルドに入れない試作）
new GLTFLoader().load(new URL("./hero-proto.glb", import.meta.url).href, (gltf) => {
  model = gltf.scene;
  const found: THREE.Mesh[] = [];
  model.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) found.push(o as THREE.Mesh);
  });
  for (const m of found) {
    meshes.push(m);
    byName.set(m.name, m);
    m.frustumCulled = false; // シェイプキーで形が変わると、最初の大きさの箱では消えてしまうことがあるため
    const src = m.material as THREE.MeshStandardMaterial;
    // 部品の名前は hero_export.py が付けた「種類_素材の名前」（hair_short02 など）。体は Human
    if (/^(hair_|eyebrows_|eyelashes_|clothes_male_worksuit01)/.test(m.name) && src.map) src.map = grayTexture(src.map);
    const mat = toToon(src);
    // 髪やまつ毛は透ける絵なので、ふちを抜く。alphaToCoverage は、ふちをなめらかにする（はっきり切ると生え際がギザギザだった）
    if (/^(hair_|eyebrows_|eyelashes_)/.test(m.name)) {
      mat.alphaTest = 0.5;
      mat.alphaToCoverage = true;
      mat.side = THREE.DoubleSide;
    }
    if (/^eyes_/.test(m.name)) mat.map = eyeTexture(state.eyeColor);
    m.material = mat;
    if (/^(Human|clothes_|hair_)/.test(m.name) && (m as THREE.SkinnedMesh).isSkinnedMesh) addOutline(m as THREE.SkinnedMesh, /^hair_/.test(m.name) ? mat.map : null);
  }
  scene.add(model);
  const box = new THREE.Box3().setFromObject(model);
  baseHeight = box.max.y - box.min.y;
  const ms = performance.now() - started;
  buildPanel(ms);
  apply();
});

// --- 今の選び方
const state = {
  sliders: Object.fromEntries(SLIDERS.map((s) => [s.id, 0])) as Record<string, number>,
  height: 1.7,
  hair: "short02",
  eyebrows: "eyebrow010",
  eyeColor: EYE_COLORS[0],
  skin: SKIN[2],
  hairColor: HAIR_COLORS[1],
  browColor: HAIR_COLORS[1],
  clothes: CLOTHES_COLORS[0],
  voicePitch: 1,
  voiceKind: "waa",
};

function setKey(name: string, value: number) {
  for (const m of meshes) {
    const i = m.morphTargetDictionary?.[name];
    if (i !== undefined && m.morphTargetInfluences) m.morphTargetInfluences[i] = value;
  }
}

function apply() {
  if (!model) return;
  for (const s of SLIDERS) {
    const v = state.sliders[s.id];
    setKey(s.left, Math.max(0, -v));
    setKey(s.right, Math.max(0, v));
  }
  model.scale.setScalar(state.height / baseHeight);
  for (const h of HAIR) {
    const m = byName.get(`hair_${h.id}`);
    if (m) m.visible = h.id === state.hair;
    const o = m && outlines.get(m);
    if (o) o.visible = h.id === state.hair;
  }
  for (const e of EYEBROWS) {
    const m = byName.get(`eyebrows_${e.id}`);
    if (m) m.visible = e.id === state.eyebrows;
  }
  const color = (name: RegExp, c: string) => {
    for (const m of meshes) if (name.test(m.name)) (m.material as THREE.MeshStandardMaterial).color.set(c);
  };
  color(/^Human$/, state.skin);
  color(/^hair_/, state.hairColor);
  color(/^(eyebrows_|eyelashes_)/, state.browColor);
  color(/^clothes_male_worksuit01/, state.clothes);
  // 目の色は、目の絵を描き直す（変わったときだけ）
  const eyes = meshes.find((m) => /^eyes_/.test(m.name));
  if (eyes && eyes.userData.eyeColor !== state.eyeColor) {
    const mat = eyes.material as THREE.MeshToonMaterial;
    mat.map?.dispose();
    mat.map = eyeTexture(state.eyeColor);
    mat.needsUpdate = true;
    eyes.userData.eyeColor = state.eyeColor;
  }
}

// --- 声（言葉ではなく、短い声。2つの音を重ねて、母音のような響きを作る）
function playVoice() {
  const ac = new AudioContext();
  const t = ac.currentTime;
  const base = 220 * state.voicePitch;
  const shape: Record<string, { f: [number, number]; len: number; rise: number }> = {
    waa: { f: [800, 1200], len: 0.45, rise: 1.25 }, // わあ！: 上がって伸びる
    ha: { f: [700, 1100], len: 0.18, rise: 1.35 }, // はっ！: 短く上がる
    fumu: { f: [350, 900], len: 0.35, rise: 0.9 }, // ふむ: 低く下がる
  };
  const s = shape[state.voiceKind];
  const osc = ac.createOscillator();
  osc.type = "sawtooth";
  osc.frequency.setValueAtTime(base, t);
  osc.frequency.linearRampToValueAtTime(base * s.rise, t + s.len * 0.6);
  const gain = ac.createGain();
  gain.gain.setValueAtTime(0, t);
  gain.gain.linearRampToValueAtTime(0.25, t + 0.03);
  gain.gain.linearRampToValueAtTime(0, t + s.len);
  for (const f of s.f) {
    const bp = ac.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = f;
    bp.Q.value = 6;
    osc.connect(bp).connect(gain);
  }
  gain.connect(ac.destination);
  osc.start(t);
  osc.stop(t + s.len + 0.05);
}

// --- 画面
function buildPanel(loadMs: number) {
  const panel = document.getElementById("panel")!;
  panel.innerHTML = `<h2>主人公を作る（試作）</h2><p class="note">読み込み ${(loadMs / 1000).toFixed(1)}秒。体は MakeHuman の CC0 の素材</p>`;
  const h3 = (t: string) => panel.insertAdjacentHTML("beforeend", `<h3>${t}</h3>`);

  h3("体");
  const range = (label: string, min: number, max: number, step: number, value: number, onInput: (v: number) => void, ends?: [string, string]) => {
    const row = document.createElement("label");
    row.className = "row";
    row.innerHTML = `<span>${label}</span><input type="range" min="${min}" max="${max}" step="${step}" value="${value}">` +
      (ends ? `<small><span>${ends[0]}</span><span>${ends[1]}</span></small>` : "");
    const input = row.querySelector("input")!;
    input.oninput = () => onInput(Number(input.value));
    panel.appendChild(row);
  };
  range(`身長 <b id="hv">${state.height.toFixed(2)}m</b>`, 1.5, 1.95, 0.01, state.height, (v) => {
    state.height = v;
    document.getElementById("hv")!.textContent = `${v.toFixed(2)}m`;
    apply();
  });
  for (const group of ["体", "顔"]) {
    if (group === "顔") h3("顔");
    for (const s of SLIDERS.filter((x) => x.group === group)) {
      range(s.label, -1, 1, 0.01, 0, (v) => {
        state.sliders[s.id] = v;
        apply();
      }, [s.leftLabel, s.rightLabel]);
    }
  }

  const choices = (title: string, list: { id: string; label: string }[], key: "hair" | "eyebrows") => {
    h3(title);
    const box = document.createElement("div");
    box.className = "choices";
    const render = () => {
      box.innerHTML = list.map((c) => `<button type="button" data-id="${c.id}" aria-pressed="${state[key] === c.id}">${c.label}</button>`).join("");
      for (const b of box.querySelectorAll<HTMLButtonElement>("button")) {
        b.onclick = () => {
          state[key] = b.dataset.id!;
          render();
          apply();
        };
      }
    };
    render();
    panel.appendChild(box);
  };
  const swatches = (title: string, list: string[], key: "skin" | "hairColor" | "browColor" | "clothes" | "eyeColor") => {
    h3(title);
    const box = document.createElement("div");
    box.className = "swatches";
    const render = () => {
      box.innerHTML = list.map((c) => `<button type="button" data-c="${c}" style="background:${c}" aria-label="${c}" aria-pressed="${state[key] === c}"></button>`).join("") +
        `<input type="color" value="${state[key]}" aria-label="じぶんで選ぶ">`;
      for (const b of box.querySelectorAll<HTMLButtonElement>("button")) {
        b.onclick = () => {
          state[key] = b.dataset.c!;
          render();
          apply();
        };
      }
      const pick = box.querySelector<HTMLInputElement>("input")!;
      pick.oninput = () => {
        state[key] = pick.value;
        apply();
      };
    };
    render();
    panel.appendChild(box);
  };
  swatches("肌の色", SKIN, "skin");
  choices("髪型", HAIR, "hair");
  swatches("髪の色", HAIR_COLORS, "hairColor");
  swatches("目の色", EYE_COLORS, "eyeColor");
  choices("まゆ毛", EYEBROWS, "eyebrows");
  swatches("まゆ毛・まつ毛の色", HAIR_COLORS, "browColor");
  swatches("服の色", CLOTHES_COLORS, "clothes");

  h3("声（しゃべらない。短い声だけ）");
  const voice = document.createElement("div");
  voice.className = "voice";
  voice.innerHTML = `<div class="choices">
      <button type="button" data-v="waa" aria-pressed="true">わあ！</button>
      <button type="button" data-v="ha" aria-pressed="false">はっ！</button>
      <button type="button" data-v="fumu" aria-pressed="false">ふむ</button></div>`;
  panel.appendChild(voice);
  for (const b of voice.querySelectorAll<HTMLButtonElement>("button")) {
    b.onclick = () => {
      state.voiceKind = b.dataset.v!;
      for (const x of voice.querySelectorAll("button")) x.setAttribute("aria-pressed", String(x === b));
      playVoice();
    };
  }
  range("声の高さ", 0.6, 1.8, 0.01, 1, (v) => {
    state.voicePitch = v;
  }, ["低い", "高い"]);
  panel.insertAdjacentHTML("beforeend", `<p class="note">まだ無いもの: 顔のパーツの形の種類・ひげ・帽子とリュック・服の種類・歩く動き</p>`);
}

renderer.setAnimationLoop(() => {
  controls.update();
  renderer.render(scene, camera);
});
Object.assign(window, { __hero: { state, meshes, apply, renderer, camera, controls, scene } });
