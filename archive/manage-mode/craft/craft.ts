// 経営モード（化石を掘る → 研究する → 復元する → パークに放す → お金が入る）と、「自由に作る」との切り替え。
// main.ts とは World（下の型）だけでつながる。main.ts の変更を小さくし、ほかの作業（時間帯・歩くモード）とぶつかりにくくするため。
// 数字は全部 data/economy.ts（仮）。遊び方とデータの形は docs/craft.md

import "./craft.css";
import * as THREE from "three";
import type { Clock } from "../clock";
import {
  DAILY_FREE_DIGS, FENCE_COST, FENCE_REFUND, GUESTS, LOOKOUT_COST, LOOKOUT_REFUND, MARKET, MUSEUM_BONE_PRICE, PATH_COST, PATH_REFUND, PLANT,
  SPECIES_ECONOMY,
} from "../data/economy";
import { SPECIES, type Dino, type SpeciesId } from "../dinos";
import type { FenceSystem } from "../fences";
import type { Cell } from "../grid";
import type { Flora, PlantableKind } from "../flora";
import type { Quality } from "../quality";
import { isDinoTool, setHintExtra, setToolInfo, setToolsVisible, type Tool } from "../ui";
import { FIELDS, fieldTitle, inField, notInFieldShort, notInFieldText, speciesEra } from "../data/field";
import { FIELD_IDS, chooseField, currentFieldId } from "../world/fields";
import type { Zukan } from "../zukan/zukan";
import { createDigPanel, type DigResult } from "./dig";
import { DIG_SITE, createDigSite } from "./digsite";
import { createGuests, type GuestResult } from "./guests";
import { cycleOf, historyUpTo, priceAt } from "./market";
import { createPark } from "./park";
import {
  SPECIES_IDS, clearManageState, loadManageState, loadMode, newManageState, saveManageState, saveMode,
  type ManageState, type Mode,
} from "./save";

// main.ts が用意する、パークを動かすための窓口
export type World = {
  scene: THREE.Scene;
  camera: THREE.Camera; // お客さんの頭の上の文字（HTML）を、画面のどこに出すかの計算に使う
  fences: FenceSystem;
  dinos: Dino[];
  flora: Flora;
  zukan: Zukan;
  quality: Quality; // 画質の自動調整（メニューで「自動」と「いつも最高」を切り替える）
  clock: Clock; // ゲームの時計。化石市場の値段は、この時計の午前・午後で変わる
  addFence(key: string): void; // 柵を置いて、まわりの植物を取り除く（区画の数え直しはしない）
  spawn(species: SpeciesId, i: number, j: number): Promise<void>;
  clear(): void; // 柵と恐竜を全部片づける
  buildFreeLayout(): void; // 「自由に作る」の最初の区画と恐竜
  selectTool(t: Tool): void;
  refresh(): void; // 区画を数え直して、左上の状態を書き直す
  genki(d: Dino): number; // 恐竜の元気（0〜1。genki.ts）。元気の無い恐竜を見たお客さんは、がっかりする
};

export type Craft = ReturnType<typeof createCraft>;

const SAVE_EVERY = 5; // 秒。恐竜は歩き回るので、何も操作しなくても時々保存する
const yen = (n: number) => `💰${n.toLocaleString("ja-JP")}`;
// 端末の今日の日付（"2026-10-22"）。「今日の発掘」に使う。toISOString は世界標準時なので、日本の朝9時前は前の日になってしまう
function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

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

  // --- 道・観察台・ゲートと、お客さん（2026-10-26。docs/guests.md）。お金は入場料とお土産で入る
  const park = createPark(world.scene, world.flora);
  // この1分に入ったお金（左上に「この1分 +…」と出す。どのくらい入っているかを見せるため）
  const earned: { t: number; yen: number }[] = [];
  let elapsed = 0;
  function earn(n: number) {
    state.money += n;
    earned.push({ t: elapsed, yen: n });
  }
  // 最近帰ったお客さんの声（新しい順に5人。左上と「🎟 お客さん」の画面に出す）
  const voices: GuestResult[] = [];
  const guests = createGuests({
    scene: world.scene,
    camera: world.camera,
    park,
    flora: world.flora,
    dinos: world.dinos,
    genki: (d) => world.genki(d),
    onEnter(at) {
      earn(GUESTS.fee);
      state.visitors++;
      guests.float(`+💰${GUESTS.fee}`, at, "money");
    },
    onLeave(r, at) {
      earn(r.shop);
      state.rep += (r.satisfaction - state.rep) * GUESTS.repFollow;
      voices.unshift(r);
      voices.length = Math.min(voices.length, 5);
      guests.float(`${r.face} +💰${r.shop}`, at, "money");
    },
  });
  // 次のお客さんが来るまでの進み（1 になったら1人来る）。0.5 から始めるのは、開いてすぐに1人目が来るのを見せるため
  let arrival = 0.5;
  // 道から見える恐竜の種（来る人数に使う）。恐竜は歩くので、2秒ごとに数え直す
  let visibleSpecies = new Set<SpeciesId>();
  let visibleTimer = 0;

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
  // 化石市場のボタンは道具の列に足さず、研究所の中に置く（スマホの幅では、道具の列がこれ以上増えると3段になるため）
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
    freeToday: () => freeToday(),
    useFree: () => useFree(),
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

  const market = document.createElement("dialog");
  market.id = "market";
  market.className = "craft-panel";
  market.setAttribute("aria-label", "化石市場");
  document.body.appendChild(market);
  market.addEventListener("click", (e) => {
    if (e.target === market) market.close();
  });

  const menu = document.createElement("dialog");
  menu.id = "craft-menu";
  menu.className = "craft-panel";
  menu.setAttribute("aria-label", "メニュー");
  document.body.appendChild(menu);
  menu.addEventListener("click", (e) => {
    if (e.target === menu) menu.close();
  });

  const guestPanel = document.createElement("dialog");
  guestPanel.id = "guest-panel";
  guestPanel.className = "craft-panel";
  guestPanel.setAttribute("aria-label", "お客さん");
  document.body.appendChild(guestPanel);
  guestPanel.addEventListener("click", (e) => {
    if (e.target === guestPanel) guestPanel.close();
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
    // 研究に要る数までは研究に使い、超えた分（研究が終わった種の骨はぜんぶ）は売る。はずれの骨を無駄にしないため。
    // 売り先は博物館と化石市場の高い方（sellPrice）。市場が跳ね上がっている時に掘ると得をするので、掘る理由が1つ増える
    const keep = researched(r.species) ? 0 : Math.max(0, Math.min(r.found, need - state.fossils[r.species]));
    const sold = r.found - keep;
    const price = sellPrice(r.species);
    state.money += sold * price.yen;
    const soldText = sold ? `（${sold}個は${price.where}へ 💰+${sold * price.yen}）` : "";
    if (gainFossils(r.species, keep)) {
      notify(`🎉 ${name}の研究が終わった！ 図鑑が読めるようになり、研究所で復元できる${soldText}`);
    } else if (keep) {
      notify(`🦴 ${name}の化石 +${keep}${soldText}`);
    } else if (sold) {
      notify(`${price.where === "博物館" ? "🏛" : "🏪"} ${name}の研究は終わっているので、骨${sold}個を${price.where}に売った 💰+${sold * price.yen}`);
    }
    save();
    world.refresh();
  }
  const researched = (id: SpeciesId) => state.researched.includes(id);

  // 化石を持ち物に足す（発掘と、化石市場で買ったとき）。研究に要る数に届いたら研究を終わらせ、true を返す
  function gainFossils(id: SpeciesId, n: number): boolean {
    state.fossils[id] += n;
    if (researched(id) || state.fossils[id] < SPECIES_ECONOMY[id].research) return false;
    state.researched.push(id);
    return true;
  }

  // --- 今日の発掘（端末の日付で1日 DAILY_FREE_DIGS 回、無料）
  function freeToday(): boolean {
    const used = state.freeDig.date === today() ? state.freeDig.used : 0;
    return mode === "manage" && used < DAILY_FREE_DIGS;
  }
  function useFree() {
    const d = today();
    state.freeDig = { date: d, used: (state.freeDig.date === d ? state.freeDig.used : 0) + 1 };
    save();
    refreshDigButton();
  }

  // --- 化石市場（値動きは market.ts、数字は economy.ts の MARKET）
  const marketPrice = (id: SpeciesId) => priceAt(state.market.seed, state.market.half, id);
  // 骨を売るときの値段と売り先。博物館はいつでも同じ値段で買うので、お店の方が安いときは博物館に売る
  function sellPrice(id: SpeciesId): { yen: number; where: "化石市場" | "博物館" } {
    const shop = marketPrice(id).sell;
    return shop > MUSEUM_BONE_PRICE ? { yen: shop, where: "化石市場" } : { yen: MUSEUM_BONE_PRICE, where: "博物館" };
  }
  // 売れる骨の数。研究が終わった種だけ（研究の途中の骨を売ると研究が戻ってしまい、子どもが迷うため。博物館と同じ決まり）
  const sellable = (id: SpeciesId) => (researched(id) ? state.fossils[id] : 0);
  const stockLeft = (id: SpeciesId) => Math.max(0, MARKET.stock - state.market.bought[id]);

  function buyBone(id: SpeciesId) {
    const p = marketPrice(id);
    if (stockLeft(id) <= 0 || !spend(p.buy)) return;
    state.market.bought[id]++;
    if (gainFossils(id, 1)) notify(`🎉 ${SPECIES[id].name}の研究が終わった！ 図鑑が読めるようになり、研究所で復元できる`);
    save();
    renderMarket();
    world.refresh();
  }
  function sellBone(id: SpeciesId) {
    if (sellable(id) <= 0) return;
    state.fossils[id]--;
    state.money += sellPrice(id).yen;
    save();
    renderMarket();
    world.refresh();
  }

  // ゲームの時計が 0時・12時をまたいだら、市場の値段を次へ進める（毎フレーム呼ぶ）。
  // 時間帯のボタンで早回ししたときも、時計がまたげば進む（ゲームの中で時間が過ぎた、とみなす）
  function tickMarket() {
    const pm = world.clock.hours >= 12;
    const m = state.market;
    if (m.pm === null) m.pm = pm;
    if (m.pm === pm) return;
    m.pm = pm;
    m.half++;
    for (const id of SPECIES_IDS) m.bought[id] = 0;
    save();
  }

  function marketHtml(): string {
    const { slot } = cycleOf(state.market.half);
    const left = MARKET.cycleHalves - slot - 1;
    const pm = world.clock.hours >= 12;
    const rows = SPECIES_IDS.map((id) => {
      const e = SPECIES_ECONOMY[id];
      const known = researched(id);
      const p = marketPrice(id);
      const sp = sellPrice(id);
      const hist = historyUpTo(state.market.seed, state.market.half, id);
      // 値段の動きの棒グラフ。高さは倍率（3倍で一番上）、点線が「ふつう」（倍率 1）。先の値段は「？」
      const bars = Array.from({ length: MARKET.cycleHalves }, (_, k) => {
        const h = hist[k];
        if (!h) return `<span class="mk-bar future" aria-hidden="true">？</span>`;
        const pct = Math.min(100, Math.round((h.mult / 3) * 100));
        return `<span class="mk-bar${k === slot ? " now" : ""}" title="買う ${yen(h.buy)}・売る ${yen(Math.max(h.sell, MUSEUM_BONE_PRICE))}"><i style="height:${pct}%"></i></span>`;
      }).join("");
      const canBuy = stockLeft(id) > 0 && state.money >= p.buy;
      const n = sellable(id);
      return `<li class="mk-row">
        <h3>${SPECIES[id].name} <small>${known ? `研究ずみ ✓・化石 ${state.fossils[id]}個` : `研究 ${state.fossils[id]} / ${e.research}`}</small></h3>
        <div class="mk-chart" role="img" aria-label="この${MARKET.cycleHalves}回の値段の動き">${bars}</div>
        <div class="mk-trade">
          <button type="button" data-buy="${id}" ${canBuy ? "" : "disabled"}>買う ${yen(p.buy)}</button>
          <small>${stockLeft(id) ? `この${pm ? "午後" : "午前"}あと${stockLeft(id)}個` : "売り切れ"}</small>
          <button type="button" data-sell="${id}" ${n ? "" : "disabled"}>売る ${yen(sp.yen)}</button>
          <small>${known ? (n ? sp.where : "骨が無い") : "研究が終わると売れる"}</small>
        </div>
      </li>`;
    }).join("");
    return `<header class="cp-head"><h2>🏪 化石市場</h2><button type="button" class="cp-close" aria-label="閉じる">✕</button></header>
      <p class="lab-lead">骨のかけらを1個ずつ買える・売れる。値段は<b>午前と午後</b>に変わる（次は${pm ? "夜中の0時" : "昼の12時"}）。
        値段の動き方には「型」がいくつかある（ずっと下がる・急に跳ね上がる…）。どの型かは書いていないので、動きから読もう。
        型が入れかわるまで あと <b>${left}回</b>。 ${yen(state.money)}</p>
      <ul class="lab-list">${rows}</ul>
      <p class="lab-foot">※ お店で買うより、掘る方が安い。売るときは、博物館（いつでも ${yen(MUSEUM_BONE_PRICE)}）とお店の高い方に売る。
        買える数は、午前・午後ごとに1種類 ${MARKET.stock}個まで</p>`;
  }

  let lastMarket = "";
  function renderMarket() {
    if (!market.open) return;
    const html = marketHtml();
    if (html === lastMarket) return;
    lastMarket = html;
    market.innerHTML = html;
    market.querySelector<HTMLButtonElement>(".cp-close")!.onclick = () => market.close();
    for (const b of market.querySelectorAll<HTMLButtonElement>("[data-buy]")) b.onclick = () => buyBone(b.dataset.buy as SpeciesId);
    for (const b of market.querySelectorAll<HTMLButtonElement>("[data-sell]")) b.onclick = () => sellBone(b.dataset.sell as SpeciesId);
  }
  function openMarket() {
    lastMarket = "";
    if (lab.open) lab.close();
    if (!market.open) market.showModal();
    renderMarket();
  }

  // --- 復元
  function startRestore(id: SpeciesId) {
    if (state.restoring || !researched(id)) return;
    if (!spend(SPECIES_ECONOMY[id].restoreCost)) return;
    state.restoring = { species: id, left: SPECIES_ECONOMY[id].restoreSec };
    save();
    renderLab();
    world.refresh();
  }

  // 恐竜を放す道具を選ぶ（経営では、復元が終わった恐竜がいるときだけ）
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
      // 研究が終わったあとに骨を売っても、研究は戻らないので満タンのまま
      const pct = known ? 100 : Math.min(100, Math.round((have / e.research) * 100));
      let action: string;
      const r = state.restoring;
      if (!known) {
        action = `<p class="lab-note">化石をあと <b>${Math.max(0, e.research - have)}個</b> 集めると研究が終わる</p>`;
      } else if (!inField(id)) {
        // 研究は図鑑のため。このフィールドの生き物ではないので、復元しない（復元しても放せないため）
        action = `<p class="lab-note">🗺 ${notInFieldText(id)}。研究は図鑑で読める</p>`;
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
        ? `<p class="cp-actions"><button type="button" class="cp-primary" data-place="${id}">🦕 パークに放す（${state.ready[id]}頭）</button></p>`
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
        このパークのフィールドは ${fieldTitle()}。復元して放せるのは、この時代に生きていた生き物だけ（世界中のどこの生き物でもよい）。
        ${yen(state.money)}</p>
      <p class="cp-actions"><button type="button" data-market>🏪 化石市場（骨を買う・売る）</button></p>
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
    lab.querySelector<HTMLButtonElement>("[data-market]")!.onclick = () => openMarket();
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

  // メニューのフィールドのボタンに添える、景色のひとこと
  const FIELD_NOTES: Record<(typeof FIELD_IDS)[number], string> = {
    maastrichtian: "川と森と沼の、湿った低地（ヘル・クリーク層）",
    rhaetian: "赤い砂と泥の、乾いた季節のある平原（ゴースト・ランチ）",
  };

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
    // フィールドを変えると、地形・植物・恐竜を作り直すので、ページを読み込み直す（経営のパークはフィールドごとに別に保存してある）
    for (const b of menu.querySelectorAll<HTMLButtonElement>("[data-field]")) {
      b.onclick = () => {
        if (b.dataset.field !== currentFieldId()) chooseField(b.dataset.field as (typeof FIELD_IDS)[number]);
        else menu.close();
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
    state.plants = world.flora.plantedList();
    state.paths = [...park.paths];
    state.lookouts = [...park.lookouts];
    // 切った所（state.cuts）は、切ったときに足していく（recordCut）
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
    // 植えた植物は、柵のあとに植える（柵を置くと、まわりの植物が片づけられるため）
    for (const p of state.plants) world.flora.plant(p.kind, p.x, p.z);
    // 切った植物は、植えたあとに切る（植えた木を切ったことも残るように）
    for (const c of state.cuts) world.flora.cutAt(c.x, c.z);
    // 道と観察台は、植物のあとに（道の上に生えた植物を取り除くため）
    park.load(state.paths, state.lookouts);
    world.refresh();
    const list = state.dinos;
    for (const d of list) spawnTracked(d.species, d.i, d.j);
  }

  // 今日の無料の発掘が残っていたら、発掘のボタンに 🎁 を付ける（日付が変わったときにも付くよう、update からも呼ぶ）
  function refreshDigButton() {
    const label = freeToday() ? "⛏ 発掘🎁" : "⛏ 発掘";
    if (digButton.textContent !== label) digButton.textContent = label;
  }

  function applyMode() {
    for (const b of [digButton, labButton]) b.hidden = mode !== "manage";
    refreshDigButton();
    site.visible = mode === "manage";
    // 道・ゲート・お客さんは経営だけ（自由に作るにはお金が無いので）
    park.setVisible(mode === "manage");
    guests.setVisible(mode === "manage");
    guests.clear();
    // 経営では、恐竜は研究所で復元してから置くので、恐竜を直接置くボタンは出さない。
    // 翼竜（プテラノドン）はまだ経営（発掘・研究・復元）に入れていないので、自由に作るときだけ置ける（docs/pteranodon.md）
    // 経営はサファリ形式（2026-10-25）なので、柵の道具は出さない（自由に作るでは、試す用に残す）。
    // 恐竜のカードは全部の種を出し、放せない種は理由つきで押せなくする（setToolInfo）
    setToolsVisible(mode === "manage" ? ["view", "plant", "cut", "path", "lookout", "unbuild", ...SPECIES_IDS] : ["view", "fence", "erase", "plant", "cut", ...SPECIES_IDS, "pteranodon"]);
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
    voices.length = 0;
    state = newManageState();
    build();
    save();
    applyMode();
    notify("最初からやり直した");
  }

  // --- お客さん
  // 評判（★1〜5）
  const stars = () => {
    const n = Math.max(1, Math.min(5, Math.round(state.rep * 5)));
    return "★".repeat(n) + "☆".repeat(5 - n);
  };
  // 1分に来る人数と、その内訳（「🎟 お客さん」の画面に出す。道を引くと増える、が数で分かるように）
  function arrivals() {
    const paths = park.connectedPaths();
    const lookouts = park.connectedLookouts();
    // 最初からある道（11マス）より伸ばした分だけを数える
    const extraPath = Math.max(0, paths - 11);
    const parts = {
      base: GUESTS.base,
      path: Math.floor(extraPath / 10) * GUESTS.perTenPath,
      lookout: lookouts * GUESTS.perLookout,
      species: visibleSpecies.size * GUESTS.perSpecies,
    };
    const mult = GUESTS.repMult.min + (GUESTS.repMult.max - GUESTS.repMult.min) * state.rep;
    const perMin = (parts.base + parts.path + parts.lookout + parts.species) * mult;
    const C = GUESTS.capacity;
    const cap = Math.min(C.max, Math.floor(C.base + paths * C.perPath + lookouts * C.perLookout));
    return { parts, mult, perMin, cap };
  }
  function countVisible() {
    visibleSpecies = new Set(world.dinos.filter((d) => park.canSeeFromPark(d.object.position.x, d.object.position.z)).map((d) => d.species));
  }
  const earnedLastMinute = () => earned.reduce((sum, e) => sum + e.yen, 0);

  function guestPanelHtml(): string {
    const a = arrivals();
    const row = (label: string, n: number) => (n ? `<li>${label} <b>+${Number(n.toFixed(1))}</b></li>` : "");
    const list = voices.length
      ? voices.map((r) => `<li>${r.face} 「${r.voice}」 <small>満足 ${Math.round(r.satisfaction * 100)}%・お土産 ${yen(r.shop)}</small></li>`).join("")
      : `<li><small>まだ帰ったお客さんはいない</small></li>`;
    return `<header class="cp-head"><h2>🎟 お客さん</h2><button type="button" class="cp-close" aria-label="閉じる">✕</button></header>
      <p class="lab-lead">お客さんは入口から来て、道を歩いて恐竜を見る。入るときに<b>入場料 ${yen(GUESTS.fee)}</b>、
        帰るときに、満足したぶん<b>お土産（${yen(Math.round(GUESTS.shopMax * GUESTS.satisfaction.base))}〜${yen(GUESTS.shopMax)}）</b>を買う。</p>
      <h3>今の様子</h3>
      <p class="lab-note">パークにいる <b>${guests.count}人</b>（${a.cap}人まで）・これまでに ${state.visitors.toLocaleString("ja-JP")}人・評判 <b>${stars()}</b>・この1分 ${yen(earnedLastMinute())}</p>
      <h3>1分に来る人数: 約 ${a.perMin.toFixed(1)}人</h3>
      <ul class="gp-list">
        <li>はじめから <b>+${a.parts.base}</b></li>
        ${row("🛤 道を伸ばした（10マスごと）", a.parts.path)}
        ${row("🔭 観察台", a.parts.lookout)}
        ${row(`🦕 道から見える恐竜（${visibleSpecies.size}種類）`, a.parts.species)}
        <li>× 評判 ${stars()} <b>×${a.mult.toFixed(2)}</b></li>
      </ul>
      <h3>お客さんの声（最近帰った人）</h3>
      <ul class="gp-list">${list}</ul>
      <p class="lab-foot">※ 満足が大きくなるのは: いろいろな種類を見る・めずらしい恐竜・水を飲む／食べるところ・近くで見る。
        元気の無い恐竜（😢）を見ると、がっかりする。道を恐竜の近くまで伸ばす・観察台を建てる・じゃまな木を 🪓 切ると、よく見える</p>`;
  }
  let lastGuest = "";
  function renderGuestPanel() {
    if (!guestPanel.open) return;
    const html = guestPanelHtml();
    if (html === lastGuest) return;
    lastGuest = html;
    guestPanel.innerHTML = html;
    guestPanel.querySelector<HTMLButtonElement>(".cp-close")!.onclick = () => guestPanel.close();
  }
  function openGuestPanel() {
    lastGuest = "";
    if (!guestPanel.open) guestPanel.showModal();
    renderGuestPanel();
  }

  // 道をなぞっている間の「引けない理由」の知らせ。なぞるとマスごとに呼ばれるので、同じ文は 2秒に1回まで
  let hintText = "";
  let hintAt = -Infinity;
  function hint(text: string) {
    if (text === hintText && elapsed - hintAt < 2) return;
    hintText = text;
    hintAt = elapsed;
    notify(text);
  }

  // 次に何をすればよいか（子どもも迷わないように、いつも1つだけ出す）
  function nextGoal(): string {
    const anyResearched = state.researched.length > 0;
    // 放せるのは、このフィールドの種だけ（前の保存に、ほかの地層の種が残っていることがある）
    const readyTotal = SPECIES_IDS.reduce((n, id) => n + (inField(id) ? state.ready[id] : 0), 0);
    if (!anyResearched) {
      const id = SPECIES_IDS.reduce((a, b) => (state.fossils[a] / SPECIES_ECONOMY[a].research >= state.fossils[b] / SPECIES_ECONOMY[b].research ? a : b));
      const left = SPECIES_ECONOMY[id].research - state.fossils[id];
      return state.digs === 0 ? "⛏ 発掘で化石を集めよう" : `⛏ 発掘を続けよう（${state.fossils[id] ? SPECIES[id].name : "1種類"}の研究まで化石あと${left}個）`;
    }
    if (readyTotal > 0) {
      return "🦕 恐竜のボタンから、復元した恐竜をパークに放そう（水辺の近くがよい）";
    }
    if (state.restoring) return "復元が終わるまで待とう（その間に植物を植えて、放す所を整えられる）";
    if (world.dinos.length === 0) return "🧪 研究所で恐竜を復元しよう";
    if (!world.dinos.some((d) => park.canSeeFromPark(d.object.position.x, d.object.position.z))) {
      return "🛠 作る →「🛤 道」で、恐竜の近くまで道を伸ばそう（お客さんが恐竜を見られる）";
    }
    if (world.dinos.some((d) => world.genki(d) < GUESTS.satisfaction.sadGenki)) {
      return "元気の無い恐竜（😢）をクリックして、足りないものを見よう（見たお客さんががっかりする）";
    }
    if (!park.connectedLookouts()) return "🛠 作る →「🔭 観察台」を道のとなりに建てると、遠くまで見えて、お客さんが増える";
    return "入口のゲートをクリックすると、お客さんの声が聞ける。恐竜の種類を増やすと、もっと喜ぶ";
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
    if (tool === "path") return `\n1マス ${yen(PATH_COST)}（取り除くと ${yen(PATH_REFUND)} 戻る）`;
    if (tool === "lookout") return `\n1つ ${yen(LOOKOUT_COST)}（取り除くと ${yen(LOOKOUT_REFUND)} 戻る）`;
    if (tool === "unbuild") return `\n道は ${yen(PATH_REFUND)}・観察台は ${yen(LOOKOUT_REFUND)} 戻る`;
    if (tool === "plant") return `\n値段は下の列（シダ1本 ${yen(PLANT.fern.cost)}・ソテツ ${yen(PLANT.cycad.cost)}・針葉樹 ${yen(PLANT.conifer.cost)}）`;
    if (isDinoTool(tool)) return `\n復元した${SPECIES[tool].name}: あと${state.ready[tool]}頭`;
    return "";
  });

  // 恐竜のカードに出す一言と、押せるか（ui.ts）。経営では、このフィールドの種で、復元が終わった恐竜だけを放せる
  setToolInfo((tool) => {
    if (!isDinoTool(tool) && tool !== "pteranodon") return {};
    if (mode === "free") return { note: speciesEra(tool) };
    if (tool === "pteranodon" || !inField(tool)) return { disabled: true, note: notInFieldShort(tool), title: notInFieldText(tool) };
    if (state.ready[tool] > 0) return { note: `放せる: ${state.ready[tool]}頭` };
    return { disabled: true, note: researched(tool) ? "🧪 研究所で復元すると放せる" : "⛏ 化石を集めて研究すると、復元できる" };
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
    openMarket,
    startRestore,
    buyBone,
    sellBone,
    sellPrice,
    freeToday,
    notify,

    // 左上の状態に足す行
    statusText(): string {
      if (mode === "free") return "🛠 自由に作る\n";
      const r = state.restoring;
      const ready = SPECIES_IDS.filter((id) => state.ready[id] && inField(id)).map((id) => `${SPECIES[id].name} ${state.ready[id]}頭`).join("・");
      const last = earnedLastMinute();
      const voice = voices[0];
      // 化石の数は研究所で見られるので、左上には出さない（種が増えるたびに長くなったため。2026-10-25）
      // お金の行に「この1分」に入った額、次にお客さんと評判、その次に最後に帰ったお客さんの声（なぜお金が入ったかが分かるように）
      return (
        `${yen(state.money)}${last ? `（この1分 +${last.toLocaleString("ja-JP")}）` : ""}\n` +
        `🎟 お客さん ${guests.count}人・評判 ${stars()}\n` +
        (voice ? `💬「${voice.voice}」${voice.face} +💰${voice.shop}\n` : "") +
        (r ? `🧬 復元中: ${SPECIES[r.species].name} 残り${Math.ceil(r.left)}秒\n` : "") +
        (ready ? `🦕 放せる: ${ready}\n` : "") +
        (freeToday() ? "🎁 今日の発掘: 1回 無料\n" : "") +
        `👉 ${nextGoal()}\n`
      );
    },

    // 植物を切った所を覚える（保存して、次に開いたときも切ったままにする）
    recordCut(x: number, z: number) {
      if (mode !== "manage") return;
      // 位置は切った植物の位置そのまま（丸めると、読み込むときに同じ植物が見つからないため）
      state.cuts.push({ x, z });
      save();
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
    // 植物を n 本植える。お金が足りなければ植えない（false）。checkOnly なら、足りるかだけを見て払わない
    payPlants(kind: PlantableKind, n: number, checkOnly = false): boolean {
      if (mode === "free" || n === 0) return true;
      const cost = n * PLANT[kind].cost;
      if (checkOnly ? state.money < cost : !spend(cost)) {
        notify(`お金が足りない（${n}本で ${yen(cost)}、持っているのは ${yen(state.money)}）`);
        return false;
      }
      return true;
    },
    // お客さんがこの恐竜をどう思うか（恐竜の様子のカードに出す）。自由に作るではお客さんがいないので null
    guestNote(d: Dino, genki: number): string | null {
      if (mode !== "manage") return null;
      if (genki < GUESTS.satisfaction.sadGenki) return "😞 がっかりする<small>元気の無い恐竜を見ると、満足が下がる</small>";
      return park.canSeeFromPark(d.object.position.x, d.object.position.z)
        ? `😊 見ると喜ぶ<small>道から見える所にいる（見どころ +${Math.round(SPECIES_ECONOMY[d.species].appeal * 100)}%）</small>`
        : `👀 まだ見えない<small>道から遠い（${GUESTS.viewPath}m より先）。道を近くまで伸ばすか、観察台を建てよう</small>`;
    },

    // 道を1マス引く（なぞったマスごとに呼ぶ）。"ok" 引いた・"skip" 引かなくてよい（もう道・引けない所）・"stop" お金が足りない
    paintPath(c: Cell): "ok" | "skip" | "stop" {
      if (mode !== "manage") return "skip";
      const why = park.pathProblem(c);
      if (why !== null) {
        if (why) hint(why);
        return "skip";
      }
      if (!spend(PATH_COST)) {
        hint(`お金が足りない（道1マス ${yen(PATH_COST)}）`);
        return "stop";
      }
      park.addPath(c);
      return "ok";
    },
    placeLookout(c: Cell) {
      if (mode !== "manage") return;
      const why = park.lookoutProblem(c);
      if (why) return notify(why);
      if (!spend(LOOKOUT_COST)) return notify(`お金が足りない（観察台 ${yen(LOOKOUT_COST)}、持っているのは ${yen(state.money)}）`);
      park.addLookout(c);
      notify("🔭 観察台を建てた！ お客さんが寄って、遠くまで見る");
      save();
    },
    unbuildAt(c: Cell) {
      if (mode !== "manage") return;
      const r = park.remove(c);
      if (r === "path") state.money += PATH_REFUND;
      else if (r === "lookout") state.money += LOOKOUT_REFUND;
      else return notify(r);
      save();
    },
    // 道具の印の色（緑: できる・赤: できない）
    canBuild(tool: "path" | "lookout" | "unbuild", c: Cell): boolean {
      if (tool === "path") return !park.pathProblem(c);
      if (tool === "lookout") return !park.lookoutProblem(c);
      return park.paths.has(`${c.i},${c.j}`) || park.lookouts.has(`${c.i},${c.j}`);
    },
    park,
    guests,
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
      if (mode !== "manage") return false;
      // 入口のゲートをクリックしたら、お客さんの様子
      if (raycaster.intersectObject(park.gate, true).length) {
        openGuestPanel();
        return true;
      }
      if (!raycaster.intersectObject(site, true).length) return false;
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
          notify(`🦕 ${SPECIES[r.species].name}の復元が終わった！ 「🦕 恐竜」のボタンから、パークに放そう`);
          save();
        }
      }
      // お客さん: 来る人数の速さで「次の1人」が進み、いっぱいでなければ1人入る
      elapsed += dt;
      while (earned.length && earned[0].t < elapsed - 60) earned.shift();
      if ((visibleTimer -= dt) <= 0) {
        visibleTimer = 2;
        countVisible();
      }
      const a = arrivals();
      arrival = Math.min(1, arrival + (dt * a.perMin) / 60);
      if (arrival >= 1 && guests.count < a.cap) {
        arrival = 0;
        guests.spawn();
      }
      guests.update(dt);
      tickMarket();
      if ((labTimer -= dt) <= 0) {
        labTimer = 0.25;
        renderLab();
        renderMarket();
        renderGuestPanel();
        refreshDigButton();
      }
      if ((saveTimer -= dt) <= 0) save();
    },
  };
}
