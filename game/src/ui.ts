// 画面下の道具の列（ボタン）と、左上の状態・右上の操作のヒント

import type { SpeciesId } from "./dinos";
import type { FlyerSpeciesId } from "./flyers";

// 恐竜を置く道具は、種の id（dinos.ts の SpeciesId）をそのまま道具の名前にする。空に放す翼竜（flyers.ts）も同じ
// plant は区画に植物を植える道具（2026-10-24。植える種類は genki-view.ts の選ぶ列で決める）
export type Tool = "view" | "fence" | "erase" | "plant" | SpeciesId | FlyerSpeciesId;

// 指で操作する画面（スマホ・タブレット）か。MapControls は、1本指で移動、2本指で回転とズームになる
const TOUCH = matchMedia("(pointer: coarse)").matches;

const TOOLS: { id: Tool; label: string; hint: string }[] = [
  {
    id: "view",
    label: "見る",
    hint: TOUCH
      ? "1本指: 移動\n2本指: 回転・ズーム\n恐竜をタップ: 様子（元気）と図鑑"
      : "左ドラッグ・WASD: 移動\n右ドラッグ・Q/E: 回転\nホイール: ズーム\n恐竜をクリック: 様子（元気）と図鑑",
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
  {
    id: "plant",
    label: "🌱 植える",
    hint: TOUCH
      ? "区画の中をタップすると、下で選んだ植物を植える。\n恐竜が食べる植物が増えると元気になる\n2本指: 移動・ズーム"
      : "区画の中をクリックすると、下で選んだ植物を植える。\n恐竜が食べる植物が増えると元気になる\n右ドラッグ: 回転 / ホイール: ズーム",
  },
  { id: "triceratops", label: "トリケラトプス", hint: "区画の中をクリックすると置ける" },
  { id: "edmontosaurus", label: "エドモントサウルス", hint: "区画の中をクリックすると置ける" },
  { id: "trex", label: "ティラノサウルス", hint: "区画の中をクリックすると置ける" },
  { id: "maiasaura", label: "マイアサウラ", hint: "区画の中をクリックすると置ける" },
  { id: "einiosaurus", label: "エイニオサウルス", hint: "区画の中をクリックすると置ける" },
  { id: "stegosaurus", label: "ステゴサウルス", hint: "区画の中をクリックすると置ける" },
  { id: "allosaurus", label: "アロサウルス", hint: "区画の中をクリックすると置ける" },
  { id: "coelophysis", label: "コエロフィシス", hint: "区画の中をクリックすると置ける" },
  { id: "plateosaurus", label: "プラテオサウルス", hint: "区画の中をクリックすると置ける" },
  // 翼竜は空を飛ぶので、柵の区画は要らない（柵では閉じこめられない。囲うには鳥かごのような囲いが要る）
  { id: "pteranodon", label: "プテラノドン", hint: "地図のどこかをクリックすると、その上の空に放す。\n区画は要らない（空を飛ぶため）" },
];

// 恐竜を置く道具か（「見る」「柵を置く」「柵を壊す」以外）
// 空に放す翼竜（プテラノドン）は区画に置く恐竜ではないので外す。外さないと、経営の値段や区画の判定で恐竜として扱われてしまう
export function isDinoTool(tool: Tool): tool is SpeciesId {
  return tool !== "view" && tool !== "fence" && tool !== "erase" && tool !== "plant" && !isFlyerTool(tool);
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

const buttons = new Map<Tool, HTMLButtonElement>();

// 出す道具を選ぶ（経営では恐竜を直接置くボタンを隠す。復元してから置くため）
export function setToolsVisible(ids: Tool[]) {
  for (const [id, b] of buttons) b.hidden = !ids.includes(id);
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
  const select = (tool: Tool) => {
    for (const [id, b] of buttons) b.setAttribute("aria-pressed", String(id === tool));
    body.textContent = TOOLS.find((t) => t.id === tool)!.hint + hintExtra(tool);
    onChange(tool);
  };
  for (const t of TOOLS) {
    const b = document.createElement("button");
    b.textContent = t.label;
    b.className = "tool";
    b.onclick = () => select(t.id);
    bar.appendChild(b);
    buttons.set(t.id, b);
  }
  return select;
}

export function setStatus(text: string) {
  document.getElementById("status")!.textContent = text;
}
