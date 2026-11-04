// 図鑑の画面。種の一覧 → 選ぶと解説（3Dモデルつき）。
// 画面は HTML で作る（文字を読む画面は、3D で描くより HTML の方が読みやすく、スマホの幅にも合わせやすいため）。
// パークの main.ts からは createZukan() と open(id) だけを使う。

import "./zukan.css";
import { HABITATS, PLANT_LABEL, WATER_LABEL, type Habitat } from "../data/habitats";
import { ICS_SOURCE, PERIODS, epochLabel, periodOf } from "../data/periods";
import { SOURCES, type SourceId } from "../data/sources";
import { ABOUT_RESTORATION, DIET_LABEL, GROUP_LABEL, SPECIES_INFO, findSpecies, type Range, type SpeciesInfo } from "../data/species";
import { companionsOf, encounterFacts, notTogetherText } from "../data/together";
import { era, esc, factList, sourceLinks } from "./html";
import { timelineHtml } from "./timeline";
import { ModelViewer } from "./viewer";

// setLocked: まだ研究していない種を「？」にする。経営モード（今は archive/manage-mode/）が使っていた。今は sandbox.ts が全部読めるようにする
export type Zukan = { open(id?: string): void; close(): void; setLocked(f: (id: string) => boolean): void };

// まだ研究していない種か。研究していない種は、一覧ではシルエットと「？？？」だけを出し、解説は開かない
let isLocked: (id: string) => boolean = () => false;

// 数の範囲を「約9m」「約5〜9トン」の形にする
function range(r: Range, unit: string): string {
  return r.min === r.max ? `約${r.min}${unit}` : `約${r.min}〜${r.max}${unit}`;
}

// 体重。プテラノドン（約 20〜35kg）を「約0.02〜0.035トン」と書くと分かりにくいので、1トンより軽ければ kg で書く
function weight(r: Range): string {
  return r.max < 1 ? range({ min: r.min * 1000, max: r.max * 1000, sources: r.sources }, "kg") : range(r, "トン");
}

// 大きさのタグ。空を飛ぶ生き物は翼幅、ほかは体長
function sizeTag(s: SpeciesInfo): string {
  if (s.wingspanM) return `翼幅 ${range(s.wingspanM, "m")}`;
  return s.lengthM ? range(s.lengthM, "m") : "";
}

// 恐竜でない生き物（翼竜・ワニの側の仲間）だけ、「恐竜ではない」のタグを出す
function groupTag(s: SpeciesInfo): string {
  return s.group && s.group !== "dinosaur" ? `<span class="zk-tag zk-not-dino">${esc(GROUP_LABEL[s.group])}</span>` : "";
}

// 解説で使った出典を、出てきた順に重ならないように集める
function usedSources(s: SpeciesInfo): SourceId[] {
  const hs: Habitat[] = s.habitats.map((id) => HABITATS[id]);
  const all: SourceId[] = [
    ...s.name.meaning.sources,
    ...s.eraMa.sources,
    ICS_SOURCE,
    ...(s.lengthM?.sources ?? []),
    ...(s.wingspanM?.sources ?? []),
    ...(s.weightT?.sources ?? []),
    ...hs.flatMap((h) => [...h.facts.flatMap((f) => f.sources), ...h.eraMa.sources]),
    ...companionsOf(s.id).flatMap((c) => encounterFacts(s.id, c.id)).flatMap((f) => f.sources),
    ...[s.food, s.known, s.debated, s.unknown, s.dinova].flat().flatMap((f) => f.sources),
  ];
  return [...new Set(all)];
}

function card(s: SpeciesInfo): string {
  if (isLocked(s.id)) {
    return `
    <li><button type="button" class="zk-card zk-locked" data-id="${esc(s.id)}">
      <img class="zk-thumb" alt="" data-id="${esc(s.id)}">
      <span class="zk-card-text">
        <b>？？？</b>
        <small>まだ研究していない</small>
        <span class="zk-tags"><span class="zk-tag">化石を集めると読める</span></span>
      </span>
    </button></li>`;
  }
  return `
    <li><button type="button" class="zk-card" data-id="${esc(s.id)}">
      <img class="zk-thumb" alt="" data-id="${esc(s.id)}">
      <span class="zk-card-text">
        <b>${esc(s.name.ja)}</b>
        <small>${esc(s.name.en)}</small>
        <span class="zk-tags">${groupTag(s)}<span class="zk-tag zk-${s.diet}">${DIET_LABEL[s.diet]}</span>${sizeTag(s) ? `<span class="zk-tag">${sizeTag(s)}</span>` : ""}</span>
      </span>
    </button></li>`;
}

// 一覧を三畳紀・ジュラ紀・白亜紀に分ける（オーナーと決めた分け方。子どもが学校や本で出会う分け方で覚えやすい）。
// まだ種のいない時代も見出しは出し、「これから増える」と分かるようにする
function periodSections(): string {
  return PERIODS.map((p) => {
    const list = SPECIES_INFO.filter((s) => periodOf(s.eraMa)?.id === p.id);
    return `
      <section class="zk-period" style="--zk-period:${p.color}">
        <h3><span class="zk-period-name">${esc(p.ja)}</span><small>${esc(p.en)}</small>
          <span class="zk-period-years">${era({ min: p.end.ma, max: p.start.ma })}</span></h3>
        ${
          list.length
            ? `<ul class="zk-list">${list.map(card).join("")}</ul>`
            : `<p class="zk-empty">この時代の恐竜は、まだいない。これから増える予定。</p>`
        }
      </section>`;
  }).join("");
}

// 地層1つの環境（気温・植物・水の目印と、分かっていること）
function habitatHtml(h: Habitat): string {
  const c = h.conditions;
  const chips = [
    c.annualMeanTempC ? `<li>年の平均気温 ${c.annualMeanTempC.min}〜${c.annualMeanTempC.max}℃</li>` : "",
    ...c.plants.map((p) => `<li>${PLANT_LABEL[p]}</li>`),
    ...c.water.map((w) => `<li>${WATER_LABEL[w]}</li>`),
  ].join("");
  return `${chips ? `<ul class="zk-chips">${chips}</ul>` : ""}${factList(h.facts)}`;
}

// 「同じ時代・同じ場所の仲間」。同じ地層から化石が出る種と、出会っていた証拠を出す
function companionsHtml(s: SpeciesInfo): string {
  // 化石が見つかる地層を全部出す（種は地層をいくつも持てる。species.ts の habitats）
  const hs: Habitat[] = s.habitats.map((id) => HABITATS[id]);
  const where = hs.map((h) => `${esc(h.name)}（${esc(epochLabel(h.eraMa))}、${esc(era(h.eraMa))}）`).join("・");
  const mates = companionsOf(s.id);
  // 同じ地層でも、年代がはなれていれば「一緒に暮らしていない」に入る（together.ts）。一緒に暮らしていた種は文が undefined になる
  const others = SPECIES_INFO.filter((o) => o.id !== s.id);
  const notTogether = others.map((o) => notTogetherText(s.id, o.id)).filter((t): t is string => !!t);
  return `
    <section class="zk-sec zk-mates">
      <h3>同じ時代・同じ場所の仲間</h3>
      <p class="zk-note">${where}から化石が見つかる生き物。
        図鑑では、同じ地層の恐竜を「一緒に暮らしていた仲間」としている。ただし、同じ地層でも生きていた時代がはなれている種は入れない。${sourceLinks([...new Set(hs.flatMap((h) => h.eraMa.sources))])}</p>
      ${
        mates.length
          ? `<ul class="zk-mate-list">${mates
              .map((m) => `<li><button type="button" class="zk-mate" data-id="${esc(m.id)}">${isLocked(m.id) ? "？？？" : esc(m.name.ja)} →</button></li>`)
              .join("")}</ul>`
          : `<p class="zk-empty">図鑑にはまだ、同じ時代・同じ地層の生き物がいない。</p>`
      }
      ${mates
        .map((m) => {
          const facts = encounterFacts(s.id, m.id);
          return facts.length && !isLocked(m.id) ? `<h4>${esc(m.name.ja)}と出会っていた証拠</h4>${factList(facts)}` : "";
        })
        .join("")}
      <h4>ちがう時代の恐竜と一緒にしたら？</h4>
      <p class="zk-note">パークでは、ちがう時代やちがう場所の恐竜も、同じ区画に入れられる。でも、本当は一緒に暮らしていない組み合わせもある。
        化石が出る地層がちがう恐竜は、出会っていなかったかもしれない。</p>
      ${notTogether.length ? `<ul class="zk-facts">${notTogether.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>` : ""}
    </section>`;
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
      <p class="zk-lead">化石の研究をもとに、DINOVA がよみがえらせた恐竜たち（と、恐竜に近い仲間）。えらぶと、くわしい解説が読めるよ。</p>
      ${periodSections()}
      ${timelineHtml()}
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

  // まだ研究していない種を選んだとき
  function showLocked() {
    viewer.stop();
    back.hidden = false;
    body.innerHTML = `
      <div class="zk-title"><h1>？？？</h1></div>
      <p class="zk-lead">この恐竜は、まだ研究していない。⛏ 発掘で化石（骨のかけら）を集めると、🧪 研究所で研究が進み、ここが読めるようになる。</p>`;
    body.scrollTop = 0;
  }

  function showDetail(id: string) {
    const s = findSpecies(id);
    if (!s) return showList();
    if (isLocked(s.id)) return showLocked();
    // 地層ごとに書いてある項目が違う（海の地層には気温が無い）ので、共通の形（Habitat）として読む。
    // 化石が見つかる地層を全部出す（1つ目が主な地層）
    const hs: Habitat[] = s.habitats.map((id) => HABITATS[id]);
    const places = [...new Set(hs.map((h) => h.place))];
    back.hidden = false;
    body.innerHTML = `
      <div class="zk-title">
        <h1>${esc(s.name.ja)}</h1>
        <p class="zk-names">${esc(s.name.en)} ・ <i>${esc(s.name.scientific)}</i></p>
        <p class="zk-summary">${groupTag(s)}<span class="zk-tag zk-${s.diet}">${DIET_LABEL[s.diet]}</span>${esc(s.summary)}</p>
      </div>
      ${s.model ? `<div class="zk-view"><p class="zk-view-hint">ドラッグで回せる・ホイールやピンチで近づける</p></div>` : ""}
      <section class="zk-sec">
        <h3>かんたんデータ</h3>
        <dl class="zk-data">
          <dt>名前の意味</dt><dd>${esc(s.name.meaning.text)}${sourceLinks(s.name.meaning.sources)}</dd>
          <dt>時代</dt><dd>${era(s.eraMa)}（${esc(epochLabel(s.eraMa))}）${sourceLinks([...s.eraMa.sources, ICS_SOURCE])}</dd>
          <dt>すんでいた所</dt><dd>${places.map(esc).join("<br>")}</dd>
          <dt>見つかった地層</dt><dd>${hs.map((h) => esc(h.name)).join("・")}</dd>
          ${s.lengthM ? `<dt>体長</dt><dd>${range(s.lengthM, "m")}${sourceLinks(s.lengthM.sources)}</dd>` : ""}
          ${s.wingspanM ? `<dt>翼幅</dt><dd>${range(s.wingspanM, "m")}${sourceLinks(s.wingspanM.sources)}</dd>` : ""}
          <dt>体重</dt><dd>${s.weightT ? `${weight(s.weightT)}（推定）${sourceLinks(s.weightT.sources)}` : "分かっていない（確かめられる数字が無い）"}</dd>
        </dl>
      </section>
      ${
        hs.length === 1
          ? `<section class="zk-sec"><h3>すんでいた環境（${esc(hs[0].name)}）</h3>${habitatHtml(hs[0])}</section>`
          : `<section class="zk-sec"><h3>すんでいた環境</h3>
              <p class="zk-note">化石が ${hs.length} つの地層から見つかる。地層ごとに書く。</p>
              ${hs.map((h) => `<h4>${esc(h.name)}</h4>${habitatHtml(h)}`).join("")}</section>`
      }
      ${companionsHtml(s)}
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
    for (const b of body.querySelectorAll<HTMLButtonElement>(".zk-mate")) b.onclick = () => showDetail(b.dataset.id!);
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
    setLocked(f) {
      isLocked = f;
      if (!panel.hidden) showList();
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
