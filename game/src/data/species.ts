// 図鑑の恐竜のデータ。
// 1種類を1つのオブジェクトにして配列に並べる。種類を増やすときは、ここに1つ足すだけで図鑑の一覧と解説に出る。
// 文は子どもも読むので短くする。事実の文には、必ず出典（sources.ts の id）を付ける。
// 研究が分かれている所は debated に、分かっていない所は unknown に分けて書き、言い切らない。

import type { Fact, HabitatId, PlantKind, Range } from "./habitats";

export type Diet = "herbivore" | "carnivore" | "piscivore";
export const DIET_LABEL: Record<Diet, string> = { herbivore: "草食", carnivore: "肉食", piscivore: "魚食" };

// 生き物のなかま。図鑑には恐竜でない生き物（空を飛ぶ翼竜など）も載せるので、恐竜かどうかをデータで持つ。
// 「プテラノドンは恐竜」と思っている子どもは多いので、一覧と解説の両方で「恐竜ではない」と分かるようにする
// pseudosuchian はワニの側の仲間（偽鰐類）。恐竜とは、三畳紀に分かれた別の枝（2026-11-04。エフィギア・ヘスペロスクス）
export type Group = "dinosaur" | "pterosaur" | "pseudosuchian";
export const GROUP_LABEL: Record<Group, string> = { dinosaur: "恐竜", pterosaur: "翼竜（恐竜ではない）", pseudosuchian: "ワニの側の仲間（恐竜ではない）" };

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
  group?: Group; // 省くと恐竜
  diet: Diet;
  eraMa: Range; // 何百万年前か（Ma は「100万年前」の単位）
  // 化石が見つかる地層（全部）。研究に忠実にするため、見つかった地層はすべて書く（2026-10-25 に1つから変えた）。
  // 1つ目は「主な地層」で、ゲームの環境（元気の植物）と、経営の発掘場の代表に使う。主な地層には、環境（植物・水）を調べてある地層を選ぶ
  habitats: HabitatId[];
  lengthM?: Range; // 体長。翼竜は体長の測り方が決まっておらず、ふつう翼幅で大きさを言うので、省いて wingspanM を書く
  wingspanM?: Range; // 翼幅（空を飛ぶ生き物）
  weightT?: Range; // 確かめられる数字が無い種は省く（図鑑には「分かっていない」と出す）
  food: Fact[];
  known: Fact[]; // 研究で分かっていること
  debated: Fact[]; // 研究が分かれていること
  unknown: Fact[]; // 分かっていないこと
  dinova: Fact[]; // DINOVA の復元で選んだこと（出典は、その選び方の根拠）
  // ゲームの「生態に合わないと育たない」に使う条件（2026-10-24 から、食べる植物を元気の計算に使う。genki.ts）。
  // 何を食べたかは研究で分からない所が多いので、これはゲームの目安。図鑑の文と分けて持つ
  // fish: 魚を食べる（魚は図鑑にいないので、種の id ではなく「魚」として持つ）
  needs: { food: { plants: PlantKind[] } | { prey: string[] } | { fish: true } };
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
    habitats: ["hellCreek"],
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
    habitats: ["hellCreek"],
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
    habitats: ["hellCreek"],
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
  {
    id: "maiasaura",
    name: {
      ja: "マイアサウラ",
      en: "Maiasaura",
      scientific: "Maiasaura peeblesorum",
      meaning: {
        text: "「よいお母さんトカゲ」という意味。巣と、その中の子どもの化石をもとに名前が付けられた。",
        sources: ["nhmMaiasaura", "hornerMakela1979"],
      },
    },
    summary: "巣と子どもの化石で知られる、草食のカモノハシ竜。頭の上に小さな固いとさかがある。",
    diet: "herbivore",
    // トゥー・メディスン層の中で、マイアサウラのボーンベッド（約7,860万年前）から、巣の層（約7,790万年前より古い）まで
    eraMa: { min: 77.9, max: 78.6, sources: ["rogers2024"] },
    habitats: ["twoMedicine"],
    lengthM: { min: 9, max: 9, sources: ["nhmMaiasaura"] },
    // 博物館は 2,500kg。骨の年輪の研究では、3歳で大人の体重の 36%（約1,260kg）なので、大人は約3.5トンの計算になる
    weightT: { min: 2.5, max: 3.5, sources: ["nhmMaiasaura", "woodward2015"] },
    food: [
      { text: "植物を食べた。", sources: ["nhmMaiasaura"] },
      {
        text: "同じ地層から、木のかけらがたくさん入った大きなふんの化石が見つかった。ある場所のふんは、まわりの骨や卵の殻から、マイアサウラのものと考えられている。くさりかけた針葉樹の木を、わざわざ食べていたらしい。",
        sources: ["chin2007"],
      },
    ],
    known: [
      { text: "1979年に、巣と、その中の子どもの化石をもとに名前が付けられた。", sources: ["hornerMakela1979", "nhmMaiasaura"] },
      { text: "たくさんの巣が集まった場所（巣の集団）をつくったと考えられている。", sources: ["nhmGoodParents"] },
      {
        text: "すねの骨 50本の年輪を調べた研究がある。生まれて1年で、骨の太さが大人の半分をこえるほど速く育った。3歳で大人の体重の約36%（約1,260kg）になり、8歳を過ぎると骨が大人になった。",
        sources: ["woodward2015"],
      },
      {
        text: "生まれた年に、約90%が死んだ。そのあとの7年ほどは、死ぬ割合がいちばん低かった（1年に約13%）。",
        sources: ["woodward2015"],
      },
      {
        text: "頭の上のとさかは、骨でできた固いもの。若い個体には無く、大人になってからできた。",
        sources: ["mcfeeters2021"],
      },
    ],
    debated: [
      {
        text: "親が子の世話をしたか。巣の中の子どもの骨から、親が食べ物を運び、子を守ったと考える研究者がいる。ただし、まだ研究が分かれている。",
        sources: ["nhmGoodParents"],
      },
      {
        text: "2025年の研究は、生まれたばかりの子の骨から体のはたらきの速さを推定し、親の世話が要る鳥のひなに近いと考えた。巣にいたのは40〜75日ほどと計算された。",
        sources: ["bert2025"],
      },
    ],
    unknown: [
      { text: "体の色。", sources: [] },
      { text: "どうやって寝ていたか。オスとメスの見分け方。", sources: [] },
    ],
    dinova: [
      { text: "体の色は想像。雨の少ない季節がある土地に合わせて、くすんだピンクがかった茶色にした。背中は濃く、おなかは淡い。", sources: [] },
      {
        text: "とさかの赤と、ほほ・のどのピンクも想像。とさかは大人になってからできるので、大人どうしの合図に使ったと考えて、目立つ色にした。",
        sources: ["mcfeeters2021"],
      },
      { text: "ふだんは4本の足で歩く形にした（2本でも4本でも歩けたと考えられている）。", sources: ["nhmMaiasaura"] },
      { text: "寝るときは、足を体の下に折りたたんでしゃがむ。寝方は分からないので、近い仲間の鳥やワニに合わせた。", sources: [] },
    ],
    // 何を食べたかで化石の証拠があるのは、ふんの中の針葉樹だけ
    needs: { food: { plants: ["conifer"] } },
    model: { url: "/models/maiasaura.glb", clip: "Idle" },
  },
  {
    id: "einiosaurus",
    name: {
      ja: "エイニオサウルス",
      en: "Einiosaurus",
      scientific: "Einiosaurus procurvicornis",
      meaning: { text: "「バイソンのトカゲ」という意味。種の名前の procurvicornis は「前へ曲がった角」。", sources: ["nhmEiniosaurus"] },
    },
    summary: "鼻の上に、前へ下へ曲がった角を持つ、草食の角竜。えりかざりに長いトゲが2本ある。",
    diet: "herbivore",
    // 化石の出る高さは、約7,524万年前の火山灰の層より上で、約7,443万年前の火山灰の層より下
    eraMa: { min: 74.4, max: 75.2, sources: ["rogers2024"] },
    habitats: ["twoMedicine"],
    // 体長 4.5m・体重 1.3トンは Paul 2010（本のページは見ておらず、Wikipedia の引用。sources.ts のコメント）。博物館は 6m
    lengthM: { min: 4.5, max: 6, sources: ["paul2010", "nhmEiniosaurus"] },
    weightT: { min: 1.3, max: 1.3, sources: ["paul2010"] },
    food: [{ text: "植物を食べた。", sources: ["nhmEiniosaurus"] }],
    known: [
      {
        text: "1995年に名前が付けられた。頭の骨3つと、たくさんの骨が、2か所のボーンベッドから見つかっている。",
        sources: ["sampson1995"],
      },
      {
        text: "少なくとも15頭が見つかっていて、2か所のボーンベッドは、どちらもエイニオサウルスの骨ばかり。トゥー・メディスン層でいちばんよく見つかる角竜の1つ。",
        sources: ["wilsonScannella2021"],
      },
      { text: "鼻の上の大きな角は、下へ曲がっている。", sources: ["nhmEiniosaurus"] },
      {
        text: "若い個体の頭の骨から、えりかざりが先に大人の大きさになり、顔と鼻の角はそのあとで育ったと分かった。",
        sources: ["wilsonScannella2021"],
      },
    ],
    debated: [
      {
        text: "えりかざりや角は何のためにあったか。名前を付けた研究は、オスとメスの関係（相手を選ぶ・争う）で進化した飾りだろうと考えた。角竜46種を比べた研究では、「ほかの種と見分けるため」という考えは支持されなかった。",
        sources: ["sampson1995", "knapp2018"],
      },
    ],
    unknown: [
      { text: "体の色。", sources: [] },
      { text: "どうやって寝ていたか。オスとメスの見分け方。", sources: [] },
    ],
    dinova: [
      { text: "体の色は想像。乾いた土地の色に合わせて茶色にし、おなかは淡くした。", sources: [] },
      {
        text: "えりかざりのオレンジも想像。えりかざりは仲間への合図に使ったと考える研究者が多いので、目立つ色にした。",
        sources: ["sampson1995", "knapp2018"],
      },
      { text: "前足は肩の真下に手がつく形にした。", sources: [] },
      { text: "寝るときは、足を体の下に折りたたんでしゃがむ。寝方は分からないので、近い仲間の鳥やワニに合わせた。", sources: [] },
    ],
    // 何を食べたかは分かっていないので、同じ地層で確かめた植物（針葉樹）を目安にした
    needs: { food: { plants: ["conifer"] } },
    model: { url: "/models/einiosaurus.glb", clip: "Idle" },
  },
  // --- モリソン層（ジュラ紀）の2種。2026-10-22。調べたことは docs/morrison.md
  {
    id: "stegosaurus",
    name: {
      ja: "ステゴサウルス",
      en: "Stegosaurus",
      scientific: "Stegosaurus stenops",
      meaning: { text: "「屋根のトカゲ」という意味。", sources: ["nhmStegosaurus"] },
    },
    summary: "背中に大きな板が並び、しっぽの先にトゲを持つ、草食の恐竜。ジュラ紀の恐竜。",
    diet: "herbivore",
    eraMa: { min: 145, max: 152, sources: ["nhmStegosaurus"] },
    habitats: ["morrison"],
    lengthM: { min: 9, max: 9, sources: ["nhmStegosaurus"] },
    // ほぼ全身の骨格「ソフィー」の体重。ソフィーは大人になりきる前の個体（Maidment ら 2015）なので、大人はもっと重かったはず。
    // 大人の体重を骨格から計算した値は、今回確かめていない
    weightT: { min: 1.6, max: 1.6, sources: ["brassey2015"] },
    food: [{ text: "植物を食べた。大きくて、ゆっくり動く草食の恐竜。", sources: ["nhmStegosaurus"] }],
    known: [
      { text: "背中の板は、骨格にくっついていたのではなく、皮ふの中にうまっていた。", sources: ["nhmStegosaurus"] },
      { text: "脳は、スモモ（プラム）くらいの大きさだった。", sources: ["nhmStegosaurus"] },
      { text: "しっぽの先のトゲで、身を守ったと考えられている。", sources: ["nhmStegosaurus"] },
      {
        text: "ほぼ全身がそろった骨格「ソフィー」が、ワイオミング州で見つかっている。死んですぐ池のような所にうまったので、よく残った。骨から、まだ大人になりきっていなかったと分かった。",
        sources: ["maidment2015"],
      },
      {
        text: "ソフィーの体重は、骨格をコンピューターの中で組み立てて、約1,560kg と計算された。",
        sources: ["brassey2015"],
      },
      {
        text: "2024年、コロラド州で見つかった骨格「アペックス」が競売にかけられ、約4,460万ドルで売れた。恐竜の化石でいちばん高い値段。研究者からは、博物館や大学が化石を買えなくなる、と心配する声が出た。",
        sources: ["popsciApex2024"],
      },
    ],
    debated: [
      {
        text: "背中の板は何のためにあったか。風で体を冷やす「ひれ」だったという研究がある。板の血管の跡は、板が育つためのもので、主に仲間や種を見分けるための飾りだった、と考える研究もある。博物館は、敵をおどかしたか、仲間を見分けたのかもしれない、と書いている。",
        sources: ["farlow1976", "main2005", "nhmStegosaurus"],
      },
      {
        text: "しっぽのトゲは、どの向きに生えていたか。外へ斜めに約45度で開く復元がある。つながったまま見つかった骨格のトゲの向きは、うまる前に体がくさって、しっぽの方へ寄った形かもしれず、生きていたときは、もっと横を向いていたという考えもある。",
        sources: ["mallison2011"],
      },
    ],
    unknown: [
      { text: "体の色。", sources: [] },
      { text: "どうやって寝ていたか。オスとメスの見分け方。", sources: [] },
      { text: "大人の体重（ソフィーは大人になりきる前だった）。", sources: ["maidment2015"] },
    ],
    dinova: [
      {
        text: "体の色は想像。雨の少ない開けた土地に合わせて黄土色にし、おなかは淡くした。板の輪の模様も想像で、板が仲間への合図だったという考えを見せるため、目立つ模様にした。",
        sources: ["main2005"],
      },
      { text: "背中の板は2列にして、左右で互い違いに並べた。", sources: [] },
      { text: "しっぽのトゲは、上と外へ斜めに開く形にした。向きは研究で分かれている。", sources: ["mallison2011"] },
      { text: "寝るときは、足を体の下に折りたたんでしゃがむ。寝方は分からないので、近い仲間の鳥やワニに合わせた。", sources: [] },
    ],
    // 何を食べたかは分かっていないので、同じ地層で見つかっている低い植物（シダ・ソテツ）を目安にした
    needs: { food: { plants: ["fern", "cycad"] } },
    model: { url: "/models/stegosaurus.glb", clip: "Idle" },
  },
  {
    id: "allosaurus",
    name: {
      ja: "アロサウルス",
      en: "Allosaurus",
      scientific: "Allosaurus fragilis",
      meaning: { text: "「ちがうトカゲ」という意味。", sources: ["nhmAllosaurus"] },
    },
    summary: "ジュラ紀の北アメリカにいた、大きな肉食の恐竜。ふちがギザギザの、短剣のような歯を持つ。",
    diet: "carnivore",
    eraMa: { min: 145, max: 152, sources: ["nhmAllosaurus"] },
    habitats: ["morrison"],
    lengthM: { min: 9.7, max: 9.7, sources: ["nhmAllosaurus"] },
    weightT: { min: 2.7, max: 2.7, sources: ["nhmAllosaurus"] },
    food: [
      {
        text: "同じころの草食の恐竜をおそって食べた。ステゴサウルスもおそったかもしれない。大きな竜脚類（首の長い恐竜）の死体も食べた。",
        sources: ["nhmAllosaurus"],
      },
    ],
    known: [
      { text: "歯は短剣のような形で、ふちがギザギザになっている。", sources: ["nhmAllosaurus"] },
      {
        text: "ユタ州のクリーブランド・ロイドの採掘場では、アロサウルスが46頭より多く見つかっている。",
        sources: ["blmJurassicNM"],
      },
      {
        text: "1991年にワイオミング州で見つかった、大人になりきる前の個体（愛称「ビッグ・アル」）は、あばら骨・背骨・肩・手・足など、たくさんの骨にけがや病気の跡があった。",
        sources: ["hanna2002"],
      },
      { text: "皮ふの跡の化石から、体は鱗におおわれていたと分かっている。", sources: ["hendrickx2022"] },
      {
        text: "2020年、モリソン層の下の方（古い方）の地層から、新しい種 アロサウルス・ジムマドセニ が名付けられた。鼻の横に、刃のようなとさかがある。",
        sources: ["chureLoewen2020"],
      },
    ],
    debated: [
      {
        text: "どうやって獲物をしとめたか。頭の骨の強さをコンピューターで計算した研究では、かむ力は弱いのに、頭の骨はとても丈夫だった。特別な食べ方をしていたと考えられている。",
        sources: ["rayfield2001"],
      },
      {
        text: "群れで狩りをしたか。骨がまとまって見つかるので群れという考えもあるが、協力していたかは分からない。仲間のアロサウルスにかまれた跡のある骨もある。",
        sources: ["nhmAllosaurus"],
      },
    ],
    unknown: [
      { text: "体の色。", sources: [] },
      { text: "生きている大きな草食の恐竜をおそったのか、おもに死体を食べたのか。", sources: ["nhmAllosaurus"] },
      { text: "どうやって寝ていたか。", sources: [] },
    ],
    dinova: [
      {
        text: "体の色は想像。川ぞいの林でまちぶせしやすいよう、オリーブ色にまだら模様にした。目の前の出っぱりの赤も想像で、仲間への合図の色にした。",
        sources: [],
      },
      {
        text: "唇があって、口を閉じると歯が隠れる形にした（ティラノと同じ）。唇があったかは、研究で分かれている。",
        sources: ["cullen2023"],
      },
      {
        text: "寝るときは、足の甲を地面につけてしゃがむ。獣脚類がしゃがんで休んだ跡の化石にならった（ティラノと同じ）。",
        sources: [],
      },
    ],
    needs: { food: { prey: ["stegosaurus"] } },
    model: { url: "/models/allosaurus.glb", clip: "Idle" },
  },
  // --- 三畳紀の2種。2026-10-24。調べたことは docs/triassic.md
  {
    id: "coelophysis",
    name: {
      ja: "コエロフィシス",
      en: "Coelophysis",
      scientific: "Coelophysis bauri",
      meaning: { text: "「中が空っぽの形」という意味。手足の骨の中が空洞になっているため。", sources: ["nhmCoelophysis"] },
    },
    summary: "細くて軽い体の、小さな肉食の恐竜。三畳紀の恐竜。",
    diet: "carnivore",
    eraMa: { min: 201.4, max: 205.7, sources: ["bugosMcDavid2024"] },
    habitats: ["ghostRanch"],
    lengthM: { min: 2, max: 2, sources: ["nhmCoelophysis"] },
    weightT: { min: 0.027, max: 0.027, sources: ["nhmCoelophysis"] },
    food: [
      {
        text: "速さと身軽さで、虫や小さな爬虫類をつかまえたと考えられている。小さくするどい歯と、物をつかめるかぎ爪で、獲物をおさえた。",
        sources: ["nhmCoelophysis"],
      },
    ],
    known: [
      { text: "手足の骨の中が空洞で、体が軽く、身軽に動けた。", sources: ["nhmCoelophysis"] },
      {
        text: "ニューメキシコ州のゴースト・ランチでは、約30立方mの地層から、少なくとも1,000頭ぶんの骨が見つかっている。",
        sources: ["schwartzGillette1994"],
      },
      {
        text: "昔は、おなかの中に子どもの骨があったので「仲間を食べた」と言われていた。2006年に骨をくわしく調べると、子どものコエロフィシスではなく、ワニに近い仲間の骨だった。",
        sources: ["nesbitt2006", "nhmCoelophysis"],
      },
      {
        text: "若い個体の頭の骨は、大人より目の穴が大きく、歯が短くて平らだった。",
        sources: ["bugosMcDavid2024"],
      },
    ],
    debated: [
      {
        text: "どうして1か所にたくさんいたのか。群れで暮らしていたからとは限らない。死体が川に運ばれて集まり、日照りのような環境の危機でいっぺんに死んだという考えがある。",
        sources: ["schwartzGillette1994"],
      },
    ],
    unknown: [
      { text: "体の色。", sources: [] },
      { text: "皮ふが鱗だったか、羽毛のようなものがあったか。皮ふの跡の化石は見つかっていない。", sources: [] },
      { text: "どうやって寝ていたか。", sources: [] },
    ],
    dinova: [
      { text: "体の色は想像。開けた乾きやすい平原に合わせて、砂のような黄土色に赤茶のしまにした。", sources: [] },
      { text: "皮ふは鱗にした（ほかの大きな肉食の恐竜と同じ）。本当は分かっていない。", sources: [] },
      {
        text: "唇があって、口を閉じると歯が隠れる形にした（ティラノと同じ）。唇があったかは、研究で分かれている。",
        sources: ["cullen2023"],
      },
      { text: "寝るときは、足の甲を地面につけてしゃがむ（ティラノと同じ）。", sources: [] },
    ],
    // 虫や小さな爬虫類は図鑑にいないので、獲物の種は書かない
    needs: { food: { prey: [] } },
    model: { url: "/models/coelophysis.glb", clip: "Idle" },
  },
  {
    id: "plateosaurus",
    name: {
      ja: "プラテオサウルス",
      en: "Plateosaurus",
      // トロッシンゲンの化石の種の名前（Schaeffer ら 2024）。ロンドン自然史博物館のページは P. engelhardti と書く
      scientific: "Plateosaurus trossingensis",
      meaning: { text: "「平らなトカゲ」という意味。", sources: ["nhmPlateosaurus"] },
    },
    summary: "長い首と小さな頭の、草食の恐竜。後ろ足の2本で歩いた。三畳紀の恐竜。",
    diet: "herbivore",
    eraMa: { min: 205.7, max: 227.3, sources: ["schaeffer2024"] },
    habitats: ["trossingen"],
    lengthM: { min: 7, max: 7, sources: ["nhmPlateosaurus"] },
    // 博物館のページの値。骨の年輪から、同じ大きさでも育ち方がばらばらだったと分かっている（Sander & Klein 2005）
    weightT: { min: 4, max: 4, sources: ["nhmPlateosaurus"] },
    food: [{ text: "植物を食べた。", sources: ["nhmPlateosaurus"] }],
    known: [
      {
        text: "後ろ足の2本だけで歩いた。前足の手のひらを下へ向けられず、前足で体を支えられなかった。背中はほぼ水平だった。",
        sources: ["mallison2010", "reissMallison2014"],
      },
      { text: "手は5本指で、親指に大きなかぎ爪があった。", sources: ["nhmPlateosaurus"] },
      {
        text: "ドイツのトロッシンゲンから、かなりそろった骨格が80体より多く見つかっている。",
        sources: ["schaeffer2024"],
      },
      {
        text: "骨の年輪を調べると、同じ大きさでも年齢がばらばらだった。今の爬虫類のように、まわりの環境によって育ち方が変わったと考えられている。",
        sources: ["sanderKlein2005"],
      },
    ],
    debated: [
      {
        text: "4本足でも歩いたか。博物館のページは「2本足か4本足」と書いている。骨の動く範囲と体の重さのかかり方を調べた研究では、2本足でしか歩けなかった。",
        sources: ["nhmPlateosaurus", "mallison2010", "reissMallison2014"],
      },
      {
        text: "群れで暮らしたか。博物館は、ドイツの化石から群れかもしれないと書いている。たくさんの骨は、ぬかるみにはまった個体が長い間にくり返し積み重なったものという考えもある。",
        sources: ["nhmPlateosaurus", "sander1992"],
      },
    ],
    unknown: [
      { text: "体の色。", sources: [] },
      { text: "皮ふのようす（皮ふの跡の化石は見つかっていない）。", sources: [] },
      { text: "どうやって寝ていたか。", sources: [] },
    ],
    dinova: [
      {
        text: "体の色は想像。泥の平原になじむ灰色にし、背中の赤いすじは仲間への合図の色にした。いちばん重い動物なので、隠れるより目立つ方を選んだ。",
        sources: [],
      },
      { text: "2本足で立ち、手は地面につけない形にした。", sources: ["mallison2010"] },
      {
        text: "草を食べる動きは、頭を地面の近くまで下げる動き（水を飲む動きと同じ）で表している。",
        sources: [],
      },
      { text: "寝るときは、足の甲を地面につけてしゃがむ（ティラノと同じ）。", sources: [] },
    ],
    // 何を食べたかは今回調べていないので、目安として低い植物と針葉樹にした
    needs: { food: { plants: ["fern", "conifer"] } },
    model: { url: "/models/plateosaurus.glb", clip: "Idle" },
  },
  // --- ゴースト・ランチのワニの側の仲間（2026-11-04。docs/ghost-ranch.md）。三畳紀の終わりのフィールドに、コエロフィシスと一緒に放せる。
  // 体重（2種とも）とヘスペロスクスの体長は、確かめられる数字が無いので書かない（図鑑には「分かっていない」と出る）
  {
    id: "effigia",
    name: {
      ja: "エフィギア",
      en: "Effigia",
      scientific: "Effigia okeeffeae",
      meaning: {
        text: "見つかったゴースト・ランチと、そこに住んで化石の掘り場にも興味を持っていた画家ジョージア・オキーフにちなむ名前。",
        sources: ["nbcEffigia2006"],
      },
    },
    summary: "2本足で歩く、くちばしの生き物。恐竜にそっくりだが、ワニの側の仲間。",
    group: "pseudosuchian",
    diet: "herbivore",
    eraMa: { min: 201.4, max: 205.7, sources: ["bugosMcDavid2024"] },
    habitats: ["ghostRanch"],
    lengthM: { min: 1.8, max: 1.8, sources: ["nbcEffigia2006"] },
    food: [
      {
        text: "やわらかい植物を食べる草食だったと考えられている。下あごが弱く、口の先の方だけで食べた。",
        sources: ["bestwick2021"],
      },
    ],
    known: [
      {
        text: "2本足で歩き、歯の無いくちばしを持つ。体の形がオルニトミムス（ダチョウのような恐竜）とそっくりだが、恐竜ではなくワニの側の仲間。遠い仲間が同じような体になる「収れん」の例。",
        sources: ["nesbittNorell2006", "nesbitt2007"],
      },
      {
        text: "1947〜48年にゴースト・ランチで掘り出し、博物館にしまってあった石のかたまりの中から、コエロフィシスの骨を探していた研究者がたまたま見つけた。",
        sources: ["nbcEffigia2006"],
      },
      {
        text: "前に別々の名前を付けられていた、シュヴォサウルスの頭の骨と「チャタージー」の体の骨が、同じ仲間のものだと分かった。",
        sources: ["nesbitt2007"],
      },
    ],
    debated: [
      {
        text: "ダチョウのように地面をついばんで食べた、という考えもあった。頭の骨にかかる力を計算すると、ついばむと割れてしまうほどだった。",
        sources: ["bestwick2021"],
      },
    ],
    unknown: [
      { text: "体の色。", sources: [] },
      { text: "体重。確かめられる数字が見つかっていない。", sources: [] },
      { text: "背中に骨の板（皮骨）があったか。資料によって書き方が分かれている。", sources: [] },
    ],
    dinova: [
      {
        text: "体の色は想像。赤い砂と泥の平原になじむ赤茶色にし、のどの明るい色は仲間への合図の色にした。",
        sources: [],
      },
      { text: "骨の板は付けなかった。", sources: [] },
      { text: "寝るときは、足の甲を地面につけてしゃがむ（二足の恐竜と同じ）。", sources: [] },
    ],
    // 「やわらかい植物」が何かは分かっていない。三畳紀のフィールドで低い所に生える、シダとソテツの形の植物を目安にした
    needs: { food: { plants: ["fern", "cycad"] } },
    model: { url: "/models/effigia.glb", clip: "Idle" },
  },
  {
    id: "hesperosuchus",
    name: {
      ja: "ヘスペロスクス",
      en: "Hesperosuchus",
      scientific: "Hesperosuchus agilis",
      meaning: { text: "「西のワニ」という意味。", sources: [] },
    },
    summary: "細い足で地面を走った、ワニの遠い親せき。",
    group: "pseudosuchian",
    diet: "carnivore",
    eraMa: { min: 201.4, max: 205.7, sources: ["bugosMcDavid2024"] },
    habitats: ["ghostRanch"],
    food: [
      {
        text: "小さな動物を食べた肉食と考えられている。歯は笹の葉の形で、前と後ろのふちがぎざぎざ。",
        sources: ["clark2000"],
      },
    ],
    known: [
      {
        text: "今のワニとちがい、足を体の真下にまっすぐ立てて、つま先で歩いた。後ろ足は長く強く、前足は細い。",
        sources: ["clark2000"],
      },
      { text: "背中に、骨の板（皮骨）が2列に並んでいた。", sources: ["clark2000"] },
      {
        text: "コエロフィシスのおなかの中にあった「子どもの骨」は、このヘスペロスクスに近いワニの仲間の骨だった。コエロフィシスは仲間を食べたのではなく、これを食べていた。",
        sources: ["nesbitt2006"],
      },
      { text: "ジャッカルくらいの大きさだった。", sources: ["margulisOhnuma2026"] },
    ],
    debated: [
      {
        text: "ゴースト・ランチで1948年に掘られた石の中の2頭は、どちらもヘスペロスクスと思われていた。2026年に CT で調べ直すと、口先の短い方は別の仲間で、エオスフォロスクスという新しい名前が付いた。",
        sources: ["margulisOhnuma2026"],
      },
      {
        text: "4本足で歩いたか、ときどき2本足で走ったか。2本足と言われた根拠の骨は、のちに別の動物のものと分かった。",
        sources: [],
      },
    ],
    unknown: [
      { text: "体の色。", sources: [] },
      { text: "体長と体重の数字。", sources: [] },
    ],
    dinova: [
      {
        text: "体の色は想像。水辺の緑の所で待ちぶせできるよう、オリーブ灰色に黒い斑点にした。",
        sources: [],
      },
      { text: "ゲームでは体長 1.2m にした（ジャッカルくらいの大きさから決めた目安）。", sources: [] },
      { text: "口を閉じると、唇で歯が隠れる形にした。唇があったかは分かっていない。", sources: [] },
    ],
    // 獲物の種は図鑑にいないので書かない（コエロフィシスと同じ）
    needs: { food: { prey: [] } },
    model: { url: "/models/hesperosuchus.glb", clip: "Idle" },
  },
  // 白亜紀の終わり（マーストリヒチアン期）の2種（2026-10-25。docs/maastrichtian.md）。
  // 経営のフィールドに放せる種を増やすため。ティラノから「守る」役と「逃げる」役
  {
    id: "ankylosaurus",
    name: {
      ja: "アンキロサウルス",
      en: "Ankylosaurus",
      scientific: "Ankylosaurus magniventris",
      meaning: { text: "「くっついたトカゲ」という意味。", sources: ["nhmAnkylosaurus"] },
    },
    summary: "体を骨のよろいでおおい、しっぽの先に骨のこぶを持つ、草食の恐竜。",
    diet: "herbivore",
    eraMa: { min: 66, max: 68, sources: ["nhmAnkylosaurus"] },
    // 最初に名前が付いた化石はヘル・クリーク層。いちばん状態のよい頭の骨と、しっぽのこぶはスコラード層（Arbour & Mallon 2017）
    habitats: ["hellCreek", "scollard", "lance", "frenchman", "ferris"],
    // 頭の骨の大きさから、近い仲間の体の割合で計算した値。いちばん大きな頭の骨の個体は、計算では約10m になるが、
    // 背骨は近い仲間と大きさが変わらないので「8m までなら考えられる」とした（Arbour & Mallon 2017）
    lengthM: { min: 6, max: 8, sources: ["arbourMallon2017"] },
    // 足の骨の太さからの推定。小さい方の骨格で約4.8トン、いちばん大きな頭の骨の個体で約8トン（大きい方は不確か）
    weightT: { min: 4.8, max: 8, sources: ["arbourMallon2017"] },
    food: [
      {
        text: "植物を食べた。低い体と幅の広いくちばしで、シダや低い木など、地面に近い植物を食べたと考えられている。",
        sources: ["nhmAnkylosaurus", "arbourMallon2017"],
      },
    ],
    known: [
      {
        text: "全身の骨格は、まだ見つかっていない。見つかっているのは、頭の骨・よろいの骨・背骨やしっぽの骨の一部など、数体分だけ。",
        sources: ["arbourMallon2017", "nhmAnkylosaurus"],
      },
      {
        text: "アメリカのモンタナ州・ワイオミング州と、カナダのアルバータ州・サスカチュワン州の、白亜紀の最後の地層から見つかる。",
        sources: ["arbourMallon2017"],
      },
      {
        text: "近い仲間より、ずっと大きい。いちばん大きな頭の骨は、目の上の幅が66cm あり、近い仲間のいちばん大きな頭より7割以上大きい。",
        sources: ["arbourMallon2017"],
      },
      {
        text: "鼻の穴は、鼻先の正面ではなく、横の下向きにあいていた。歯は、あごの大きさに比べてとても小さい。",
        sources: ["arbourMallon2017"],
      },
      {
        text: "しっぽの先に、骨のこぶがあった。こぶの幅は約45cm で、体の小さい近い仲間のこぶより大きくはなかった。",
        sources: ["arbourMallon2017"],
      },
      {
        text: "ヘル・クリーク層では、とてもめずらしい。見つかった骨格を数えた調べでは、全体の1%（2体）だった。",
        sources: ["horner2011"],
      },
    ],
    debated: [
      {
        text: "しっぽのこぶを何に使ったか。肉食の恐竜から身を守るためという考えと、仲間どうしの争いに使ったという考えがある。大きなこぶで打つと、相手の骨を折れたという計算がある。近い仲間のズールには、わき腹のトゲが折れて治った跡があり、仲間どうしで打ち合った跡と考えられている。",
        sources: ["arbour2009", "arbour2022"],
      },
      {
        text: "何を食べたか。歯がとても小さいので、やわらかい実や、ときには小さな虫も食べたかもしれない。鼻の形から、地面を掘って根を食べたという考えもある。今は、どれとも決められない。",
        sources: ["arbourMallon2017"],
      },
      {
        text: "なぜ化石がめずらしいのか。もともと数が少なかったのか、化石が残りやすい海に近い低地には、あまり来なかったのか、分かっていない。",
        sources: ["arbourMallon2017"],
      },
    ],
    unknown: [
      { text: "体の色。", sources: [] },
      {
        text: "よろいの骨の、全身での並び方。全身の骨格が無いので、近い仲間（エウオプロケファルス・ズールなど）にならって並べて復元されている。後ろ足によろいがあったかも分かっていない。",
        sources: ["arbourMallon2017"],
      },
      { text: "しっぽの長さ。こぶと、その柄の一部しか見つかっていない。", sources: ["arbourMallon2017"] },
      { text: "どうやって寝ていたか。", sources: [] },
    ],
    dinova: [
      {
        text: "体の色は想像。よろいの恐竜ボレアロペルタは、背中が濃く、おなかが淡い色だった。体の大きなよろいの恐竜でも、肉食の恐竜から隠れる必要があったと考えられているので、同じように背中を濃く、おなかを淡くした。",
        sources: ["brown2017"],
      },
      {
        text: "よろいの並び方・しっぽの長さ・体の形は、全身の骨格が無いので、近い仲間をもとにした2017年の復元に合わせた。分かっていない所は想像。",
        sources: ["arbourMallon2017"],
      },
      {
        text: "肩の大きなトゲは付けていない。昔の絵によくあるが、別のよろいの恐竜（エドモントニア）のトゲを取りちがえたもの。",
        sources: ["arbourMallon2017"],
      },
      {
        text: "寝るときは、足を体の下に折りたたんで伏せる。寝方は分からないので、近い仲間の鳥やワニに合わせた（トリケラトプスと同じ）。",
        sources: [],
      },
    ],
    // 低い体と幅の広いくちばしから、地面に近い植物（シダと、花の咲く低い木）を目安にした
    needs: { food: { plants: ["fern", "flowering"] } },
    model: { url: "/models/ankylosaurus.glb", clip: "Idle" },
  },
  {
    id: "ornithomimus",
    name: {
      ja: "オルニトミムス",
      en: "Ornithomimus",
      scientific: "Ornithomimus",
      meaning: { text: "「鳥に似たもの」という意味。", sources: ["nhmOrnithomimus"] },
    },
    summary: "ダチョウに似た、羽毛のある恐竜。歯の無いくちばしと長い足を持つ。",
    // 何を食べたかは研究が分かれている（debated）。植物を食べたという研究に合わせて、ゲームでは草食にした
    diet: "herbivore",
    // 属（オルニトミムス全体）の年代。博物館は約7,400万〜6,600万年前とするが、しっぽまで羽毛の残った化石が出た
    // ダイナソー・パーク層（約7,650万〜7,480万年前）はそれより古いので、古い方の端はその地層に合わせた
    eraMa: { min: 66, max: 76.5, sources: ["nhmOrnithomimus", "vanDerReest2016", "currie2010"] },
    // 主な地層はヘル・クリーク層（環境を調べてあり、白亜紀の終わりのフィールドの地層のため）。羽毛の化石はカナダの2つの地層
    habitats: ["hellCreek", "horseshoeCanyon", "dinosaurPark", "denver"],
    lengthM: { min: 3.8, max: 4, sources: ["canEncOrnithomimus", "nhmOrnithomimus"] },
    weightT: { min: 0.17, max: 0.17, sources: ["canEncOrnithomimus"] },
    food: [
      {
        text: "植物を中心に食べたと考えられている。歯の無いくちばしと、仲間の化石に見つかる胃の中の石（食べた物をすりつぶす）から。",
        sources: ["barrett2005"],
      },
    ],
    known: [
      {
        text: "全身が、短い毛のような羽毛でおおわれていた。カナダのアルバータ州で見つかった、子ども1体と大人2体の化石から分かった。オルニトミムスの仲間で、羽毛の化石が見つかったのは初めてだった。",
        sources: ["zelenitsky2012"],
      },
      {
        text: "大人だけ、前足に長い羽毛があり、翼のような形になっていた。子どもには無かった。",
        sources: ["zelenitsky2012"],
      },
      {
        text: "しっぽは、体の羽毛より少し長いふわふわの羽毛でおおわれていた。しっぽの下側と、ももの中ほどから下の足には、羽毛が無かった。",
        sources: ["vanDerReest2016"],
      },
      {
        text: "ヘル・クリーク層からも見つかる。見つかった骨格を数えた調べでは、全体の5%（9体）だった。",
        sources: ["horner2011"],
      },
      {
        text: "オルニトミムスという名前の種は2つ。アメリカのコロラド州の白亜紀の最後の地層から見つかったベロックス（足と手の一部だけ）と、カナダのエドモントニクス。",
        sources: ["claessensLoewen2015"],
      },
    ],
    debated: [
      {
        text: "何を食べたか。くちばしと胃の中の石から、植物を食べたという研究がある。博物館は、植物も動物も食べる「雑食」としている。",
        sources: ["barrett2005", "nhmOrnithomimus"],
      },
      {
        text: "前足の翼のような羽毛を何に使ったか。体が大きすぎて飛べず、大人になってから生えるので、仲間に見せる合図（求愛）や、卵を温めるためだったという考えがある。",
        sources: ["zelenitsky2012"],
      },
      {
        text: "種の分け方。ベロックスは化石が少なく、本当に別の種かを疑う研究者もいる。エドモントニクスも、いくつかの種が混じっているかもしれない。",
        sources: ["claessensLoewen2015"],
      },
    ],
    unknown: [
      { text: "体の色。", sources: [] },
      {
        text: "ヘル・クリーク層のオルニトミムスに羽毛があったか。羽毛の化石は、カナダの少し古い地層からしか見つかっていない。同じ仲間なので、あったと考えるのが自然（推測）。",
        sources: ["zelenitsky2012", "vanDerReest2016"],
      },
      { text: "どれくらい速く走れたか。", sources: [] },
      { text: "どうやって寝ていたか。", sources: [] },
    ],
    dinova: [
      { text: "体の色は想像。", sources: [] },
      {
        text: "全身を短い羽毛でおおい、前足には大人の翼のような羽毛、しっぽにはふわふわの羽毛を付けた。ももの中ほどから下と、しっぽの下側は羽毛の無い皮ふにした。",
        sources: ["zelenitsky2012", "vanDerReest2016"],
      },
      {
        text: "ヘル・クリーク層の生き物として入れ、羽毛はカナダの化石に合わせた。",
        sources: [],
      },
      { text: "寝るときは、足の甲を地面につけてしゃがむ（ティラノと同じ）。", sources: [] },
    ],
    // 植物を中心に食べたという研究から、低い所の植物を目安にした
    needs: { food: { plants: ["flowering", "fern"] } },
    model: { url: "/models/ornithomimus.glb", clip: "Idle" },
  },
  {
    id: "dakotaraptor",
    name: {
      ja: "ダコタラプトル",
      en: "Dakotaraptor",
      scientific: "Dakotaraptor steini",
      meaning: { text: "「ダコタ（見つかったサウスダコタ州）のどろぼう」という意味。", sources: ["depalma2015"] },
    },
    summary: "ヘル・クリーク層の大きなラプトル（ドロマエオサウルス類）。前足に大きな羽があり、足には大きなかぎ爪。",
    diet: "carnivore",
    eraMa: { min: 66, max: 67, sources: ["depalma2015"] },
    habitats: ["hellCreek"],
    lengthM: { min: 5.5, max: 5.5, sources: ["depalma2015"] },
    food: [
      {
        text: "肉食。ドロマエオサウルス類の歯と、足の大きなかぎ爪から。何をおそったかは分かっていない。",
        sources: ["depalma2015"],
      },
    ],
    known: [
      {
        text: "前足の骨（尺骨）に、羽の軸が付いていた小さなでっぱり（羽軸こぶ）が並んでいた。大きなドロマエオサウルス類の前足に、大きな羽があった はっきりした証拠。",
        sources: ["depalma2015"],
      },
      { text: "サウスダコタ州のヘル・クリーク層から、頭の骨の無い大人の骨格が見つかった。ヘル・クリーク層で初めての大きなラプトル。", sources: ["depalma2015"] },
    ],
    debated: [
      {
        text: "最初に「叉骨（さこつ）」とされた骨は、スッポンの仲間の甲羅の一部だった。発見した人たちも 2016年に訂正した。",
        sources: ["arbour2016", "depalma2016"],
      },
      {
        text: "見つかった骨格が、何頭かの別の動物の骨の混ざりではないかという意見もある。",
        sources: ["arbour2016"],
      },
    ],
    unknown: [
      { text: "体の色。", sources: [] },
      { text: "群れで狩りをしたか。", sources: [] },
      { text: "頭の形（頭の骨が見つかっていない）。", sources: [] },
    ],
    dinova: [
      { text: "体の色は想像。森で待ちぶせする肉食として、背中が濃くお腹が淡い色・濃いしま・目の上に赤さび色にした。", sources: [] },
      { text: "前足に大きな羽を付けた。", sources: ["depalma2015"] },
      { text: "ゲームでは群れで狩る。群れで狩ったという証拠は無い（遊びのための想像）。", sources: [] },
    ],
    needs: { food: { prey: ["edmontosaurus", "ornithomimus"] } },
    model: { url: "/models/dakotaraptor.glb", clip: "Idle" },
  },
  {
    id: "pteranodon",
    name: {
      ja: "プテラノドン",
      en: "Pteranodon",
      scientific: "Pteranodon longiceps",
      meaning: {
        text: "「翼があって、歯が無い」という意味。種の名前 longiceps は「長い頭」。",
        sources: ["amnhPteranodon"],
      },
    },
    summary: "大きなとさかと、歯の無い長いくちばしを持つ、空を飛ぶ翼竜。恐竜ではない。",
    group: "pterosaur",
    diet: "piscivore",
    // 「サントニアン後期〜カンパニアン前期」（Bennett 1994）を、国際年代層序表 v2026/06 の年代に直した。
    // サントニアンは 8,570万〜8,360万年前、カンパニアンは 8,360万〜7,220万年前。「後期」「前期」の境目は表に無いので、
    // 期を2つ・3つに分けたおおよその値（約8,500万〜8,000万年前）。アメリカ自然史博物館は「約8,500万年前」
    eraMa: { min: 80, max: 85, sources: ["bennett1994", "amnhPteranodon"] },
    habitats: ["smokyHill"],
    // 大人のオス。博物館は「6m より大きい」、大きいものは約 7.25m（Witton & Habib 2010）
    wingspanM: { min: 6, max: 7.25, sources: ["amnhPteranodon", "wittonHabib2010"] },
    // 重く見積もっても 20〜35kg（Witton & Habib 2010）。93kg という推定もあるが、重すぎると考えられている
    weightT: { min: 0.02, max: 0.035, sources: ["wittonHabib2010"] },
    food: [
      { text: "魚など、海の生き物を食べた。", sources: ["kuStateFossils2014"] },
    ],
    known: [
      {
        text: "恐竜ではなく「翼竜」。恐竜に近い仲間だが、爬虫類の家系図の別の枝に分かれた生き物。恐竜と同じ時代に生きていた。",
        sources: ["amnhPteranodon", "kuStateFossils2014"],
      },
      { text: "歯が無く、長くとがったくちばしを持つ。", sources: ["bennett1994", "amnhPteranodon"] },
      {
        text: "1,100 体をこえる化石を調べると、大きいものと小さいものの2つに分かれた。大きい方は大きなとさかを持ち、小さい方は腰の骨の産道が広い。大きい方がオス、小さい方がメスと考えられている。",
        sources: ["bennett1992", "bennett1994"],
      },
      {
        text: "とさかが後ろへ長くのびるのがロンギケプス。少し古い地層からは、とさかが上を向く別の種（ステルンベルギ）が見つかる。",
        sources: ["bennett1994"],
      },
      {
        text: "翼の長さの約3分の2は、長くのびた1本の指の骨。そこに皮の膜を張って飛んだ。",
        sources: ["wittonHabib2010"],
      },
      {
        text: "地上では、長い指を折りたたみ、手と足をついて4本足で歩いたと考えられている。翼竜の足跡の化石（プテライクヌス）から。",
        sources: ["bennett1997"],
      },
    ],
    debated: [
      {
        text: "どう飛んだか。海の上で長く滑空したという考えが多い。羽ばたきも十分にできたという研究がある。",
        sources: ["wittonHabib2010"],
      },
      {
        text: "大きなとさかを何に使ったか。オスが自分を見せるため（ディスプレー）だったという考えがある。",
        sources: ["bennett1992"],
      },
    ],
    unknown: [
      { text: "体の色。色の粒が残った化石が見つかっていない。", sources: [] },
      {
        text: "体に細かい毛（ピクノファイバー）があったか。中国の小さな翼竜の化石では見つかっているが、プテラノドンでは見つかっていない。",
        sources: ["yang2019"],
      },
      { text: "1秒に何回羽ばたいたか。", sources: [] },
    ],
    dinova: [
      { text: "体の色は想像。背中と翼の上は紺色、おなかは白、とさかはオレンジにした。", sources: [] },
      {
        text: "体の細かい毛は付けていない。ほかの翼竜には毛があったので、プテラノドンにもあったかもしれない（推測）。",
        sources: ["yang2019"],
      },
      {
        text: "羽ばたきは1秒に1回にした。鳥・コウモリ・虫などに共通の式（羽ばたく速さは、体重の平方根を翼の面積で割った値に比例する）に、体重20〜35kg と、このモデルの翼の面積を入れると、1秒に約0.8〜1.1回になったため。",
        sources: ["jensen2024", "wittonHabib2010"],
      },
      {
        text: "パークでは空を自由に飛んでいる。柵では閉じこめられないので、本当に飼うなら、鳥かごのような大きな囲いが要る。",
        sources: [],
      },
      { text: "地上を歩く姿は、まだ作っていない。3D モデルの翼をたたむと、膜が大きくくずれるため。", sources: [] },
    ],
    needs: { food: { fish: true } },
    model: { url: "/models/pteranodon.glb", clip: "Glide" },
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

// 主な地層（habitats の1つ目）。ゲームの環境（元気の植物）は、この地層の研究で決める
export function mainHabitat(s: SpeciesInfo): HabitatId {
  return s.habitats[0];
}
