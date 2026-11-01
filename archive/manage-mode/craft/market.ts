// お店（NPC）の化石市場の値動き。あつ森のカブのように、隠れた「型」のどれかで、午前・午後ごとの値段が決まる。
// - 下がり続ける（fall）: 少しずつ安くなる。研究のために買うなら、待つほど得
// - 大きく跳ね上がる（bigSpike）: しばらく下がったあと、急に 3〜5倍の山が1回来る。安いうちに買って山で売ると、もうかる
// - 小さく跳ね上がる（smallSpike）: 同じように上がるが、山は 2倍まで。買った値段（80）より高くは売れない
// - でたらめ（random）: 高い・安いを行ったり来たり
//
// 値段は「保存の種（seed）・何回目の午前午後か（half）・種」から毎回同じに計算する（純粋な関数）。
// 値段の表を保存しなくてよく、読み込み直しても値段が変わらない。画面なしで動かせるので、ブラウザの JS から確かめやすい。
// 数字は data/economy.ts の MARKET（仮）

import { MARKET } from "../data/economy";
import type { SpeciesId } from "../dinos";

export type MarketPattern = keyof typeof MARKET.patterns;

// 子どもにも分かる型の名前（画面では型は見せない。docs と、確かめるとき用）
export const PATTERN_NAMES: Record<MarketPattern, string> = {
  fall: "下がり続ける",
  bigSpike: "大きく跳ね上がる",
  smallSpike: "小さく跳ね上がる",
  random: "でたらめ",
};

// 文字から数を作る（種の名前を数にする）。種の並び順で決めると、種を足したときに値段が全部変わってしまうため
function hash(text: string): number {
  let h = 2166136261;
  for (let k = 0; k < text.length; k++) {
    h ^= text.charCodeAt(k);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// 同じ種からは同じ並びが出る乱数（mulberry32）。Math.random は毎回変わるので使えない
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const between = (rand: () => number, min: number, max: number) => min + rand() * (max - min);

// 型が続く1回分（cycle）の中の、どの午前午後か
export function cycleOf(half: number) {
  return { cycle: Math.floor(half / MARKET.cycleHalves), slot: half % MARKET.cycleHalves };
}

// その回（cycle）の、その種の型と、午前午後ごとの倍率
export function marketCycle(seed: number, cycle: number, species: SpeciesId): { pattern: MarketPattern; mults: number[] } {
  const rand = seeded(hash(`${seed}:${cycle}:${species}`));
  const n = MARKET.cycleHalves;

  let r = rand();
  let pattern: MarketPattern = "random";
  for (const [p, w] of Object.entries(MARKET.patterns) as [MarketPattern, number][]) {
    r -= w;
    if (r < 0) {
      pattern = p;
      break;
    }
  }

  // 少しずつ下がる並び。fall の全体と、跳ね上がる前後に使う
  const falling = (count: number, start: number) => {
    const out: number[] = [];
    let m = start;
    for (let k = 0; k < count; k++) {
      out.push(m);
      m -= between(rand, 0.03, 0.06);
    }
    return out;
  };

  let mults: number[];
  if (pattern === "fall") {
    mults = falling(n, between(rand, 0.85, 0.95));
  } else if (pattern === "random") {
    // 高い時期と安い時期を、2回に1回くらいで入れかえる
    mults = [];
    let high = rand() < 0.5;
    for (let k = 0; k < n; k++) {
      mults.push(high ? between(rand, 0.9, 1.4) : between(rand, 0.6, 0.85));
      if (rand() < 0.5) high = !high;
    }
  } else {
    // 跳ね上がりは、早くても2回目（slot 1）から。最初の1回は必ず山の前なので、安いうちに買う機会がある
    const start = 1 + Math.floor(rand() * 4);
    const spike =
      pattern === "bigSpike"
        ? [between(rand, 0.9, 1.4), between(rand, 1.4, 2.0), between(rand, MARKET.bigPeak.min, MARKET.bigPeak.max), between(rand, 1.4, 2.0), between(rand, 0.9, 1.4)]
        : [between(rand, 0.9, 1.4), between(rand, 0.9, 1.4), between(rand, 1.4, 1.9), between(rand, 1.6, 2.0), between(rand, 1.4, 1.9)];
    const before = falling(start, between(rand, 0.85, 0.95));
    const after = falling(Math.max(0, n - start - spike.length), between(rand, 0.75, 0.9));
    mults = [...before, ...spike, ...after].slice(0, n);
  }
  return { pattern, mults: mults.map((m) => Math.max(MARKET.minMult, m)) };
}

export type MarketPrice = {
  mult: number;
  buy: number; // お店が売る値段（プレイヤーが買う）
  sell: number; // お店が買う値段（プレイヤーが売る）
};

export function priceAt(seed: number, half: number, species: SpeciesId): MarketPrice {
  const { cycle, slot } = cycleOf(half);
  const mult = marketCycle(seed, cycle, species).mults[slot];
  return { mult, buy: Math.round(MARKET.buyBase * mult), sell: Math.round(MARKET.sellBase * mult) };
}

// 今の回（cycle）の、今までの値段と今の値段。先の値段は見せない（相場を読む遊びのため）
export function historyUpTo(seed: number, half: number, species: SpeciesId): MarketPrice[] {
  const { cycle, slot } = cycleOf(half);
  const base = cycle * MARKET.cycleHalves;
  return Array.from({ length: slot + 1 }, (_, k) => priceAt(seed, base + k, species));
}
