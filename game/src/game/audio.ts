// 音（2026-11-15）。音のファイルは使わず、ブラウザの中で音を合成する（Web Audio）。
// 外の音の素材を使わないので、ライセンスの心配が無く、読み込みも増えない。
//   まわりの音: 風・木の葉のざわめき・水の流れ・虫（昼は高い声、夜は低く長い声）
//   足音: 体の大きさで低さと重さが変わる。水の中は水しぶきの音
//   鳴き声: 種ごとに合成する
//
// **恐竜の鳴き声は、化石からは分かっていない（想像）。** 映画のような「口を開けてほえる」声ではなく、
// 大きな種は、口を閉じたまま体の中で響かせる低い声にした（恐竜に近い仲間の鳥やワニに、口を閉じて鳴くものがいることから。
// Riede ら 2016「Coos, booms, and hoots」Evolution 70: 1734–1746）。図鑑に書くときは「想像」と書く

import type { SpeciesId } from "../dinos";

type Voice = { base: number; len: number; kind: "boom" | "honk" | "bellow" | "grunt" | "squawk" };
const VOICES: Partial<Record<SpeciesId, Voice>> = {
  trex: { base: 34, len: 2.0, kind: "boom" },
  edmontosaurus: { base: 105, len: 1.2, kind: "honk" },
  triceratops: { base: 70, len: 1.3, kind: "bellow" },
  ankylosaurus: { base: 58, len: 0.8, kind: "grunt" },
  ornithomimus: { base: 520, len: 0.3, kind: "squawk" },
  // ダコタラプトル: 高く鋭い、短い声（想像）
  dakotaraptor: { base: 380, len: 0.35, kind: "squawk" },
};

export function createAudio() {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let noise: AudioBuffer | null = null;
  let volume = 0.7;
  const amb: Record<string, GainNode> = {};
  let insectLfo: OscillatorNode | null = null;
  let insectOsc: OscillatorNode | null = null;

  function noiseSource(): AudioBufferSourceNode {
    const src = ctx!.createBufferSource();
    src.buffer = noise;
    src.loop = true;
    return src;
  }

  // 最初の操作（「はじめる」を押す）のあとで呼ぶ。ブラウザは、操作の前には音を出させない
  function start() {
    if (ctx) {
      void ctx.resume();
      return;
    }
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = volume;
    // 大きな音が重なっても割れないように、最後に音の大きさをならす
    const comp = ctx.createDynamicsCompressor();
    master.connect(comp).connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    const layer = (type: BiquadFilterType, freq: number, q: number) => {
      const src = noiseSource();
      const f = ctx!.createBiquadFilter();
      f.type = type;
      f.frequency.value = freq;
      f.Q.value = q;
      const g = ctx!.createGain();
      g.gain.value = 0;
      src.connect(f).connect(g).connect(master!);
      src.start(0, Math.random() * 2);
      return g;
    };
    // 風は低い音だけにする。最初は広い幅の音（320Hz のまわり）を大きめに流していて、テレビの砂嵐のように聞こえた（オーナーの感想）
    amb.wind = layer("lowpass", 220, 0.3);
    amb.leaves = layer("highpass", 3200, 0.5);
    amb.water = layer("bandpass", 1100, 0.7);
    amb.rain = layer("highpass", 1500, 0.4);
    // 虫: 高い音を、細かく入り切りする
    insectOsc = ctx.createOscillator();
    insectOsc.frequency.value = 4300;
    const pulse = ctx.createGain();
    pulse.gain.value = 0;
    insectLfo = ctx.createOscillator();
    insectLfo.type = "square";
    insectLfo.frequency.value = 23;
    const depth = ctx.createGain();
    depth.gain.value = 0.5;
    insectLfo.connect(depth).connect(pulse.gain);
    amb.insects = ctx.createGain();
    amb.insects.gain.value = 0;
    const band = ctx.createBiquadFilter();
    band.type = "bandpass";
    band.frequency.value = 4300;
    insectOsc.connect(pulse).connect(band).connect(amb.insects).connect(master);
    insectOsc.start();
    insectLfo.start();
  }

  const at = (dist: number) => 1 / (1 + dist / 14) ** 1.6;

  function envGain(peak: number, attack: number, len: number, pan = 0): { g: GainNode; t: number } {
    const t = ctx!.currentTime;
    const g = ctx!.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    const p = ctx!.createStereoPanner();
    p.pan.value = Math.max(-0.8, Math.min(0.8, pan));
    g.connect(p).connect(master!);
    return { g, t };
  }

  function burst(freq: number, q: number, peak: number, len: number, pan = 0, type: BiquadFilterType = "lowpass") {
    const src = noiseSource();
    const f = ctx!.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const { g, t } = envGain(peak, 0.008, len, pan);
    src.connect(f).connect(g);
    src.start(t, Math.random() * 2);
    src.stop(t + len + 0.05);
  }

  return {
    start,
    get volume() {
      return volume;
    },
    set volume(v: number) {
      volume = v;
      if (master && ctx) master.gain.setTargetAtTime(v, ctx.currentTime, 0.05);
    },
    suspend(on: boolean) {
      if (!ctx) return;
      if (on) void ctx.suspend();
      else void ctx.resume();
    },
    // 毎フレーム: まわりの音の大きさを、今の場所と時刻に合わせる。どれも 0〜1
    ambient(a: { wind: number; forest: number; water: number; night: number; rain?: number }) {
      if (!ctx) return;
      const t = ctx.currentTime;
      amb.rain.gain.setTargetAtTime(0.05 * (a.rain ?? 0), t, 0.8);
      const gust = 0.6 + 0.4 * Math.sin(t * 0.37) * Math.sin(t * 0.13 + 1);
      // 1回目は大きすぎ（砂嵐のよう）、2回目は小さすぎて聞こえなかった（オーナーが聞いて）。その間にした
      amb.wind.gain.setTargetAtTime(0.06 + 0.12 * a.wind * gust, t, 0.6);
      amb.leaves.gain.setTargetAtTime(0.008 * a.forest * (0.3 + a.wind * gust), t, 0.6);
      amb.water.gain.setTargetAtTime(0.06 * a.water, t, 0.4);
      // 昼の虫は森の中で、夜の虫はどこでも。夜は低く、ゆっくり
      amb.insects.gain.setTargetAtTime(0.006 * a.forest * (1 - a.night) + 0.011 * a.night, t, 1.5);
      insectOsc!.frequency.setTargetAtTime(4300 - 1500 * a.night, t, 2);
      insectLfo!.frequency.setTargetAtTime(23 - 14 * a.night, t, 2);
    },
    // 足音。size は体長（m）、dist は聞く所からの距離、pan は左右（−1〜1）
    step(size: number, dist: number, inWater: boolean, running: boolean, pan = 0) {
      if (!ctx) return;
      const gain = at(dist) * Math.min(1, 0.25 + size / 14) * (running ? 1.15 : 0.8);
      if (gain < 0.01) return;
      if (inWater) {
        burst(1800, 0.6, 0.22 * gain, 0.32, pan, "bandpass");
        burst(600, 0.5, 0.2 * gain, 0.22, pan);
        return;
      }
      // どすん: 低い音が、すぐに下がって消える。大きな体ほど低く長い
      const o = ctx.createOscillator();
      const f0 = 130 - Math.min(80, size * 7);
      const len = 0.12 + size * 0.018;
      const { g, t } = envGain(0.55 * gain, 0.006, len, pan);
      o.frequency.setValueAtTime(f0, t);
      o.frequency.exponentialRampToValueAtTime(Math.max(24, f0 * 0.4), t + len);
      o.connect(g);
      o.start(t);
      o.stop(t + len + 0.05);
      // 下草を踏む音
      burst(900 + Math.random() * 500, 0.4, 0.09 * gain, 0.11, pan, "bandpass");
    },
    // 鳴き声（想像。上の説明）
    call(species: SpeciesId, dist: number, pan = 0) {
      if (!ctx) return;
      const v = VOICES[species] ?? { base: 120, len: 0.8, kind: "grunt" as const };
      const gain = at(dist * 0.35);
      if (gain < 0.01) return;
      const pitch = v.base * (0.94 + Math.random() * 0.12);
      const reps = v.kind === "squawk" ? 2 : 1;
      for (let r = 0; r < reps; r++) {
        const delay = r * (v.len + 0.12);
        const { g, t } = envGain(0.5 * gain, v.len * (v.kind === "boom" ? 0.35 : 0.12), v.len + delay, pan);
        g.gain.cancelScheduledValues(0);
        g.gain.setValueAtTime(0.0001, t + delay);
        g.gain.exponentialRampToValueAtTime(0.5 * gain, t + delay + v.len * (v.kind === "boom" ? 0.35 : 0.12));
        g.gain.exponentialRampToValueAtTime(0.0001, t + delay + v.len);
        const filter = ctx.createBiquadFilter();
        filter.type = "lowpass";
        filter.frequency.value = v.kind === "boom" ? 240 : v.kind === "squawk" ? 3200 : 900;
        filter.connect(g);
        // 基本の音と、その上の倍音を重ねる。高さを少しゆらして、生き物の声らしくする
        for (const [mult, level, type] of [[1, 1, "sawtooth"], [1.5, 0.4, "sine"], [2.02, 0.3, "triangle"]] as const) {
          const o = ctx.createOscillator();
          o.type = type;
          const og = ctx.createGain();
          og.gain.value = level;
          o.frequency.setValueAtTime(pitch * mult * (v.kind === "squawk" ? 1.25 : 1.04), t + delay);
          o.frequency.exponentialRampToValueAtTime(pitch * mult * (v.kind === "honk" ? 0.86 : v.kind === "squawk" ? 0.75 : 0.93), t + delay + v.len);
          const vib = ctx.createOscillator();
          vib.frequency.value = v.kind === "boom" ? 9 : 6;
          const vg = ctx.createGain();
          vg.gain.value = pitch * mult * (v.kind === "boom" ? 0.07 : 0.025);
          vib.connect(vg).connect(o.frequency);
          o.connect(og).connect(filter);
          o.start(t + delay);
          vib.start(t + delay);
          o.stop(t + delay + v.len + 0.1);
          vib.stop(t + delay + v.len + 0.1);
        }
      }
      // 大きな種は、息の音を少し足す
      if (v.kind === "boom" || v.kind === "bellow") burst(180, 0.7, 0.16 * gain, v.len);
    },
    // かみついた: 重い当たりの音と、あごが閉じる音
    bite() {
      if (!ctx) return;
      const o = ctx.createOscillator();
      const { g, t } = envGain(0.7, 0.004, 0.28);
      o.frequency.setValueAtTime(95, t);
      o.frequency.exponentialRampToValueAtTime(30, t + 0.25);
      o.connect(g);
      o.start(t);
      o.stop(t + 0.3);
      burst(500, 0.8, 0.35, 0.12);
      burst(2400, 1.5, 0.18, 0.06, 0, "bandpass");
    },
    eat() {
      if (!ctx) return;
      for (let k = 0; k < 4; k++) setTimeout(() => ctx && burst(1500 + Math.random() * 900, 1.2, 0.1, 0.09, 0, "bandpass"), 600 + k * 520);
    },
    drink() {
      if (!ctx) return;
      for (let k = 0; k < 3; k++) setTimeout(() => ctx && burst(700 + Math.random() * 300, 1.5, 0.1, 0.25, 0, "bandpass"), 1300 + k * 800);
    },
    ui() {
      if (!ctx) return;
      const o = ctx.createOscillator();
      const { g, t } = envGain(0.08, 0.005, 0.09);
      o.frequency.setValueAtTime(660, t);
      o.frequency.exponentialRampToValueAtTime(880, t + 0.08);
      o.connect(g);
      o.start(t);
      o.stop(t + 0.12);
    },
  };
}

export type Audio = ReturnType<typeof createAudio>;
