// 「自由に作る」（お金を使わず、柵・植物・恐竜を好きなだけ置ける。試すとき・写真をとるとき用。保存はしない）と、☰ メニュー、短い知らせ。
// 2026-11-01 に、経営モード（化石を掘る → 研究 → 復元 → お客さん）を物語のゲームから外したときに、craft/craft.ts から残すものだけを移した。
// 経営モードのコードは archive/manage-mode/ にある（別のゲームの候補。docs/story.md）

import "./sandbox.css";
import type { Dino, SpeciesId } from "./dinos";
import type { Quality } from "./quality";
import { setToolInfo, setToolsVisible, isDinoTool, type Tool } from "./ui";
import { FIELDS, fieldTitle, speciesEra } from "./data/field";
import { SPECIES_IDS } from "./dinos";
import { FIELD_IDS, chooseField, currentFieldId, type FieldId } from "./world/fields";
import type { Zukan } from "./zukan/zukan";

// main.ts が用意する窓口
export type World = {
  dinos: Dino[];
  zukan: Zukan;
  quality: Quality; // 画質の自動調整（メニューで「自動」と「いつも最高」を切り替える）
  spawn(species: SpeciesId, i: number, j: number): Promise<void>;
  clear(): void; // 柵と恐竜を全部片づける
  buildFreeLayout(): void; // 最初の区画と恐竜
  selectTool(t: Tool): void;
  refresh(): void; // 区画を数え直して、左上の状態を書き直す
};

export type Sandbox = ReturnType<typeof createSandbox>;

// メニューのフィールドのボタンに添える、景色のひとこと
const FIELD_NOTES: Record<FieldId, string> = {
  maastrichtian: "川と森と沼の、湿った低地（ヘル・クリーク層）",
  rhaetian: "赤い砂と泥の、乾いた季節のある平原（ゴースト・ランチ）",
};

export function createSandbox(world: World) {
  // --- 道具の列の ☰ ボタン
  const bar = document.getElementById("toolbar")!;
  const menuButton = document.createElement("button");
  menuButton.type = "button";
  menuButton.className = "menu-open";
  menuButton.textContent = "☰";
  menuButton.setAttribute("aria-label", "メニュー（フィールド・画質）");
  menuButton.onclick = () => openMenu();
  // 道具（見る・作る・恐竜）のすぐ後ろに入れる。時間帯・図鑑・クレジットのボタンより前に並べたいため
  const tools = bar.querySelectorAll(".tool");
  tools[tools.length - 1].after(menuButton);

  // --- 短い知らせ（画面の上の真ん中に少しの間だけ出す）
  const toast = document.createElement("div");
  toast.id = "toast";
  toast.setAttribute("role", "status");
  toast.popover = "manual";
  document.body.appendChild(toast);
  let toastTimer = 0;
  function notify(text: string) {
    toast.textContent = text;
    if (!toast.matches(":popover-open")) toast.showPopover();
    toastTimer = 3.5;
  }

  // --- メニュー
  const menu = document.createElement("dialog");
  menu.id = "menu";
  menu.className = "menu-panel";
  menu.setAttribute("aria-label", "メニュー");
  document.body.appendChild(menu);
  // 画面の外（うしろの暗い所）を押したら閉じる
  menu.addEventListener("click", (e) => {
    if (e.target === menu) menu.close();
  });
  function openMenu() {
    menu.innerHTML = `<header class="mp-head"><h2>メニュー</h2><button type="button" class="mp-close" aria-label="閉じる">✕</button></header>
      <h3>フィールド</h3>
      <div class="menu-modes">
        ${FIELD_IDS.map(
          (id) => `<button type="button" data-field="${id}" aria-pressed="${id === currentFieldId()}"><b>${FIELDS[id].name}</b>
            <small>${fieldTitle(FIELDS[id]).slice(FIELDS[id].name.length)}${FIELD_NOTES[id]}</small></button>`,
        ).join("")}
      </div>
      <h3>画質</h3>
      <div class="menu-modes">
        <button type="button" data-quality="auto" aria-pressed="${world.quality.auto}"><b>自動</b>
          <small>重いときだけ、影と画面の細かさを下げる（今は「${world.quality.name}」）</small></button>
        <button type="button" data-quality="best" aria-pressed="${!world.quality.auto}"><b>いつも最高</b>
          <small>一番きれいなまま。重いパソコンでは、動きがかくつくことがある</small></button>
      </div>
      <p class="mp-foot"><button type="button" data-credits>クレジット</button></p>`;
    menu.querySelector<HTMLButtonElement>(".mp-close")!.onclick = () => menu.close();
    // スマホの幅では道具の列からクレジットのボタンを隠すので、ここからも開けるようにする（credits.ts の dialog）
    menu.querySelector<HTMLButtonElement>("[data-credits]")!.onclick = () => {
      menu.close();
      document.querySelector<HTMLDialogElement>("#credits")?.showModal();
    };
    // フィールドを変えると、地形・植物・恐竜を作り直すので、ページを読み込み直す
    for (const b of menu.querySelectorAll<HTMLButtonElement>("[data-field]")) {
      b.onclick = () => {
        if (b.dataset.field !== currentFieldId()) chooseField(b.dataset.field as FieldId);
        else menu.close();
      };
    }
    for (const b of menu.querySelectorAll<HTMLButtonElement>("[data-quality]")) {
      b.onclick = () => {
        world.quality.setAuto(b.dataset.quality === "auto");
        openMenu();
      };
    }
    if (!menu.open) menu.showModal();
  }

  // --- 道具と恐竜のカード。どの時代の恐竜も置ける（試す用）。カードには生きていた時代を出す
  setToolsVisible(["view", "fence", "erase", "plant", "cut", ...SPECIES_IDS, "pteranodon"]);
  setToolInfo((tool) => (isDinoTool(tool) || tool === "pteranodon" ? { note: speciesEra(tool) } : {}));
  world.zukan.setLocked(() => false);

  // main.ts は植物を置く前に最初の区画を作っている（区画の中に木を生やさないため）ので、いったん片づけてから組み立てる
  world.clear();
  world.buildFreeLayout();
  world.refresh();
  world.selectTool("view");

  return {
    notify,
    // 毎フレーム呼ぶ（知らせを消すまでの時間を数える）
    update(dt: number) {
      if (toastTimer > 0 && (toastTimer -= dt) <= 0) toast.hidePopover();
    },
  };
}
