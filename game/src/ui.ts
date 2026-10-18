// 画面下の道具の列（ボタン）と、左上の状態・右上の操作のヒント

export type Tool = "view" | "fence" | "erase" | "triceratops" | "trex";

const TOOLS: { id: Tool; label: string; hint: string }[] = [
  {
    id: "view",
    label: "見る",
    hint: "左ドラッグ・WASD: 移動\n右ドラッグ・Q/E: 回転\nホイール: ズーム\n恐竜をクリック: 図鑑の解説",
  },
  {
    id: "fence",
    label: "柵を置く",
    hint: "マス目の線に沿って左ドラッグすると柵を置ける。\n4方を囲むと「区画」になる\n右ドラッグ: 回転 / ホイール: ズーム",
  },
  { id: "erase", label: "柵を壊す", hint: "柵をクリックすると壊せる。\n区画が開くと恐竜が脱走する" },
  { id: "triceratops", label: "トリケラトプス", hint: "区画の中をクリックすると置ける" },
  { id: "trex", label: "ティラノサウルス", hint: "区画の中をクリックすると置ける" },
];

export function createToolbar(onChange: (tool: Tool) => void): (tool: Tool) => void {
  const bar = document.getElementById("toolbar")!;
  const hint = document.getElementById("hint")!;
  const buttons = new Map<Tool, HTMLButtonElement>();
  const select = (tool: Tool) => {
    for (const [id, b] of buttons) b.setAttribute("aria-pressed", String(id === tool));
    hint.textContent = TOOLS.find((t) => t.id === tool)!.hint;
    onChange(tool);
  };
  for (const t of TOOLS) {
    const b = document.createElement("button");
    b.textContent = t.label;
    b.onclick = () => select(t.id);
    bar.appendChild(b);
    buttons.set(t.id, b);
  }
  return select;
}

export function setStatus(text: string) {
  document.getElementById("status")!.textContent = text;
}
