// 図鑑の画面。種の一覧 → 選ぶと解説（3Dモデルつき）。
// 画面は HTML で作る（文字を読む画面は、3D で描くより HTML の方が読みやすく、スマホの幅にも合わせやすいため）。
// パークの main.ts からは createZukan() と open(id) だけを使う。

import "./zukan.css";
import { HABITATS, PLANT_LABEL, WATER_LABEL, type Fact } from "../data/habitats";
import { SOURCES, type SourceId } from "../data/sources";
import { ABOUT_RESTORATION, DIET_LABEL, SPECIES_INFO, findSpecies, type Range, type SpeciesInfo } from "../data/species";
import { ModelViewer } from "./viewer";

export type Zukan = { open(id?: string): void; close(): void };

// データの文字を HTML に入れる前に、記号を無害な形にする（< などがタグとして読まれないように）
function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

// 数の範囲を「約9m」「約5〜9トン」の形にする
function range(r: Range, unit: string): string {
  return r.min === r.max ? `約${r.min}${unit}` : `約${r.min}〜${r.max}${unit}`;
}
// 66〜68（100万年前の単位）を「約6,800万〜6,600万年前」にする
function era(r: Range): string {
  const man = (ma: number) => `${(ma * 100).toLocaleString("ja-JP")}万`;
  return `約${man(r.max)}〜${man(r.min)}年前`;
}

function sourceLinks(ids: readonly SourceId[]): string {
  return ids
    .map((id) => `<a class="zk-src" href="${esc(SOURCES[id].url)}" target="_blank" rel="noopener">${esc(SOURCES[id].label)}</a>`)
    .join("");
}

function factList(facts: readonly Fact[]): string {
  return `<ul class="zk-facts">${facts.map((f) => `<li>${esc(f.text)}${sourceLinks(f.sources)}</li>`).join("")}</ul>`;
}

// 解説で使った出典を、出てきた順に重ならないように集める
function usedSources(s: SpeciesInfo): SourceId[] {
  const h = HABITATS[s.habitat];
  const all: SourceId[] = [
    ...s.name.meaning.sources,
    ...s.eraMa.sources,
    ...s.lengthM.sources,
    ...s.weightT.sources,
    ...h.facts.flatMap((f) => f.sources),
    ...[s.food, s.known, s.debated, s.unknown, s.dinova].flat().flatMap((f) => f.sources),
  ];
  return [...new Set(all)];
}

export function createZukan(): Zukan {
  const viewer = new ModelViewer();
  const thumbs = new Map<string, Promise<string>>();

  const panel = document.createElement("aside");
  panel.id = "zukan";
  panel.hidden = true;
  panel.setAttribute("aria-label", "図鑑");
  panel.innerHTML = `
    <header class="zk-head">
      <button class="zk-back" type="button">← 一覧</button>
      <h2>図鑑</h2>
      <button class="zk-close" type="button" aria-label="閉じる">✕</button>
    </header>
    <div class="zk-body"></div>`;
  document.body.appendChild(panel);
  const body = panel.querySelector<HTMLDivElement>(".zk-body")!;
  const back = panel.querySelector<HTMLButtonElement>(".zk-back")!;

  function showList() {
    viewer.stop();
    back.hidden = true;
    body.innerHTML = `
      <p class="zk-lead">化石の研究をもとに、DINOVA がよみがえらせた恐竜たち。えらぶと、くわしい解説が読めるよ。</p>
      <ul class="zk-list">
        ${SPECIES_INFO.map(
          (s) => `
          <li><button type="button" class="zk-card" data-id="${esc(s.id)}">
            <img class="zk-thumb" alt="" data-id="${esc(s.id)}">
            <span class="zk-card-text">
              <b>${esc(s.name.ja)}</b>
              <small>${esc(s.name.en)}</small>
              <span class="zk-tags"><span class="zk-tag zk-${s.diet}">${DIET_LABEL[s.diet]}</span><span class="zk-tag">${range(s.lengthM, "m")}</span></span>
            </span>
          </button></li>`,
        ).join("")}
      </ul>
      <section class="zk-sec">
        <h3>恐竜は本当によみがえる？</h3>
        ${factList(ABOUT_RESTORATION)}
      </section>`;
    for (const b of body.querySelectorAll<HTMLButtonElement>(".zk-card")) b.onclick = () => showDetail(b.dataset.id!);
    // 一覧の小さな絵は、3D の表示で1枚ずつ描いて作る（絵のファイルを別に用意しなくて済むため）
    for (const img of body.querySelectorAll<HTMLImageElement>(".zk-thumb")) {
      const s = findSpecies(img.dataset.id!);
      if (!s?.model) continue;
      const url = s.model.url;
      if (!thumbs.has(s.id)) thumbs.set(s.id, viewer.snapshot(url, 320, 200));
      thumbs.get(s.id)!.then((src) => (img.src = src)).catch(() => {});
    }
    body.scrollTop = 0;
  }

  function showDetail(id: string) {
    const s = findSpecies(id);
    if (!s) return showList();
    const h = HABITATS[s.habitat];
    const c = h.conditions;
    back.hidden = false;
    body.innerHTML = `
      <div class="zk-title">
        <h1>${esc(s.name.ja)}</h1>
        <p class="zk-names">${esc(s.name.en)} ・ <i>${esc(s.name.scientific)}</i></p>
        <p class="zk-summary"><span class="zk-tag zk-${s.diet}">${DIET_LABEL[s.diet]}</span>${esc(s.summary)}</p>
      </div>
      ${s.model ? `<div class="zk-view"><p class="zk-view-hint">ドラッグで回せる・ホイールやピンチで近づける</p></div>` : ""}
      <section class="zk-sec">
        <h3>かんたんデータ</h3>
        <dl class="zk-data">
          <dt>名前の意味</dt><dd>${esc(s.name.meaning.text)}${sourceLinks(s.name.meaning.sources)}</dd>
          <dt>時代</dt><dd>${era(s.eraMa)}（白亜紀の終わり）${sourceLinks(s.eraMa.sources)}</dd>
          <dt>すんでいた所</dt><dd>${esc(h.place)}</dd>
          <dt>体長</dt><dd>${range(s.lengthM, "m")}${sourceLinks(s.lengthM.sources)}</dd>
          <dt>体重</dt><dd>${range(s.weightT, "トン")}（推定）${sourceLinks(s.weightT.sources)}</dd>
        </dl>
      </section>
      <section class="zk-sec">
        <h3>すんでいた環境（${esc(h.name)}）</h3>
        <ul class="zk-chips">
          <li>年の平均気温 ${c.annualMeanTempC.min}〜${c.annualMeanTempC.max}℃</li>
          ${c.plants.map((p) => `<li>${PLANT_LABEL[p]}</li>`).join("")}
          ${c.water.map((w) => `<li>${WATER_LABEL[w]}</li>`).join("")}
        </ul>
        ${factList(h.facts)}
      </section>
      <section class="zk-sec"><h3>食べ物</h3>${factList(s.food)}</section>
      <section class="zk-sec"><h3>研究で分かっていること</h3>${factList(s.known)}</section>
      <section class="zk-sec zk-debated"><h3>研究が分かれていること</h3>${factList(s.debated)}</section>
      <section class="zk-sec zk-unknown"><h3>まだ分かっていないこと</h3>${factList(s.unknown)}</section>
      <section class="zk-sec zk-dinova"><h3>DINOVA の復元で決めたこと</h3>${factList(s.dinova)}</section>
      <section class="zk-sec zk-refs">
        <h3>出典</h3>
        <ol>${usedSources(s)
          .map((id) => {
            const r = SOURCES[id];
            return `<li><a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.title)}</a>（${esc(r.label)}、${esc(r.where)}）</li>`;
          })
          .join("")}</ol>
      </section>`;
    if (s.model) {
      body.querySelector(".zk-view")!.prepend(viewer.canvas);
      viewer.show(s.model.url, s.model.clip).catch(() => {});
      viewer.start();
    } else {
      viewer.stop();
    }
    body.scrollTop = 0;
  }

  const zukan: Zukan = {
    open(id) {
      panel.hidden = false;
      document.body.classList.add("zukan-open");
      button.setAttribute("aria-pressed", "true");
      if (id && findSpecies(id)) showDetail(id);
      else showList();
    },
    close() {
      panel.hidden = true;
      document.body.classList.remove("zukan-open");
      button.setAttribute("aria-pressed", "false");
      viewer.stop();
    },
  };

  back.onclick = showList;
  panel.querySelector<HTMLButtonElement>(".zk-close")!.onclick = () => zukan.close();
  addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !panel.hidden) zukan.close();
  });

  // 画面下の道具の列に「図鑑」のボタンを足す。道具（柵・恐竜を置く）とは別で、押しても今の道具は変わらない
  const button = document.createElement("button");
  button.type = "button";
  button.className = "zk-open";
  button.textContent = "📖 図鑑";
  button.setAttribute("aria-pressed", "false");
  button.onclick = () => (panel.hidden ? zukan.open() : zukan.close());
  document.getElementById("toolbar")!.appendChild(button);

  return zukan;
}
