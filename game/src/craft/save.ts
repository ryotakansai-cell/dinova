// 経営モードの状態と、ブラウザへの保存（localStorage）。
// 保存した文字が壊れていたり、古い形だったり、プライベートブラウズで読めなかったりしても、
// 最初から遊べるようにする（読めない値は1つずつ初めの値に戻す）

import { SPECIES_IDS, type SpeciesId } from "../dinos";
import { GUESTS, START_MONEY } from "../data/economy";
import type { PlantableKind, PlantedPlant } from "../flora";
import { PLANTABLE } from "../genki";
import { GRID, HALF, cellKey } from "../grid";
import { START_PATH } from "./park";
import { DEFAULT_FIELD, currentFieldId } from "../world/fields";

export type Mode = "manage" | "free";

// 種の一覧は dinos.ts に1つだけ持つ（種を足したときに、ここを直し忘れないように）。dig.ts などは今までどおりここから読む
export { SPECIES_IDS };

export type ManageState = {
  grid: number; // 保存したときの地図のマスの数（grid.ts の GRID）。地図の広さを変えたときに、マスの番号をずらして読むため
  money: number;
  fossils: Record<SpeciesId, number>; // 持っている化石（骨のかけら）の数
  researched: SpeciesId[]; // 研究が終わった種。化石の数から計算もできるが、あとで「研究に時間がかかる」などにしやすいよう別に持つ
  restoring: { species: SpeciesId; left: number } | null; // 復元中の1頭と、残りの秒
  ready: Record<SpeciesId, number>; // 復元が終わって、置くのを待っている数
  fences: string[]; // 柵の区間（fences.ts の EdgeKey）
  dinos: { species: SpeciesId; i: number; j: number }[]; // パークの恐竜（今いるマス）
  // 植えた植物（2026-10-24）。最初から生えている植物は毎回同じに生えるので、植えた分だけを持つ。大きさや向きは位置から決まる（flora.ts の plant）
  plants: PlantedPlant[];
  // 植物を切った所（2026-10-25）。最初から生えている植物は毎回同じに生えるので、切った所を覚えておき、読み込むときにまた切る
  cuts: { x: number; z: number }[];
  // 道のマス（"i,j"）と観察台のマス（2026-10-26。docs/guests.md）。ゲートと最初の道は newManageState が入れる
  paths: string[];
  lookouts: string[];
  rep: number; // 評判（0〜1）。帰ったお客さんの満足に少しずつ近づく
  visitors: number; // 来たお客さんの数（記録用）
  digs: number; // 発掘した回数（記録用）
  // 「今日の発掘」。最後に無料で掘った日（端末の日付 "2026-10-22"）と、その日に使った回数。何日続けたかは持たない（economy.ts の DAILY_FREE_DIGS）
  freeDig: { date: string; used: number };
  // 化石市場（market.ts）。値段は seed と half から毎回計算するので、値段そのものは持たない
  market: {
    seed: number; // 値動きの種。新しく始めるたびに変わる（みんな同じ値動きだと、答えを調べるだけの遊びになるため）
    half: number; // 何回目の午前・午後か。ゲームの時計が 0時・12時をまたぐたびに1つ増える
    pm: boolean | null; // 最後に見た時計が午後だったか（null はまだ見ていない）
    bought: Record<SpeciesId, number>; // 今の午前・午後に買った数（MARKET.stock まで）
  };
};

const MODE_KEY = "dinova.mode";
// 形を変えたら番号を上げる（古い形を読み違えないように）。
// 項目を足すだけなら上げない（sanitize が無い項目を初めの値にするので、上げて今までの保存を捨てるより良い。2026-10-22 の freeDig・market）
// フィールドごとに別のパークにする（白亜紀の終わりは前からの名前のまま。別のフィールドの恐竜や植物が混ざらないように）
const STATE_KEY = currentFieldId() === DEFAULT_FIELD ? "dinova.manage.v1" : `dinova.manage.v1.${currentFieldId()}`;

const perSpecies = (v: number) => Object.fromEntries(SPECIES_IDS.map((s) => [s, v])) as Record<SpeciesId, number>;

const newSeed = () => Math.floor(Math.random() * 2 ** 31);

export function newManageState(): ManageState {
  return {
    grid: GRID,
    money: START_MONEY,
    fossils: perSpecies(0),
    researched: [],
    restoring: null,
    ready: perSpecies(0),
    fences: [],
    dinos: [],
    plants: [],
    cuts: [],
    paths: START_PATH.map(cellKey),
    lookouts: [],
    rep: GUESTS.repStart,
    visitors: 0,
    digs: 0,
    freeDig: { date: "", used: 0 },
    market: { seed: newSeed(), half: 0, pm: null, bought: perSpecies(0) },
  };
}

const isSpecies = (v: unknown): v is SpeciesId => SPECIES_IDS.includes(v as SpeciesId);
const num = (v: unknown, fallback: number) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : fallback);
// 地図の中のマスの番号か（地図を小さくしたあとに古い保存を読んでも、地図の外に柵や恐竜を出さないように）
const inMap = (v: unknown, max = GRID - 1) => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= max;

// 読み込んだ値を、1つずつ確かめながら ManageState にする。おかしな値はその項目だけ初めの値にする
function sanitize(raw: unknown): ManageState {
  const s = newManageState();
  if (!raw || typeof raw !== "object") return s;
  const r = raw as Record<string, unknown>;
  s.money = Math.floor(num(r.money, s.money));
  for (const id of SPECIES_IDS) {
    s.fossils[id] = Math.floor(num((r.fossils as Record<string, unknown>)?.[id], 0));
    s.ready[id] = Math.floor(num((r.ready as Record<string, unknown>)?.[id], 0));
  }
  if (Array.isArray(r.researched)) s.researched = [...new Set(r.researched.filter(isSpecies))];
  const rest = r.restoring as Record<string, unknown> | null;
  if (rest && isSpecies(rest.species)) s.restoring = { species: rest.species, left: num(rest.left, 0) };
  // 保存したときの地図のマスの数。grid が無い保存は、2026-10-24 に 512m 四方へ広げる前の 64×64 マスのもの。
  // マスの番号は地図の左上（北西の角）から数えるので、地図を広げると同じ番号が北西へずれる。真ん中がそろうように番号をずらす
  // （植えた植物は m の位置で持つので、ずらさなくてよい）
  const shift = (GRID - (Number.isInteger(r.grid) ? (r.grid as number) : 64)) / 2;
  // 柵は "h:3:5" の形で、地図の中のものだけを受け取る（柵はマスの境目なので、番号は GRID まである）
  if (Array.isArray(r.fences)) {
    for (const k of r.fences) {
      const m = typeof k === "string" ? /^([hv]):(\d+):(\d+)$/.exec(k) : null;
      const i = m ? Number(m[2]) + shift : NaN;
      const j = m ? Number(m[3]) + shift : NaN;
      if (m && inMap(i, GRID) && inMap(j, GRID)) s.fences.push(`${m[1]}:${i}:${j}`);
    }
  }
  if (Array.isArray(r.dinos)) {
    for (const d of r.dinos as Record<string, unknown>[]) {
      const i = (d?.i as number) + shift;
      const j = (d?.j as number) + shift;
      if (d && isSpecies(d.species) && inMap(i) && inMap(j)) s.dinos.push({ species: d.species, i, j });
    }
  }
  if (Array.isArray(r.plants)) {
    for (const p of r.plants as Record<string, unknown>[]) {
      const inside = (v: unknown) => typeof v === "number" && Number.isFinite(v) && Math.abs(v) < HALF;
      if (p && PLANTABLE.includes(p.kind as PlantableKind) && inside(p.x) && inside(p.z)) {
        s.plants.push({ kind: p.kind as PlantableKind, x: p.x as number, z: p.z as number });
      }
    }
  }
  if (Array.isArray(r.cuts)) {
    const finite = (v: unknown) => typeof v === "number" && Number.isFinite(v) && Math.abs(v) < 100000;
    for (const c of r.cuts as Record<string, unknown>[]) if (c && finite(c.x) && finite(c.z)) s.cuts.push({ x: c.x as number, z: c.z as number });
  }
  // 道と観察台（2026-10-26）。無い保存（前の版）は、最初の道のまま。柵と同じく、地図の広さを変えたときはマスの番号をずらす
  const cells = (v: unknown): string[] | null => {
    if (!Array.isArray(v)) return null;
    const out: string[] = [];
    for (const k of v) {
      const m = typeof k === "string" ? /^(\d+),(\d+)$/.exec(k) : null;
      const i = m ? Number(m[1]) + shift : NaN;
      const j = m ? Number(m[2]) + shift : NaN;
      if (m && inMap(i) && inMap(j)) out.push(`${i},${j}`);
    }
    return out;
  };
  s.paths = cells(r.paths) ?? s.paths;
  s.lookouts = cells(r.lookouts) ?? [];
  s.rep = Math.min(1, num(r.rep, s.rep));
  s.visitors = Math.floor(num(r.visitors, 0));
  s.digs = Math.floor(num(r.digs, 0));
  const fd = r.freeDig as Record<string, unknown> | undefined;
  if (fd && typeof fd.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(fd.date)) s.freeDig = { date: fd.date, used: Math.floor(num(fd.used, 0)) };
  const mk = r.market as Record<string, unknown> | undefined;
  if (mk && typeof mk === "object") {
    s.market.seed = Math.floor(num(mk.seed, s.market.seed));
    s.market.half = Math.floor(num(mk.half, 0));
    s.market.pm = typeof mk.pm === "boolean" ? mk.pm : null;
    for (const id of SPECIES_IDS) s.market.bought[id] = Math.floor(num((mk.bought as Record<string, unknown>)?.[id], 0));
  }
  return s;
}

export function loadManageState(): ManageState {
  try {
    const text = localStorage.getItem(STATE_KEY);
    return text ? sanitize(JSON.parse(text)) : newManageState();
  } catch {
    // 読めない（プライベートブラウズ・壊れた文字）ときは最初から
    return newManageState();
  }
}

// 保存できたか（できなくても遊べるが、画面に「保存できない」と出すため）
export function saveManageState(s: ManageState): boolean {
  try {
    localStorage.setItem(STATE_KEY, JSON.stringify(s));
    return true;
  } catch {
    return false;
  }
}

export function clearManageState() {
  try {
    localStorage.removeItem(STATE_KEY);
  } catch {
    // 消せなくても、呼ぶ側が新しい状態で上書きする
  }
}

// 初めて開いた人は経営から（オーナーの希望）
export function loadMode(): Mode {
  try {
    return localStorage.getItem(MODE_KEY) === "free" ? "free" : "manage";
  } catch {
    return "manage";
  }
}

export function saveMode(m: Mode) {
  try {
    localStorage.setItem(MODE_KEY, m);
  } catch {
    // 覚えられなくても、今のモードで遊べる
  }
}
