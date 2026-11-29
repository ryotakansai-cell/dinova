// 操作の入力をまとめる（2026-11-15）。キーボード・マウス・ゲームパッド・指のどれでも、同じ形（どちらへ・走るか・見回した量）にして渡す。
//   キーボード: WASD／矢印で動く・Shift で走る・Space 戦う・E 食べる／飲む・R 休む・Q 鳴く・Esc メニュー・H 操作の説明・P 写真（表示を隠す）
//   マウス: ドラッグで見回す・ホイールで近づく／離れる・クリックで戦う・恐竜を右クリックで図鑑のカード
//   ゲームパッド: 左スティックで動く・右スティックで見回す・A（下のボタン）で食べる／飲む・X で戦う・右の引き金か B で走る・Y で鳴く・LB で休む・Start でメニュー
//   2026-11-29: 戦う（Space・クリック・X）を足した。前は Space が鳴く、クリックが図鑑だった
//   指: 画面の左半分をなぞると動く（スティック）・右半分をなぞると見回す。ボタンは画面に出す（ui.ts）。
//       スマホの操作は、設計が固まるまで作り込まない（CLAUDE.md）ので、最低限だけ

export type InputEvents = {
  interact(): void;
  attack(): void;
  rest(): void;
  call(): void;
  nest(): void;
  fullscreen(): void;
  pause(): void;
  help(): void;
  photo(): void;
  click(x: number, y: number): void; // 右クリック（恐竜のカード）

  look(dx: number, dy: number): void; // ラジアン
  zoom(factor: number): void;
};

const LOOK = 0.0048; // ドラッグ 1px で回る角度
const PAD_LOOK = 2.4; // 右スティックをいっぱいに倒して、1秒に回る角度

export function createInput(layer: HTMLElement, events: InputEvents) {
  const keys = new Set<string>();
  let enabled = false;
  // 画面のボタン（指）から入れる値
  const touch = { x: 0, y: 0, run: false };
  let runToggle = false;

  addEventListener("keydown", (e) => {
    const k = e.key.toLowerCase();
    if (k === "escape") {
      if (!e.repeat) events.pause();
      return;
    }
    if (!enabled) return;
    keys.add(k);
    if (e.repeat) return;
    if (k === "e") events.interact();
    if (k === "f") events.fullscreen();
    if (k === "r") events.rest();
    if (k === "q") events.call();
    if (k === " ") events.attack();
    if (k === "b") events.nest();
    if (k === "h" || k === "?") events.help();
    if (k === "p") events.photo();
    if (k === " " || k.startsWith("arrow")) e.preventDefault();
  });
  addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));
  addEventListener("blur", () => keys.clear());

  // --- マウスと指（画面全体の透明な板の上）
  type Press = { id: number; x: number; y: number; lastX: number; lastY: number; moved: number; stick: boolean; button: number };
  const presses = new Map<number, Press>();
  layer.addEventListener("pointerdown", (e) => {
    if (!enabled) return;
    // 指で、画面の左 45% を押したら、動かすスティック
    const stick = e.pointerType === "touch" && e.clientX < innerWidth * 0.45;
    presses.set(e.pointerId, { id: e.pointerId, x: e.clientX, y: e.clientY, lastX: e.clientX, lastY: e.clientY, moved: 0, stick, button: e.button });
    try {
      layer.setPointerCapture(e.pointerId);
    } catch {
      // 受け取れなくても、板の上の動きは届く
    }
  });
  layer.addEventListener("pointermove", (e) => {
    const p = presses.get(e.pointerId);
    if (!p) return;
    if (p.stick) {
      // 押した所からのずれを、スティックの倒し方にする（60px でいっぱい）
      const dx = (e.clientX - p.x) / 60;
      const dy = (e.clientY - p.y) / 60;
      const len = Math.max(1, Math.hypot(dx, dy));
      touch.x = dx / len;
      touch.y = -dy / len;
    } else {
      events.look((e.clientX - p.lastX) * LOOK, (e.clientY - p.lastY) * LOOK);
    }
    p.lastX = e.clientX;
    p.lastY = e.clientY;
    p.moved = Math.max(p.moved, Math.hypot(e.clientX - p.x, e.clientY - p.y));
  });
  const release = (e: PointerEvent) => {
    const p = presses.get(e.pointerId);
    presses.delete(e.pointerId);
    if (!p) return;
    if (p.stick) touch.x = touch.y = 0;
    // 動かさずに離した: 右クリックは恐竜のカード、ほかは戦う（指でタップしたときも）
    else if (p.moved < 6 && e.type === "pointerup") {
      if (p.button === 2) events.click(e.clientX, e.clientY);
      else events.attack();
    }
  };
  layer.addEventListener("pointerup", release);
  layer.addEventListener("pointercancel", release);
  layer.addEventListener("wheel", (e) => {
    if (enabled) events.zoom(Math.exp(e.deltaY * 0.001));
  }, { passive: true });
  layer.addEventListener("contextmenu", (e) => e.preventDefault());

  // --- ゲームパッド（押した瞬間だけを拾うため、前のフレームの押し方を覚えておく）
  const padWas: boolean[] = [];
  function pad(dt: number): { x: number; y: number; run: boolean } {
    const gp = navigator.getGamepads?.().find((g) => g && g.connected);
    if (!gp) return { x: 0, y: 0, run: false };
    const dead = (v: number) => (Math.abs(v) < 0.18 ? 0 : (v - Math.sign(v) * 0.18) / 0.82);
    const lx = dead(gp.axes[0] ?? 0);
    const ly = dead(gp.axes[1] ?? 0);
    const rx = dead(gp.axes[2] ?? 0);
    const ry = dead(gp.axes[3] ?? 0);
    if (enabled && (rx || ry)) events.look(rx * PAD_LOOK * dt, ry * PAD_LOOK * dt * 0.7);
    const pressed = (i: number) => !!gp.buttons[i]?.pressed;
    const once = (i: number, f: () => void) => {
      if (pressed(i) && !padWas[i]) f();
      padWas[i] = pressed(i);
    };
    once(9, events.pause);
    if (enabled) {
      once(0, events.interact);
      once(2, events.attack);
      once(4, events.rest);
      once(3, events.call);
    }
    return { x: lx, y: -ly, run: pressed(1) || pressed(7) || pressed(5) };
  }

  return {
    set enabled(v: boolean) {
      enabled = v;
      if (!v) {
        keys.clear();
        presses.clear();
        touch.x = touch.y = 0;
      }
    },
    get enabled() {
      return enabled;
    },
    touch,
    // 画面の「走る」ボタン（指）: 押すたびに入れ・切り
    toggleRun() {
      runToggle = !runToggle;
      return runToggle;
    },
    // 毎フレーム: どちらへ動くか（右が +x、前が +y）と、走るか
    poll(dt: number): { x: number; y: number; run: boolean; sneak?: boolean } {
      const p = pad(dt);
      if (!enabled) return { x: 0, y: 0, run: false };
      let x = p.x + touch.x;
      let y = p.y + touch.y;
      if (keys.has("w") || keys.has("arrowup")) y += 1;
      if (keys.has("s") || keys.has("arrowdown")) y -= 1;
      if (keys.has("d") || keys.has("arrowright")) x += 1;
      if (keys.has("a") || keys.has("arrowleft")) x -= 1;
      const len = Math.hypot(x, y);
      if (len > 1) {
        x /= len;
        y /= len;
      }
      return { x, y, run: keys.has("shift") || p.run || runToggle, sneak: keys.has("c") || keys.has("control") };
    },
  };
}

export type Input = ReturnType<typeof createInput>;
