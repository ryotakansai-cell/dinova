import * as THREE from "three";

// 画質の自動調整と、重さの表示（URL に ?fps を付けると左下に出す）。
// 見た目を優先し、最初は一番きれいな段から始める。1秒に描ける回数（FPS）が足りないときだけ、
// 目立ちにくい所から1段ずつ下げる: 影の絵の画素数 → 画面の解像度。
// 下げても FPS が上がらないときは、絵を塗る作業（GPU）ではなく別の所（CPU や、省電力で FPS を抑えるブラウザの設定）が
// 原因なので、元に戻して自動で下げるのをやめる（下げても見た目が悪くなるだけのため）。
// 段の中身と、決めた理由・測った数字は docs/performance.md

type Level = { name: string; shadow: number; scale: number };
const LEVELS: Level[] = [
  { name: "最高", shadow: 4096, scale: 1 },
  { name: "高", shadow: 2048, scale: 1 },
  { name: "中", shadow: 2048, scale: 0.85 },
  { name: "低", shadow: 2048, scale: 0.7 },
  { name: "最低", shadow: 1024, scale: 0.6 },
];
// スマホ・タブレットは「高」から始める（前から影の絵は 2048 だった。画面が小さく粗さが目立ちにくいのと、
// 4096 だと GPU のメモリを 64MB 使うため）
const TOP = matchMedia("(pointer: coarse)").matches ? 1 : 0;

const WINDOW = 2; // 秒。この間の平均の FPS で決める
const SLOW = 45; // FPS がこれより低ければ1段下げる
const FAST = 57; // FPS がこれ以上の時間が続けば、1段上げてみる
const FAST_WINDOWS = 3; // 何回続けば上げるか（6秒）
const RETRY = 10; // 秒。上げてからこれより早く下げることになったら、その後は上げない（上げ下げをくり返さないように）
const GAIN = 1.1; // 下げたあと、FPS がこの割合より上がらなければ、下げても効かないとみなす

const STORAGE_KEY = "dinova.quality";
type Saved = { auto: boolean; level: number };
function load(): Saved {
  try {
    const s = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
    if (s && typeof s.auto === "boolean" && Number.isInteger(s.level)) return s;
  } catch {
    // 保存できないブラウザ（プライベートブラウズなど）では、毎回一番きれいな段から始める
  }
  return { auto: true, level: TOP };
}

export type Quality = ReturnType<typeof createQuality>;

export function createQuality(renderer: THREE.WebGLRenderer, sun: THREE.DirectionalLight) {
  const saved = load();
  let auto = saved.auto;
  // 前に開いたときの段から始める（毎回最高から下げ直すと、重い PC では始めの数秒がかくつくため）
  let level = auto ? Math.min(LEVELS.length - 1, Math.max(TOP, saved.level)) : TOP;
  let gaveUp = false; // 下げても効かなかったので、この回は自動で変えない
  let noMoreUp = false; // 上げたらすぐ重くなったので、この回はもう上げない（下げるのは続ける）
  let lastUp = -Infinity;
  let fastCount = 0;
  let check: { from: number; fps: number } | null = null; // 下げた直後の、下げる前の段と FPS

  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ auto, level }));
    } catch {
      // 保存できなくても遊べるので何もしない
    }
  }

  function apply() {
    const { shadow, scale } = LEVELS[level];
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2) * scale);
    renderer.setSize(innerWidth, innerHeight);
    if (sun.shadow.mapSize.x !== shadow) {
      // 影の絵は大きさを変えると作り直しになるので、古い絵を捨てて、次に描くときに新しい大きさで作らせる
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
      sun.shadow.mapSize.set(shadow, shadow);
    }
  }
  apply();

  function set(next: number, now: number) {
    if (next < level) lastUp = now;
    level = next;
    fastCount = 0;
    apply();
    save();
  }

  // 平均の FPS を測る区切り
  let start = performance.now();
  let frames = 0;
  let prev = start;

  function judge(fps: number, now: number) {
    if (check) {
      if (fps >= check.fps * GAIN || fps >= SLOW) {
        check = null; // 下げたら効いた
      } else if (LEVELS[level].scale < LEVELS[check.from].scale) {
        // 解像度まで下げても FPS が上がらない: 原因は絵を塗る作業ではないので、下げる前に戻してやめる
        gaveUp = true;
        const { from } = check;
        check = null;
        set(from, now);
        return;
      }
      // 影の絵だけを下げた段では、まだ決めない（影が軽くなっても、画面を塗る作業が重ければ FPS は上がらないため）。
      // 下げる前の段と FPS を覚えたまま、次の段（解像度）を試す
    }
    if (fps < SLOW && level < LEVELS.length - 1) {
      // 上げてすぐ重くなったなら、下げれば戻ると分かっているので、効いたかの確かめはしない
      if (now - lastUp < RETRY * 1000) noMoreUp = true;
      else if (!check) check = { from: level, fps };
      set(level + 1, now);
      return;
    }
    fastCount = fps >= FAST ? fastCount + 1 : 0;
    if (fastCount >= FAST_WINDOWS && level > TOP && !noMoreUp) set(level - 1, now);
  }

  // 重さの表示（?fps）
  const show = new URLSearchParams(location.search).has("fps");
  const meter = document.createElement("div");
  if (show) {
    meter.style.cssText =
      "position:fixed;left:8px;bottom:8px;z-index:50;padding:4px 8px;border-radius:6px;" +
      "background:#000a;color:#fff;font:12px/1.4 monospace;white-space:pre;pointer-events:none";
    document.body.appendChild(meter);
  }
  let meterStart = start;
  let meterFrames = 0;
  let worst = 0;

  return {
    get auto() {
      return auto;
    },
    get name() {
      return LEVELS[level].name;
    },
    // 自動で調整するか、一番きれいな段に固定するか（メニューから切り替える）
    setAuto(on: boolean) {
      auto = on;
      gaveUp = noMoreUp = false;
      check = null;
      set(TOP, performance.now());
      // 切り替えで最高に戻したのは、自動で「上げてみた」のとは違うので、上げたときの記録を消す
      // （消さないと、すぐ下げたときに「上げたら重くなった」とみなし、下げて効いたかを確かめなくなった）
      lastUp = -Infinity;
    },
    // 毎フレーム、描いたあとに呼ぶ
    update() {
      const now = performance.now();
      const gap = now - prev;
      prev = now;
      // タブを隠していた間や、恐竜の読み込みで止まった1フレームは数えない（その間の FPS は画質と関係ないため）
      if (document.hidden || gap > 250) {
        start = meterStart = now;
        frames = meterFrames = 0;
        return;
      }
      frames++;
      meterFrames++;
      worst = Math.max(worst, gap);
      if (auto && !gaveUp && now - start >= WINDOW * 1000) {
        judge((frames * 1000) / (now - start), now);
        start = now;
        frames = 0;
      }
      if (show && now - meterStart >= 500) {
        const fps = (meterFrames * 1000) / (now - meterStart);
        const { calls, triangles } = renderer.info.render;
        const px = renderer.getDrawingBufferSize(new THREE.Vector2());
        meter.textContent =
          `${fps.toFixed(0)} FPS（平均 ${(1000 / fps).toFixed(1)}ms・一番長い ${worst.toFixed(0)}ms）\n` +
          `画質: ${LEVELS[level].name}${auto ? (gaveUp ? "（自動: 下げても効かないので止めた）" : "（自動）") : "（固定）"}` +
          ` 影 ${LEVELS[level].shadow}・画面 ${px.x}×${px.y}\n` +
          `描画命令 ${calls}回・三角形 ${(triangles / 1e6).toFixed(2)}M`;
        meterStart = now;
        meterFrames = 0;
        worst = 0;
      }
    },
  };
}
