// 経営モードの状態と、ブラウザへの保存（localStorage）。
// 保存した文字が壊れていたり、古い形だったり、プライベートブラウズで読めなかったりしても、
// 最初から遊べるようにする（読めない値は1つずつ初めの値に戻す）

import { SPECIES_IDS, type SpeciesId } from "../dinos";
import { START_MONEY } from "../data/economy";
import { GRID } from "../grid";

export type Mode = "manage" | "free";

// 種の一覧は dinos.ts に1つだけ持つ（種を足したときに、ここを直し忘れないように）。dig.ts などは今までどおりここから読む
export { SPECIES_IDS };

export type ManageState = {
  money: number;
  fossils: Record<SpeciesId, number>; // 持っている化石（骨のかけら）の数
  researched: SpeciesId[]; // 研究が終わった種。化石の数から計算もできるが、あとで「研究に時間がかかる」などにしやすいよう別に持つ
  restoring: { species: SpeciesId; left: number } | null; // 復元中の1頭と、残りの秒
  ready: Record<SpeciesId, number>; // 復元が終わって、置くのを待っている数
  fences: string[]; // 柵の区間（fences.ts の EdgeKey）
  dinos: { species: SpeciesId; i: number; j: number }[]; // パークの恐竜（今いるマス）
  incomeTimer: number; // 次の収入までの秒
  digs: number; // 発掘した回数（記録用）
};

const MODE_KEY = "dinova.mode";
// 形を変えたら番号を上げる（古い形を読み違えないように）
const STATE_KEY = "dinova.manage.v1";

const perSpecies = (v: number) => Object.fromEntries(SPECIES_IDS.map((s) => [s, v])) as Record<SpeciesId, number>;

export function newManageState(): ManageState {
  return {
    money: START_MONEY,
    fossils: perSpecies(0),
    researched: [],
    restoring: null,
    ready: perSpecies(0),
    fences: [],
    dinos: [],
    incomeTimer: 0,
    digs: 0,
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
  // 柵は "h:3:5" の形で、地図の中のものだけを受け取る（柵はマスの境目なので、番号は GRID まである）
  if (Array.isArray(r.fences)) {
    s.fences = r.fences.filter((k): k is string => {
      const m = typeof k === "string" ? /^[hv]:(\d+):(\d+)$/.exec(k) : null;
      return !!m && inMap(Number(m[1]), GRID) && inMap(Number(m[2]), GRID);
    });
  }
  if (Array.isArray(r.dinos)) {
    for (const d of r.dinos as Record<string, unknown>[]) {
      if (d && isSpecies(d.species) && inMap(d.i) && inMap(d.j)) s.dinos.push({ species: d.species, i: d.i as number, j: d.j as number });
    }
  }
  s.incomeTimer = num(r.incomeTimer, 0);
  s.digs = Math.floor(num(r.digs, 0));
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
