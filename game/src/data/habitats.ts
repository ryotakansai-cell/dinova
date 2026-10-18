// 恐竜がすんでいた環境（地層ごと）。
// 同じ地層から出る恐竜は同じ環境にすんでいたので、種ごとに書かず、ここにまとめて種から参照する。
// あとでゲームの「生態に合わないと育たない」に使うため、気温・植物・水を文章とは別にデータとして持つ。

import type { SourceId } from "./sources";

// 文章1つと、その根拠。出典が無い文（「分かっていない」など）は sources を空にする
export type Fact = { text: string; sources: SourceId[] };

export type PlantKind = "flowering" | "conifer" | "ginkgo" | "fern" | "cycad";
export type WaterKind = "river" | "swamp" | "pond" | "seaCoast";

export const PLANT_LABEL: Record<PlantKind, string> = {
  flowering: "花の咲く植物",
  conifer: "針葉樹",
  ginkgo: "イチョウの仲間",
  fern: "シダ",
  cycad: "ソテツの仲間",
};
export const WATER_LABEL: Record<WaterKind, string> = {
  river: "川",
  swamp: "沼",
  pond: "池",
  seaCoast: "海の近く",
};

export type Habitat = {
  name: string;
  place: string;
  facts: Fact[];
  // ゲームで使う条件。研究の推定には幅があるので、1つの値ではなく範囲で持つ
  conditions: {
    // 年の平均気温（℃）の推定の範囲。推定の方法と時期でちがう
    annualMeanTempC: { min: number; max: number };
    plants: PlantKind[];
    water: WaterKind[];
    sources: SourceId[];
  };
};

export const HABITATS = {
  hellCreek: {
    name: "ヘル・クリーク層",
    place: "北アメリカの西部（アメリカのモンタナ州・ノースダコタ州など）",
    facts: [
      {
        text: "海（北アメリカのまん中にあった浅い海）に近い低地。川が運んだ土がたまった所で、森・池・沼があった。",
        sources: ["ndgsHellCreek"],
      },
      {
        text: "花粉や胞子の化石では、花の咲く植物の種類がいちばん多い（67種類）。針葉樹などの仲間（8種類）や、シダの仲間（19種類）もあった。",
        sources: ["nichols2002"],
      },
      {
        text: "ある場所の葉の化石では、花の咲く植物が17種類のうち13種類。メタセコイアなどの針葉樹とイチョウは少なかった。",
        sources: ["arensAllen2014"],
      },
      {
        text: "年の平均気温は、葉の形からは約7〜12℃、魚の鱗の化石からは約13〜23℃と推定されている。白亜紀の終わりのころに、気温が上がった時期がある。",
        sources: ["arensAllen2014", "gray2018", "wilf2003"],
      },
    ],
    conditions: {
      annualMeanTempC: { min: 7, max: 23 },
      plants: ["flowering", "conifer", "fern", "ginkgo"],
      water: ["river", "swamp", "pond", "seaCoast"],
      sources: ["ndgsHellCreek", "nichols2002", "arensAllen2014", "gray2018"],
    },
  },
} satisfies Record<string, Habitat>;

export type HabitatId = keyof typeof HABITATS;
