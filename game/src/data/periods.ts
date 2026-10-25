// 地質時代（三畳紀・ジュラ紀・白亜紀）の区切り。
// 年代は国際層序委員会（ICS）の国際年代層序表 v2026/06 の数字（2026-10-18 に公式サイトと PDF で確かめた）。
// 種がどの時代かは、species.ts の eraMa からここの関数で計算する。手で「白亜紀後期」と書くと、
// 年代を直したときに食い違うため。

import type { Range } from "./habitats";
import type { SourceId } from "./sources";

// 表の版。年代は研究で少しずつ直されるので、どの版の数字かを残す
export const ICS_VERSION = "v2026/06";
export const ICS_SOURCE: SourceId = "icsChart";

// 境目の年代（Ma は「100万年前」）。pm は表にある誤差（±）。
// approx は表で「~」が付いている境目（まだ正式な基準の地層が決まっておらず、年代があいまい）
export type Boundary = { ma: number; pm?: number; approx?: boolean };

export type Epoch = {
  ja: string; // 前期・中期・後期
  en: string; // 表の英語の名前（地層の名前としては Lower / Middle / Upper）
  start: Boundary; // 古い方の境目
  end: Boundary; // 新しい方の境目
};

export type PeriodId = "triassic" | "jurassic" | "cretaceous";

export type Period = {
  id: PeriodId;
  ja: string;
  en: string;
  start: Boundary;
  end: Boundary;
  epochs: Epoch[]; // 古い順
  color: string; // ICS の表の色（世界地質図委員会の決まりの色）。年表を表の色とそろえて、本で見る色と同じにするため
};

// 古い順。白亜紀には「中期」が無い（ICS の表で前期と後期の2つだけ）
export const PERIODS: Period[] = [
  {
    id: "triassic",
    ja: "三畳紀",
    en: "Triassic",
    start: { ma: 251.902, pm: 0.024 },
    end: { ma: 201.4, pm: 0.2 },
    epochs: [
      { ja: "前期", en: "Early Triassic", start: { ma: 251.902, pm: 0.024 }, end: { ma: 247.0 } },
      { ja: "中期", en: "Middle Triassic", start: { ma: 247.0 }, end: { ma: 237, approx: true } },
      { ja: "後期", en: "Late Triassic", start: { ma: 237, approx: true }, end: { ma: 201.4, pm: 0.2 } },
    ],
    color: "#812b92",
  },
  {
    id: "jurassic",
    ja: "ジュラ紀",
    en: "Jurassic",
    start: { ma: 201.4, pm: 0.2 },
    end: { ma: 143.1, pm: 0.6 },
    epochs: [
      { ja: "前期", en: "Early Jurassic", start: { ma: 201.4, pm: 0.2 }, end: { ma: 174.7, pm: 0.8 } },
      { ja: "中期", en: "Middle Jurassic", start: { ma: 174.7, pm: 0.8 }, end: { ma: 161.5, pm: 1.0 } },
      { ja: "後期", en: "Late Jurassic", start: { ma: 161.5, pm: 1.0 }, end: { ma: 143.1, pm: 0.6 } },
    ],
    color: "#34b2c9",
  },
  {
    id: "cretaceous",
    ja: "白亜紀",
    en: "Cretaceous",
    start: { ma: 143.1, pm: 0.6 },
    end: { ma: 66.0 },
    epochs: [
      { ja: "前期", en: "Early Cretaceous", start: { ma: 143.1, pm: 0.6 }, end: { ma: 100.5, pm: 0.1 } },
      { ja: "後期", en: "Late Cretaceous", start: { ma: 100.5, pm: 0.1 }, end: { ma: 66.0 } },
    ],
    color: "#7fc64e",
  },
];

export function findPeriod(id: PeriodId): Period {
  return PERIODS.find((p) => p.id === id)!;
}

// 年代の範囲（eraMa）と重なる「紀＋期」を、古い順に全部返す。
// 1つの種が2つの期にまたがることもある（例: ジュラ紀の終わり〜白亜紀の初め）ので、1つに決めつけない。
// 端がちょうど境目のとき（ティラノの 66.0 など）は、その外側の期には数えない
export function epochsOf(r: { min: number; max: number }): { period: Period; epoch: Epoch }[] {
  const out: { period: Period; epoch: Epoch }[] = [];
  for (const period of PERIODS) {
    for (const epoch of period.epochs) {
      // 期は「start.ma（古い）〜 end.ma（新しい）」。範囲と少しでも重なれば入れる
      if (r.max > epoch.end.ma && r.min < epoch.start.ma) out.push({ period, epoch });
    }
  }
  // 範囲が幅0（min === max）でちょうど境目のときは上で何も入らないので、新しい方の期に入れる
  // （境目の年代は、新しい方の期の始まりとして決められているため）
  if (out.length === 0 && r.min === r.max) {
    for (const period of PERIODS)
      for (const epoch of period.epochs) if (r.min <= epoch.start.ma && r.min > epoch.end.ma) return [{ period, epoch }];
  }
  return out;
}

// 図鑑の一覧で、種をどの紀の見出しの下に並べるか。範囲のまん中の年代で決める
// （2つの紀にまたがる種でも、一覧では1か所にだけ出すため）。三畳紀より前・白亜紀より後なら undefined
export function periodOf(r: Range): Period | undefined {
  const mid = (r.min + r.max) / 2;
  return PERIODS.find((p) => mid <= p.start.ma && mid >= p.end.ma);
}

// 「白亜紀後期」「ジュラ紀後期〜白亜紀前期」のような名前にする
export function epochLabel(r: { min: number; max: number }): string {
  const list = epochsOf(r);
  if (list.length === 0) return "";
  const name = (x: { period: Period; epoch: Epoch }) => `${x.period.ja}${x.epoch.ja}`;
  const first = list[0];
  const last = list[list.length - 1];
  if (first === last) return name(first);
  // 同じ紀の中なら「三畳紀中期〜後期」と、紀の名前をくり返さない
  return first.period === last.period ? `${name(first)}〜${last.epoch.ja}` : `${name(first)}〜${name(last)}`;
}

// 期（紀の中の細かい区切り）。パークのフィールドを期でくくる（2026-10-25。data/field.ts・docs/safari.md）。
// 数字は国際年代層序表 v2026/06。まだ使う期だけを書く（表の数字を確かめたもの。カンパニアン期の終わり 72.2 は habitats.ts のニオブララ層、
// ノーリアン期とレーティアン期はトロッシンゲン層とチンル層群で、同じ表から確かめた）。新しいフィールドを作るときに足す
export type Stage = { ja: string; en: string; start: Boundary; end: Boundary };
export const STAGES = {
  norian: { ja: "ノーリアン期", en: "Norian", start: { ma: 227.3 }, end: { ma: 205.7 } },
  rhaetian: { ja: "レーティアン期", en: "Rhaetian", start: { ma: 205.7 }, end: { ma: 201.4, pm: 0.2 } },
  campanian: { ja: "カンパニアン期", en: "Campanian", start: { ma: 83.6 }, end: { ma: 72.2 } },
  maastrichtian: { ja: "マーストリヒチアン期", en: "Maastrichtian", start: { ma: 72.2 }, end: { ma: 66.0 } },
} satisfies Record<string, Stage>;

// 年表に出す目印（図鑑にいない生き物も、時代の距離を比べるために出す）。
// 年代は出典で確かめたもの。図鑑の種は species.ts から出すので、ここには書かない
export type TimeMark = { ja: string; eraMa: Range };
// ステゴサウルスも前はここにあったが、2026-10-22 に図鑑の種になったので species.ts へ移した
export const TIME_MARKS = {
  // ホモ・サピエンス（今の人間）。約30万年前から今まで
  human: { ja: "人間", eraMa: { min: 0, max: 0.3, sources: ["smithsonianHomoSapiens"] } },
} satisfies Record<string, TimeMark>;

// 100万年単位の数を「6,600万」「1億5,200万」「30万」のような日本語の数にする（「年」「年前」は呼ぶ側で付ける）。
// 1万年より細かい所は四捨五入する（251.902 → 2億5,190万）
export function formatMyr(myr: number): string {
  const man = Math.round(myr * 100); // 1万年の単位
  const oku = Math.floor(man / 10000);
  const rest = man % 10000;
  const restText = rest ? `${rest.toLocaleString("ja-JP")}万` : "";
  return oku ? `${oku}億${restText}` : restText || "0";
}

// 中生代（三畳紀〜白亜紀）の長さ（100万年）。表の数字から計算する
export const MESOZOIC_MYR = PERIODS[0].start.ma - PERIODS[PERIODS.length - 1].end.ma;
