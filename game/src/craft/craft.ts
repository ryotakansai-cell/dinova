// 経営モード（化石を掘る → 研究する → 復元する → 区画に置く → お金が入る）と、「自由に作る」との切り替え。
// main.ts とは World（下の型）だけでつながる。main.ts の変更を小さくし、ほかの作業（時間帯・歩くモード）とぶつかりにくくするため。
// 数字は全部 data/economy.ts（仮）。遊び方とデータの形は docs/craft.md

import "./craft.css";
import * as THREE from "three";
import { FENCE_COST, FENCE_REFUND, INCOME, MUSEUM_BONE_PRICE, SPECIES_ECONOMY } from "../data/economy";
import { SPECIES, type Dino, type SpeciesId } from "../dinos";
import type { FenceSystem } from "../fences";
import type { Flora } from "../flora";
import type { Quality } from "../quality";
import { isDinoTool, setHintExtra, setToolsVisible, type Tool } from "../ui";
import type { Zukan } from "../zukan/zukan";
import { createDigPanel, type DigResult } from "./dig";
import { DIG_SITE, createDigSite } from "./digsite";
import {
  SPECIES_IDS, clearManageState, loadManageState, loadMode, newManageState, saveManageState, saveMode,
  type ManageState, type Mode,
} from "./save";

// main.ts が用意する、パークを動かすための窓口
export type World = {
  scene: THREE.Scene;
  fences: FenceSystem;
  dinos: Dino[];
  flora: Flora;
  zukan: Zukan;
  quality: Quality; // 画質の自動調整（メニューで「自動」と「いつも最高」を切り替える）
  addFence(key: string): void; // 柵を置いて、まわりの植物を取り除く（区画の数え直しはしない）
  spawn(species: SpeciesId, i: number, j: number): Promise<void>;
  clear(): void; // 柵と恐竜を全部片づける
  buildFreeLayout(): void; // 「自由に作る」の最初の区画と恐竜
  selectTool(t: Tool): void;
  refresh(): void; // 区画を数え直して、左上の状態を書き直す
};

export type Craft = ReturnType<typeof createCraft>;

const SAVE_EVERY = 5; // 秒。恐竜は歩き回るので、何も操作しなくても時々保存する
const yen = (n: number) => `💰${n.toLocaleString("ja-JP")}`;

export function createCraft(world: World) {
  let mode: Mode = loadMode();
  let state: ManageState = loadManageState();
  let canSave = true;
  // 読み込み中の恐竜の数。読み込み（await）が終わるまで world.dinos に入らないので、その間に保存すると恐竜が消えてしまう
  let pending = 0;
  let saveTimer = SAVE_EVERY;
  let labTimer = 0;

  const site = createDigSite();
  world.scene.add(site);
  // 発掘場の上と前に生えたシダや岩を取り除く（崖と発掘のマス目が埋もれて見えなかったため）
  world.flora.clearAlongSegment(DIG_SITE.x - 7, DIG_SITE.z - 2, DIG_SITE.x + 7, DIG_SITE.z - 2, 5);

  // --- 画面の部品: 道具の列のボタン・知らせ（トースト）・研究所・メニュー
  const bar = document.getElementById("toolbar")!;
  const makeButton = (label: string, className: string, onClick: () => void) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = className;
    b.textContent = label;
    b.onclick = onClick;
    return b;
  };
  const digButton = makeButton("⛏ 発掘", "craft-only", () => dig.open());
  const labButton = makeButton("🧪 研究所", "craft-only", () => openLab());
  const menuButton = makeButton("☰", "craft-menu", () => openMenu());
  menuButton.setAttribute("aria-label", "メニュー（遊び方の切り替え・やり直し）");
  // 道具（見る・柵…）のすぐ後ろに入れる。時間帯・図鑑・クレジットのボタンより前に並べたいため
  const tools = bar.querySelectorAll(".tool");
  tools[tools.length - 1].after(digButton, labButton, menuButton);

  const toast = document.createElement("div");
  toast.id = "craft-toast";
  toast.setAttribute("role", "status");
  toast.popover = "manual";
  document.body.appendChild(toast);
  let toastTimer = 0;
  function notify(text: string) {
    toast.textContent = text;
    // 出し直すと、あとから開いた dialog よりも上に来る
    if (toast.matches(":popover-open")) toast.hidePopover();
    toast.showPopover();
    toastTimer = 3.5;
  }

  const dig = createDigPanel({
    money: () => state.money,
    pay: (cost) => spend(cost),
    progress: (id) => ({ have: state.fossils[id], need: SPECIES_ECONOMY[id].research, done: researched(id) }),
    onFinish: (r) => addFossils(r),
  });

  const lab = document.createElement("dialog");
  lab.id = "lab";
  lab.className = "craft-panel";
  lab.setAttribute("aria-label", "研究所");
  document.body.appendChild(lab);
  lab.addEventListener("click", (e) => {
    if (e.target === lab) lab.close();
  });

  const menu = document.createElement("dialog");
  menu.id = "craft-menu";
  menu.className = "craft-panel";
  menu.setAttribute("aria-label", "メニュー");
  document.body.appendChild(menu);
  menu.addEventListener("click", (e) => {
    if (e.target === menu) menu.close();
  });

  // --- お金
  function spend(cost: number): boolean {
    if (mode === "free") return true;
    if (state.money < cost) return false;
    state.money -= cost;
    save();
    return true;
  }

  // --- 化石と研究
  function addFossils(r: DigResult) {
    state.digs++;
    const name = SPECIES[r.species].name;
    const need = SPECIES_ECONOMY[r.species].research;
    // 研究に要る数までは研究に使い、超えた分（研究が終わった種の骨はぜんぶ）は博物館に売る。はずれの骨を無駄にしないため
    const keep = researched(r.species) ? 0 : Math.max(0, Math.min(r.found, need - state.fossils[r.species]));
    const sold = r.found - keep;
    state.fossils[r.species] += keep;
    state.money += sold * MUSEUM_BONE_PRICE;
    const soldText = sold ? `（${sold}個は博物館へ 💰+${sold * MUSEUM_BONE_PRICE}）` : "";
    if (!researched(r.species) && state.fossils[r.species] >= need) {
      state.researched.push(r.species);
      notify(`🎉 ${name}の研究が終わった！ 図鑑が読めるようになり、研究所で復元できる${soldText}`);
    } else if (keep) {
      notify(`🦴 ${name}の化石 +${keep}${soldText}`);
    } else if (sold) {
      notify(`🏛 ${name}の研究は終わっているので、骨${sold}個を博物館に売った 💰+${sold * MUSEUM_BONE_PRICE}`);
    }
    save();
    world.refresh();
  }
  const researched = (id: SpeciesId) => state.researched.includes(id);

  // --- 復元
  function startRestore(id: SpeciesId) {
    if (state.restoring || !researched(id)) return;
    if (!spend(SPECIES_ECONOMY[id].restoreCost)) return;
    state.restoring = { species: id, left: SPECIES_ECONOMY[id].restoreSec };
    save();
    renderLab();
    world.refresh();
  }

  // 区画に置く道具を選ぶ（経営では、復元が終わった恐竜がいるときだけ）
  function choosePlace(id: SpeciesId) {
    lab.close();
    world.selectTool(id);
  }

  function labHtml(): string {
    const rows = SPECIES_IDS.map((id) => {
      const e = SPECIES_ECONOMY[id];
      const have = state.fossils[id];
      const known = researched(id);
      // 化石が1つも無い種は名前も「？？？」（発掘で骨が出ると、どの恐竜の骨か分かる）
      const name = known || have > 0 ? SPECIES[id].name : "？？？";
      const pct = Math.min(100, Math.round((have / e.research) * 100));
      let action: string;
      const r = state.restoring;
      if (!known) {
        action = `<p class="lab-note">化石をあと <b>${Math.max(0, e.research - have)}個</b> 集めると研究が終わる</p>`;
      } else if (r?.species === id) {
        const done = Math.round((1 - r.left / e.restoreSec) * 100);
        action = `<p class="lab-note">🧬 復元中… 残り <b>${Math.ceil(r.left)}秒</b></p>
          <div class="cp-meter restoring"><span style="width:${done}%"></span></div>`;
      } else {
        const ok = !r && state.money >= e.restoreCost;
        const why = r ? "（ほかの恐竜を復元中）" : state.money < e.restoreCost ? "（お金が足りない）" : "";
        action = `<p class="cp-actions"><button type="button" data-restore="${id}" ${ok ? "" : "disabled"}>
          復元する（${yen(e.restoreCost)}・${e.restoreSec}秒）</button> <small>${why}</small></p>`;
      }
      const ready = state.ready[id]
        ? `<p class="cp-actions"><button type="button" class="cp-primary" data-place="${id}">🦕 区画に置く（${state.ready[id]}頭）</button></p>`
        : "";
      return `<li class="lab-row${known ? " known" : ""}">
        <h3>${name}${known ? ` <button type="button" class="lab-zukan" data-zukan="${id}">📖 図鑑</button>` : ""}</h3>
        <p class="lab-note">研究 ${known ? "完了 ✓" : `${Math.min(have, e.research)} / ${e.research}`}（化石 ${have}個）</p>
        <div class="cp-meter"><span style="width:${pct}%"></span></div>
        ${action}${ready}
      </li>`;
    }).join("");
    return `<header class="cp-head"><h2>🧪 研究所</h2><button type="button" class="cp-close" aria-label="閉じる">✕</button></header>
      <p class="lab-lead">発掘した化石（骨のかけら）を調べて、恐竜の体のつくりを研究する。研究が終わると、その恐竜を復元できる。
        ${yen(state.money)}</p>
      <ul class="lab-list">${rows}</ul>
      <p class="lab-foot">※ 本当は、恐竜の DNA は6,600万年も残らないので、化石から復元することはできない。くわしくは図鑑の「恐竜は本当によみがえる？」</p>`;
  }

  let lastLab = "";
  function renderLab() {
    if (!lab.open) return;
    const html = labHtml();
    // 中身が変わったときだけ描き直す（押している途中のボタンが消えないように）
    if (html === lastLab) return;
    lastLab = html;
    lab.innerHTML = html;
    lab.querySelector<HTMLButtonElement>(".cp-close")!.onclick = () => lab.close();
    for (const b of lab.querySelectorAll<HTMLButtonElement>("[data-restore]")) b.onclick = () => startRestore(b.dataset.restore as SpeciesId);
    for (const b of lab.querySelectorAll<HTMLButtonElement>("[data-place]")) b.onclick = () => choosePlace(b.dataset.place as SpeciesId);
    for (const b of lab.querySelectorAll<HTMLButtonElement>("[data-zukan]")) {
      b.onclick = () => {
        lab.close();
        world.zukan.open(b.dataset.zukan);
      };
    }
  }
  function openLab() {
    lastLab = "";
    if (!lab.open) lab.showModal();
    renderLab();
  }

  // --- メニュー（遊び方の切り替え・最初からやり直す）
  function openMenu(confirmReset = false) {
    menu.innerHTML = `<header class="cp-head"><h2>メニュー</h2><button type="button" class="cp-close" aria-label="閉じる">✕</button></header>
      <h3>遊び方</h3>
      <div class="menu-modes">
        <button type="button" data-mode="manage" aria-pressed="${mode === "manage"}"><b>経営</b>
          <small>化石を掘って研究し、恐竜を復元してパークを作る。お金を使う</small></button>
        <button type="button" data-mode="free" aria-pressed="${mode === "free"}"><b>自由に作る</b>
          <small>お金を使わず、柵も恐竜も好きなだけ置ける。試すとき・写真をとるとき用（保存はしない）</small></button>
      </div>
      ${
        mode === "manage"
          ? `<h3>経営のデータ</h3>
            <p class="lab-note">${canSave ? "このブラウザに自動で保存している。次に開いたときは続きから。" : "⚠ このブラウザでは保存できない（プライベートブラウズなど）。閉じると最初からになる。"}</p>
            ${
              confirmReset
                ? `<p class="cp-warn">本当に最初からやり直す？ お金・化石・研究・柵・恐竜が全部消える。</p>
                   <p class="cp-actions"><button type="button" class="cp-danger" data-reset="yes">やり直す</button>
                   <button type="button" data-reset="no">やめる</button></p>`
                : `<p class="cp-actions"><button type="button" data-reset="ask">最初からやり直す</button></p>`
            }`
          : ""
      }
      <h3>画質</h3>
      <div class="menu-modes">
        <button type="button" data-quality="auto" aria-pressed="${world.quality.auto}"><b>自動</b>
          <small>重いときだけ、影と画面の細かさを下げる（今は「${world.quality.name}」）</small></button>
        <button type="button" data-quality="best" aria-pressed="${!world.quality.auto}"><b>いつも最高</b>
          <small>一番きれいなまま。重いパソコンでは、動きがかくつくことがある</small></button>
      </div>
      <p class="cp-actions menu-foot"><button type="button" data-credits>クレジット</button></p>`;
    menu.querySelector<HTMLButtonElement>(".cp-close")!.onclick = () => menu.close();
    // スマホの幅では道具の列からクレジットのボタンを隠すので、ここからも開けるようにする（credits.ts の dialog）
    menu.querySelector<HTMLButtonElement>("[data-credits]")!.onclick = () => {
      menu.close();
      document.querySelector<HTMLDialogElement>("#credits")?.showModal();
    };
    for (const b of menu.querySelectorAll<HTMLButtonElement>("[data-mode]")) {
      b.onclick = () => {
        setMode(b.dataset.mode as Mode);
        menu.close();
      };
    }
    for (const b of menu.querySelectorAll<HTMLButtonElement>("[data-quality]")) {
      b.onclick = () => {
        world.quality.setAuto(b.dataset.quality === "auto");
        openMenu(confirmReset);
      };
    }
    for (const b of menu.querySelectorAll<HTMLButtonElement>("[data-reset]")) {
      b.onclick = () => {
        if (b.dataset.reset === "ask") openMenu(true);
        else if (b.dataset.reset === "no") openMenu(false);
        else {
          reset();
          menu.close();
        }
      };
    }
    if (!menu.open) menu.showModal();
  }

  // --- 保存と読み込み
  function snapshot() {
    state.fences = [...world.fences.edges];
    state.dinos = world.dinos.flatMap((d) => {
      const c = d.cell;
      return c ? [{ species: d.species, i: c.i, j: c.j }] : [];
    });
  }
  function save() {
    if (mode !== "manage" || pending > 0) return;
    snapshot();
    canSave = saveManageState(state);
    saveTimer = SAVE_EVERY;
  }

  async function spawnTracked(species: SpeciesId, i: number, j: number) {
    pending++;
    try {
      await world.spawn(species, i, j);
    } finally {
      pending--;
    }
    save();
  }

  // 経営の状態から、パーク（柵と恐竜）を組み立てる
  function build() {
    for (const k of state.fences) world.addFence(k);
    world.refresh();
    const list = state.dinos;
    for (const d of list) spawnTracked(d.species, d.i, d.j);
  }

  function applyMode() {
    for (const b of [digButton, labButton]) b.hidden = mode !== "manage";
    site.visible = mode === "manage";
    // 経営では、恐竜は研究所で復元してから置くので、恐竜を直接置くボタンは出さない。
    // 翼竜（プテラノドン）はまだ経営（発掘・研究・復元）に入れていないので、自由に作るときだけ置ける（docs/pteranodon.md）
    setToolsVisible(mode === "manage" ? ["view", "fence", "erase"] : ["view", "fence", "erase", ...SPECIES_IDS, "pteranodon"]);
    // 経営で研究する種だけを「？」にする。翼竜（プテラノドン）は、まだ発掘・研究に入れていないので、いつでも読める
    world.zukan.setLocked(mode === "manage" ? (id) => (SPECIES_IDS as readonly string[]).includes(id) && !researched(id as SpeciesId) : () => false);
    document.body.dataset.mode = mode;
    world.selectTool("view");
  }

  function setMode(next: Mode) {
    if (next === mode) return;
    save(); // 経営から離れる前に、今の状態を残す
    world.clear();
    mode = next;
    saveMode(mode);
    if (mode === "manage") {
      state = loadManageState();
      build();
    } else {
      world.buildFreeLayout();
    }
    applyMode();
    notify(mode === "manage" ? "経営モード: 化石を掘るところから" : "自由に作るモード: お金を使わず何でも置ける（保存しない）");
    world.refresh();
  }

  function reset() {
    clearManageState();
    world.clear();
    state = newManageState();
    build();
    save();
    applyMode();
    notify("最初からやり直した");
  }

  // 今の様子を、恐竜1頭ずつ集計する（区画の外＝脱走中の恐竜は数えない）
  function incomePerTick(): number {
    const inside = world.dinos.filter((d) => !d.isEscaped(world.fences));
    const kinds = new Set(inside.map((d) => d.species)).size;
    const base = inside.reduce((sum, d) => sum + SPECIES_ECONOMY[d.species].income, 0);
    return Math.round(base * (1 + INCOME.perExtraSpecies * Math.max(0, kinds - 1)));
  }

  // 次に何をすればよいか（子どもも迷わないように、いつも1つだけ出す）
  function nextGoal(): string {
    const anyResearched = state.researched.length > 0;
    const readyTotal = SPECIES_IDS.reduce((n, id) => n + state.ready[id], 0);
    if (!anyResearched) {
      const id = SPECIES_IDS.reduce((a, b) => (state.fossils[a] / SPECIES_ECONOMY[a].research >= state.fossils[b] / SPECIES_ECONOMY[b].research ? a : b));
      const left = SPECIES_ECONOMY[id].research - state.fossils[id];
      return state.digs === 0 ? "⛏ 発掘で化石を集めよう" : `⛏ 発掘を続けよう（${state.fossils[id] ? SPECIES[id].name : "1種類"}の研究まで化石あと${left}個）`;
    }
    if (readyTotal > 0) {
      return world.fences.regions.length === 0 ? "柵を置いて、4方を囲んだ区画を作ろう" : "🧪 研究所の「区画に置く」から恐竜を置こう";
    }
    if (state.restoring) return "復元が終わるまで待とう（その間に柵を作れる）";
    if (world.dinos.length === 0) return "🧪 研究所で恐竜を復元しよう";
    return "恐竜を増やす・種類を増やすと、お金がたくさん入る";
  }

  // --- 外（main.ts）から呼ぶもの
  // main.ts は植物を置く前に「自由に作る」の区画を作っている（区画の中に木を生やさないため）ので、いったん片づけてから組み立てる
  world.clear();
  applyMode();
  if (mode === "manage") build();
  else world.buildFreeLayout();
  world.refresh();

  setHintExtra((tool) => {
    if (mode !== "manage") return "";
    if (tool === "fence") return `\n柵1区間 ${yen(FENCE_COST)}`;
    if (tool === "erase") return `\n壊すと ${yen(FENCE_REFUND)} 戻る`;
    if (isDinoTool(tool)) return `\n復元した${SPECIES[tool].name}: あと${state.ready[tool]}頭`;
    return "";
  });

  addEventListener("pagehide", save);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) save();
  });

  return {
    get mode() {
      return mode;
    },
    get state() {
      return state;
    },
    site,
    dig,
    setMode,
    reset,
    save,
    openLab,
    startRestore,

    // 左上の状態に足す行
    statusText(): string {
      if (mode === "free") return "🛠 自由に作る\n";
      const fossils = SPECIES_IDS.filter((id) => state.fossils[id] > 0 || researched(id))
        .map((id) => `${SPECIES[id].name} ${state.fossils[id]}`)
        .join("・");
      const r = state.restoring;
      const ready = SPECIES_IDS.filter((id) => state.ready[id]).map((id) => `${SPECIES[id].name} ${state.ready[id]}頭`).join("・");
      const income = incomePerTick();
      return (
        `${yen(state.money)}${income ? `（+${income} / ${INCOME.everySec}秒）` : ""}\n` +
        `🦴 化石: ${fossils || "なし"}\n` +
        (r ? `🧬 復元中: ${SPECIES[r.species].name} 残り${Math.ceil(r.left)}秒\n` : "") +
        (ready ? `🦕 置ける: ${ready}\n` : "") +
        `👉 ${nextGoal()}\n`
      );
    },

    // 柵を n 区間置く。お金が足りなければ置かない（false）
    payFences(n: number): boolean {
      if (mode === "free" || n === 0) return true;
      const cost = n * FENCE_COST;
      if (!spend(cost)) {
        notify(`お金が足りない（柵${n}区間で ${yen(cost)}、持っているのは ${yen(state.money)}）`);
        return false;
      }
      return true;
    },
    canAffordFences(n: number): boolean {
      return mode === "free" || state.money >= n * FENCE_COST;
    },
    // 柵を1区間壊した
    refundFence() {
      if (mode !== "manage") return;
      state.money += FENCE_REFUND;
      save();
    },

    // 恐竜を置けるか（経営では、復元が終わって待っている恐竜がいるときだけ）
    canPlace(species: SpeciesId): boolean {
      return mode === "free" || state.ready[species] > 0;
    },
    // 区画のマスに恐竜を置く
    place(species: SpeciesId, i: number, j: number) {
      if (mode === "manage") {
        if (state.ready[species] <= 0) return;
        state.ready[species]--;
        // 置き終わったら、道具を「見る」に戻す（続けてクリックしても何も起きないのに道具が残ると、迷うため）
        if (state.ready[species] === 0) world.selectTool("view");
      }
      spawnTracked(species, i, j);
    },
    // 区画が変わった（柵を置いた・壊した）ときに呼ぶ
    changed() {
      save();
    },

    // 「見る」でクリックした所に発掘場があれば開く
    click(raycaster: THREE.Raycaster): boolean {
      if (mode !== "manage" || !raycaster.intersectObject(site, true).length) return false;
      dig.open();
      return true;
    },

    update(dt: number) {
      if (toastTimer > 0 && (toastTimer -= dt) <= 0) toast.hidePopover();
      if (mode !== "manage") return;
      const r = state.restoring;
      if (r) {
        r.left -= dt;
        if (r.left <= 0) {
          state.ready[r.species]++;
          state.restoring = null;
          notify(`🦕 ${SPECIES[r.species].name}の復元が終わった！ 研究所の「区画に置く」から置こう`);
          save();
        }
      }
      state.incomeTimer += dt;
      if (state.incomeTimer >= INCOME.everySec) {
        state.incomeTimer -= INCOME.everySec;
        state.money += incomePerTick();
      }
      if ((labTimer -= dt) <= 0) {
        labTimer = 0.25;
        renderLab();
      }
      if ((saveTimer -= dt) <= 0) save();
    },
  };
}
