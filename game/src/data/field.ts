// 今のフィールド（パークの時代）と、そこに放せる生き物（2026-10-25。サファリ形式。docs/safari.md）。
// 時代のちがう生き物を一緒に放すと、食べる・食べられるの関係が研究とずれる（アロサウルスがトリケラトプスを食べる、など）。
// はじめは地層（habitats.ts）でくくったが、チンル層群やトロッシンゲン層のように1種ばかりの地層もあり、置ける種が少なくなりすぎた。
// 「紀」（白亜紀など）では幅が数千万年あってずれすぎる。そこで、紀の中の細かい区切りの「期」（数百万〜1,000万年ほど）でくくり、
// 全世界から同じ期の生き物を集める（オーナーと決定）。大陸のちがう生き物が出会うことはあるが、図鑑に住んでいた所を書いて学びにする

import { HABITATS } from "./habitats";
import { STAGES, type Stage } from "./periods";
import { SPECIES_INFO } from "./species";
import { era } from "../zukan/html";
import { currentFieldId, type FieldId } from "../world/fields";

export type Field = {
  name: string; // 子どもにも分かる名前
  stages: Stage[]; // この期（古い順。2つ以上の期をまとめることもある）
};

// 大地の見た目（地面の色・植物の生え方）は world/fields.ts。名前（id）は同じものを使う
export const FIELDS = {
  maastrichtian: { name: "白亜紀の終わり", stages: [STAGES.maastrichtian] },
  // 2026-11-01。景色はゴースト・ランチ。年代は研究で分かれていて、図鑑と同じレーティアン期にした（docs/ghost-ranch.md）
  rhaetian: { name: "三畳紀の終わり", stages: [STAGES.rhaetian] },
} satisfies Record<FieldId, Field>;

// 今のフィールド（URL の ?field= か、☰ メニューで選んだもの。world/fields.ts）
export const FIELD: Field = FIELDS[currentFieldId()];

// フィールドの年代（100万年前）
export function fieldRange(f: Field = FIELD): { min: number; max: number } {
  return { min: f.stages[f.stages.length - 1].end.ma, max: f.stages[0].start.ma };
}

// 「白亜紀の終わり（マーストリヒチアン期・約7,220万〜6,600万年前）」
export function fieldTitle(f: Field = FIELD): string {
  return `${f.name}（${f.stages.map((s) => s.ja).join("〜")}・${era(fieldRange(f))}）`;
}

const info = (id: string) => SPECIES_INFO.find((s) => s.id === id);

// その生き物を、このフィールドに放せるか。生きていた年代（図鑑の eraMa）が、フィールドの期と少しでも重なれば放せる
// （プテラノドンのように、期の端にだけかかる生き物もいる。期をまたいで長く生きた生き物は、いくつものフィールドに出られる）。
// 端がちょうど境目のとき（ティラノの 66.0 など）は、その外側には数えない
export function inField(id: string, f: Field = FIELD): boolean {
  const s = info(id);
  if (!s) return false;
  const r = fieldRange(f);
  return s.eraMa.max > r.min && s.eraMa.min < r.max;
}

// その生き物の化石が見つかる地層の名前（どこで見つかったか）。いくつもあるときは「・」でつなぐ
export function habitatName(id: string): string {
  return (info(id)?.habitats ?? []).map((h) => HABITATS[h].name).join("・");
}

// その生き物の年代（「約8,500万〜8,000万年前」）
export function speciesEra(id: string): string {
  const s = info(id);
  return s ? era(s.eraMa) : "";
}

// このフィールドに放せない理由を、ひとことで（恐竜のカードに出す）
export function notInFieldShort(id: string): string {
  const e = speciesEra(id);
  return e ? `放せない（${e}の生き物）` : "";
}

// このフィールドに放せない理由（子どもにも分かる文）
export function notInFieldText(id: string): string {
  const e = speciesEra(id);
  if (!e) return "";
  return `${e}の生き物（見つかった所: ${habitatName(id)}）。このフィールド（${fieldTitle()}）とは時代がちがうので、放せない`;
}
