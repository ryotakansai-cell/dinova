// 図鑑の一覧の下に出す、小さな年表（三畳紀〜白亜紀〜今）。
// 一覧の上に置くと、スマホでは恐竜のカードが画面の外に押し出されるので、カードの後ろにした。
// 恐竜の時代の長さと、人間までの距離を、横の帯の長さで見せる。年代は全部データ（periods.ts・species.ts）から計算する。
// 帯は「今から何年前か」をそのまま長さにした（ふつうの物差しと同じ）。対数の目盛りにすると、
// 時代の長さの感じがくるうため。そのかわり人間（約30万年）は細すぎて見えないので、右のはしに印だけ置く。

import { ICS_SOURCE, MESOZOIC_MYR, PERIODS, TIME_MARKS, epochLabel, formatMyr } from "../data/periods";
import type { Fact } from "../data/habitats";
import { findSpecies } from "../data/species";
import { era, esc, factList } from "./html";

const START = PERIODS[0].start.ma; // 三畳紀の始まり（帯の左のはし）

// 何百万年前かを、帯の左からの割合（%）にする
const pos = (ma: number) => ((START - ma) / START) * 100;
const mid = (r: { min: number; max: number }) => (r.min + r.max) / 2;

export function timelineHtml(): string {
  const trex = findSpecies("trex");
  // ステゴサウルスは 2026-10-22 から図鑑の種になったので、年表の目印（TIME_MARKS）ではなく図鑑のデータから読む
  const stego = findSpecies("stegosaurus");
  const human = TIME_MARKS.human;
  if (!trex || !stego) return "";

  // 帯の区切り: 3つの紀と、そのあとの新生代（恐竜の時代のあと〜今）
  const lastEnd = PERIODS[PERIODS.length - 1].end.ma;
  const segments = [
    ...PERIODS.map((p) => ({ ja: p.ja, from: p.start.ma, to: p.end.ma, color: p.color })),
    { ja: "新生代", from: lastEnd, to: 0, color: "#5b5f55" },
  ];

  // ステゴサウルスとティラノの間（いちばん近いところ）と、ティラノから今まで
  const stegoToTrex = stego.eraMa.min - trex.eraMa.max;
  const trexToNow = trex.eraMa.min;

  const facts: Fact[] = [
    {
      text: `三畳紀・ジュラ紀・白亜紀をあわせて「中生代」という。中生代は約${formatMyr(MESOZOIC_MYR)}年つづいた。`,
      sources: [ICS_SOURCE],
    },
    {
      text:
        `今の人間（ホモ・サピエンス）が現れたのは約${formatMyr(human.eraMa.max)}年前。` +
        `中生代の長さの、たった約${Math.round(MESOZOIC_MYR / human.eraMa.max / 100) * 100}分の1。`,
      sources: [...human.eraMa.sources, ICS_SOURCE],
    },
    {
      text:
        `ステゴサウルス（${epochLabel(stego.eraMa)}、${era(stego.eraMa)}）とティラノサウルス（${epochLabel(trex.eraMa)}、${era(trex.eraMa)}）は、` +
        `少なくとも約${formatMyr(stegoToTrex)}年はなれている。ティラノから今までは約${formatMyr(trexToNow)}年。` +
        `ティラノは、ステゴサウルスより、わたしたち人間の方に時代が近い！`,
      sources: [...stego.eraMa.sources, ...trex.eraMa.sources, ICS_SOURCE],
    },
  ];

  const mark = (label: string, ma: number, cls = "") =>
    `<span class="zk-tl-mark ${cls}" style="left:${pos(ma).toFixed(2)}%">${esc(label)}</span>`;
  const gap = (from: number, to: number, label: string) =>
    `<span class="zk-tl-gap" style="left:${pos(from).toFixed(2)}%;width:${(pos(to) - pos(from)).toFixed(2)}%"><span>${esc(label)}</span></span>`;

  return `
    <section class="zk-sec zk-timeline" aria-label="年表">
      <h3>恐竜の時代は、どれくらい前？</h3>
      <div class="zk-tl" aria-hidden="true">
        <div class="zk-tl-marks">
          ${mark("ステゴサウルス", mid(stego.eraMa))}
          ${mark("ティラノ", mid(trex.eraMa))}
          ${mark("人間", 0, "zk-tl-end")}
        </div>
        <div class="zk-tl-bar">
          ${segments
            .map((s) => `<span style="width:${(((s.from - s.to) / START) * 100).toFixed(2)}%;background:${s.color}">${esc(s.ja)}</span>`)
            .join("")}
        </div>
        <div class="zk-tl-ends"><span>${esc(formatMyr(START))}年前</span><span>今</span></div>
        <div class="zk-tl-gaps">
          ${gap(stego.eraMa.min, trex.eraMa.max, `${formatMyr(stegoToTrex)}年以上`)}
          ${gap(trex.eraMa.min, 0, `約${formatMyr(trexToNow)}年`)}
        </div>
      </div>
      ${factList(facts)}
    </section>`;
}
