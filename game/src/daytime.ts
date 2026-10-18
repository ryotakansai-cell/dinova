import * as THREE from "three";

// 時間帯（朝・昼・夕・夜）。光の色と強さ・空・霧・水面をまとめて切り替える。
// 太陽の光（DirectionalLight）と半球の光は main.ts で作ったものを受け取り、ここでは向き・色・強さだけを変える。
// 太陽の影の範囲（shadow.camera の left/right など）は、ここでは決めない。太陽を動かしたら onSunMove を呼び、
// main.ts が shadow.ts の fitShadowToMap で地図に合わせ直す（影の範囲は太陽の向きで変わり、古いままだと朝夕に影が切れるため）。
//
// 自動で時間が流れる形にはしなかった。理由は docs/daytime.md の「自動で流さない理由」:
// - 柵を置いている途中で暗くなると、遊びのじゃまになる
// - ゲームの中の時間の流れ方（1日が何分か）はまだ決めていない（dinos.ts の、のどの渇きの速さも同じ）
// ボタンで切り替えるときだけ、1.5秒かけて光を混ぜる（ぱっと変わると目が疲れ、変わったことも分かりにくいため）

export type Phase = "morning" | "day" | "evening" | "night";

type Look = {
  label: string;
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

// 数字は画面で見比べて決めた（docs/daytime.md に表）。昼は、時間帯を作る前の見た目と同じにしてある
const LOOKS: Record<Phase, Look> = {
  morning: {
    label: "🌅 朝",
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
    label: "☀ 昼",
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
    label: "🌇 夕",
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
    label: "🌙 夜",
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
const ORDER: Phase[] = ["morning", "day", "evening", "night"];
const FADE = 1.5; // 切り替えにかける秒数
const STORAGE_KEY = "dinova.daytime";
const NORMAL_BIAS = 0.1; // m

type Parts = {
  scene: THREE.Scene;
  sun: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  water: THREE.MeshStandardMaterial;
  // 太陽の向きを変えたあとに呼ぶ（影の範囲を合わせ直すため）
  onSunMove?: () => void;
};

// 光と色の「今の値」。切り替えの途中は、前の時間帯と次の時間帯の間を混ぜた値になる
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

function loadPhase(): Phase {
  // 前に選んだ時間帯を覚えておく（読めないブラウザ・初めての人は昼から）
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    if (v && (ORDER as string[]).includes(v)) return v as Phase;
  } catch {
    // プライベートブラウズなどで保存できないときは、覚えないだけで遊べる
  }
  return "day";
}

export function createDaytime(parts: Parts) {
  const { scene, sun, hemi, water } = parts;
  // 太陽までの距離は main.ts で決めた値のまま使う（影の範囲の奥行き near/far に合わせてあるため）
  const distance = sun.position.length();
  const fog = scene.fog as THREE.Fog;
  const background = new THREE.Color();
  scene.background = background;

  let phase = loadPhase();
  let from = stateOf(LOOKS[phase]);
  let to = from;
  let t = 1;
  // 朝夕の低い日は地面に斜めに当たるので、地面が自分の影を落として縞模様（シャドウアクネ）になった。
  // 影を調べる位置を面の向きへ少しずらして防ぐ（影の地図の1マスは約8cm。それより小さいずらし方では消えなかった）
  sun.shadow.normalBias = NORMAL_BIAS;

  // 混ぜた値を、光・空・霧・水に入れる
  function apply(k: number) {
    const s = k * k * (3 - 2 * k); // 始まりと終わりをゆっくりにする
    const dir = from.dir.clone().lerp(to.dir, s).normalize();
    sun.position.copy(sun.target.position).addScaledVector(dir, distance);
    parts.onSunMove?.();
    sun.color.copy(from.sunColor).lerp(to.sunColor, s);
    sun.intensity = THREE.MathUtils.lerp(from.sunIntensity, to.sunIntensity, s);
    hemi.color.copy(from.skyColor).lerp(to.skyColor, s);
    hemi.groundColor.copy(from.groundColor).lerp(to.groundColor, s);
    hemi.intensity = THREE.MathUtils.lerp(from.hemiIntensity, to.hemiIntensity, s);
    background.copy(from.background).lerp(to.background, s);
    fog.color.copy(background);
    water.color.copy(from.water).lerp(to.water, s);
    water.opacity = THREE.MathUtils.lerp(from.waterOpacity, to.waterOpacity, s);
  }
  apply(1);

  // 道具の列に、押すと次の時間帯へ進むボタンを足す
  const button = document.createElement("button");
  button.type = "button";
  button.className = "daytime";
  button.title = "時間帯を変える（朝 → 昼 → 夕 → 夜）";
  button.textContent = LOOKS[phase].label;
  document.getElementById("toolbar")!.appendChild(button);

  function set(next: Phase, instant = false) {
    // 切り替えの途中で押されたら、今見えている色から次へ混ぜ始める（色が飛ばないように）
    const now = stateOf(LOOKS[phase]);
    if (t < 1) {
      const s = t * t * (3 - 2 * t);
      now.dir.copy(from.dir).lerp(to.dir, s).normalize();
      for (const key of ["sunColor", "skyColor", "groundColor", "background", "water"] as const) {
        now[key].copy(from[key]).lerp(to[key], s);
      }
      now.sunIntensity = THREE.MathUtils.lerp(from.sunIntensity, to.sunIntensity, s);
      now.hemiIntensity = THREE.MathUtils.lerp(from.hemiIntensity, to.hemiIntensity, s);
      now.waterOpacity = THREE.MathUtils.lerp(from.waterOpacity, to.waterOpacity, s);
    }
    phase = next;
    from = now;
    to = stateOf(LOOKS[next]);
    t = instant ? 1 : 0;
    apply(t);
    button.textContent = LOOKS[next].label;
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // 保存できなくても切り替えはできる
    }
  }
  button.onclick = () => set(ORDER[(ORDER.indexOf(phase) + 1) % ORDER.length]);

  return {
    get phase() {
      return phase;
    },
    set,
    update(dt: number) {
      if (t >= 1) return;
      t = Math.min(1, t + dt / FADE);
      apply(t);
    },
  };
}
