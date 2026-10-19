import * as THREE from "three";
import type { Clock } from "./clock";

// 時間帯（朝・昼・夕・夜）。光の色と強さ・空・霧・水面を、ゲームの時計（clock.ts）の時刻から決める。
// 太陽の光（DirectionalLight）と半球の光は main.ts で作ったものを受け取り、ここでは向き・色・強さだけを変える。
// 太陽の影の範囲（shadow.camera の left/right など）は、ここでは決めない。太陽を動かしたら onSunMove を呼び、
// main.ts が shadow.ts の fitShadowToMap で地図に合わせ直す（影の範囲は太陽の向きで変わり、古いままだと朝夕に影が切れるため）。
//
// 見た目は、4つの時間帯の見た目（LOOKS）を「その時刻の目印」にして、目印と目印の間を時刻で混ぜる。
// 前はボタンで4つを切り替えるだけだった。目印の数字はそのとき画面で見比べて決めたもので、そのまま使う。
// 1日の長さと、時刻の進み方は clock.ts。道具の列には、時間帯のボタン（押すと次の時間帯の時刻へ進む）と、
// 時間を止める／流すボタン（撮影用）を置く

export type Phase = "morning" | "day" | "evening" | "night";

type Look = {
  label: string;
  // この見た目になる時刻（時）
  hour: number;
  // 太陽（夜は月）の向き。方位は +X（東）から反時計回り、高さは地平線からの角度（どちらも度）
  azimuth: number;
  elevation: number;
  sunColor: number;
  sunIntensity: number;
  skyColor: number; // 半球の光の、空の側の色
  groundColor: number; // 半球の光の、地面の側の色（地面からの照り返し）
  hemiIntensity: number;
  background: number; // 空の色。霧も同じ色にして、遠くが空に溶けるようにする
  water: number; // 水面の色
  waterOpacity: number;
};

// 数字は画面で見比べて決めた（docs/daytime.md に表）。昼は、時間帯を作る前の見た目と同じにしてある。
// 時刻は、朝夕の太陽の高さ（16°・12°）が日の出・日の入りの1時間ほどあと・前になるくらいにした
const LOOKS: Record<Phase, Look> = {
  morning: {
    label: "🌅",
    hour: 7,
    // 東南東の低い所。影が西へ長く伸びる。最初は東北東にしたが、最初のカメラ（南から北を見る）から見て
    // 恐竜が逆光になり、黒い影絵のようになったので、朝も夕も南寄りにした
    azimuth: -20,
    elevation: 16,
    sunColor: 0xffc890,
    sunIntensity: 2.2,
    skyColor: 0xf3e2d2,
    groundColor: 0x55603a,
    hemiIntensity: 1.25,
    background: 0xd8c7b4,
    water: 0x4f6f72,
    waterOpacity: 0.78,
  },
  day: {
    label: "☀",
    hour: 12,
    // 時間帯を作る前の太陽の位置 (60, 100, 40) と同じ向き
    azimuth: -33.7,
    elevation: 54.2,
    sunColor: 0xffffff,
    sunIntensity: 2.4,
    skyColor: 0xdfe8ff,
    groundColor: 0x4a5a2a,
    hemiIntensity: 1.1,
    background: 0xa9c4d8,
    water: 0x3f6a63,
    waterOpacity: 0.78,
  },
  evening: {
    label: "🌇",
    hour: 17,
    azimuth: 200, // 西南西の低い所
    elevation: 12,
    sunColor: 0xff9450,
    sunIntensity: 2.2,
    skyColor: 0xf6c3a0,
    groundColor: 0x55503a,
    hemiIntensity: 1.25,
    background: 0xd99a74,
    water: 0x46525e, // 灰色だと岩の板に見えたので、空を映した青みを残す
    waterOpacity: 0.8,
  },
  night: {
    // 月の光。本物の月明かりは昼の数十万分の1だが、それでは何も見えないので、
    // 「青白くて暗い」と分かる程度にとどめ、恐竜と柵が見分けられる明るさを残す
    label: "🌙",
    hour: 0,
    azimuth: -120,
    elevation: 50,
    sunColor: 0xa8bcff,
    sunIntensity: 1.3,
    skyColor: 0x5a6fa8,
    groundColor: 0x232a1c,
    hemiIntensity: 1.0,
    background: 0x1b2642,
    water: 0x22344a,
    waterOpacity: 0.85,
  },
};
// 時刻の順（0時の夜から）。目印の間を混ぜるときに、前と次の目印を探すのに使う
const ORDER: Phase[] = ["night", "morning", "day", "evening"];
// ボタンに出す時間帯の区切り（時）。見た目の目印とは別に、時計の読み方として自然な区切りにした
// （目印のちょうど真ん中で区切ると、14時半から「夕」になってしまう）
const PHASE_FROM: [Phase, number][] = [
  ["morning", 4],
  ["day", 10],
  ["evening", 16],
  ["night", 20],
];
const NEXT: Record<Phase, Phase> = { morning: "day", day: "evening", evening: "night", night: "morning" };
const NAMES: Record<Phase, string> = { morning: "朝", day: "昼", evening: "夕", night: "夜" };
const NORMAL_BIAS = 0.1; // m
// 太陽と月が入れ替わる途中で、光をいちばん弱めるときの割合（docs/daytime.md に、画面で見比べた結果）
const SWAP_DIP = 0.4;

type Parts = {
  scene: THREE.Scene;
  sun: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  water: THREE.MeshStandardMaterial;
  clock: Clock;
  // 太陽の向きを変えたあとに呼ぶ（影の範囲を合わせ直すため）
  onSunMove?: () => void;
};

// 光と色の値。目印の見た目を、混ぜやすい形（向きはベクトル、色は THREE.Color）にしたもの
type State = {
  dir: THREE.Vector3;
  sunColor: THREE.Color;
  sunIntensity: number;
  skyColor: THREE.Color;
  groundColor: THREE.Color;
  hemiIntensity: number;
  background: THREE.Color;
  water: THREE.Color;
  waterOpacity: number;
};

function stateOf(look: Look): State {
  const az = THREE.MathUtils.degToRad(look.azimuth);
  const el = THREE.MathUtils.degToRad(look.elevation);
  return {
    // three.js の座標は Z が手前（南）なので、反時計回りの方位は -Z 側へ回る
    dir: new THREE.Vector3(Math.cos(el) * Math.cos(az), Math.sin(el), -Math.cos(el) * Math.sin(az)),
    sunColor: new THREE.Color(look.sunColor),
    sunIntensity: look.sunIntensity,
    skyColor: new THREE.Color(look.skyColor),
    groundColor: new THREE.Color(look.groundColor),
    hemiIntensity: look.hemiIntensity,
    background: new THREE.Color(look.background),
    water: new THREE.Color(look.water),
    waterOpacity: look.waterOpacity,
  };
}
const STATES = ORDER.map((p) => stateOf(LOOKS[p]));

export function phaseAt(hours: number): Phase {
  // 区切りより前（0〜4時）は夜
  let phase: Phase = "night";
  for (const [p, from] of PHASE_FROM) if (hours >= from) phase = p;
  return phase;
}

// 時刻 hours の、前の目印・次の目印と、その間のどこにいるか（0〜1）
function between(hours: number) {
  for (let k = 0; k < ORDER.length; k++) {
    const a = LOOKS[ORDER[k]].hour;
    const b = k + 1 < ORDER.length ? LOOKS[ORDER[k + 1]].hour : 24;
    if (hours >= a && hours < b) {
      const t = (hours - a) / (b - a);
      // 目印の近くでは変わり方をゆっくりにする（4つの見た目が、それぞれしばらく続いて見えるように）
      const s = t * t * (3 - 2 * t);
      // 夕 → 夜、夜 → 朝 の間は、太陽と月が入れ替わる。光の向きは西の低い所から南西の高い所へ移るだけで、沈む様子は作っていない。
      // 向きが大きく動く間だけ太陽（月）の光を弱め、影が薄いうちに動かす（強いまま動くと、日がまた昇るように見えるため）
      const swap = ORDER[k] === "night" || ORDER[(k + 1) % ORDER.length] === "night";
      const dim = swap ? 1 - SWAP_DIP * Math.sin(Math.PI * s) : 1;
      return { from: STATES[k], to: STATES[(k + 1) % ORDER.length], s, dim };
    }
  }
  return { from: STATES[0], to: STATES[0], s: 0, dim: 1 };
}

export function createDaytime(parts: Parts) {
  const { scene, sun, hemi, water, clock } = parts;
  // 太陽までの距離は main.ts で決めた値のまま使う（影の範囲の奥行き near/far に合わせてあるため）
  const distance = sun.position.length();
  const fog = scene.fog as THREE.Fog;
  const background = new THREE.Color();
  scene.background = background;
  // 朝夕の低い日は地面に斜めに当たるので、地面が自分の影を落として縞模様（シャドウアクネ）になった。
  // 影を調べる位置を面の向きへ少しずらして防ぐ（影の地図の1マスは約8cm。それより小さいずらし方では消えなかった）
  sun.shadow.normalBias = NORMAL_BIAS;

  const dir = new THREE.Vector3();
  const lastDir = new THREE.Vector3();
  // 時刻から決めた値を、光・空・霧・水に入れる
  function apply(hours: number) {
    const { from, to, s, dim } = between(hours);
    dir.copy(from.dir).lerp(to.dir, s).normalize();
    // 太陽が動いたときだけ影の範囲を合わせ直す（止めている間は毎フレーム呼ばなくてよい）
    if (!dir.equals(lastDir)) {
      sun.position.copy(sun.target.position).addScaledVector(dir, distance);
      parts.onSunMove?.();
      lastDir.copy(dir);
    }
    sun.color.copy(from.sunColor).lerp(to.sunColor, s);
    sun.intensity = THREE.MathUtils.lerp(from.sunIntensity, to.sunIntensity, s) * dim;
    hemi.color.copy(from.skyColor).lerp(to.skyColor, s);
    hemi.groundColor.copy(from.groundColor).lerp(to.groundColor, s);
    hemi.intensity = THREE.MathUtils.lerp(from.hemiIntensity, to.hemiIntensity, s);
    background.copy(from.background).lerp(to.background, s);
    fog.color.copy(background);
    water.color.copy(from.water).lerp(to.water, s);
    water.opacity = THREE.MathUtils.lerp(from.waterOpacity, to.waterOpacity, s);
  }

  // 道具の列に、時間帯のボタンと、時間を止める／流すボタンを足す
  const bar = document.getElementById("toolbar")!;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "daytime";
  // 絵文字と時刻を分けておく（スマホの幅では時刻を隠して、道具の列を2段に収めるため。style.css）
  const icon = document.createElement("span");
  const time = document.createElement("span");
  time.className = "daytime-time";
  button.append(icon, time);
  bar.appendChild(button);
  const pause = document.createElement("button");
  pause.type = "button";
  pause.className = "daytime-pause";
  bar.appendChild(pause);

  let shown = "";
  function updateButtons() {
    const h = clock.hours;
    const phase = phaseAt(h);
    // 時刻は10分きざみで出す（1分きざみだと、0.5秒ごとに数字が変わって落ち着かないため）
    const total = Math.floor(h * 6) * 10;
    const text = `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
    const key = text + clock.paused;
    if (key === shown) return;
    shown = key;
    icon.textContent = LOOKS[phase].label;
    time.textContent = ` ${text}`;
    const title = `今は${NAMES[phase]}の ${text}。押すと${NAMES[NEXT[phase]]}へ進む（朝 → 昼 → 夕 → 夜）`;
    button.title = title;
    button.setAttribute("aria-label", title);
    pause.textContent = clock.paused ? "▶" : "⏸";
    const label = clock.paused ? "時間を流す" : "時間を止める（撮影するとき）";
    pause.title = label;
    pause.setAttribute("aria-label", label);
    pause.setAttribute("aria-pressed", String(clock.paused));
  }

  // 次の時間帯の目印の時刻へ、早回しで進む。止めていたら、着いた所で止まったまま
  function set(next: Phase, instant = false) {
    if (instant) clock.setHours(LOOKS[next].hour);
    else clock.jumpTo(LOOKS[next].hour);
  }
  button.onclick = () => set(NEXT[phaseAt(clock.hours)]);
  pause.onclick = () => {
    clock.paused = !clock.paused;
    updateButtons();
  };

  apply(clock.hours);
  updateButtons();

  return {
    get phase() {
      return phaseAt(clock.hours);
    },
    set,
    // 毎フレーム、時計を進めたあとに呼ぶ
    update() {
      apply(clock.hours);
      updateButtons();
    },
  };
}
