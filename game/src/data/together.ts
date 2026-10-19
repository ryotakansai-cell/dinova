// 「2つの種は一緒に暮らしていたか」を、データから計算する。
// オーナーと決めた考え方（2026-10-18）: 同じ地層（habitats.ts）の種どうし＝同じ時代・同じ場所で一緒に暮らしていた仲間。
// パークには違う時代の恐竜も一緒に置けるが、そのときは「本当は一緒に暮らしていない」と知らせて学びにする。
//
// 地層もそれだけで百万年以上の幅がある（ヘル・クリーク層は約170万年）。同じ地層でも、
// 厳密には同じ年に生きていたとは限らないが、ゲームと図鑑ではこの単位で「仲間」とする。

import { HABITATS, type Fact, type Habitat, type HabitatId } from "./habitats";
import { epochLabel, formatMyr } from "./periods";
import { SPECIES_INFO, findSpecies, type SpeciesInfo } from "./species";

export type Together =
  | { together: true; habitat: HabitatId }
  // 生きていた年代が重ならない。gapMyr は、いちばん近いところで何百万年はなれているか
  | { together: false; reason: "differentTime"; gapMyr: number }
  // 年代は重なるが、化石の出る地層（場所）がちがう
  | { together: false; reason: "differentPlace" };

// 種の id（species.ts）を2つ受け取る。どちらかが図鑑にいなければ undefined
export function livedTogether(aId: string, bId: string): Together | undefined {
  const a = findSpecies(aId);
  const b = findSpecies(bId);
  if (!a || !b) return undefined;
  if (a.habitat === b.habitat) return { together: true, habitat: a.habitat };
  // 年代の範囲どうしのすき間。重なっていれば 0 以下
  const gap = Math.max(a.eraMa.min - b.eraMa.max, b.eraMa.min - a.eraMa.max);
  return gap > 0 ? { together: false, reason: "differentTime", gapMyr: gap } : { together: false, reason: "differentPlace" };
}

// 同じ地層の仲間（自分は入れない）
export function companionsOf(id: string): SpeciesInfo[] {
  const s = findSpecies(id);
  if (!s) return [];
  return SPECIES_INFO.filter((o) => o.id !== id && o.habitat === s.habitat);
}

// 2つの種が出会っていた証拠（habitats.ts の encounters）。順番はどちらでもよい
export function encounterFacts(aId: string, bId: string): Fact[] {
  const s = findSpecies(aId);
  if (!s) return [];
  // 型を Habitat の形に広げておく。HABITATS は `satisfies` で中身どおりの細かい型になっていて、
  // 出会いの記録が2つ以上あると、記録ごとに型が違う（出典の id がちがう）ので flatMap できないため
  const list: Habitat["encounters"] = HABITATS[s.habitat].encounters ?? [];
  if (!list) return [];
  return list.filter((e) => e.species.includes(aId) && e.species.includes(bId)).flatMap((e) => e.facts);
}

// 「本当は一緒に暮らしていない」の説明の文。一緒に暮らしていた（または種が分からない）ときは undefined
export function notTogetherText(aId: string, bId: string): string | undefined {
  const t = livedTogether(aId, bId);
  if (!t || t.together) return undefined;
  const a = findSpecies(aId)!;
  const b = findSpecies(bId)!;
  const who = (s: SpeciesInfo) => `${s.name.ja}（${epochLabel(s.eraMa)}）`;
  if (t.reason === "differentTime") {
    return `${who(a)}と${who(b)}は、本当は一緒に暮らしていない。生きていた時代が、少なくとも約${formatMyr(t.gapMyr)}年はなれている。`;
  }
  return (
    `${a.name.ja}と${b.name.ja}は、生きていた時代は重なるが、化石が見つかる地層（${HABITATS[a.habitat].name}・${HABITATS[b.habitat].name}）がちがう。` +
    `一緒に暮らしていた証拠は無い。`
  );
}

// パークの区画1つにいる種の一覧から、「本当は一緒に暮らしていない」組み合わせの文を全部返す。
// 同じ種が何体いても1回だけ調べる。パークでの呼び方は docs/zukan.md
export function mixedWarnings(speciesIds: readonly string[]): string[] {
  const ids = [...new Set(speciesIds)];
  const out: string[] = [];
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      const text = notTogetherText(ids[i], ids[j]);
      if (text) out.push(text);
    }
  }
  return out;
}
