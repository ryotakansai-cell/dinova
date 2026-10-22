// 経営モードの数字（お金・時間・化石の数）。
// **全部「仮」の数字**（2026-10-19）。遊んで釣り合いを見ながら直す。数字はここ1か所にまとめ、ほかのファイルには書かない
// （あちこちに散らばると、直すときに見落とすため）。決め方と、これからの直し方は docs/craft.md

import type { SpeciesId } from "../dinos";

// 最初の所持金。最初の1頭（発掘3回・復元・6×6マスの区画）を、収入を待たずに作れる額にした
export const START_MONEY = 3000;

// 柵の1区間（マス目の1辺＝4m）の値段と、壊したときに戻る額（半分）
export const FENCE_COST = 40;
export const FENCE_REFUND = 20;

// 発掘を1回するのにかかるお金（発掘の道具と人を雇う費用、という設定）
export const DIG_COST = 100;

// 発掘の遊びの大きさ。スマホの幅（375px）でもマスが指で押せる大きさになるよう、横6マス
export const DIG = {
  cols: 6,
  rows: 5,
  // 骨の上にある土の層の数。ブラシは1層、つるはしは2層を一度に掘る
  layers: 3,
  // 1回の発掘で掘れる回数（体力）。全部のマスをつるはしで1回ずつ掘る（30回）には足りないので、どこを掘るか考える
  energy: 20,
  // 1回の発掘で埋まっている骨のかけらの数。同じ1頭の骨なので、となり合うマスにまとめて埋める。
  // 2026-10-22 に 2〜4 から増やした。前は6回掘ってティラノの骨が1個で、研究（8個）まで平均10回ほどかかり、種が増えるほど集まらなくなるため。
  bones: { min: 3, max: 5 },
  // 「ねらう恐竜」を選んだときの、その種の出やすさの倍率。ヘル・クリーク層でティラノをねらうと 29% → 62%。
  // 研究が終わるまでの平均の発掘の回数（2026-10-22 に3,000回ずつ測った。docs/craft.md）: ティラノ 8.6 → 4.1、トリケラトプス 4.5 → 2.7。
  // 5倍にしても 3.7・2.6 と少ししか減らず、ねらった種がほぼ必ず出るだけになるので 4倍にした
  targetBoost: 4,
} as const;

// 研究が終わった種の骨（と、研究に要る数を超えた分）を博物館に売る値段（1個）。はずれの骨を無駄にしないため。
// 発掘1回（DIG_COST）より、1回で売れる額（骨 3〜5個）が少なくなるようにした。多いと、掘るだけでお金が増え続ける
export const MUSEUM_BONE_PRICE = 25;

type SpeciesEconomy = {
  // 発掘で出る割合。発掘場は地層ごと（craft/dig.ts）なので、同じ地層の種の中で足して 1 にする。
  // ヘル・クリーク層: 見つかった骨格の数の調べ（Horner ら 2011、モンタナ州。地層全体でトリケラトプス 72体・ティラノ 44体・
  // エドモントサウルス 36体）を、この3種の中の割合にした（2026-10-19）。
  // トゥー・メディスン層: 骨格の数を同じように数えた調べは見つけていないので仮。マイアサウラはボーンベッドから大量に見つかり
  // （骨の年輪の研究だけで、すねの骨 50本。Woodward ら 2015）、エイニオサウルスは少なくとも 15頭（Wilson & Scannella 2021）なので、
  // マイアサウラを多めにした（2026-10-21）
  digWeight: number;
  // 研究が終わるのに要る化石（骨のかけら）の数。研究が終わると図鑑が読めて、復元できる
  research: number;
  // 復元の値段と時間（ゲームの秒）。復元は1頭ずつ
  restoreCost: number;
  restoreSec: number;
  // 区画の中にいる1頭が、収入の1回（INCOME.everySec ごと）に生むお金。来場者を作るまでの仮の収入
  income: number;
};

export const SPECIES_ECONOMY: Record<SpeciesId, SpeciesEconomy> = {
  triceratops: { digWeight: 0.47, research: 6, restoreCost: 1000, restoreSec: 30, income: 30 },
  // 体の大きさはティラノと同じくらいだが、草食なので柵の心配が少なく、値段と収入はトリケラトプスとティラノの間にした（仮）
  edmontosaurus: { digWeight: 0.24, research: 7, restoreCost: 1500, restoreSec: 35, income: 40 },
  trex: { digWeight: 0.29, research: 8, restoreCost: 2500, restoreSec: 45, income: 60 },
  // トゥー・メディスン層。体長 9m の草食なので、エドモントサウルス（11m）より少し安くした（仮）
  maiasaura: { digWeight: 0.6, research: 7, restoreCost: 1300, restoreSec: 33, income: 35 },
  // 体長 5m の草食。いちばん小さいので、いちばん安くした（仮）
  einiosaurus: { digWeight: 0.4, research: 6, restoreCost: 900, restoreSec: 25, income: 25 },
  // モリソン層（2026-10-22）。骨格の数を数えた調べは今回見ていないので、出る割合は仮。
  // ステゴサウルスは体長 9m の草食で、エドモントサウルス（11m）より少し安く、アロサウルスは肉食でティラノより少し安くした（仮）
  stegosaurus: { digWeight: 0.55, research: 7, restoreCost: 1400, restoreSec: 34, income: 38 },
  allosaurus: { digWeight: 0.45, research: 8, restoreCost: 2200, restoreSec: 42, income: 55 },
};

// 仮の収入。来場者とお金（「進める順番」の3）を作ったら、来場者が払う入場料に置き換える
export const INCOME = {
  everySec: 10,
  // パークにいる種類が多いほど増やす（2種類なら 1.25 倍）。いろいろな恐竜を見られるパークほど人が来る、という考え
  perExtraSpecies: 0.25,
} as const;
