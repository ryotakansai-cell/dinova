// 画面下の道具の列（ボタン）と、左上の状態・右上の操作のヒント。
// 2026-10-25 に作り直した: 前は道具と恐竜の種ごとにボタンを並べていたので、種が増えるたびに列が長くなった。
// 今は「見る」「🛠 作る」「🦕 恐竜」の3つにまとめ、作る道具と恐竜は、押すと開く一覧（メニュー）から選ぶ

import "./ui.css";
import { fieldTitle, inField } from "./data/field";
import { epochLabel } from "./data/periods";
import { DIET_LABEL, SPECIES_INFO } from "./data/species";
import type { SpeciesId } from "./dinos";
import type { FlyerSpeciesId } from "./flyers";

// 恐竜を置く道具は、種の id（dinos.ts の SpeciesId）をそのまま道具の名前にする。空に放す翼竜（flyers.ts）も同じ。
// plant は植物を植える道具（植える種類は genki-view.ts の選ぶ列で決める）、cut は植物を切る道具（2026-10-25）。
// path・lookout・unbuild は、お客さんの歩く道・観察台を作る・取り除く道具（2026-10-26。経営だけ。docs/guests.md）
export type Tool = "view" | "fence" | "erase" | "plant" | "cut" | "path" | "lookout" | "unbuild" | SpeciesId | FlyerSpeciesId;

// 指で操作する画面（スマホ・タブレット）か。MapControls は、1本指で移動、2本指で回転とズームになる
const TOUCH = matchMedia("(pointer: coarse)").matches;
const tap = TOUCH ? "タップ" : "クリック";

const DINO_HINT = `地面を${tap}すると、そこを巣にして放す。\n巣のまわり（なわばり）を歩き、水と食べ物をさがす。水辺の近くがよい`;

const TOOLS: { id: Tool; label: string; hint: string }[] = [
  {
    id: "view",
    label: "見る",
    hint: TOUCH
      ? "1本指: 移動\n2本指: 回転・ズーム\n恐竜をタップ: 様子（元気）と図鑑"
      : "左ドラッグ・WASD: 移動\n右ドラッグ・Q/E: 回転\nホイール: ズーム\n恐竜をクリック: 様子（元気）と図鑑",
  },
  {
    id: "plant",
    label: "🌱 植える",
    hint: `地面を${tap}すると、下で選んだ植物を植える。\n恐竜が食べる植物が増えると元気になる` + (TOUCH ? "\n2本指: 移動・ズーム" : "\n右ドラッグ: 回転 / ホイール: ズーム"),
  },
  {
    id: "cut",
    label: "🪓 切る",
    hint: `木・ソテツ・シダ・岩を${tap}すると、取り除く。\n恐竜を見やすくしたいとき、道を通したいときに` + (TOUCH ? "\n2本指: 移動・ズーム" : "\n右ドラッグ: 回転 / ホイール: ズーム"),
  },
  {
    id: "path",
    label: "🛤 道",
    hint: `地面をなぞると、お客さんが歩く道になる。\n今ある道につなげて引く。恐竜の近くまで伸ばすと、お客さんがよく見られる` + (TOUCH ? "\n2本指: 移動・ズーム" : "\n右ドラッグ: 回転 / ホイール: ズーム"),
  },
  {
    id: "lookout",
    label: "🔭 観察台",
    hint: `道のとなりのマスを${tap}すると、観察台を建てる。\n高い台の上から、道の2倍遠くまで見える` + (TOUCH ? "\n2本指: 移動・ズーム" : "\n右ドラッグ: 回転 / ホイール: ズーム"),
  },
  {
    id: "unbuild",
    label: "↩ 取り除く",
    hint: `道か観察台を${tap}すると、取り除く。\n半分のお金が戻る` + (TOUCH ? "\n2本指: 移動・ズーム" : "\n右ドラッグ: 回転 / ホイール: ズーム"),
  },
  {
    id: "fence",
    label: "柵を置く",
    hint: TOUCH
      ? "角をタップ → 次の角をタップで柵を置ける。\n続けてタップすると柵がつながる。黄色の柱をもう一度タップでやめる\n4方を囲むと「区画」になる\n2本指: 移動・ズーム"
      : "マス目の線に沿って左ドラッグすると柵を置ける。\n4方を囲むと「区画」になる\n右ドラッグ: 回転 / ホイール: ズーム",
  },
  {
    id: "erase",
    label: "柵を壊す",
    hint: TOUCH ? "柵をタップすると壊せる。\n区画が開くと恐竜が脱走する\n2本指: 移動・ズーム" : "柵をクリックすると壊せる。\n区画が開くと恐竜が脱走する",
  },
  ...SPECIES_INFO.filter((s) => s.group !== "pterosaur").map((s) => ({ id: s.id as SpeciesId, label: s.name.ja, hint: DINO_HINT })),
  // 翼竜は空を飛ぶので、巣もなわばりも持たない
  { id: "pteranodon", label: "プテラノドン", hint: `地図のどこかを${tap}すると、その上の空に放す。\n空を飛ぶので、なわばりは無い` },
];

// 「🛠 作る」の一覧に入れる道具
const BUILD_TOOLS: Tool[] = ["path", "lookout", "plant", "cut", "unbuild", "fence", "erase"];

// 恐竜を置く道具か（「見る」「作る」の道具以外）
// 空に放す翼竜（プテラノドン）は地面に置く恐竜ではないので外す。外さないと、経営の値段や区画の判定で恐竜として扱われてしまう
export function isDinoTool(tool: Tool): tool is SpeciesId {
  return tool !== "view" && !BUILD_TOOLS.includes(tool) && !isFlyerTool(tool);
}

// 空に放す翼竜の道具か
export function isFlyerTool(tool: Tool): tool is FlyerSpeciesId {
  return tool === "pteranodon";
}

// 経営モード（craft/craft.ts）が、道具ごとのヒントに値段などを1行足すための関数
let hintExtra: (tool: Tool) => string = () => "";
export function setHintExtra(f: (tool: Tool) => string) {
  hintExtra = f;
}

// 恐竜のカードに出す一言（すんでいた地層・放せる数など）と、押せるか。経営モード（craft.ts）が決める
// note はカードに出すひとこと、title はマウスを乗せたときに出るくわしい文（無ければ note と同じ）
type ToolInfo = { disabled?: boolean; note?: string; title?: string };
let toolInfo: (tool: Tool) => ToolInfo = () => ({});
export function setToolInfo(f: (tool: Tool) => ToolInfo) {
  toolInfo = f;
}

// 出す道具（経営では柵の道具を出さない）
let visible = new Set<Tool>(TOOLS.map((t) => t.id));
export function setToolsVisible(ids: Tool[]) {
  visible = new Set(ids);
  refreshMenus();
}
let refreshMenus = () => {};

// 道具の列のすぐ上に置く（スマホでは道具の列が2段になり、高さが変わるため、出すたびに測る）
export function placeAboveToolbar(el: HTMLElement) {
  const bar = document.getElementById("toolbar")!.getBoundingClientRect();
  el.style.bottom = `${innerHeight - bar.top + 8}px`;
}

export function createToolbar(onChange: (tool: Tool) => void): (tool: Tool) => void {
  const bar = document.getElementById("toolbar")!;
  const hint = document.getElementById("hint")!;
  // スマホの幅では左上の状態と重なるので、ヒントは「？ 操作」のボタンに畳み、押したときだけ開く（style.css）
  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "hint-toggle";
  toggle.textContent = "？ 操作";
  toggle.setAttribute("aria-expanded", "false");
  toggle.onclick = () => toggle.setAttribute("aria-expanded", String(hint.classList.toggle("open")));
  const body = document.createElement("div");
  body.className = "hint-body";
  hint.append(toggle, body);

  let current: Tool = "view";
  const label = (t: Tool) => TOOLS.find((x) => x.id === t)!.label;

  const button = (text: string, onClick: () => void) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "tool";
    b.textContent = text;
    b.onclick = onClick;
    bar.appendChild(b);
    return b;
  };
  const viewButton = button("見る", () => select("view"));
  const buildButton = button("🛠 作る", () => toggleMenu(buildMenu, buildButton, renderBuild));
  const dinoButton = button("🦕 恐竜", () => toggleMenu(dinoMenu, dinoButton, renderDinos));
  for (const b of [buildButton, dinoButton]) b.setAttribute("aria-haspopup", "true");

  // --- 押すと開く一覧
  const makeMenu = (name: string) => {
    const m = document.createElement("div");
    m.className = "tool-menu";
    m.hidden = true;
    m.setAttribute("role", "menu");
    m.setAttribute("aria-label", name);
    document.body.appendChild(m);
    return m;
  };
  const buildMenu = makeMenu("作る道具");
  const dinoMenu = makeMenu("恐竜を放す");
  let openMenu: HTMLElement | null = null;
  function toggleMenu(m: HTMLElement, from: HTMLButtonElement, render: () => void) {
    const wasOpen = openMenu === m;
    closeMenus();
    if (wasOpen) return;
    render();
    m.hidden = false;
    from.setAttribute("aria-expanded", "true");
    placeAboveToolbar(m);
    openMenu = m;
  }
  function closeMenus() {
    for (const m of [buildMenu, dinoMenu]) m.hidden = true;
    for (const b of [buildButton, dinoButton]) b.setAttribute("aria-expanded", "false");
    openMenu = null;
  }
  // 一覧の外を押したら閉じる（道具の列のボタンは、ボタンの onclick が開け閉めする）
  addEventListener("pointerdown", (e) => {
    const t = e.target as Node;
    if (openMenu && !openMenu.contains(t) && !buildButton.contains(t) && !dinoButton.contains(t)) closeMenus();
  });
  addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeMenus();
  });

  function renderBuild() {
    buildMenu.innerHTML = "";
    for (const id of BUILD_TOOLS.filter((t) => visible.has(t))) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "menu-tool";
      b.textContent = label(id);
      b.setAttribute("aria-pressed", String(id === current));
      b.onclick = () => select(id);
      buildMenu.appendChild(b);
    }
  }

  // 恐竜のカードを、すんでいた地層ごとにまとめて並べる（どの恐竜が同じ時代・同じ場所の仲間かが分かるように）
  function renderDinos() {
    dinoMenu.innerHTML = "";
    const ids = TOOLS.map((t) => t.id).filter((id) => (isDinoTool(id) || isFlyerTool(id)) && visible.has(id));
    // 時代ごとにまとめる。このフィールドの時代の種を先に、ほかは新しい時代から（「白亜紀後期」「ジュラ紀後期」など）
    const groups = new Map<string, { list: Tool[]; age: number }>();
    for (const id of ids) {
      const s = SPECIES_INFO.find((x) => x.id === id)!;
      const key = inField(id) ? `このフィールド: ${fieldTitle()}` : epochLabel(s.eraMa);
      const g = groups.get(key) ?? { list: [], age: inField(id) ? -1 : (s.eraMa.min + s.eraMa.max) / 2 };
      g.list.push(id);
      groups.set(key, g);
    }
    for (const [title, { list }] of [...groups].sort((a, b) => a[1].age - b[1].age)) {
      const head = document.createElement("h3");
      head.className = "menu-head";
      head.textContent = title;
      dinoMenu.appendChild(head);
      const row = document.createElement("div");
      row.className = "menu-cards";
      for (const id of list) {
        const info = toolInfo(id);
        const s = SPECIES_INFO.find((x) => x.id === id)!;
        const b = document.createElement("button");
        b.type = "button";
        b.className = "menu-card";
        b.disabled = !!info.disabled;
        b.setAttribute("aria-pressed", String(id === current));
        b.innerHTML = `<b></b><small class="menu-diet"></small><small class="menu-note"></small>`;
        b.querySelector("b")!.textContent = label(id);
        b.querySelector(".menu-diet")!.textContent = DIET_LABEL[s.diet];
        b.querySelector(".menu-note")!.textContent = info.note ?? "";
        b.title = info.title ?? info.note ?? "";
        b.onclick = () => select(id);
        row.appendChild(b);
      }
      dinoMenu.appendChild(row);
    }
  }
  refreshMenus = () => {
    if (openMenu === buildMenu) renderBuild();
    if (openMenu === dinoMenu) renderDinos();
  };

  function select(tool: Tool) {
    current = tool;
    closeMenus();
    const build = BUILD_TOOLS.includes(tool);
    const dino = isDinoTool(tool) || isFlyerTool(tool);
    viewButton.setAttribute("aria-pressed", String(tool === "view"));
    buildButton.setAttribute("aria-pressed", String(build));
    dinoButton.setAttribute("aria-pressed", String(dino));
    // 選んでいる道具が分かるように、ボタンの文字を道具の名前にする
    buildButton.textContent = build ? label(tool) : "🛠 作る";
    dinoButton.textContent = dino ? `🦕 ${label(tool)}` : "🦕 恐竜";
    body.textContent = TOOLS.find((t) => t.id === tool)!.hint + hintExtra(tool);
    onChange(tool);
  }
  return select;
}

export function setStatus(text: string) {
  document.getElementById("status")!.textContent = text;
}
