// 空と光（2026-11-15。恐竜として生きるゲームの見た目の作り直し）。
// ゲームの時計（clock.ts）の時刻から、太陽と月の向き・光の色・空の色を決める。
// 前の作り（daytime.ts ＋ look.ts）は、4つの時間帯の色を表で持ち、空は色のグラデーションだけだった。
// 恐竜の目の高さから空を見上げることが増えるので、空そのものを描く: 太陽と月・雲・星・朝夕の地平線の赤み。
//
// 空の色を返す GLSL の関数（SKY_GLSL の skyBase）は、空のドーム・霧（post.ts）・水面の映り込み（water.ts）で同じものを使う。
// 遠くの地面が溶けていく霧の色と、その後ろの空の色がぴったり同じになり、地平線に境目が出ない

import * as THREE from "three";
import type { Clock } from "../clock";

// 空の色の関数が使う値。空・霧・水面の材質が、この同じ入れ物を共有する（1か所を書きかえれば全部に届く）
export const skyUniforms = {
  uSunDir: { value: new THREE.Vector3(0, 1, 0) },
  uMoonDir: { value: new THREE.Vector3(0, -1, 0) },
  uZenith: { value: new THREE.Color() },
  uHorizon: { value: new THREE.Color() },
  uGroundCol: { value: new THREE.Color() },
  uSunGlow: { value: new THREE.Color() },
};

export const SKY_GLSL = /* glsl */ `
uniform vec3 uSunDir;
uniform vec3 uMoonDir;
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uGroundCol;
uniform vec3 uSunGlow;
// 向き d の空の色（雲・太陽の円・星はふくまない）。地平線に近いほど uHorizon、真上は uZenith。太陽のまわりは明るくかすむ
vec3 skyBase(vec3 d) {
  float t = pow(1.0 - clamp(d.y, 0.0, 1.0), 3.2);
  vec3 c = mix(uZenith, uHorizon, t);
  float sd = max(dot(d, uSunDir), 0.0);
  c += uSunGlow * (pow(sd, 6.0) * 0.28 + pow(sd, 48.0) * 0.55) * (0.3 + 0.7 * t);
  if (d.y < 0.0) c = mix(c, uGroundCol, smoothstep(0.0, -0.2, d.y));
  return c;
}`;

const VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  // いちばん奥（深さ 1）に描く。霧（post.ts）は、深さ 1 の所を「空」として扱う
  gl_Position = p.xyww;
}`;

const FRAG = /* glsl */ `
${SKY_GLSL}
uniform vec3 uSunDisc;
uniform vec3 uMoonDisc;
uniform vec3 uCloudLit;
uniform vec3 uCloudDark;
uniform float uCloudCover;
uniform float uStars;
uniform float uTime;
uniform float uSimple;
varying vec3 vDir;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float hash3(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + vec2(17.0, 9.0); a *= 0.5; }
  return v;
}
void main() {
  vec3 d = normalize(vDir);
  vec3 c = skyBase(d);
  if (uSimple < 0.5) {
    // 星: 向きを細かいます目に分け、ます目ごとの乱数がとても大きい所だけ光らせる
    if (uStars > 0.01 && d.y > 0.0) {
      // ます目をそのまま光らせると四角い粒に見えた（オーナーの感想「星があらい」）ので、ます目の真ん中に小さな丸い点を置く
      vec3 q = d * 260.0;
      vec3 g = floor(q);
      float s = hash3(g);
      float tw = 0.75 + 0.25 * sin(uTime * 2.0 + s * 90.0);
      float dot_ = 1.0 - smoothstep(0.05, 0.3, length(fract(q) - 0.5));
      c += vec3(0.9, 0.95, 1.0) * step(0.994, s) * (0.25 + (s - 0.994) * 400.0) * dot_ * uStars * tw * smoothstep(0.0, 0.25, d.y);
    }
    // 太陽と月の円。太陽は本物（視直径 0.5 度）より大きめ。とても明るい値にして、まわりの光のにじみ（post.ts のブルーム）を出す
    float sd = dot(d, uSunDir);
    c += uSunDisc * smoothstep(0.99955, 0.99985, sd);
    float md = dot(d, uMoonDir);
    c += uMoonDisc * smoothstep(0.9994, 0.9997, md) * (0.82 + 0.18 * noise(d.xy * 90.0));
    // 雲: 空の高い所の平らな面に、なめらかな乱数の模様を置く。太陽の側へ少しずらしてもう一度見て、そちらが濃ければ影の色にする
    if (d.y > 0.01) {
      vec2 uv = d.xz / (d.y + 0.14) * 0.75 + vec2(uTime * 0.004, uTime * 0.0015);
      float n = fbm(uv);
      float dens = smoothstep(1.0 - uCloudCover, 1.25 - uCloudCover, n + 0.25 * fbm(uv * 3.1 + 11.0));
      float toSun = fbm(uv + normalize(uSunDir.xz + vec2(1e-4)) * 0.12);
      float shade = clamp((toSun - n) * 2.2 + 0.45 + dens * 0.35, 0.0, 1.0);
      vec3 cloud = mix(uCloudLit, uCloudDark, shade);
      // 太陽に近い雲のふちは、光が透けて明るい
      cloud += uSunGlow * pow(max(sd, 0.0), 12.0) * (1.0 - dens) * 0.8;
      c = mix(c, cloud, dens * smoothstep(0.01, 0.2, d.y) * 0.92);
    }
  }
  gl_FragColor = vec4(c, 1.0);
}`;

// 色の目印を、太陽の高さ（sin。−1〜1）で並べて、間を混ぜる
type Key = { h: number; zenith: number; horizon: number; glow: number; cloudLit: number; cloudDark: number };
const KEYS: Key[] = [
  { h: -0.3, zenith: 0x050a16, horizon: 0x101c33, glow: 0x000000, cloudLit: 0x1a2740, cloudDark: 0x0a1020 },
  { h: -0.1, zenith: 0x14204a, horizon: 0x6a4a5a, glow: 0x7a3018, cloudLit: 0x6a4858, cloudDark: 0x1c2038 },
  { h: 0.0, zenith: 0x27407e, horizon: 0xe08a5c, glow: 0xff7a30, cloudLit: 0xffa070, cloudDark: 0x3c3a5c },
  { h: 0.14, zenith: 0x2f62ad, horizon: 0xf0c49a, glow: 0xffb070, cloudLit: 0xffe2c0, cloudDark: 0x70789a },
  { h: 0.4, zenith: 0x2b6cc4, horizon: 0xb4d4ee, glow: 0xfff0d8, cloudLit: 0xffffff, cloudDark: 0x8a9ab4 },
];

const tmpA = new THREE.Color();
const tmpB = new THREE.Color();
function keyColor(h: number, pick: (k: Key) => number, out: THREE.Color): THREE.Color {
  if (h <= KEYS[0].h) return out.setHex(pick(KEYS[0]));
  for (let i = 1; i < KEYS.length; i++) {
    if (h <= KEYS[i].h) {
      const t = (h - KEYS[i - 1].h) / (KEYS[i].h - KEYS[i - 1].h);
      return out.copy(tmpA.setHex(pick(KEYS[i - 1]))).lerp(tmpB.setHex(pick(KEYS[i])), t);
    }
  }
  return out.setHex(pick(KEYS[KEYS.length - 1]));
}
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export type Sky = ReturnType<typeof createSky>;

export function createSky(parts: { scene: THREE.Scene; renderer: THREE.WebGLRenderer; clock: Clock }) {
  const { scene, renderer, clock } = parts;
  const own = {
    uSunDisc: { value: new THREE.Color() },
    uMoonDisc: { value: new THREE.Color() },
    uCloudLit: { value: new THREE.Color() },
    uCloudDark: { value: new THREE.Color() },
    uCloudCover: { value: 0.5 },
    uStars: { value: 0 },
    uTime: { value: 0 },
    uSimple: { value: 0 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms: { ...skyUniforms, ...own },
    vertexShader: VERT,
    fragmentShader: FRAG,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), material);
  dome.scale.setScalar(3000);
  dome.frustumCulled = false;
  dome.renderOrder = -10; // 何よりも先に描く
  scene.add(dome);

  // 太陽（夜は月）の光。影を落とすのはこの1本だけ
  const sun = new THREE.DirectionalLight(0xffffff, 3);
  sun.castShadow = true;
  sun.shadow.bias = -0.0004;
  scene.add(sun, sun.target);
  // 空と地面からの照り返し（影の中の明るさ）
  const hemi = new THREE.HemisphereLight(0xffffff, 0x445533, 1);
  scene.add(hemi);

  // 恐竜の皮膚やぬれた泥に空を映すための、小さな空の絵（環境マップ）。空の色が変わったときだけ作り直す
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const envMat = material.clone();
  envMat.uniforms = { ...skyUniforms, ...own, uSimple: { value: 1 } };
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 16, 8), envMat));
  let envTarget: THREE.WebGLRenderTarget | null = null;
  let envAt = Infinity;
  scene.environmentIntensity = 0.55;

  const sunDir = skyUniforms.uSunDir.value;
  const moonDir = skyUniforms.uMoonDir.value;
  const lightDir = new THREE.Vector3();
  const lightColor = new THREE.Color();
  const state = {
    sunHeight: 1, // 太陽の高さ（sin）
    night: 0, // 0 昼 〜 1 夜
    lightDir, // 影を落とす光（太陽か月）へ向かう向き
    lightColor, // その光の色 × 強さ（葉の逆光・水面の照り返しに使う）
    exposure: 1,
    fogDensity: 0.004,
    rain: 0, // 雨の強さ（0 晴れ 〜 1）。main.ts が天気に合わせて書きかえる
  };

  function update(dt: number) {
    own.uTime.value += dt;
    // 太陽は 6時に東（+x）から昇り、12時に南の空のいちばん高い所（高さ 約57度）、18時に西へ沈む
    const a = ((clock.hours - 6) / 12) * Math.PI;
    const tilt = 0.58;
    sunDir.set(Math.cos(a), Math.sin(a) * Math.cos(tilt), Math.sin(a) * Math.sin(tilt)).normalize();
    // 月は太陽のほぼ反対側（いつも満月に近い。夜でも恐竜が見えるようにするための、ゲームの都合）
    moonDir.set(-Math.cos(a + 0.35), -Math.sin(a + 0.35) * Math.cos(0.4), Math.sin(a + 0.35) * Math.sin(0.4) + 0.25).normalize();
    const h = sunDir.y;
    state.sunHeight = h;
    const day = smooth(-0.06, 0.1, h);
    const night = 1 - smooth(-0.22, -0.04, h);
    state.night = night;

    keyColor(h, (k) => k.zenith, skyUniforms.uZenith.value);
    keyColor(h, (k) => k.horizon, skyUniforms.uHorizon.value);
    keyColor(h, (k) => k.glow, skyUniforms.uSunGlow.value);
    keyColor(h, (k) => k.cloudLit, own.uCloudLit.value);
    keyColor(h, (k) => k.cloudDark, own.uCloudDark.value);
    // 地平線より下（遠くの地面のかわり）は、地平線の色を暗くした色
    skyUniforms.uGroundCol.value.copy(skyUniforms.uHorizon.value).multiplyScalar(0.55);
    // 雲の量は、ゆっくり変わる（晴れ 0.35 〜 雲の多い日 0.65）
    own.uCloudCover.value = 0.5 + 0.15 * Math.sin(own.uTime.value * 0.011) + 0.05 * Math.sin(own.uTime.value * 0.037 + 2);
    // 雨: 空が雲でおおわれ、灰色になる
    const rain = state.rain;
    own.uCloudCover.value += (1.05 - own.uCloudCover.value) * rain;
    const gray = 0.2 + 0.3 * day;
    skyUniforms.uZenith.value.lerp(tmpA.setRGB(gray * 0.75, gray * 0.8, gray * 0.9), rain * 0.8);
    skyUniforms.uHorizon.value.lerp(tmpA.setRGB(gray, gray * 1.03, gray * 1.08), rain * 0.8);
    own.uCloudLit.value.lerp(tmpA.setRGB(gray * 1.1, gray * 1.12, gray * 1.15), rain * 0.85);
    own.uCloudDark.value.lerp(tmpA.setRGB(gray * 0.55, gray * 0.58, gray * 0.64), rain * 0.85);
    own.uStars.value = night;
    // 太陽の円: 低いほど赤く。とても明るい値（まわりへにじむ）
    own.uSunDisc.value.setRGB(1, 0.62 + 0.33 * smooth(0, 0.35, h), 0.3 + 0.6 * smooth(0, 0.4, h)).multiplyScalar(48 * smooth(-0.03, 0.03, h));
    own.uMoonDisc.value.setRGB(0.85, 0.9, 1).multiplyScalar(2.2 * smooth(-0.02, 0.06, moonDir.y) * (0.25 + 0.75 * night));

    // 光: 太陽が出ている間は太陽、沈んだら月。入れかわる間は弱くして、影の向きが急に変わるのを目立たせない
    const useSun = h > -0.04;
    if (useSun) {
      lightDir.copy(sunDir);
      lightColor.setRGB(1, 0.58 + 0.38 * smooth(0, 0.38, h), 0.3 + 0.62 * smooth(0, 0.42, h)).multiplyScalar(3.6 * smooth(-0.04, 0.12, h));
    } else {
      lightDir.copy(moonDir);
      lightColor.setRGB(0.55, 0.68, 1).multiplyScalar(0.55 * smooth(-0.04, -0.16, h) * smooth(0.0, 0.12, moonDir.y));
    }
    // 光が地平線すれすれだと、影がどこまでも伸びて影の絵が足りなくなるので、影を落とす向きは少し持ち上げる
    lightDir.y = Math.max(lightDir.y, 0.14);
    lightDir.normalize();
    // 雨の間は、日の光が雲にさえぎられて弱い
    lightColor.multiplyScalar(1 - 0.7 * rain);
    sun.color.copy(lightColor);
    sun.intensity = 1;

    // 影の中の明るさ: 昼は空の青と地面の緑の照り返し、夜は暗い青
    hemi.color.copy(skyUniforms.uZenith.value).lerp(skyUniforms.uHorizon.value, 0.55);
    hemi.groundColor.setRGB(0.2, 0.24, 0.12).multiplyScalar(0.25 + 0.75 * day);
    hemi.intensity = 0.5 + 1.5 * day + 0.5 * night * (1 - day);

    // 夜は、目が暗さに慣れたように全体を明るくする（本物の月明かりでは何も見えないため）
    state.exposure = 1.0 + 1.5 * night + 0.1 * day + 0.25 * (1 - day) * (1 - night);
    // 朝は低い所に霧がたまる（川や沼のある低地）。昼は遠くがかすむだけ
    const morning = Math.exp(-((clock.hours - 6.5) ** 2) / 3.5);
    state.fogDensity = 0.0035 + 0.022 * morning + 0.004 * night + 0.014 * rain;

    // 環境マップ: 太陽の高さが少し変わったら作り直す
    if (Math.abs(h - envAt) > 0.035) {
      envAt = h;
      const next = pmrem.fromScene(envScene, 0, 0.1, 100);
      scene.environment = next.texture;
      envTarget?.dispose();
      envTarget = next;
    }
  }

  return {
    dome,
    sun,
    hemi,
    state,
    update,
    // 空のドームをカメラについて動かす（毎フレーム、カメラを動かしたあとで）
    follow(camera: THREE.Camera) {
      dome.position.copy(camera.position);
    },
  };
}
