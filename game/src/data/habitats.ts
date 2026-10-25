// 恐竜がすんでいた環境（地層ごと）。
// 同じ地層から出る恐竜は同じ環境にすんでいたので、種ごとに書かず、ここにまとめて種から参照する。
// ゲームの「生態に合わないと育たない」に使うため（2026-10-24 から、植物を元気の計算に使う。genki.ts）、気温・植物・水を文章とは別にデータとして持つ。

import type { SourceId } from "./sources";

// 文章1つと、その根拠。出典が無い文（「分かっていない」など）は sources を空にする
export type Fact = { text: string; sources: SourceId[] };
// 数の範囲（例: 体重 5〜9トン）。研究や個体で差があるので、1つの値にしない
export type Range = { min: number; max: number; sources: SourceId[] };

export type PlantKind = "flowering" | "conifer" | "ginkgo" | "fern" | "cycad";
export type WaterKind = "river" | "swamp" | "pond" | "seaCoast" | "openSea";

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
  openSea: "陸から離れた海",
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
    // 年の平均気温（℃）の推定の範囲。推定の方法と時期でちがう。調べていない地層（海の地層など）では省く
    annualMeanTempC?: { min: number; max: number };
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
  // マイアサウラとエイニオサウルスの地層。ヘル・クリーク層より古く、同じモンタナ州でも北西のロッキー山脈のふもと。
  // 約800万年と長くたまった地層なので、同じ地層でも、地層の高さ（年代）がちがう種どうしは一緒に暮らしていない（together.ts）
  twoMedicine: {
    name: "トゥー・メディスン層",
    place: "北アメリカの西部（アメリカのモンタナ州の北西部。ロッキー山脈の東のふもと）",
    // 地層の始まりと終わりの年代は、火山灰の層の年代から作った年代のモデル（Rogers ら 2024）
    eraMa: { min: 74.4, max: 82.4, sources: ["rogers2024"] },
    facts: [
      {
        text: "約8,240万〜7,440万年前の、800万年ほどのあいだにたまった地層。はさまっている火山灰の層で、地層の高さごとの年代が細かく測られている。",
        sources: ["rogers2024"],
      },
      {
        text: "マイアサウラ（約7,860万〜7,790万年前）とエイニオサウルス（約7,520万〜7,440万年前）は、同じ地層から見つかるが、見つかる高さがちがう。生きていた時代は約270万年はなれている。",
        sources: ["rogers2024"],
      },
      {
        text: "季節によって雨の量が大きく変わる、雨の少ない（半乾燥の）気候だったと考えられている。土の中に、乾いた土地でできる石灰のかたまり（カリーチ）が多い。",
        sources: ["rogers1990", "rogers2024"],
      },
      {
        text: "1種類の恐竜の骨ばかりが集まった場所（ボーンベッド）が、地層の中でくり返し見つかる。日照りで多くの動物がいっぺんに死んだ跡、という考えがある。",
        sources: ["rogers1990"],
      },
      {
        text: "草食の恐竜のふんの化石に、針葉樹の木のかけらがたくさん入っていた。ふんを食べるフンコロガシの仲間の巣穴も残っていた。",
        sources: ["chinGill1996", "chin2007"],
      },
    ],
    conditions: {
      // 植物は、ふんの化石の中の針葉樹しか確かめていない（花の咲く植物やシダがあったかは、今回は調べていない）。
      // 水は、川がつくった地層と、湖にたまった地層がある（Rogers ら 2024）
      plants: ["conifer"],
      water: ["river", "pond"],
      sources: ["rogers1990", "rogers2024", "chin2007"],
    },
  },
  // プテラノドン（翼竜）の化石が多く出る地層。陸の地層ではなく、海の底にたまったチョーク（白い石灰の泥）。
  // ヘル・クリーク層とは、時代も場所の様子もちがう
  smokyHill: {
    name: "ニオブララ層（スモーキー・ヒル・チョーク部層）",
    place: "北アメリカのまん中にあった浅い海（西部内陸海路）。化石は今のアメリカ・カンザス州の西部から多く見つかる",
    // 「コニアシアン後期〜カンパニアン前期」（Bennett 1994）を、国際年代層序表 v2026/06 の年代に直した（コニアシアンは
    // 8,980万〜8,570万年前、カンパニアンは 8,360万〜7,220万年前）。「後期」「前期」の境目は表に無いので、期を3つに分けた
    // おおよその値（コニアシアン後期の始まり 約8,700万年前、カンパニアン前期の終わり 約8,000万年前）にした
    eraMa: { min: 80, max: 87, sources: ["bennett1994", "icsChart"] },
    facts: [
      {
        text: "厚さ約200m のチョーク（白っぽい石灰の泥がかたまった石）の地層。北アメリカのまん中にあった浅い海の、東側の浅い所の底にたまった。海の水がいちばん高くまで広がった時期のもの。",
        sources: ["bennett1994"],
      },
      {
        text: "同じころのカンザスの海には、プテラノドンのほか、大きな海のトカゲの仲間ティロサウルス（モササウルスの仲間）もいた。どちらも恐竜ではない。",
        sources: ["kuStateFossils2014"],
      },
    ],
    conditions: {
      plants: [],
      water: ["openSea"],
      sources: ["bennett1994"],
    },
  },
  // ステゴサウルスとアロサウルスの地層。DINOVA で初めてのジュラ紀（それまでの地層は全部白亜紀）。docs/morrison.md
  morrison: {
    name: "モリソン層",
    place: "北アメリカの西部（アメリカのユタ州・コロラド州・ワイオミング州など）",
    // 年代を測った火山灰の層（9か所）の範囲。いちばん下の層 1億5,684万年前・いちばん上 1億4,974万年前（Trujillo & Kowallis 2015 の表）。
    // 測っていない地層の上の端は、もう少し新しいかもしれない
    eraMa: { min: 149.7, max: 156.8, sources: ["trujilloKowallis2015"] },
    facts: [
      {
        text: "ジュラ紀の後期にたまった地層。はさまっている火山灰の層の年代から、約1億5,700万〜1億5,000万年前のものと分かる。",
        sources: ["trujilloKowallis2015"],
      },
      {
        text: "あたたかく、季節のある、雨の少ない（半乾燥の）気候だったと考えられている。水の多くは、西の山から川や地下水で流れてきて、低い所の湿地や湖にたまった。",
        sources: ["turnerPeterson2004", "parrish2004"],
      },
      {
        text: "川ぞいには、背の高さのちがう木が何段にも重なる林があり、いろいろな生き物がいた。雨の季節には、平原や湿地に草のような植物（木でない植物）が茂った。",
        sources: ["turnerPeterson2004", "parrish2004"],
      },
      {
        text: "シダ・ソテツ・イチョウ・トクサの仲間と、恐竜より高い針葉樹の化石が見つかっている。花の咲く植物と草（イネの仲間）は、まだ無かったと考えられている。白亜紀より古い地層から見つかっていないため。",
        sources: ["npsMorrison"],
      },
      {
        text: "ユタ州のクリーブランド・ロイドの採掘場からは、1万2,000以上の骨が見つかり、少なくとも74頭ぶん。骨の4分の3以上がアロサウルスなどの肉食の恐竜のもので、アロサウルスは46頭より多い。",
        sources: ["blmJurassicNM"],
      },
    ],
    encounters: [
      {
        species: ["allosaurus", "stegosaurus"],
        facts: [
          {
            text: "アロサウルスのしっぽの骨に、ステゴサウルスのしっぽのトゲの先が強く当たった跡がある。骨の一部がくだけ、トゲの先が骨に突き刺さっていた。ステゴサウルスが、しっぽのトゲで身を守っていた証拠と考えられている。",
            sources: ["carpenter2005", "mallison2011"],
          },
        ],
      },
    ],
    conditions: {
      // 植物は国立公園局のページの一覧（シダ・ソテツ・イチョウ・トクサ・針葉樹）。トクサは PlantKind に無いので入れていない。
      // 水は、川・湿地・湖（Turner & Peterson 2004）
      plants: ["conifer", "fern", "cycad", "ginkgo"],
      water: ["river", "swamp", "pond"],
      sources: ["npsMorrison", "turnerPeterson2004"],
    },
  },
  // コエロフィシスの地層。DINOVA で初めての三畳紀（docs/triassic.md）。
  // 化石の場所の地層の名前は研究で分かれている（チンル層とする古い研究と、その上のロック・ポイント層とする研究がある）ので、まとめた「チンル層群」と場所の名前で書く
  ghostRanch: {
    name: "チンル層群（ゴースト・ランチ）",
    place: "北アメリカの西部（アメリカのニューメキシコ州）",
    // 三畳紀のいちばん最後のレーティアン期（Bugos & McDavid 2024）を、国際年代層序表 v2026/06 の年代に直した。
    // ノーリアン期の終わりかもしれない、とする研究もある。火山灰などで年代を測った数字は見つけていない
    eraMa: { min: 201.4, max: 205.7, sources: ["bugosMcDavid2024", "icsChart"] },
    facts: [
      {
        text: "三畳紀のいちばん最後（レーティアン期）の、赤い泥の地層。1947年に恐竜の骨の層が見つかり、約30立方mを掘っただけで、少なくとも1,000頭ぶんのコエロフィシスが出た。",
        sources: ["schwartzGillette1994", "bugosMcDavid2024"],
      },
      {
        text: "骨は、川があふれてできる平らな土地（氾濫原）の、使われなくなった川の跡にたまっていた。死体は川の流れで運ばれてきて、小さな川をふさぎ、泥にうまったと考えられている。食べ荒らされた跡は少ない。",
        sources: ["schwartzGillette1994"],
      },
      {
        text: "ほぼ1種類の恐竜ばかりなので、日照りのような、その地域の環境の危機でたくさん死んだと考えられている。",
        sources: ["schwartzGillette1994"],
      },
    ],
    conditions: {
      // 植物は今回調べていない。水は、骨がたまった川の跡から
      plants: [],
      water: ["river"],
      sources: ["schwartzGillette1994"],
    },
  },
  // プラテオサウルスの地層。ヨーロッパの地層は DINOVA で初めて
  trossingen: {
    name: "トロッシンゲン層",
    place: "ヨーロッパの中部（ドイツの南西部、トロッシンゲン）",
    // ノーリアン期（Schaeffer ら 2024）を、国際年代層序表 v2026/06 の年代に直した。期の中のどのあたりかは確かめていない
    eraMa: { min: 205.7, max: 227.3, sources: ["schaeffer2024", "icsChart"] },
    facts: [
      {
        text: "三畳紀の後期（ノーリアン期）の、紫や茶色の泥の地層。トロッシンゲンからは、プラテオサウルスのかなりそろった骨格が80体より多く見つかっている。",
        sources: ["schaeffer2024"],
      },
      {
        text: "土の中の石灰のかたまりや、泥のひび割れの跡から、雨の季節と乾いた季節のある気候だったと考えられている。",
        sources: ["schaeffer2024"],
      },
      {
        text: "多くの骨格が、足をまっすぐ下へ立てた姿で見つかる。重いプラテオサウルスが、ぬかるみにはまって出られなくなった跡と考えられている。",
        sources: ["schaeffer2024", "sander1992"],
      },
    ],
    conditions: {
      // 植物は今回調べていない。水は、雨の季節のぬかるみ（池や沼とまでは確かめていない）なので入れていない
      plants: [],
      water: [],
      sources: ["schaeffer2024"],
    },
  },

  // --- アンキロサウルスとオルニトミムスが見つかる、ヘル・クリーク層のほかの地層（2026-10-25。docs/maastrichtian.md）。
  // 種が地層をいくつも持てるようにしたので（species.ts の habitats）、化石が出る地層を全部書く。
  // 年代は、論文が「マーストリヒチアン期」とだけ書く地層は、期の全体（国際年代層序表 v2026/06 の 7,220万〜6,600万年前）にした。
  // 本当はもっと狭いはずなので、くわしい年代を調べたら直す。環境（植物・水）をまだ調べていない地層は、conditions を空にする
  scollard: {
    name: "スコラード層",
    place: "北アメリカの西部（カナダのアルバータ州）",
    eraMa: { min: 66, max: 72.2, sources: ["arbourMallon2017", "icsChart"] },
    facts: [
      {
        text: "白亜紀の最後（マーストリヒチアン期）の地層。アンキロサウルスのいちばん状態のよい頭の骨・しっぽのこぶと、いちばん大きな頭の骨が、白亜紀の終わりの境目より約44〜45m 下から見つかった。",
        sources: ["arbourMallon2017"],
      },
      { text: "この地層の環境（植物・気温など）は、DINOVA ではまだ調べていない。", sources: [] },
    ],
    conditions: { plants: [], water: [], sources: [] },
  },
  lance: {
    name: "ランス層",
    place: "北アメリカの西部（アメリカのワイオミング州）",
    eraMa: { min: 66, max: 72.2, sources: ["arbourMallon2017", "icsChart"] },
    facts: [
      {
        text: "白亜紀の最後（マーストリヒチアン期）の地層。アンキロサウルスのよろいの骨70個あまりと、歯が見つかっている。",
        sources: ["arbourMallon2017"],
      },
      { text: "この地層の環境（植物・気温など）は、DINOVA ではまだ調べていない。", sources: [] },
    ],
    conditions: { plants: [], water: [], sources: [] },
  },
  frenchman: {
    name: "フレンチマン層",
    place: "北アメリカの西部（カナダのサスカチュワン州）",
    eraMa: { min: 66, max: 72.2, sources: ["arbourMallon2017", "icsChart"] },
    facts: [
      { text: "白亜紀の最後（マーストリヒチアン期）の地層。アンキロサウルスのよろいの骨が見つかっている。", sources: ["arbourMallon2017"] },
      { text: "この地層の環境（植物・気温など）は、DINOVA ではまだ調べていない。", sources: [] },
    ],
    conditions: { plants: [], water: [], sources: [] },
  },
  ferris: {
    name: "フェリス層",
    place: "北アメリカの西部（アメリカのワイオミング州）",
    eraMa: { min: 66, max: 72.2, sources: ["arbourMallon2017", "icsChart"] },
    facts: [
      {
        text: "白亜紀の最後（マーストリヒチアン期）の部分から、アンキロサウルスの歯とよろいの骨が見つかっている。",
        sources: ["arbourMallon2017"],
      },
      { text: "この地層の環境（植物・気温など）は、DINOVA ではまだ調べていない。", sources: [] },
    ],
    conditions: { plants: [], water: [], sources: [] },
  },
  denver: {
    name: "デンバー層",
    place: "北アメリカの西部（アメリカのコロラド州）",
    // 論文は「マーストリヒチアン期の後半」と書く。後半の境目は表に無いので、期の全体にした
    eraMa: { min: 66, max: 72.2, sources: ["claessensLoewen2015", "icsChart"] },
    facts: [
      {
        text: "白亜紀の最後（マーストリヒチアン期の後半）の地層。オルニトミムスに初めて名前が付いた化石（ベロックスの足と手の一部）が見つかった。",
        sources: ["claessensLoewen2015"],
      },
      { text: "この地層の環境（植物・気温など）は、DINOVA ではまだ調べていない。", sources: [] },
    ],
    conditions: { plants: [], water: [], sources: [] },
  },
  horseshoeCanyon: {
    name: "ホースシュー・キャニオン層",
    place: "北アメリカの西部（カナダのアルバータ州）",
    eraMa: { min: 67, max: 73, sources: ["eberth2010"] },
    facts: [
      {
        text: "約7,300万〜6,700万年前の、約600万年の間にたまった地層。海に近い低地で、下の半分には石炭の層（泥炭の沼の跡）が多い。途中には、季節によって乾いた時期もあった。",
        sources: ["eberth2010"],
      },
      {
        text: "羽毛の残ったオルニトミムスの化石が3体（子ども1体・大人2体）見つかった。",
        sources: ["zelenitsky2012"],
      },
    ],
    conditions: {
      // 植物は調べていない。水は、石炭の層（泥炭の沼）と、海とまじわる所があることから
      plants: [],
      water: ["swamp", "seaCoast"],
      sources: ["eberth2010"],
    },
  },
  dinosaurPark: {
    name: "ダイナソー・パーク層",
    place: "北アメリカの西部（カナダのアルバータ州）",
    eraMa: { min: 74.8, max: 76.5, sources: ["currie2010"] },
    facts: [
      {
        text: "約7,650万〜7,480万年前にたまった、砂・細かい砂・泥の地層。40種より多い恐竜と、75種より多い恐竜でない生き物（魚・カエル・カメ・ワニ・翼竜・鳥・ほ乳類など）、500種より多い植物（多くは花粉。葉や木の幹もある）が見つかっている。",
        sources: ["currie2010"],
      },
      { text: "しっぽまで羽毛の残ったオルニトミムスの化石が見つかった。", sources: ["vanDerReest2016"] },
    ],
    conditions: { plants: [], water: [], sources: [] },
  },
} satisfies Record<string, Habitat>;

export type HabitatId = keyof typeof HABITATS;
