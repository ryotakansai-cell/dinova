// 元気の見せ方（2026-10-24）: 恐竜の頭の上の顔（😊 😐 😢）・恐竜をクリックしたときの「様子」のカード・植物を選ぶ列。
// 元気の計算は genki.ts。ここは画面だけ

import "./genki.css";
import * as THREE from "three";
import { HABITATS } from "./data/habitats";
import { PLANT } from "./data/economy";
import { SPECIES_INFO, mainHabitat } from "./data/species";
import { SPECIES, type Dino } from "./dinos";
import type { PlantableKind } from "./flora";
import { PLANTABLE, plantNames, type Care } from "./genki";

const PLANT_ICON: Record<PlantableKind, string> = { fern: "🌿", cycad: "🌴", conifer: "🌲" };
// 選ぶ列のボタンの名前。図鑑の名前（「ソテツの仲間」）だとスマホの幅で列が2段になるので短くする
const PICK_LABEL: Record<PlantableKind, string> = { fern: "シダ", cycad: "ソテツ", conifer: "針葉樹" };

// 顔の絵は3つだけなので、絵文字を canvas に描いた絵を使い回す
const faceTextures = new Map<string, THREE.Texture>();
function faceTexture(face: string): THREE.Texture {
  let t = faceTextures.get(face);
  if (!t) {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const ctx = c.getContext("2d")!;
    ctx.font = "52px 'Segoe UI Emoji', 'Apple Color Emoji', 'Noto Color Emoji', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(face, 32, 36);
    t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    faceTextures.set(face, t);
  }
  return t;
}

export type GenkiViewOptions = {
  scene: THREE.Scene;
  careOf(d: Dino): Care;
  guestNote(d: Dino, genki: number): string | null; // 経営では、お客さんがこの恐竜をどう思うか（craft.ts）。自由に作るでは null
  openZukan(id: string): void;
  selectPlantTool(): void;
};

// 道具の列のすぐ上に置く（スマホでは道具の列が2段になり、高さが変わるため、出すたびに測る）
function placeAboveToolbar(el: HTMLElement) {
  const bar = document.getElementById("toolbar")!.getBoundingClientRect();
  el.style.bottom = `${innerHeight - bar.top + 8}px`;
}

export function createGenkiView(o: GenkiViewOptions) {
  // --- 頭の上の顔
  const faces = new Map<Dino, { sprite: THREE.Sprite; top: number; face: string }>();
  // 顔を出すのは、様子のカードを開いている恐竜と、「🌱 植える」の道具を選んでいる間の全頭だけ。
  // 前はいつも全頭に出していたが、顔で肝心の恐竜が隠れた（オーナーの感想、2026-10-24）
  let showAll = false;
  function syncFaces(dinos: Dino[], visible: boolean) {
    for (const [d, f] of faces) {
      if (!dinos.includes(d)) {
        o.scene.remove(f.sprite);
        faces.delete(d);
      }
    }
    for (const d of dinos) {
      let f = faces.get(d);
      if (!f) {
        // 頭の上の高さは、置いたときの形の大きさから1回だけ測る（毎フレーム測ると重いため）
        const box = new THREE.Box3().setFromObject(d.object);
        // 顔は景色ではなく目印なので、トーンマッピング（look.ts）で色を変えない
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ depthTest: false, transparent: true, fog: false, toneMapped: false }));
        // 画面の上で同じ大きさに見えるようにする（遠くの恐竜の顔も読めるように）
        sprite.material.sizeAttenuation = false;
        sprite.scale.setScalar(0.045);
        sprite.renderOrder = 10;
        o.scene.add(sprite);
        f = { sprite, top: box.max.y - d.object.position.y, face: "" };
        faces.set(d, f);
      }
      f.sprite.visible = visible && (showAll || d === shown);
      f.sprite.position.set(d.object.position.x, d.object.position.y + f.top + 1.2, d.object.position.z);
    }
  }
  function updateFaces() {
    for (const [d, f] of faces) {
      if (!d.object.parent) continue; // 片づけた恐竜（顔は次のフレームの syncFaces で消える）
      const face = o.careOf(d).face;
      if (face !== f.face) {
        f.face = face;
        f.sprite.material.map = faceTexture(face);
        f.sprite.material.needsUpdate = true;
      }
    }
  }

  // --- 恐竜をクリックしたときの「様子」のカード
  const card = document.createElement("div");
  card.id = "care-card";
  card.hidden = true;
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-label", "恐竜の様子");
  document.body.appendChild(card);
  let shown: Dino | null = null;

  function foodRow(d: Dino, c: Care): string {
    const f = c.food;
    if (f.kind === "keeper") return `<li>🍖 えさ: 飼育員があげる（仮）<small>肉食の恐竜がおそう・食べる様子は、まだ作っていない</small></li>`;
    const info = SPECIES_INFO.find((s) => s.id === d.species)!;
    const wanted = "plants" in info.needs.food ? info.needs.food.plants : [];
    const missing = wanted.filter((p) => !f.plants.includes(p));
    const note = missing.length ? `<small>${plantNames(missing)}は、まだパークに生えていない</small>` : "";
    if (f.kind === "unknown") {
      return (
        `<li>🌿 食べ物: ？ <small>${HABITATS[mainHabitat(info)].name}の植物は、まだ研究で調べていない（目安: ${plantNames(f.plants)}）。` +
        `分からないので、元気は減らさない</small></li>`
      );
    }
    const mark = f.score >= 1 ? "✅ 足りている" : f.score >= 0.5 ? "⚠ 少し足りない" : "❌ 足りない";
    return (
      `<li>🌿 食べ物（${plantNames(f.plants)}）: ${mark}` +
      `<small>食べられる量 ${Math.round(f.have)}／要る量 ${Math.round(f.need)}${f.score < 1 ? "。🌱 植える で増やせる" : ""}</small>${note}</li>`
    );
  }

  function render() {
    if (!shown) return;
    const d = shown;
    const c = o.careOf(d);
    const guest = o.guestNote(d, c.genki);
    // 区画の外に放した恐竜は「なわばり」（巣を中心にした円）で数える。区画に放した恐竜は、今までどおり区画で数える
    const place = c.range ? "なわばり" : "区画";
    const water = c.escaped
      ? "<li>⚠ 脱走中: 区画の外では、水も食べ物も数えない</li>"
      : c.water
        ? `<li>💧 水: ✅ ${place}に水場がある${c.range ? `<small>なわばりは、放した所から半径 ${Math.round(c.range)}m</small>` : ""}</li>`
        : c.range
          ? `<li>💧 水: ❌ なわばりに水場が無い<small>なわばりは、放した所から半径 ${Math.round(c.range)}m。川や池の近くに放そう</small></li>`
          : "<li>💧 水: ❌ 区画に水場が無い<small>池や川を柵で囲もう</small></li>";
    card.innerHTML =
      `<div class="cc-head"><span class="cc-face">${c.face}</span><h2>${SPECIES[d.species].name}</h2>` +
      `<span class="cc-genki">元気 ${Math.round(c.genki * 100)}%</span><button type="button" class="cc-close" aria-label="閉じる">✕</button></div>` +
      `<ul>${water}${c.escaped ? "" : foodRow(d, c)}` +
      `<li>🌡 気温: <small>パーク全体で同じなので、今はくらべない</small></li>` +
      (guest !== null ? `<li>🎟 お客さん: ${guest}</li>` : "") +
      `</ul><div class="cc-actions"><button type="button" data-act="zukan">📖 図鑑</button>` +
      (c.food.kind === "plants" ? `<button type="button" data-act="plant">🌱 植える</button>` : "") +
      `</div>`;
    card.querySelector<HTMLButtonElement>(".cc-close")!.onclick = close;
    card.querySelector<HTMLButtonElement>('[data-act="zukan"]')!.onclick = () => {
      close();
      o.openZukan(d.species);
    };
    const plant = card.querySelector<HTMLButtonElement>('[data-act="plant"]');
    if (plant) {
      plant.onclick = () => {
        close();
        o.selectPlantTool();
      };
    }
  }
  function open(d: Dino) {
    shown = d;
    card.hidden = false;
    render();
    placeAboveToolbar(card);
  }
  function close() {
    shown = null;
    card.hidden = true;
  }

  // --- 植える植物を選ぶ列（「🌱 植える」の道具を選んでいる間だけ、道具の列の上に出す）
  let plantKind: PlantableKind = "fern";
  const picker = document.createElement("div");
  picker.id = "plant-picker";
  picker.hidden = true;
  document.body.appendChild(picker);
  let pickerManage = false;
  function renderPicker() {
    picker.innerHTML = PLANTABLE.map((k) => {
      const p = PLANT[k];
      // 値段は名前の下の小さな行に出す（1行に並べると、スマホの幅でボタンの中の文字が折れたため）
      const price = pickerManage ? `<small>💰${p.cost * p.perTap}</small>` : "";
      return `<button type="button" data-kind="${k}" aria-pressed="${k === plantKind}">${PLANT_ICON[k]} ${PICK_LABEL[k]}${p.perTap > 1 ? `×${p.perTap}` : ""}${price}</button>`;
    }).join("");
    for (const b of picker.querySelectorAll<HTMLButtonElement>("button")) {
      b.onclick = () => {
        plantKind = b.dataset.kind as PlantableKind;
        renderPicker();
      };
    }
  }
  function showPicker(on: boolean, manage: boolean) {
    pickerManage = manage;
    picker.hidden = !on;
    if (on) {
      renderPicker();
      placeAboveToolbar(picker);
    }
  }

  return {
    syncFaces,
    // 全頭の顔を出すか（植える道具を選んでいる間。どの恐竜の食べ物が足りないかを見ながら植えられるように）
    setShowAll(on: boolean) {
      showAll = on;
    },
    // 元気が変わるのはゆっくりなので、顔とカードの書き直しは 0.5秒ごと（左上の状態と同じ）
    refresh() {
      updateFaces();
      if (shown && !shown.object.parent) close(); // 片づけられた恐竜
      render();
    },
    open,
    close,
    showPicker,
    get plantKind() {
      return plantKind;
    },
  };
}

export type GenkiView = ReturnType<typeof createGenkiView>;
