// 図鑑の画面の HTML を作る小さな部品。zukan.ts と timeline.ts の両方で使うので、ここに分けた。

import type { Fact } from "../data/habitats";
import { formatMyr } from "../data/periods";
import { SOURCES, type SourceId } from "../data/sources";

// データの文字を HTML に入れる前に、記号を無害な形にする（< などがタグとして読まれないように）
export function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

// 66〜68（100万年前の単位）を「約6,800万〜6,600万年前」にする（1億年より前は「1億5,200万」の形）
export function era(r: { min: number; max: number }): string {
  return `約${formatMyr(r.max)}〜${formatMyr(r.min)}年前`;
}

export function sourceLinks(ids: readonly SourceId[]): string {
  return ids
    .map((id) => `<a class="zk-src" href="${esc(SOURCES[id].url)}" target="_blank" rel="noopener">${esc(SOURCES[id].label)}</a>`)
    .join("");
}

export function factList(facts: readonly Fact[]): string {
  return `<ul class="zk-facts">${facts.map((f) => `<li>${esc(f.text)}${sourceLinks(f.sources)}</li>`).join("")}</ul>`;
}
