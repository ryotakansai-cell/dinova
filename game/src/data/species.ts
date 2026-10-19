// 図鑑の恐竜のデータ。
// 1種類を1つのオブジェクトにして配列に並べる。種類を増やすときは、ここに1つ足すだけで図鑑の一覧と解説に出る。
// 文は子どもも読むので短くする。事実の文には、必ず出典（sources.ts の id）を付ける。
// 研究が分かれている所は debated に、分かっていない所は unknown に分けて書き、言い切らない。

import type { Fact, HabitatId, PlantKind, Range } from "./habitats";

export type Diet = "herbivore" | "carnivore";
export const DIET_LABEL: Record<Diet, string> = { herbivore: "草食", carnivore: "肉食" };

// Range は habitats.ts（地層の年代にも使う）で決めて、ここからも使えるようにする
export type { Range };

export type SpeciesInfo = {
  // パークの恐竜（dinos.ts の SpeciesId）と同じ文字にする。パークで恐竜をクリックしたときに、この id で解説を開く
  id: string;
  name: {
    ja: string;
    en: string;
    scientific: string;
    meaning: Fact; // 名前の意味
  };
  summary: string; // ひとことで
  diet: Diet;
  eraMa: Range; // 何百万年前か（Ma は「100万年前」の単位）
  habitat: HabitatId;
  lengthM: Range;
  weightT: Range;
  food: Fact[];
  known: Fact[]; // 研究で分かっていること
  debated: Fact[]; // 研究が分かれていること
  unknown: Fact[]; // 分かっていないこと
  dinova: Fact[]; // DINOVA の復元で選んだこと（出典は、その選び方の根拠）
  // ゲームの「生態に合わないと育たない」に使う条件（まだゲームでは使っていない）。
  // 何を食べたかは研究で分からない所が多いので、これはゲームの目安。図鑑の文と分けて持つ
  needs: { food: { plants: PlantKind[] } | { prey: string[] } };
  model?: {
    url: string; // public/ の下の GLB
    clip: string; // 図鑑で再生する動き
  };
};

export const SPECIES_INFO: SpeciesInfo[] = [
  {
    id: "triceratops",
    name: {
      ja: "トリケラトプス",
      en: "Triceratops",
      scientific: "Triceratops",
      meaning: { text: "「3本の角のある顔」という意味。", sources: ["nhmTriceratops"] },
    },
    summary: "大きな3本の角と、えりかざりを持つ草食の恐竜。",
    diet: "herbivore",
    eraMa: { min: 66, max: 68, sources: ["nhmTriceratops"] },
    habitat: "hellCreek",
    lengthM: { min: 9, max: 9, sources: ["nhmTriceratops"] },
    weightT: { min: 10, max: 10, sources: ["nhmTriceratops"] },
    food: [
      { text: "植物を食べた。", sources: ["nhmTriceratops"] },
      {
        text: "近い仲間（角竜）の研究では、地面から約1mより低い所の植物を食べていたと考えられている。",
        sources: ["mallon2013"],
      },
    ],
    known: [
      {
        text: "えりかざりの骨に、けがの跡が多い。角で仲間どうし戦った跡と考えられている。近い仲間のセントロサウルスより、ずっと多かった。",
        sources: ["farke2009"],
      },
    ],
    debated: [
      {
        text: "前足の形。サイのように前足を体の真下に下ろしていたという研究と、真下でも横に張り出すのでもない、その中間で、ひじを曲げていたという研究がある。",
        sources: ["paulChristiansen2000", "thompsonHolmes2007"],
      },
      {
        text: "トロサウルスという恐竜は、トリケラトプスが年を取った姿だという研究がある。別の恐竜だという反対の研究もあり、決着していない。",
        sources: ["scannellaHorner2010", "longrichField2012"],
      },
    ],
    unknown: [
      { text: "体の色。色の粒が残った化石が見つかっていない。", sources: [] },
      {
        text: "皮膚。皮膚の跡が残った化石（愛称「レーン」）が博物館にある。でも、2012年の時点では論文として詳しく発表されていなかった。しっぽの「毛」のようなものも、本物かは分かっていない。",
        sources: ["smithsonianTriceratopsSkin"],
      },
      { text: "どの植物を食べていたか。おなかの中身が残った化石が見つかっていない。", sources: [] },
      { text: "どうやって寝ていたか。オスとメスの見分け方。", sources: [] },
    ],
    dinova: [
      { text: "体の色は想像。研究では分かっていない。", sources: [] },
      { text: "皮膚は鱗にした。しっぽの毛は、本物か分かっていないので付けていない。", sources: ["smithsonianTriceratopsSkin"] },
      {
        text: "前足は、横に張り出さず、肩の下に近い所につけた。ひじは少し曲げている。",
        sources: ["paulChristiansen2000", "thompsonHolmes2007"],
      },
      {
        text: "寝るときは、足を体の下に折りたたんで伏せる。トリケラトプスの寝方は分からないので、近い仲間の鳥やワニに合わせた。",
        sources: [],
      },
    ],
    // 何を食べたかは分かっていないので、すんでいた所に多かった植物と、低い所の植物を目安にした
    needs: { food: { plants: ["flowering", "fern", "conifer"] } },
    model: { url: "/models/triceratops.glb", clip: "Idle" },
  },
  {
    id: "trex",
    name: {
      ja: "ティラノサウルス",
      en: "Tyrannosaurus",
      scientific: "Tyrannosaurus rex",
      meaning: { text: "「暴君のトカゲ」という意味。rex はラテン語で「王」。", sources: ["nhmTrex"] },
    },
    summary: "大きな頭と強いあごを持つ、肉食の恐竜。",
    diet: "carnivore",
    eraMa: { min: 66, max: 68, sources: ["nhmTrex"] },
    habitat: "hellCreek",
    // ふつうは約12m。いちばん大きな SUE は 40.5フィート（約12.3m）
    lengthM: { min: 12, max: 12.3, sources: ["nhmTrex", "fieldSue"] },
    // 博物館によって推定がちがう（ロンドン: 5〜7トン、大きいものは8トンより重い。シカゴ: SUE は約9トン）
    weightT: { min: 5, max: 9, sources: ["nhmTrex", "fieldSue"] },
    food: [
      { text: "肉を食べた。生きた動物をおそい、死んだ動物も食べた。", sources: ["nhmTrex"] },
      {
        text: "トリケラトプスの腰の骨に、ティラノの歯の跡が残っている。",
        sources: ["ericksonOlson1996"],
      },
      {
        text: "カモノハシ竜（たぶんエドモントサウルス）のしっぽの骨に、ティラノの歯がささったまま治った跡がある。生きた恐竜をおそい、にげられたこともあった。",
        sources: ["depalma2013"],
      },
    ],
    known: [
      {
        text: "骨の年輪から、14歳ごろから急に大きくなり、いちばん速いときは1日に約2kg太った。約20年で大人になり、長くて28年ほど生きた。",
        sources: ["erickson2004"],
      },
      {
        text: "いちばん有名な化石「SUE（スー）」は、28歳で死んだ。骨の約90%が見つかっている。",
        sources: ["fieldSue"],
      },
      {
        text: "首・腰・しっぽの皮膚の跡の化石は、小さな鱗だった。",
        sources: ["bell2017"],
      },
      {
        text: "前足はとても小さく、指は2本。",
        sources: ["smithsonianTrexFinger", "nhmTrex"],
      },
      { text: "歯は約60本。長いものは20cmほど。", sources: ["nhmTrex"] },
      {
        text: "体が大きすぎて、速く走るには足の筋肉が足りなかったと考えられている。ふだん歩く速さは秒速約1.3m（人が歩くくらい）という推定がある。",
        sources: ["hutchinsonGarcia2002", "vanBijlert2021"],
      },
    ],
    debated: [
      {
        text: "唇があったか。トカゲのような唇があり、口を閉じると歯が隠れたという研究がある。唇は無かったと考える研究者もいて、決着していない。",
        sources: ["cullen2023"],
      },
      {
        text: "羽毛があったか。見つかった皮膚は鱗だったが、体の一部だけ。近い仲間のユウティラヌスには羽毛があったので、背中などに少し羽毛があった可能性は残っている。",
        sources: ["bell2017", "xu2012"],
      },
      {
        text: "小さな前足を何に使ったか。群れで食べるときに、仲間のあごにかまれないよう短くなった、という仮説がある。",
        sources: ["padian2022"],
      },
    ],
    unknown: [
      { text: "体の色。色の粒が残った化石が見つかっていない。", sources: [] },
      { text: "オスとメスの見分け方。", sources: [] },
    ],
    dinova: [
      {
        text: "唇があって、口を閉じると歯が隠れる形にした。新しい研究に合わせた。",
        sources: ["cullen2023"],
      },
      { text: "皮膚は鱗。羽毛は付けていない。", sources: ["bell2017"] },
      {
        text: "背中はほぼ水平で、しっぽは地面につけずに後ろへのばす。昔の怪獣のような立ち姿にはしない。",
        sources: [],
      },
      {
        text: "体の色は想像。すんでいた森の木もれ日にとけこむよう、こいオリーブ茶色に、とぎれたしま模様にした。",
        sources: [],
      },
    ],
    // 化石で分かっている獲物（歯の跡・治った傷）
    needs: { food: { prey: ["triceratops", "edmontosaurus"] } },
    model: { url: "/models/trex.glb", clip: "Idle" },
  },
  {
    id: "edmontosaurus",
    name: {
      ja: "エドモントサウルス",
      en: "Edmontosaurus",
      scientific: "Edmontosaurus annectens",
      meaning: { text: "「エドモントンのトカゲ」という意味。エドモントンはカナダの町。", sources: ["nhmEdmontosaurus"] },
    },
    summary: "平たいくちばしを持つ、草食のカモノハシ竜。群れで暮らしていたと考えられている。",
    diet: "herbivore",
    // ヘル・クリーク層（約6,800万〜6,600万年前）の、白亜紀の最後の時代（マーストリヒチアン）の地層から見つかる
    eraMa: { min: 66, max: 68, sources: ["ullmann2017", "wosikEvans2022", "tholt2025"] },
    habitat: "hellCreek",
    // 大人は約 9.8〜10.7m。大きなものは 11〜12m と推定された。ロンドン自然史博物館は、仲間全体（属）で 13m としている
    lengthM: { min: 10, max: 12, sources: ["wosikEvans2022"] },
    // 大人の平均は約5.6トン。大きな骨格では約6.6〜6.9トン
    weightT: { min: 5.6, max: 6.9, sources: ["wosikEvans2022"] },
    food: [{ text: "植物を食べた。", sources: ["nhmEdmontosaurus"] }],
    known: [
      {
        text: "ミイラのような化石が2体見つかった（アメリカのワイオミング州。若いものと、大人になったばかりのもの）。皮膚・トゲ・ひづめの形が、1mm より薄い粘土の膜になって残っていた。体そのものが残ったのではない。",
        sources: ["sereno2025", "uchicagoMummies2025"],
      },
      {
        text: "首から背中に、骨ではない肉のとさかがあった（若いものでは高いとさか）。腰の上からしっぽにかけては、トゲが1列に並んでいた。トゲは背骨1つに1本ずつ。",
        sources: ["sereno2025", "uchicagoMummies2025", "serenoLab2025"],
      },
      {
        text: "後ろ足の3本の指の先は、くさびの形のひづめでおおわれていた。ひづめの後ろには、かかとの肉のふくらみもあった。前足は、ひづめだけで地面についた。",
        sources: ["sereno2025", "uchicagoMummies2025"],
      },
      { text: "体のほとんどは、1〜4mm の小さな丸い鱗でおおわれていた。", sources: ["uchicagoMummies2025"] },
      {
        text: "ヘル・クリーク層には、エドモントサウルスの骨だけがたくさん集まった場所（ボーンベッド）が2か所ある。若いものから大人までの群れが、一度に死んだと考えられている。群れで暮らしていた証拠とされる。",
        sources: ["ullmann2017", "wosikEvans2022"],
      },
      {
        text: "骨の年輪から、9歳ごろに大人の大きさの95%になった。いちばん年をとった骨は、18歳より上だった。",
        sources: ["wosikEvans2022"],
      },
    ],
    debated: [
      {
        text: "高い木の葉を食べたか、地面に近い植物を食べたか。歯の細かいすり傷を調べた研究は、地面に近い植物を食べることが多かった（草をはむような食べ方）と考えている。",
        sources: ["williams2009"],
      },
      {
        text: "子どもの暮らし方。ボーンベッドの1つには、1〜2歳の子どもがほとんどいなかった。子どもは別に集まって暮らし、2〜3歳で大人の群れに加わった、という考えがある。",
        sources: ["wosikEvans2022"],
      },
    ],
    unknown: [
      {
        text: "体の色。ミイラの化石も、皮膚の形が薄い粘土の膜になって残ったもので、色は分かっていない。",
        sources: ["sereno2025"],
      },
      { text: "群れが一度に死んだ理由。", sources: [] },
      { text: "どうやって寝ていたか。オスとメスの見分け方。", sources: [] },
    ],
    dinova: [
      { text: "体の色は想像。背中は濃い緑にまだら模様、おなかは白っぽくした。", sources: [] },
      {
        text: "首から背中の肉のとさかと、腰からしっぽのトゲの列を付けた（2025年のミイラの研究に合わせた）。ただし、今のモデルのとさかは低い。",
        sources: ["sereno2025", "serenoLab2025"],
      },
      { text: "ふだんは4本の足で歩く形にした。前足もひづめで地面についていたことが、ミイラから分かっている。", sources: ["uchicagoMummies2025"] },
      {
        text: "寝るときは、足を体の下に折りたたんでしゃがむ。寝方は分からないので、近い仲間の鳥やワニに合わせた。",
        sources: [],
      },
    ],
    // 何を食べたかは分かっていないので、すんでいた所に多かった植物と、低い所の植物を目安にした
    needs: { food: { plants: ["flowering", "fern", "conifer"] } },
    model: { url: "/models/edmontosaurus.glb", clip: "Idle" },
  },
];

// どの恐竜にも当てはまる「復元」の話。図鑑の一覧の下に出す
export const ABOUT_RESTORATION: Fact[] = [
  {
    text: "DNA は時間がたつとこわれる。モアという鳥の骨では、約521年で半分になった。この計算では、6,600万年前の恐竜の DNA は残らない。",
    sources: ["allentoft2012"],
  },
  {
    text: "だから本当は、恐竜をよみがえらせることはできない。DINOVA の恐竜は、化石の研究をもとにした「復元」。分かっていない所（色など）は想像で、図鑑にそう書いている。",
    sources: [],
  },
];

export function findSpecies(id: string): SpeciesInfo | undefined {
  return SPECIES_INFO.find((s) => s.id === id);
}
