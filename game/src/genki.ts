// 恐竜の元気（2026-10-24。「進める順番」の2）。区画の中の環境が、その種の研究に合っているかで決める。
// 測るのは「水」と「食べる植物」の2つ。気温は、パーク全体が1つの場所で区画ごとに変える理由が無く、
// 地層の気温の推定もヘル・クリーク層（約7〜23℃と幅が広い）しか調べていないので、今は比べない。
// 決め方と数字の理由は docs/genki.md

import { HABITATS, PLANT_LABEL, type PlantKind } from "./data/habitats";
import { SPECIES_INFO } from "./data/species";
import type { Dino, SpeciesId } from "./dinos";
import type { FenceSystem } from "./fences";
import type { Flora, FloraKind, PlantableKind } from "./flora";
import { CELL, cellAt, cellCenter, cellKey } from "./grid";

// 植物1本が、どれだけの食べ物になるか（シダ1本を 1 とする）。植物の大きさ（シダ 約1〜2m・ソテツ 約2〜3m・植えた針葉樹 約8〜14m）から
// おおまかに決めた。研究の数字ではなく、ゲームの目安
export const FOOD_UNITS: Record<PlantableKind, number> = { fern: 1, cycad: 4, conifer: 10 };

// パークに生えている植物（flora.ts）と、図鑑の植物の分け方（habitats.ts）の対応。
// 花の咲く植物とイチョウは、まだパークに生えていない（描いていない）
const FLORA_PLANT: Record<PlantableKind, PlantKind> = { fern: "fern", cycad: "cycad", conifer: "conifer" };
export const PLANTABLE: PlantableKind[] = ["fern", "cycad", "conifer"];

// 1頭が要る食べ物の量 ＝ NEED × 体重（トン）の 0.75 乗。
// 動物が使うエネルギーは、体重そのものではなく体重の 0.75 乗にほぼ比例する（クライバーの法則。今の哺乳類や鳥で知られている）。
// 恐竜の体の熱の作り方は研究が分かれているので、これもゲームの目安。
// 6 にしたのは、地図の真ん中で 6×6 マスの区画を作ると、シダが 17〜69本（2026-10-24 に8か所で測った）なので、
// 体重 10トンのトリケラトプス（34）1頭がだいたい足り、2頭だと足りなくなるようにするため
const NEED = 6;

// 元気（0〜1）の決め方: 水が半分、食べ物が半分
const WATER_SHARE = 0.5;

export type Care = {
  genki: number; // 0〜1
  face: string; // 😊 😐 😢
  escaped: boolean;
  water: boolean; // 区画に水のマスがあり、飲めている
  // 食べ物。keeper: 肉食・魚食（飼育員がえさをあげる、という仮の設定。おそう仕組みは「進める順番」の4）、
  // unknown: すんでいた地層の植物を、研究（図鑑のデータ）でまだ調べていない。元気を減らさない
  food: { kind: "plants"; plants: PlantKind[]; have: number; need: number; score: number } | { kind: "keeper" } | { kind: "unknown"; plants: PlantKind[] };
};

const info = (id: SpeciesId) => SPECIES_INFO.find((s) => s.id === id)!;

// 1頭が要る食べ物の量
export function foodNeed(id: SpeciesId): number {
  const w = info(id).weightT;
  return NEED * ((w.min + w.max) / 2) ** 0.75;
}

// その種が食べる植物（パークに生えている種類だけ）。肉食・魚食は null
export function edibleFlora(id: SpeciesId): PlantableKind[] | null {
  const food = info(id).needs.food;
  if (!("plants" in food)) return null;
  return PLANTABLE.filter((k) => food.plants.includes(FLORA_PLANT[k]));
}

// すんでいた地層の植物を、まだ調べていないか（図鑑のデータの plants が空）
function plantsUnknown(id: SpeciesId): boolean {
  return HABITATS[info(id).habitat].conditions.plants.length === 0;
}

export function faceOf(genki: number): string {
  return genki >= 0.85 ? "😊" : genki >= 0.5 ? "😐" : "😢";
}

// 「シダ・ソテツ」のような読みやすい並び
export function plantNames(plants: PlantKind[]): string {
  return plants.map((p) => PLANT_LABEL[p]).join("・");
}

// パーク全体の恐竜の元気を、まとめて計算する。区画の中の植物の数え直しは、柵か植物が変わったときだけ
export function createGenki(fences: FenceSystem, flora: Flora) {
  let counted: { regions: unknown; flora: number; counts: Record<FloraKind, number>[] } | null = null;
  function counts() {
    if (!counted || counted.regions !== fences.regions || counted.flora !== flora.version) {
      const group = (x: number, z: number) => {
        const c = cellAt(x, z);
        return c ? (fences.regionOf.get(cellKey(c)) ?? -1) : -1;
      };
      // 数える範囲は、全部の区画を囲む四角（植物はカメラの近くしか作っていないので、区画の所は作ってから数える。flora.ts）
      let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
      for (const cells of fences.regions) {
        for (const c of cells) {
          const p = cellCenter(c);
          x0 = Math.min(x0, p.x - CELL / 2);
          z0 = Math.min(z0, p.z - CELL / 2);
          x1 = Math.max(x1, p.x + CELL / 2);
          z1 = Math.max(z1, p.z + CELL / 2);
        }
      }
      const area = fences.regions.length ? { x0, z0, x1, z1 } : undefined;
      counted = { regions: fences.regions, flora: flora.version, counts: flora.countBy(group, fences.regions.length, area) };
    }
    return counted.counts;
  }

  // 区画の中の草食の恐竜に、食べ物を分ける。種ごとに { have: その種が食べられる量, need: その種の頭数ぶんの要る量 }。
  // 食べる植物の種類が少ない種から先に食べ、残りをほかの種が食べる（好き嫌いの多い種が後回しになると、
  // 針葉樹しか食べないマイアサウラが、シダも針葉樹も食べるトリケラトプスと同じ区画で、いつも足りなくなるため）
  function shareFood(region: number, all: Dino[]): Map<SpeciesId, { have: number; need: number }> {
    const left: Record<PlantableKind, number> = { fern: 0, cycad: 0, conifer: 0 };
    const c = counts()[region];
    for (const k of PLANTABLE) left[k] = c[k] * FOOD_UNITS[k];
    const groups = new Map<SpeciesId, { kinds: PlantableKind[]; need: number }>();
    for (const o of all) {
      const oc = o.cell;
      const kinds = edibleFlora(o.species);
      if (!oc || !kinds || fences.regionOf.get(cellKey(oc)) !== region) continue;
      const g = groups.get(o.species) ?? { kinds, need: 0 };
      g.need += foodNeed(o.species);
      groups.set(o.species, g);
    }
    const out = new Map<SpeciesId, { have: number; need: number }>();
    // 食べる植物の種類の数が同じ種どうし（同じ順番の組）は、同時に食べる。重なる植物は、要る量の割合で分ける
    // （組の中で順番に食べると、トリケラトプスとエドモントサウルスのように、先の種だけが足りる）
    const tiers = new Map<number, [SpeciesId, { kinds: PlantableKind[]; need: number }][]>();
    for (const e of groups) tiers.set(e[1].kinds.length, [...(tiers.get(e[1].kinds.length) ?? []), e]);
    for (const n of [...tiers.keys()].sort((a, b) => a - b)) {
      const tier = tiers.get(n)!;
      const eats: [PlantableKind[], number, number][] = [];
      for (const [id, g] of tier) {
        const pool = g.kinds.reduce((sum, k) => sum + left[k], 0);
        const rivals = tier.filter(([, o]) => o.kinds.some((k) => g.kinds.includes(k))).reduce((sum, [, o]) => sum + o.need, 0);
        const have = (pool * g.need) / rivals;
        out.set(id, { have, need: g.need });
        eats.push([g.kinds, pool, Math.min(have, g.need)]);
      }
      // 食べた分を、残っている量の割合で植物の種類ごとに減らす（組の全員の分け前を決めてから減らす）
      const before = { ...left };
      for (const [kinds, pool, eat] of eats) if (pool > 0) for (const k of kinds) left[k] -= (before[k] / pool) * eat;
    }
    return out;
  }

  function careOf(d: Dino, all: Dino[]): Care {
    const cell = d.cell;
    const region = cell ? fences.regionOf.get(cellKey(cell)) : undefined;
    const escaped = region === undefined;
    const water = region !== undefined && fences.regionHasWater[region] && !d.parched;
    const edible = edibleFlora(d.species);
    let food: Care["food"];
    let foodScore: number;
    if (!edible) {
      food = { kind: "keeper" };
      foodScore = 1;
    } else if (plantsUnknown(d.species)) {
      food = { kind: "unknown", plants: edible.map((k) => FLORA_PLANT[k]) };
      foodScore = 1;
    } else {
      // 同じ区画の草食の恐竜みんなで分けて食べる（shareFood）。have と need は、同じ種の頭数ぶんをまとめた量
      // all に入っていない恐竜（片づけた直後など）は分け前が無いので、食べ物 0 とする
      const share = (region !== undefined && shareFood(region, all).get(d.species)) || { have: 0, need: foodNeed(d.species) };
      const { have, need } = share;
      foodScore = Math.min(1, have / need);
      food = { kind: "plants", plants: edible.map((k) => FLORA_PLANT[k]), have, need, score: foodScore };
    }
    const genki = WATER_SHARE * (water ? 1 : 0) + (1 - WATER_SHARE) * foodScore;
    return { genki, face: faceOf(genki), escaped, water, food };
  }

  return { careOf, counts };
}

export type Genki = ReturnType<typeof createGenki>;
