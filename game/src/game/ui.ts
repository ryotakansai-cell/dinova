// 画面の部品（2026-11-15）: タイトル・恐竜えらび・遊んでいる間の表示（HUD）・メニュー・操作の説明。
// 画面は HTML で作る（文字を読む所は、3D で描くより読みやすく、幅にも合わせやすい。図鑑と同じ考え方）。
// ここは見せるだけで、何が起きるかは main.ts が決める（ボタンを押したら、渡された関数を呼ぶ）

import "./game.css";
import { fieldTitle } from "../data/field";
import { DIET_LABEL, SPECIES_INFO } from "../data/species";
import { speciesEra } from "../data/field";
import { SPECIES, type SpeciesId } from "../dinos";
import { ModelViewer } from "../zukan/viewer";
// 恐竜えらびに出す1つ（種と、その育ちぐあい）
export type Choice = { key: string; species: SpeciesId; name: string; length: number; runTop: number; summary?: string };

export type UiEvents = {
  begin(): void; // タイトルの「はじめる」
  choose(key: string): void;
  resume(): void;
  reselect(): void; // 恐竜をえらびなおす
  zukan(): void;
  credits(): void;
  setTime(hours: number): void;
  setQualityAuto(auto: boolean): void;
  setVolume(v: number): void;
  fullscreen(): void;
  openZukan(id: SpeciesId): void;
  interact(): void;
  rest(): void;
  call(): void;
  toggleRun(): boolean;
};

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, html = ""): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
}

export function createUi(choices: Choice[], events: UiEvents, initial: { qualityAuto: boolean; volume: number }) {
  const app = document.getElementById("app")!;

  // --- 操作を受ける板（いちばん下）
  const layer = el("div", "");
  layer.id = "g-layer";

  // --- タイトル
  const title = el("div", "", `
    <h1>DINOVA</h1>
    <p class="g-tag">白亜紀の終わり、6,600万年前。恐竜として生きる。</p>
    <div class="g-row">
      <button type="button" class="g-btn primary" data-act="begin">はじめる</button>
      <button type="button" class="g-btn" data-act="zukan">図鑑</button>
      <button type="button" class="g-btn" data-act="credits">クレジット</button>
    </div>
    <p class="g-foot">作りかけの版。恐竜の姿は最新の研究に合わせ、色と鳴き声は想像です。</p>`);
  title.id = "g-title";
  title.hidden = true;

  // --- 恐竜えらび
  const chooser = el("div", "");
  chooser.id = "g-chooser";
  chooser.hidden = true;
  const info = (id: SpeciesId) => SPECIES_INFO.find((s) => s.id === id)!;
  chooser.innerHTML = `
    <h2>どの恐竜として生きる？</h2>
    <p class="g-sub">${esc(fieldTitle())}に生きていた恐竜たち</p>
    <div class="g-cards">${choices
      .map((c) => {
        const s = info(c.species);
        return `<button type="button" class="g-card g-glass" data-id="${c.key}">
          <img alt="" data-thumb="${c.species}">
          <b>${esc(c.name)}</b>
          <span class="g-tags">
            <span class="g-pill ${s.diet}">${DIET_LABEL[s.diet]}</span>
            <span class="g-pill">体長 ${c.length}m</span>
            <span class="g-pill">走る 時速${Math.round(c.runTop * 3.6)}km</span>
          </span>
          <small>${esc(c.summary ?? s.summary)}</small>
        </button>`;
      })
      .join("")}</div>
    <button type="button" class="g-btn g-back" data-act="back">もどる</button>`;
  // カードの絵は、図鑑と同じ道具で3Dモデルを1枚ずつ撮る（開いたときに1回だけ）
  let thumbsDone = false;
  function makeThumbs() {
    if (thumbsDone) return;
    thumbsDone = true;
    const viewer = new ModelViewer();
    for (const img of chooser.querySelectorAll<HTMLImageElement>("[data-thumb]")) {
      const id = img.dataset.thumb as SpeciesId;
      viewer.snapshot(SPECIES[id].url, 480, 300).then((src) => (img.src = src)).catch(() => {});
    }
  }

  // --- 遊んでいる間の表示
  const hud = el("div", "");
  hud.id = "g-hud";
  hud.hidden = true;
  const who = el("div", "g-who g-glass", `<b></b><span class="g-pill"></span><span class="g-clock"></span>`);
  const top = el("div", "g-top", `
    <button type="button" class="g-btn" data-act="fullscreen" title="全画面（F）。Esc でもどる">全画面</button>
    <button type="button" class="g-btn" data-act="zukan">図鑑</button>
    <button type="button" class="g-btn" data-act="menu" aria-label="メニュー">メニュー</button>`);
  // 恐竜をクリックしたときの短いカード（ひとこと・2〜3行）。長い解説（研究のいま）は、ここから図鑑をひらく
  const infoCard = el("div", "g-info g-glass");
  infoCard.hidden = true;
  let infoId: SpeciesId | null = null;
  const vital = (cls: string, label: string) => `<div class="g-vital ${cls}"><span>${label}</span><i><b></b></i></div>`;
  const vitals = el("div", "g-vitals g-glass", vital("hp", "体力") + vital("food", "おなか") + vital("water", "のど") + vital("stamina", "走る力") + vital("growth", "育ち") + vital("life", "いのち"));
  const center = el("div", "g-center", `<div class="g-notice g-glass" role="status" aria-live="polite"></div><div class="g-prompt g-glass"></div>`);
  const keys = el("div", "g-keys g-glass", `
    <div><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> 歩く　<kbd>Shift</kbd> 走る</div>
    <div><kbd>Space</kbd>／クリック 戦う　<kbd>E</kbd> 食べる・飲む</div>
    <div><kbd>Q</kbd> 鳴く　<kbd>R</kbd> 休む　<kbd>B</kbd> 巣</div>
    <div><kbd>C</kbd> しのび足　ドラッグ 見回す　<kbd>H</kbd> 説明</div>`);
  const toast = el("div", "g-toast g-glass", `<b></b><small></small>`);
  // 上の真ん中の小さな知らせ（におい・ねらわれている）
  const sense = el("div", "g-sense g-glass");
  // 戦っている相手の名前と体力（上の真ん中、知らせの下）
  const foe = el("div", "g-foe g-glass", `<b></b><i><span></span></i>`);
  // 当てられたときに、画面のふちを赤く光らせる
  const hurtFx = el("div", "g-hurt");
  const touch = el("div", "g-touch", `
    <button type="button" class="g-btn" data-act="call">鳴く</button>
    <button type="button" class="g-btn" data-act="run" aria-pressed="false">走る</button>
    <button type="button" class="g-btn" data-act="rest">休む</button>
    <button type="button" class="g-btn primary" data-act="interact">食べる<br>飲む</button>`);
  hud.append(hurtFx, who, top, vitals, center, keys, toast, touch, sense, foe, infoCard);
  const notice = center.querySelector<HTMLElement>(".g-notice")!;
  const prompt = center.querySelector<HTMLElement>(".g-prompt")!;
  const bars = {
    hp: vitals.querySelector<HTMLElement>(".hp")!,
    food: vitals.querySelector<HTMLElement>(".food")!,
    water: vitals.querySelector<HTMLElement>(".water")!,
    stamina: vitals.querySelector<HTMLElement>(".stamina")!,
    growth: vitals.querySelector<HTMLElement>(".growth")!,
    life: vitals.querySelector<HTMLElement>(".life")!,
  };

  // --- メニュー
  const pause = el("div", "");
  pause.id = "g-pause";
  pause.hidden = true;
  pause.innerHTML = `
    <div class="g-panel g-glass" role="dialog" aria-label="メニュー">
      <h2>ひとやすみ</h2>
      <button type="button" class="g-btn primary" data-act="resume">つづける</button>
      <button type="button" class="g-btn" data-act="reselect">恐竜をえらびなおす</button>
      <button type="button" class="g-btn" data-act="zukan">図鑑をひらく</button>
      <button type="button" class="g-btn" data-act="fullscreen">全画面にする（F。Esc でもどる）</button>
      <button type="button" class="g-btn" data-act="help">操作の説明</button>
      <div class="g-line"><span>時刻</span>
        <button type="button" class="g-btn" data-time="6.5">朝</button><button type="button" class="g-btn" data-time="12">昼</button>
        <button type="button" class="g-btn" data-time="17.3">夕</button><button type="button" class="g-btn" data-time="23">夜</button></div>
      <div class="g-line"><span>画質</span>
        <button type="button" class="g-btn" data-quality="auto">自動</button><button type="button" class="g-btn" data-quality="best">いつも最高</button></div>
      <div class="g-line"><span>音</span><input type="range" min="0" max="1" step="0.05" aria-label="音の大きさ"></div>
      <button type="button" class="g-btn" data-act="credits">クレジット</button>
      <p>1日は12分で流れます。眠っている間は、時間が早く進みます。</p>
    </div>`;
  const volume = pause.querySelector<HTMLInputElement>("input[type=range]")!;
  volume.value = String(initial.volume);
  volume.oninput = () => events.setVolume(Number(volume.value));
  function showQuality(auto: boolean) {
    for (const b of pause.querySelectorAll<HTMLButtonElement>("[data-quality]")) b.setAttribute("aria-pressed", String((b.dataset.quality === "auto") === auto));
  }
  showQuality(initial.qualityAuto);

  // --- 操作の説明
  const help = el("div", "");
  help.id = "g-help";
  help.hidden = true;
  help.innerHTML = `
    <div class="g-panel g-glass" role="dialog" aria-label="操作の説明" style="width:min(460px,100%)">
      <h2>操作</h2>
      <table>
        <tr><td><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> / 矢印</td><td>歩く（カメラから見た向きへ）</td></tr>
        <tr><td><kbd>Shift</kbd></td><td>走る（走る力を使う。大きな体ほど長く走れない）</td></tr>
        <tr><td>ドラッグ / ホイール</td><td>見回す / 近づく・離れる</td></tr>
        <tr><td><kbd>C</kbd></td><td>しのび足（ゆっくり歩く。獲物に気づかれにくい）</td></tr>
        <tr><td><kbd>Space</kbd> / クリック</td><td>戦う（種ごとの技。ティラノはかみつく・トリケラトプスは角・アンキロサウルスはしっぽのこん棒）</td></tr>
        <tr><td><kbd>E</kbd></td><td>食べる・水を飲む（できるとき、画面の下に出る）</td></tr>
        <tr><td><kbd>Q</kbd></td><td>鳴く（同じ種の仲間が、鳴き返して集まってくる）</td></tr>
        <tr><td><kbd>B</kbd></td><td>巣を作って卵を産む（大人になって、同じ種の相手に求愛したあと）</td></tr>
        <tr><td><kbd>R</kbd></td><td>横になって眠る・起きる（眠ると時間が早く進む）</td></tr>
        <tr><td>恐竜を右クリック</td><td>その恐竜の短いカード（図鑑へ）</td></tr>
        <tr><td><kbd>F</kbd></td><td>全画面（ブラウザの枠を隠す。Esc でもどる）</td></tr>
        <tr><td><kbd>P</kbd> / <kbd>Esc</kbd></td><td>写真用に表示を隠す / メニュー</td></tr>
      </table>
      <p>ゲームパッドも使えます（左スティックで歩く・右スティックで見回す・A で食べる・X で戦う・B か右の引き金で走る・Y で鳴く・LB で休む）。</p>
      <p>草食の恐竜は、ティラノに追いつかれると戦いになります。トリケラトプスは走りながら角を当てると突進になり、アンキロサウルスはしっぽのこん棒を うしろへ振ります。体力が減ったティラノは逃げ出します。</p>
      <p>肉食の恐竜は、気づかれる前にかみつくと 1.6倍のダメージ。大きな獲物は何回もかむ必要があり、角やよろいのある獲物はやり返してきます。</p>
      <button type="button" class="g-btn primary" data-act="closehelp">とじる</button>
    </div>`;

  // 節目の知らせ（卵を産んだ・かえった）。文とボタンは main.ts が決める
  const story = el("div", "");
  story.id = "g-story";
  story.hidden = true;
  app.append(layer, hud, title, chooser, pause, help, story);

  // --- ボタン
  const acts: Record<string, () => void> = {
    begin: events.begin,
    zukan: events.zukan,
    credits: events.credits,
    back: () => api.showTitle(),
    menu: () => api.setPause(true),
    resume: events.resume,
    reselect: events.reselect,
    help: () => api.setHelp(true),
    closehelp: () => api.setHelp(false),
    fullscreen: events.fullscreen,
    closeinfo: () => (infoCard.hidden = true),
    moreinfo: () => {
      infoCard.hidden = true;
      if (infoId) events.openZukan(infoId);
    },
    interact: events.interact,
    rest: events.rest,
    call: events.call,
  };
  addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-act],[data-id],[data-time],[data-quality]");
    if (!b || !app.contains(b)) return;
    if (b.dataset.act === "run") b.setAttribute("aria-pressed", String(events.toggleRun()));
    else if (b.dataset.act) acts[b.dataset.act]?.();
    else if (b.dataset.id) events.choose(b.dataset.id);
    else if (b.dataset.time) events.setTime(Number(b.dataset.time));
    else if (b.dataset.quality) {
      events.setQualityAuto(b.dataset.quality === "auto");
      showQuality(b.dataset.quality === "auto");
    }
  });
  // 板の外（暗い所）を押したら閉じる
  pause.addEventListener("click", (e) => e.target === pause && events.resume());
  help.addEventListener("click", (e) => e.target === help && api.setHelp(false));

  let noticeTimer = 0;
  let toastTimer = 0;
  let keysTimer = 0;
  let lastPrompt = "";
  let lastClock = "";
  const setBar = (e: HTMLElement, v: number, low: boolean) => {
    (e.querySelector("b") as HTMLElement).style.width = `${Math.round(Math.max(0, Math.min(1, v)) * 100)}%`;
    e.classList.toggle("low", low);
  };
  const leave = (e: HTMLElement) => {
    e.classList.add("leaving");
    setTimeout(() => {
      e.hidden = true;
      e.classList.remove("leaving");
    }, 700);
  };

  const api = {
    layer,
    showTitle() {
      chooser.hidden = true;
      title.hidden = false;
      hud.hidden = true;
    },
    // 恐竜の短いカードを出す
    info(id: SpeciesId) {
      const s = info(id);
      infoId = id;
      // 分かっていること・食べ物から、短い文を 3つまで
      const points = [...s.known.slice(0, 2), ...s.food.slice(0, 1)].map((f) => f.text.split("。")[0] + "。").slice(0, 3);
      infoCard.innerHTML = `
        <b>${esc(s.name.ja)}</b> <small>${esc(s.name.en)}</small>
        <div class="g-tags"><span class="g-pill ${s.diet}">${DIET_LABEL[s.diet]}</span><span class="g-pill">体長 ${SPECIES[id].length}m</span><span class="g-pill">${esc(speciesEra(id))}</span></div>
        <p>${esc(s.summary)}</p>
        <ul>${points.map((p) => `<li>${esc(p)}</li>`).join("")}</ul>
        <div class="g-row"><button type="button" class="g-btn primary" data-act="moreinfo">くわしく（研究のいま）</button><button type="button" class="g-btn" data-act="closeinfo">とじる</button></div>`;
      infoCard.hidden = false;
    },
    // 節目の知らせを出す。ボタンを押すと閉じて、その関数を呼ぶ
    story(head: string, lines: string[], buttons: { label: string; primary?: boolean; act: () => void }[]) {
      story.innerHTML = `<div class="g-panel g-glass" role="dialog" style="width:min(480px,100%)"><h2>${esc(head)}</h2>${lines
        .map((l) => `<p>${esc(l)}</p>`)
        .join("")}${buttons.map((b, i) => `<button type="button" class="g-btn${b.primary ? " primary" : ""}" data-story="${i}">${esc(b.label)}</button>`).join("")}</div>`;
      story.hidden = false;
      for (const b of story.querySelectorAll<HTMLButtonElement>("[data-story]")) {
        b.onclick = () => {
          story.hidden = true;
          buttons[Number(b.dataset.story)].act();
        };
      }
    },
    get storyOpen() {
      return !story.hidden;
    },
    // allowed: 選べるもの（省くと全部）。生まれ変わるときは、出会った生き物だけ
    showChooser(allowed?: Set<string>) {
      for (const b of chooser.querySelectorAll<HTMLButtonElement>("[data-id]")) {
        b.disabled = !!allowed && !allowed.has(b.dataset.id!);
        b.title = b.disabled ? "まだ出会っていない" : "";
      }
      makeThumbs();
      if (!title.hidden) leave(title);
      chooser.hidden = false;
      hud.hidden = true;
      pause.hidden = true;
    },
    // 遊び始める: 上にかぶせた画面を消して、HUD を出す
    showHud(id: SpeciesId, name: string) {
      if (!chooser.hidden) leave(chooser);
      if (!title.hidden) leave(title);
      const s = info(id);
      who.querySelector("b")!.textContent = name;
      const pill = who.querySelector<HTMLElement>(".g-pill")!;
      pill.textContent = DIET_LABEL[s.diet];
      pill.className = `g-pill ${s.diet}`;
      hud.hidden = false;
      keys.classList.remove("faded");
      keysTimer = 30;
      layer.classList.add("playing");
    },
    get paused() {
      return !pause.hidden || !help.hidden || !story.hidden;
    },
    setPause(on: boolean) {
      pause.hidden = !on;
      if (!on) help.hidden = true;
    },
    setHelp(on: boolean) {
      help.hidden = !on;
    },
    get helpOpen() {
      return !help.hidden;
    },
    togglePhoto() {
      return hud.classList.toggle("photo");
    },
    // 残りの命（1 生まれたて 〜 0 寿命）と、何日目か
    life(left: number, day: number) {
      setBar(bars.life, left, left < 0.2);
      const label = `${day}日目`;
      const span = bars.life.querySelector("span")!;
      if (span.textContent !== label) span.textContent = label;
    },
    // 見つけたもののカード（恐竜のカードと同じ場所に出す）
    find(name: string, lines: string[], count: string) {
      infoId = null;
      infoCard.innerHTML = `<b>${esc(name)}を見つけた</b> <small>${esc(count)}</small>${lines.map((l) => `<p>${esc(l)}</p>`).join("")}
        <div class="g-row"><button type="button" class="g-btn" data-act="closeinfo">とじる</button></div>`;
      infoCard.hidden = false;
    },
    // 育ちの棒の横に、今の体長を出す
    growth(g: number, length: number) {
      setBar(bars.growth, g, false);
      const label = `${g >= 1 ? "大人" : g >= 0.5 ? "若者" : "子ども"} ${length.toFixed(1)}m`;
      const span = bars.growth.querySelector("span")!;
      if (span.textContent !== label) span.textContent = label;
    },
    // 戦っている相手。null で隠す
    foe(name: string | null, hp = 0) {
      foe.classList.toggle("show", !!name);
      if (!name) return;
      const b = foe.querySelector("b")!;
      if (b.textContent !== name) b.textContent = name;
      foe.querySelector<HTMLElement>("span")!.style.width = `${Math.max(0, Math.min(1, hp)) * 100}%`;
    },
    // 当てられた: 画面のふちを赤く光らせる（強さ 0〜1）
    hurt(strength: number) {
      hurtFx.style.transition = "none";
      hurtFx.style.opacity = String(Math.min(1, 0.35 + strength));
      void hurtFx.offsetWidth;
      hurtFx.style.transition = "opacity 0.7s ease-out";
      hurtFx.style.opacity = "0";
    },
    hp(v: number) {
      setBar(bars.hp, v, v < 0.3);
    },
    vitals(food: number, water: number, stamina: number, tired: boolean) {
      setBar(bars.food, food, food < 0.2);
      setBar(bars.water, water, water < 0.2);
      setBar(bars.stamina, stamina, tired);
    },
    clock(hours: number) {
      const h = Math.floor(hours);
      const m = Math.floor(((hours - h) * 60) / 10) * 10;
      const icon = hours >= 5 && hours < 8 ? "朝" : hours < 16 ? "昼" : hours < 19 ? "夕" : "夜";
      const text = `${icon} ${h}:${String(m).padStart(2, "0")}`;
      if (text !== lastClock) who.querySelector(".g-clock")!.textContent = lastClock = text;
    },
    prompt(text: string | null) {
      const t = text ?? "";
      if (t === lastPrompt) return;
      lastPrompt = t;
      if (t) prompt.innerHTML = `<kbd>E</kbd><span>${esc(t)}</span>`;
      prompt.classList.toggle("show", !!t);
    },
    notice(text: string) {
      notice.textContent = text;
      notice.classList.add("show");
      noticeTimer = 3.2;
    },
    // 上の真ん中の知らせ。null で消す。danger は赤く
    sense(text: string | null, danger = false) {
      if (sense.textContent !== (text ?? "")) sense.textContent = text ?? "";
      sense.classList.toggle("show", !!text);
      sense.classList.toggle("danger", danger);
    },
    toast(head: string, sub: string) {
      toast.querySelector("b")!.textContent = head;
      toast.querySelector("small")!.textContent = sub;
      toast.classList.add("show");
      toastTimer = 4.5;
    },
    update(dt: number) {
      if (noticeTimer > 0 && (noticeTimer -= dt) <= 0) notice.classList.remove("show");
      if (toastTimer > 0 && (toastTimer -= dt) <= 0) toast.classList.remove("show");
      if (keysTimer > 0 && (keysTimer -= dt) <= 0) keys.classList.add("faded");
    },
  };
  return api;
}

export type Ui = ReturnType<typeof createUi>;
