// 今のフィールド（パークの場所）と、そこに放せる生き物（2026-10-25。サファリ形式。docs/safari.md）。
// 時代のちがう生き物を一緒に放すと、食べる・食べられるの関係が研究とずれる（アロサウルスがトリケラトプスを食べる、など）。
// 「白亜紀」でくくっても約7,900万年の幅があり、同じ白亜紀のマイアサウラとティラノでも約1,000万年はなれている。
// そこで、同じ時代・同じ場所の仲間＝地層（habitats.ts）でくくる。最初のフィールドは、ヘル・クリーク層（白亜紀の終わり）

import { HABITATS, type HabitatId } from "./habitats";
import { SPECIES_INFO } from "./species";
import { era } from "../zukan/html";

export const FIELD: HabitatId = "hellCreek";

// その生き物を、このフィールドに放せるか（同じ地層の生き物か）
export function inField(id: string): boolean {
  return SPECIES_INFO.find((s) => s.id === id)?.habitat === FIELD;
}

// その生き物がすんでいた地層の名前
export function habitatName(id: string): string {
  const h = SPECIES_INFO.find((s) => s.id === id)?.habitat;
  return h ? HABITATS[h].name : "";
}

// このフィールドに放せない理由を、ひとことで（恐竜のカードに出す。地層の名前は一覧の見出しにあるので、年代だけ）
export function notInFieldShort(id: string): string {
  const h = SPECIES_INFO.find((s) => s.id === id)?.habitat;
  return h ? `放せない（${era(HABITATS[h].eraMa)}の生き物）` : "";
}

// このフィールドに放せない理由（子どもにも分かる文）
export function notInFieldText(id: string): string {
  const h = SPECIES_INFO.find((s) => s.id === id)?.habitat;
  if (!h) return "";
  const here = HABITATS[FIELD];
  return `${HABITATS[h].name}（${era(HABITATS[h].eraMa)}）の生き物。このフィールド（${here.name}・${era(here.eraMa)}）とは時代や場所がちがうので、放せない`;
}
