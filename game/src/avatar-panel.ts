import "./avatar.css";
import { DEFAULT_LOOK, HATS, PALETTE, saveLook, type AvatarLook, type HatId } from "./avatar";

// 自分の姿（アバター）を選ぶ画面。選ぶとすぐにフィールドのアバターに映し、ブラウザに保存する。
// 子どもも使うので、色は名前を読まなくても分かる丸いボタンで並べ、押すとすぐ姿が変わる形にした（「決定」を押し忘れても消えない）。
// 画面の端（PC は右・スマホは下）に出し、残りの所にアバターを映す（walk.ts がカメラをアバターの前へ回す）

type ColorKey = keyof typeof PALETTE;

export type AvatarPanel = {
  open(): void;
  close(): void;
  readonly isOpen: boolean;
  readonly element: HTMLDialogElement;
};

export function createAvatarPanel(opts: {
  look: AvatarLook;
  onChange: (look: AvatarLook) => void;
  onToggle: (open: boolean) => void;
}): AvatarPanel {
  const look = opts.look;
  const dialog = document.createElement("dialog");
  dialog.className = "av-panel";
  dialog.setAttribute("aria-labelledby", "av-title");

  const head = document.createElement("div");
  head.className = "av-head";
  const title = document.createElement("h2");
  title.id = "av-title";
  title.textContent = "👤 自分のすがた";
  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "av-close";
  closeBtn.textContent = "✕";
  closeBtn.setAttribute("aria-label", "閉じる");
  closeBtn.onclick = () => close();
  head.append(title, closeBtn);
  const body = document.createElement("div");
  body.className = "av-body";
  dialog.append(head, body);

  // 1行（見出し＋ボタンの並び）。refresh は、選んでいるボタンの印を付け直す関数
  const refreshers: (() => void)[] = [];
  function row(label: string): { el: HTMLDivElement; list: HTMLDivElement } {
    const el = document.createElement("div");
    el.className = "av-row";
    const h = document.createElement("div");
    h.className = "av-label";
    h.textContent = label;
    const list = document.createElement("div");
    list.className = "av-list";
    list.setAttribute("role", "group");
    list.setAttribute("aria-label", label);
    el.append(h, list);
    body.appendChild(el);
    return { el, list };
  }

  function changed() {
    saveLook(look);
    opts.onChange(look);
    for (const r of refreshers) r();
  }

  // 色の行: 決まった色の丸いボタンと、最後に「自分で選ぶ」（どんな色でも選べる）
  function colorRow(label: string, key: ColorKey) {
    const { el, list } = row(label);
    const buttons = PALETTE[key].map((c) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "av-swatch";
      b.style.setProperty("--c", c.color);
      b.title = c.name;
      b.setAttribute("aria-label", c.name);
      b.onclick = () => {
        look[key] = c.color;
        changed();
      };
      list.appendChild(b);
      return { b, color: c.color };
    });
    const custom = document.createElement("label");
    custom.className = "av-swatch av-custom";
    custom.title = "自分で色を選ぶ";
    const input = document.createElement("input");
    input.type = "color";
    input.setAttribute("aria-label", `${label}を自分で選ぶ`);
    // 選んでいる途中（つまみを動かしている間）も、すぐ姿に映す
    input.oninput = () => {
      look[key] = input.value;
      changed();
    };
    custom.appendChild(input);
    list.appendChild(custom);
    refreshers.push(() => {
      const v = look[key].toLowerCase();
      let found = false;
      for (const { b, color } of buttons) {
        const on = color.toLowerCase() === v;
        found ||= on;
        b.setAttribute("aria-pressed", String(on));
      }
      // 候補に無い色なら、「自分で選ぶ」の丸をその色で塗って、選んでいる印を付ける
      custom.classList.toggle("on", !found);
      custom.style.setProperty("--c", found ? "" : v);
      input.value = v;
    });
    return el;
  }

  // 文字のボタンの行（帽子の形・リュックのあり／なし）
  function choiceRow<T>(label: string, items: { value: T; name: string }[], get: () => T, set: (v: T) => void) {
    const { el, list } = row(label);
    const buttons = items.map((it) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "av-choice";
      b.textContent = it.name;
      b.onclick = () => {
        set(it.value);
        changed();
      };
      list.appendChild(b);
      return { b, value: it.value };
    });
    refreshers.push(() => {
      for (const { b, value } of buttons) b.setAttribute("aria-pressed", String(value === get()));
    });
    return el;
  }

  colorRow("肌の色", "skin");
  colorRow("髪の色", "hair");
  colorRow("シャツの色", "shirt");
  colorRow("ズボンの色", "pants");
  choiceRow<HatId>("帽子", HATS.map((h) => ({ value: h.id, name: h.name })), () => look.hat, (v) => (look.hat = v));
  const hatColor = colorRow("帽子の色", "hatColor");
  choiceRow<boolean>("リュック", [{ value: true, name: "せおう" }, { value: false, name: "なし" }], () => look.pack, (v) => (look.pack = v));
  const packColor = colorRow("リュックの色", "packColor");
  // 帽子・リュックが無いときは、その色の行を隠す（選んでも見えないため）
  refreshers.push(() => {
    hatColor.hidden = look.hat === "none";
    packColor.hidden = !look.pack;
  });

  const actions = document.createElement("div");
  actions.className = "av-actions";
  const random = document.createElement("button");
  random.type = "button";
  random.textContent = "🎲 おまかせ";
  random.title = "色と帽子を、くじびきで選ぶ";
  random.onclick = () => {
    const pick = <T,>(list: T[]) => list[Math.floor(Math.random() * list.length)];
    // 肌の色はくじびきにしない（自分の肌の色を選んだ子が、おまかせで変わってしまわないように）
    look.hair = pick(PALETTE.hair).color;
    look.shirt = pick(PALETTE.shirt).color;
    look.pants = pick(PALETTE.pants).color;
    look.hat = pick(HATS).id;
    look.hatColor = pick(PALETTE.hatColor).color;
    look.pack = Math.random() < 0.75;
    look.packColor = pick(PALETTE.packColor).color;
    changed();
  };
  const reset = document.createElement("button");
  reset.type = "button";
  reset.textContent = "はじめの姿";
  reset.title = "はじめのレンジャーの姿にもどす";
  reset.onclick = () => {
    Object.assign(look, DEFAULT_LOOK);
    changed();
  };
  const done = document.createElement("button");
  done.type = "button";
  done.className = "av-done";
  done.textContent = "できた！";
  done.onclick = () => close();
  actions.append(random, reset, done);
  dialog.appendChild(actions);
  document.body.appendChild(dialog);

  // Esc（ブラウザが dialog を閉じる）・✕・できた！ のどれで閉じても、ここを通る
  dialog.addEventListener("close", () => {
    document.body.classList.remove("avatar-open");
    opts.onToggle(false);
  });

  function open() {
    if (dialog.open) return;
    for (const r of refreshers) r();
    dialog.showModal();
    // 左上の状態と右上のヒントを隠す（スマホでは、アバターの頭がちょうどその裏に来た。avatar.css）
    document.body.classList.add("avatar-open");
    // 最初のボタンに印が付くと、子どもには「選ばれている」と見えるので、見出しへ移す
    title.tabIndex = -1;
    title.focus();
    opts.onToggle(true);
  }
  function close() {
    if (dialog.open) dialog.close();
  }

  return {
    open,
    close,
    get isOpen() {
      return dialog.open;
    },
    element: dialog,
  };
}
