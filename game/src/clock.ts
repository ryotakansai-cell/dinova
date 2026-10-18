// ゲームの中の時計。時刻（0〜24時）を持ち、本物の秒に合わせて進める。
// 見た目（daytime.ts）と恐竜ののどの渇き（dinos.ts）は、どちらもこの時計の時間で動く。
// 恐竜の歩く速さと動きの再生は、本物の秒のまま（ゲームの時間で動かすと、足が地面をすべって見えるため）。
//
// 1日の長さは 12分（ゲームの1時間 ＝ 本物の30秒）。決めた理由は docs/daytime.md の「1日の長さ」:
// - 遊んでいる間（15〜30分）に、朝から夜まで1〜2回見られる
// - 柵を1本置く10秒ほどの間には、ゲームの20分ぶんしか進まない。光は数時間かけて混ざるので、置いている途中で急に暗くはならない
// - 眺めていると、30秒で影が少し回るのが分かる
// 画面や DOM のことはここでは扱わない（ボタンは daytime.ts）。時計だけなら、JS から時刻を進めて確かめやすい

export const DAY_SECONDS = 12 * 60;
const HOURS_PER_SEC = 24 / DAY_SECONDS;
// ボタンで次の時間帯へ進むときに、早回しにかける秒数（ぱっと変わると目が疲れ、何が変わったかも分かりにくいため）
const JUMP_SECONDS = 1.5;
// 時刻はブラウザに覚えておき、開き直したときに同じ時刻から続ける。止めているかどうかは覚えない（理由は docs/daytime.md）
const STORAGE_KEY = "dinova.clock";
// 前の版（ボタンで切り替えるだけだった頃）が覚えていた時間帯。あれば、その時間帯の時刻から始める
const OLD_KEY = "dinova.daytime";
const OLD_PHASE_HOURS: Record<string, number> = { morning: 7, day: 12, evening: 17, night: 0 };
const SAVE_EVERY = 5; // 秒。毎フレーム書くと無駄なので、ときどきと、ページを閉じるときに書く

function wrap(h: number) {
  return ((h % 24) + 24) % 24;
}

function loadHours(): number {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved !== null && Number.isFinite(Number(saved))) return wrap(Number(saved));
    const old = localStorage.getItem(OLD_KEY);
    if (old && old in OLD_PHASE_HOURS) return OLD_PHASE_HOURS[old];
  } catch {
    // プライベートブラウズなどで読めないときは、覚えないだけで遊べる
  }
  return 12; // 初めての人は昼から（いちばん見やすいため）
}

export function createClock() {
  let hours = loadHours();
  let paused = false;
  // ボタンで先の時刻へ進んでいる途中なら、その出発点と行き先（行き先は 24 を超えてもよい。進む向きを一方にするため）
  let jump: { from: number; to: number; t: number } | null = null;
  let saveTimer = SAVE_EVERY;

  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, hours.toFixed(3));
    } catch {
      // 保存できなくても時計は動く
    }
  }
  addEventListener("pagehide", save);

  return {
    // 今の時刻（0 以上 24 未満）
    get hours() {
      return hours;
    },
    get paused() {
      return paused;
    },
    set paused(v: boolean) {
      paused = v;
    },
    // 時刻を決める。ボタンでの早回しは止める
    setHours(h: number) {
      hours = wrap(h);
      jump = null;
      save();
    },
    // 時刻 h まで、先へ向かって 1.5秒で早回しする（朝 → 昼 → 夕 → 夜 のボタン）
    jumpTo(h: number) {
      const ahead = wrap(h - hours) || 24;
      jump = { from: hours, to: hours + ahead, t: 0 };
    },
    // 毎フレーム呼ぶ。dt は本物の秒。戻り値は、このフレームで「過ぎた」ゲームの時間（時）。
    // 止めている間と、ボタンで早回ししている間は 0 にする。早回しは撮影や見比べのための近道で、
    // その間に恐竜がのどを渇かせると、ボタンを押すだけで水を飲みに走り出して不自然なため
    update(dt: number): number {
      saveTimer -= dt;
      if (saveTimer <= 0) {
        save();
        saveTimer = SAVE_EVERY;
      }
      if (jump) {
        jump.t = Math.min(1, jump.t + dt / JUMP_SECONDS);
        const s = jump.t * jump.t * (3 - 2 * jump.t); // 始まりと終わりをゆっくりにする
        hours = wrap(jump.from + (jump.to - jump.from) * s);
        if (jump.t >= 1) {
          jump = null;
          save();
        }
        return 0;
      }
      if (paused) return 0;
      const passed = dt * HOURS_PER_SEC;
      hours = wrap(hours + passed);
      return passed;
    },
  };
}

export type Clock = ReturnType<typeof createClock>;
