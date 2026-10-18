// 発掘の小さな遊び。地面のマス目を掘って、骨のかけらを掘り出す。
// - ブラシ: 土を1層ずつ。遅いが骨を割らない
// - つるはし: 土を2層まとめて。速いが、骨のすぐ上（残り2層以下）で使うと骨が割れる
// 骨の上の土が残り1層になると、骨がうっすら見える（ここからはブラシ、と分かるように）。
// 1回の発掘の骨は同じ1頭のものなので、となり合うマスにまとめて埋める（本物の発掘でも、1頭の骨はまとまって見つかることが多い）。
//
// 遊びの決まり（DigGame）と画面（openDig）を分けた。決まりは画面なしで動かせるので、ブラウザの JS から確かめやすい

import { DIG, DIG_COST, SPECIES_ECONOMY } from "../data/economy";
import { SPECIES, type SpeciesId } from "../dinos";
import { SPECIES_IDS } from "./save";
import { HABITATS } from "../data/habitats";
import { era } from "../zukan/html";

export type DigTool = "brush" | "pick";
export type DigCell = { layers: number; bone: boolean; state: "buried" | "found" | "cracked" };
export type DigResult = { species: SpeciesId; found: number; cracked: number };

// 発掘で出る種を、出やすさ（digWeight）で選ぶ
function pickSpecies(rand: () => number): SpeciesId {
  let r = rand();
  for (const id of SPECIES_IDS) {
    r -= SPECIES_ECONOMY[id].digWeight;
    if (r < 0) return id;
  }
  return SPECIES_IDS[0];
}

export class DigGame {
  readonly species: SpeciesId;
  readonly cells: DigCell[];
  energy: number = DIG.energy;

  constructor(rand: () => number = Math.random) {
    this.species = pickSpecies(rand);
    this.cells = Array.from({ length: DIG.cols * DIG.rows }, () => ({ layers: DIG.layers, bone: false, state: "buried" as const }));
    // 骨を、となり合うマスへ広げながら埋める（すでに埋めたマスのどれかの、空いているとなりを選ぶ）
    const count = DIG.bones.min + Math.floor(rand() * (DIG.bones.max - DIG.bones.min + 1));
    const placed = [Math.floor(rand() * this.cells.length)];
    while (placed.length < count) {
      const free = placed.flatMap((k) => this.neighbors(k)).filter((k) => !placed.includes(k));
      if (!free.length) break;
      placed.push(free[Math.floor(rand() * free.length)]);
    }
    for (const k of placed) this.cells[k].bone = true;
  }

  private neighbors(k: number): number[] {
    const x = k % DIG.cols;
    const y = Math.floor(k / DIG.cols);
    const out: number[] = [];
    if (x > 0) out.push(k - 1);
    if (x < DIG.cols - 1) out.push(k + 1);
    if (y > 0) out.push(k - DIG.cols);
    if (y < DIG.rows - 1) out.push(k + DIG.cols);
    return out;
  }

  get bones(): number {
    return this.cells.filter((c) => c.bone).length;
  }
  get found(): number {
    return this.cells.filter((c) => c.state === "found").length;
  }
  get cracked(): number {
    return this.cells.filter((c) => c.state === "cracked").length;
  }
  // 体力が尽きたか、骨を全部掘り出した（割った）ら終わり
  get finished(): boolean {
    return this.energy <= 0 || this.found + this.cracked === this.bones;
  }

  // 1回掘る。掘れなかった（もう掘り終わったマス・終わったあと）ときは "none" で、体力は減らない
  dig(k: number, tool: DigTool): "none" | "dug" | "found" | "cracked" {
    const c = this.cells[k];
    if (!c || this.finished || c.layers === 0) return "none";
    this.energy--;
    if (tool === "pick" && c.bone && c.layers <= 2) {
      c.layers = 0;
      c.state = "cracked";
      return "cracked";
    }
    c.layers = Math.max(0, c.layers - (tool === "pick" ? 2 : 1));
    if (c.layers === 0 && c.bone) {
      c.state = "found";
      return "found";
    }
    return "dug";
  }

  result(): DigResult {
    return { species: this.species, found: this.found, cracked: this.cracked };
  }
}

// 土の層の色（上から、表土・灰色の泥岩・砂岩）。ヘル・クリーク層は泥岩と砂岩が重なった地層で、化石は昔の川の砂の層からよく出る
const LAYER_CLASS = ["dig-open", "dig-l1", "dig-l2", "dig-l3"];

type DigOptions = {
  money: () => number;
  pay: (cost: number) => boolean;
  onFinish: (r: DigResult) => void;
};

// 発掘の画面を開く。最初に「始める」（お金を払う）→ 掘る → 結果 → 持ち帰る
export function createDigPanel(opts: DigOptions): { open(): void; readonly game: DigGame | null } {
  const dialog = document.createElement("dialog");
  dialog.id = "dig";
  dialog.className = "craft-panel";
  dialog.setAttribute("aria-label", "発掘");
  document.body.appendChild(dialog);
  let game: DigGame | null = null;
  let tool: DigTool = "pick";
  let message = "";
  // 始めた時刻。「始める」を押した指がそのまま下のマスを押してしまわないよう、少しの間はマスを掘らない（すばやい2回押し対策）
  let startedAt = 0;

  // 掘り出した分を持ち帰って閉じる。dialog の close の知らせはあとから届くので、それを待たずにここで済ませる
  // （待つと、すぐに次の発掘を開いたときに前の回が残っていた）
  function end() {
    if (game) opts.onFinish(game.result());
    game = null;
    dialog.close();
  }
  // Esc で閉じたときも、掘り出した分は持ち帰る
  dialog.addEventListener("close", () => {
    if (game) end();
  });

  function header(): string {
    return `<header class="cp-head"><h2>⛏ 発掘場</h2><button type="button" class="cp-close" aria-label="閉じる">✕</button></header>`;
  }

  function renderStart() {
    const can = opts.money() >= DIG_COST;
    dialog.innerHTML = `${header()}
      <p>川岸の崖に、<b>${HABITATS.hellCreek.name}</b>（${era(HABITATS.hellCreek.eraMa)}の地層）が見えている。恐竜の骨のかけらが眠っているかもしれない。</p>
      <ul class="dig-rules">
        <li>🖌 <b>ブラシ</b>: 土を1層ずつ。骨を割らない</li>
        <li>⛏ <b>つるはし</b>: 2層まとめて掘れる。でも骨のすぐ上で使うと、<b>骨が割れる</b></li>
        <li>骨がうっすら見えてきたら、ブラシに持ちかえよう。同じ恐竜の骨は、近くにまとまっていることが多い</li>
      </ul>
      <p class="cp-actions"><button type="button" class="cp-primary" ${can ? "" : "disabled"}>発掘を始める（💰${DIG_COST}）</button></p>
      ${can ? "" : `<p class="cp-warn">お金が足りない。恐竜を区画に置くと、少しずつお金が入る</p>`}`;
    dialog.querySelector<HTMLButtonElement>(".cp-primary")!.onclick = () => {
      if (!opts.pay(DIG_COST)) return;
      game = new DigGame();
      startedAt = performance.now();
      message = "どこを掘る？";
      renderGame();
    };
    bindClose();
  }

  function renderGame() {
    const g = game!;
    const cells = g.cells
      .map((c, k) => {
        // 骨の上の土が残り1層なら、骨がうっすら見える
        const peek = c.bone && c.layers === 1 ? " dig-peek" : "";
        const icon = c.state === "found" ? "🦴" : c.state === "cracked" ? "💥" : "";
        const label = c.state === "found" ? "骨" : c.state === "cracked" ? "割れた骨" : c.layers ? `土 ${c.layers}層` : "掘り終わり";
        return `<button type="button" class="dig-cell ${LAYER_CLASS[c.layers]}${peek}" data-k="${k}" aria-label="${label}">${icon}</button>`;
      })
      .join("");
    const done = g.finished;
    dialog.innerHTML = `${header()}
      <div class="dig-bar">
        <div class="dig-tools" role="group" aria-label="道具">
          <button type="button" data-tool="brush" aria-pressed="${tool === "brush"}">🖌 ブラシ</button>
          <button type="button" data-tool="pick" aria-pressed="${tool === "pick"}">⛏ つるはし</button>
        </div>
        <span class="dig-energy">体力 <b>${g.energy}</b></span>
      </div>
      <div class="dig-grid" style="--cols:${DIG.cols}">${cells}</div>
      <p class="dig-msg" aria-live="polite">${message}</p>
      ${
        done
          ? `<p class="dig-result">${resultText(g)}</p><p class="cp-actions"><button type="button" class="cp-primary">持ち帰る</button></p>`
          : `<p class="cp-actions"><button type="button" class="cp-secondary">切り上げて帰る</button></p>`
      }`;
    for (const b of dialog.querySelectorAll<HTMLButtonElement>("[data-tool]")) {
      b.onclick = () => {
        tool = b.dataset.tool as DigTool;
        renderGame();
      };
    }
    for (const b of dialog.querySelectorAll<HTMLButtonElement>(".dig-cell")) {
      b.onclick = () => {
        if (performance.now() - startedAt < 300) return;
        const ev = g.dig(Number(b.dataset.k), tool);
        if (ev === "none") return;
        message = { dug: "ザクッ", found: "骨のかけらが出てきた！", cracked: "あっ、骨が割れてしまった…" }[ev];
        renderGame();
      };
    }
    const endButton = dialog.querySelector<HTMLButtonElement>(".cp-primary, .cp-secondary");
    if (endButton) endButton.onclick = end;
    bindClose();
  }

  function resultText(g: DigGame): string {
    const name = SPECIES[g.species].name;
    if (g.found === 0 && g.cracked === 0) return "今回は骨が見つからなかった。";
    return `<b>${name}</b>の骨のかけらを <b>${g.found}個</b> 掘り出した！` + (g.cracked ? `（${g.cracked}個 割れてしまった）` : "");
  }

  function bindClose() {
    dialog.querySelector<HTMLButtonElement>(".cp-close")!.onclick = end;
  }

  return {
    open() {
      if (!game) renderStart();
      else renderGame();
      if (!dialog.open) dialog.showModal();
    },
    get game() {
      return game;
    },
  };
}
