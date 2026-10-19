// 恐竜がすんでいた環境（地層ごと）。
// 同じ地層から出る恐竜は同じ環境にすんでいたので、種ごとに書かず、ここにまとめて種から参照する。
// あとでゲームの「生態に合わないと育たない」に使うため、気温・植物・水を文章とは別にデータとして持つ。

import type { SourceId } from "./sources";

// 文章1つと、その根拠。出典が無い文（「分かっていない」など）は sources を空にする
export type Fact = { text: string; sources: SourceId[] };
// 数の範囲（例: 体重 5〜9トン）。研究や個体で差があるので、1つの値にしない
export type Range = { min: number; max: number; sources: SourceId[] };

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

// 地層は「同じ時代・同じ場所」の単位。同じ地層から出る種どうしを「一緒に暮らしていた仲間」とする（together.ts）。
// パークの区画の環境（気温・植物・水）も、この単位で決める
export type Habitat = {
  name: string;
  place: string;
  // 地層がたまった年代（100万年前）。時代の名前（白亜紀後期 など）は periods.ts で計算する
  eraMa: Range;
  facts: Fact[];
  // 同じ地層の種どうしが、実際に出会っていた証拠（かみ跡の化石など）。species は species.ts の id
  encounters?: { species: string[]; facts: Fact[] }[];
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
    // 上のはしは白亜紀の終わり（66.0）。たまるのにかかった時間が約174万年（±104万年）という推定から、約6,800万年前までとした
    eraMa: { min: 66, max: 68, sources: ["icsChart", "tholt2025"] },
    facts: [
      {
        text: "白亜紀の最後のころにたまった地層。土がたまるのにかかった時間は、約170万年（前後に約100万年の幅）と推定されている。",
        sources: ["tholt2025"],
      },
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
    encounters: [
      {
        species: ["trex", "triceratops"],
        facts: [
          {
            text: "モンタナ州のヘル・クリーク層で見つかったトリケラトプスの腰の骨に、ティラノの歯の跡が58か所（ほかに、たぶん歯の跡というものが22か所）あった。跡の形が、大人のティラノの歯と合った。",
            sources: ["berkeleyBite1996", "ericksonOlson1996"],
          },
          {
            text: "この歯の跡から、ティラノが食べるときにかむ力は約6,400〜13,400ニュートン（約650〜1,370kg の重さがかかるくらい）と計算された。",
            sources: ["ericksonBiteForce1996"],
          },
          {
            text: "ただし、腰の骨の歯の跡だけでは、ティラノがおそったのか、死んだトリケラトプスを食べたのかは分からない。",
            sources: ["berkeleyBite1996", "ericksonBiteForce1996"],
          },
          {
            text: "角の先が欠け、その折れ口に大人のティラノの歯と合うくぼみがあるトリケラトプスの化石もある。同じ体のえりかざりには、歯の跡が並んでいる。えりかざりの傷は治っていたので、このトリケラトプスはおそわれたあとも生きのびた。生きたまま出会っていた証拠と考えられている。",
            sources: ["happ2008"],
          },
        ],
      },
      {
        species: ["trex", "edmontosaurus"],
        facts: [
          {
            text: "サウスダコタ州のヘル・クリーク層で見つかった、カモノハシ竜（たぶんエドモントサウルス）のしっぽの骨に、ティラノの歯の先がささったまま、まわりの骨が治っていた。",
            sources: ["depalma2013"],
          },
          {
            text: "骨が治っていたので、このカモノハシ竜はおそわれたあとににげて、何か月か、もしかすると何年も生きた。ティラノが生きた恐竜をおそっていた、はっきりした証拠と考えられている。",
            sources: ["depalma2013"],
          },
        ],
      },
    ],
  },
} satisfies Record<string, Habitat>;

export type HabitatId = keyof typeof HABITATS;
