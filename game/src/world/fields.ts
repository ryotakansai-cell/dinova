// フィールドごとの大地の見た目（2026-11-01）。地面の色・森の濃さ・沼の多さ・植物の生え方を、フィールドごとに1か所にまとめる。
// 地形の数式（land.ts）と植物（flora.ts）はここの値を読むだけ。地形を作る Web Worker からも読むので、
// three.js も図鑑のデータも読み込まない（Worker が重くなるため）。どの生き物を放せるかは data/field.ts
//
// フィールドは「期」でくくる（docs/safari.md）。
//   maastrichtian: 白亜紀の終わり。景色はヘル・クリーク層（湿った低地・森・池と沼）
//   rhaetian: 三畳紀の終わり。景色はゴースト・ランチ（ロック・ポイント層。赤い砂と泥の半乾燥の平原。docs/ghost-ranch.md）

export type FieldId = "maastrichtian" | "rhaetian";
export const FIELD_IDS: FieldId[] = ["maastrichtian", "rhaetian"];
export const DEFAULT_FIELD: FieldId = "maastrichtian";

type Rgb = number; // 0xRRGGBB（画面の色、sRGB）

// 植物の生え方。forest は森の濃さ（0〜1。水辺で濃くなる分もふくむ。land.ts の forestAt）、edge は水の縁からの距離（m）
export type FloraRule = {
  perHectare?: number; // 1ha あたりの本数のめやす（無ければ flora.ts の値）
  density: (forest: number, edge: number) => number; // その場所の生えやすさ（0〜max）
  max: number;
  scale?: [number, number]; // 大きさの幅（m）。無ければ flora.ts の値
  width?: [number, number]; // 高さに対する横幅の倍率（針葉樹）
};

// 植物の形と葉の絵を、どの地層の植物にならって描くか（flora.ts）
//   hellCreek: メタセコイアのような針葉樹・シダ・ソテツ
//   chinle: まっすぐな幹に不規則な枝の針葉樹（化石の木 Agathoxylon）・大きなトクサ・シダ・ソテツ（docs/ghost-ranch.md）
export type PlantStyle = "hellCreek" | "chinle";

export type FieldLook = {
  // 地面の色。base と base2 をまだらに混ぜ、patch をところどころに、丘の上は hill、森の中は forestFloor、水辺は mud、水の底は bed
  ground: { base: Rgb; base2: Rgb; patch: Rgb; hill: Rgb; forestFloor: Rgb; rock: Rgb; mud: Rgb; bed: Rgb };
  // 水辺の緑（水の縁から何 m まで、どの色に寄せるか）。乾いたフィールドで、川や池のまわりだけ緑が濃いのを出す
  riparian?: { color: Rgb; reach: number; amount: number };
  forest: {
    open: number; // 森になる所の少なさ（乱数の地図がこれを超えた所が森。0.5 で半分くらい）
    riverside: number; // 水辺で森がどれだけ濃くなるか
    reach: number; // 水辺の森が、水の縁から何 m まで続くか
    wobble: number; // 水辺の森の幅を、場所でどれだけゆらすか（0〜1。0 はゆらさない）
  };
  marshDry: number; // 沼の少なさ（0 で前と同じ。大きいほど沼が小さく少ない）
  plants: PlantStyle;
  // 地面の写真の素材（ambientCG。CC0）。無いフィールドは、前と同じ色だけの地面。
  // 素材の色は、地面の色（ground）に「模様と明暗」として掛け合わせる（素材の色の平均で割る）。色あいはフィールドの地面の色が決める
  textures?: {
    // 0 土・1 砂・2 コケ・3 泥（land.ts の LAYER）。public/textures/ground/<名前>-color.webp と -normal.webp
    layers: [string, string, string, string];
    // 色の絵の平均の色（リニア）。tools で測った値（docs/ghost-ranch.md の「地面の写真の素材」）
    avg: [number, number, number][];
    tile: number; // 絵1枚が地面の何 m か
    detail: number; // 模様の強さ（0 は無し、1 は素材の明暗をそのまま）
    bump: number; // 凹凸の強さ
  };
  // 植物の種類ごとの生え方（無い種類は flora.ts の値のまま）。トクサは、ここに書いたフィールドにだけ生える
  flora: Partial<Record<"conifer" | "cycad" | "rock" | "fern" | "horsetail", FloraRule>>;
};

export const FIELD_LOOKS: Record<FieldId, FieldLook> = {
  // 前からの見た目のまま（数字は land.ts と flora.ts にあった値を移した）
  maastrichtian: {
    ground: {
      base: 0x4f6a2e, // コケ
      base2: 0x3d5a24, // シダ
      patch: 0x6e5a3c, // 土
      hill: 0x7d7445, // 丘の上の乾いた色
      forestFloor: 0x354522,
      rock: 0x867e6c,
      mud: 0x4b3f2c,
      bed: 0x3a3324,
    },
    // 2026-11-15: 森を少し減らし、水辺の森の幅を狭く・不ぞろいにした（前は open 0.5・riverside 0.5・reach 50・wobble 0）。
    // 池の多い真ん中が、ほとんど全部うっそうとした森になり、恐竜の目の高さでは暗くて見通しがきかなかった。
    // 開けたシダの原と、森と、水辺の木立が入りまじる景色にする（ヘル・クリーク層は、川・沼・森のある低地。data/habitats.ts）
    forest: { open: 0.6, riverside: 0.3, reach: 20, wobble: 0.7 },
    marshDry: 0,
    plants: "hellCreek",
    // 2026-11-15: 白亜紀の終わりにも、三畳紀と同じ地面の写真の素材を貼る（恐竜の目の高さで見ると、色だけの地面はのっぺりして見えたため）。
    // 色あいは上の ground の色が決め、素材は模様と明暗だけを足す（ground-material.ts）
    textures: {
      layers: ["ground103", "ground080", "ground068", "ground100"],
      avg: [
        [0.1996, 0.1426, 0.0841],
        [0.4598, 0.3444, 0.1642],
        [0.1649, 0.1086, 0.0257],
        [0.183, 0.1368, 0.0616],
      ],
      tile: 5,
      detail: 0.9,
      bump: 1.2,
    },
    flora: {},
  },
  // 赤い砂と泥の、季節で乾く平原。緑が濃いのは川や池のまわりだけ（docs/ghost-ranch.md）。
  // 色は、ロック・ポイント層の「赤茶色・灰色がかった赤のシルト岩と細かい砂岩」から。地面の上の植物はまばらなので、岩と砂の色が出る
  rhaetian: {
    ground: {
      base: 0x8a5a3e, // 赤茶色のシルト
      base2: 0x9a6c4a, // 少し明るい砂
      patch: 0x6a6436, // 低い植物がまとまって生えた所
      hill: 0xa77d58, // 丘の上の、風で運ばれた明るい砂
      forestFloor: 0x55502e, // 木の下の、落ち葉とシダ
      rock: 0x8e6a52,
      mud: 0x5e3b2a, // 赤い泥
      bed: 0x42291e,
    },
    // 水の縁から 25m まで、トクサやシダの緑に寄せる
    riparian: { color: 0x4d5a2a, reach: 25, amount: 0.8 },
    // 森は川や池のまわりと、ところどころの林だけ
    forest: { open: 0.72, riverside: 0.8, reach: 35, wobble: 0.7 },
    marshDry: 0.12,
    plants: "chinle",
    textures: {
      layers: ["ground103", "ground080", "ground068", "ground100"],
      avg: [
        [0.1996, 0.1426, 0.0841],
        [0.4598, 0.3444, 0.1642],
        [0.1649, 0.1086, 0.0257],
        [0.183, 0.1368, 0.0616],
      ],
      tile: 4,
      detail: 0.85,
      bump: 1,
    },
    flora: {
      // 針葉樹（化石の木 Agathoxylon）は、森（水辺と林）にだけ。白亜紀より少ない。
      // いちばん太い幹（根元 約3m）から、高さ 約59m と推定されている（Ash & Creber 2000）。ふつうの木はもっと低いので、20〜38m にした。
      // 枝は根元からてっぺんまで不規則につく、まっすぐな1本の幹の木（同じ論文）。今のナンヨウスギのような整った段にはしない
      conifer: { density: (f) => 1.2 * f, max: 1.2, scale: [20, 38], width: [0.55, 0.85] },
      // ソテツの形は、チンル層のソテツとベネチテス類の代わり。水辺に近い所に少し
      cycad: { density: (f) => 0.1 + 0.6 * f, max: 0.7 },
      // シダは水辺に集まり、乾いた所はまばら
      fern: { density: (f) => 0.08 + 1.1 * f, max: 1.18 },
      // 大きなトクサ（Neocalamites・Equisetites）は、水際に密に生える。チンル層のトクサの茎は太さ 7〜16mm（Equisetocaulis）。
      // 高さの記録は見つけていないので、今のトクサの大きなものくらい（1〜2.4m）にした
      horsetail: { perHectare: 1400, density: (_f, edge) => 0.04 + 1.5 * Math.max(0, 1 - Math.max(0, edge - 1) / 9), max: 1.54 },
    },
  },
};

const STORE_KEY = "dinova.field";

function isFieldId(v: unknown): v is FieldId {
  return typeof v === "string" && (FIELD_IDS as string[]).includes(v);
}

// 今のフィールド。URL の ?field=rhaetian、なければこのブラウザで前に選んだもの、なければ白亜紀の終わり。
// Worker の中では URL も保存も読めないので、白亜紀の終わりから始まり、塊を頼まれたときに setFieldId で合わせる
function initialFieldId(): FieldId {
  try {
    const url = new URLSearchParams(self.location.search).get("field");
    if (isFieldId(url)) return url;
    const saved = typeof localStorage !== "undefined" ? localStorage.getItem(STORE_KEY) : null;
    if (isFieldId(saved)) return saved;
  } catch {
    // 保存が使えないブラウザ（プライベートブラウズなど）では、いつも白亜紀の終わり
  }
  return DEFAULT_FIELD;
}

let fieldId: FieldId = initialFieldId();

export function currentFieldId(): FieldId {
  return fieldId;
}

export function currentLook(): FieldLook {
  return FIELD_LOOKS[fieldId];
}

// Worker 用。画面の側は、フィールドを変えるとページを読み込み直す（chooseField）
export function setFieldId(id: FieldId) {
  fieldId = id;
}

// フィールドを選んで、ページを読み込み直す（地形・植物・恐竜を全部作り直すため）
export function chooseField(id: FieldId) {
  try {
    localStorage.setItem(STORE_KEY, id);
  } catch {
    // 保存できなければ URL だけで切り替える
  }
  const url = new URL(location.href);
  url.searchParams.delete("field");
  if (id !== DEFAULT_FIELD) url.searchParams.set("field", id);
  location.href = url.toString();
}
