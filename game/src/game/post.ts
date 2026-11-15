// 画面の仕上げ（2026-11-15）。場面をいったん絵（レンダーターゲット）に描き、そこから画面に出すまでに次のことをする:
//   1. 霧: 深さの絵から1画素ずつ世界の位置を戻し、低い所ほど濃い霧をかける。霧の色は、その向きの空の色（sky.ts の skyBase）
//   2. 光のにじみ（ブルーム）: とても明るい所（太陽・水面の照り返し）を、まわりへやわらかく広げる
//   3. 明るさの丸め（トーンマッピング）・色の調整・画面のふちを少し暗く
// three.js の霧（scene.fog）は「カメラからの距離」だけで決まり、朝もやのような低くたまる霧や、太陽の側が明るい霧が作れない。
// 全部の材質のシェーダーを書きかえる代わりに、描き終わった絵にあとからかける（どの材質にも同じようにかかる）。
//
// 重さ: 霧と仕上げは画面1枚ぶんの計算が1回。にじみは 1/2 → 1/32 の小さな絵を行って戻るだけなので、合わせても場面を描くよりずっと軽い

import * as THREE from "three";
import { SKY_GLSL, skyUniforms } from "./sky";

const FS_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

// 小さくする: まわり4点の平均（1/2 ずつ）。最初の1回だけ、明るい所だけを残す
const DOWN_FRAG = /* glsl */ `
uniform sampler2D tSrc;
uniform vec2 uTexel;
uniform float uThreshold;
varying vec2 vUv;
void main() {
  vec3 c = texture2D(tSrc, vUv + uTexel * vec2(-1.0, -1.0)).rgb + texture2D(tSrc, vUv + uTexel * vec2(1.0, -1.0)).rgb
         + texture2D(tSrc, vUv + uTexel * vec2(-1.0, 1.0)).rgb + texture2D(tSrc, vUv + uTexel * vec2(1.0, 1.0)).rgb;
  c *= 0.25;
  if (uThreshold > 0.0) {
    float l = max(c.r, max(c.g, c.b));
    // しきい値より明るいぶんだけを残す（急に切らず、なめらかに）
    c *= smoothstep(uThreshold, uThreshold * 2.5, l);
    c = min(c, vec3(24.0));
  }
  gl_FragColor = vec4(c, 1.0);
}`;

// 大きくする: まわり9点をテントの形の重みで混ぜて、1つ上の大きさの絵に足す
const UP_FRAG = /* glsl */ `
uniform sampler2D tSrc;
uniform vec2 uTexel;
varying vec2 vUv;
void main() {
  vec3 c = texture2D(tSrc, vUv).rgb * 4.0;
  c += (texture2D(tSrc, vUv + uTexel * vec2(1.0, 0.0)).rgb + texture2D(tSrc, vUv + uTexel * vec2(-1.0, 0.0)).rgb
      + texture2D(tSrc, vUv + uTexel * vec2(0.0, 1.0)).rgb + texture2D(tSrc, vUv + uTexel * vec2(0.0, -1.0)).rgb) * 2.0;
  c += texture2D(tSrc, vUv + uTexel * vec2(1.0, 1.0)).rgb + texture2D(tSrc, vUv + uTexel * vec2(-1.0, 1.0)).rgb
     + texture2D(tSrc, vUv + uTexel * vec2(1.0, -1.0)).rgb + texture2D(tSrc, vUv + uTexel * vec2(-1.0, -1.0)).rgb;
  gl_FragColor = vec4(c / 16.0, 1.0);
}`;

const FINAL_FRAG = /* glsl */ `
${SKY_GLSL}
uniform sampler2D tColor;
uniform sampler2D tDepth;
uniform sampler2D tBloom;
uniform mat4 uProjInv;
uniform mat4 uViewInv;
uniform vec3 uCamPos;
uniform float uFogDensity;
uniform float uFogFalloff;
uniform float uHaze;
uniform float uBloom;
uniform float uExposure;
uniform float uVignette;
uniform float uSaturation;
uniform float uFade;
varying vec2 vUv;

// Khronos PBR Neutral: 暗い所と中くらいの明るさの色はそのまま残し、明るすぎる所だけを丸める（docs/look.md で見比べて選んだものと同じ）
vec3 neutral(vec3 color) {
  const float start = 0.76;
  float x = min(color.r, min(color.g, color.b));
  float offset = x < 0.08 ? x - 6.25 * x * x : 0.04;
  color -= offset;
  float peak = max(color.r, max(color.g, color.b));
  if (peak < start) return color;
  float d = 1.0 - start;
  float newPeak = 1.0 - d * d / (peak + d - start);
  color *= newPeak / peak;
  float g = 1.0 - 1.0 / (0.15 * (peak - newPeak) + 1.0);
  return mix(color, vec3(newPeak), g);
}

void main() {
  vec3 col = texture2D(tColor, vUv).rgb;
  float depth = texture2D(tDepth, vUv).r;
  // 画面の点と深さから、世界の位置を戻す
  vec4 ndc = vec4(vUv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
  vec4 view = uProjInv * ndc;
  view /= view.w;
  vec3 world = (uViewInv * view).xyz;
  vec3 rd = world - uCamPos;
  float dist = length(rd);
  rd /= max(dist, 1e-4);
  if (depth < 0.99999) {
    // 高さで薄くなる霧を、カメラからその点まで足し合わせた量（式で一度に出せる）
    float b = uFogFalloff;
    float e = clamp(-dist * rd.y * b, -40.0, 40.0);
    float k = abs(rd.y) < 1e-3 ? dist : (1.0 - exp(e)) / (rd.y * b);
    float amount = uFogDensity * exp(-clamp(uCamPos.y, -10.0, 200.0) * b) * k;
    // 遠くのかすみ（高さによらない空気の色）
    amount += dist * uHaze;
    float fog = 1.0 - exp(-amount);
    // 霧の色は、その向きの地平線の空の色（太陽の側は明るい）
    vec3 fogCol = skyBase(normalize(vec3(rd.x, 0.03 + 0.25 * max(rd.y, 0.0), rd.z)));
    col = mix(col, fogCol, fog);
  }
  col += texture2D(tBloom, vUv).rgb * uBloom;
  col *= uExposure;
  col = neutral(col);
  // 色を少し濃く、明暗を少しはっきり（写真の現像のような仕上げ）
  float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(vec3(l), col, uSaturation);
  col = mix(col, col * col * (3.0 - 2.0 * col), 0.22);
  // 画面のふちを少し暗く（目が真ん中へ向く）
  vec2 q = vUv - 0.5;
  col *= 1.0 - uVignette * smoothstep(0.25, 0.85, dot(q, q) * 2.0);
  col *= uFade;
  // 画面の色（sRGB）に直す
  col = mix(col * 12.92, 1.055 * pow(max(col, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, col));
  // 細かい点の模様を少し足して、空のなだらかな色の変化に縞（バンディング）が出ないようにする
  float n = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
  gl_FragColor = vec4(col + (n - 0.5) / 255.0, 1.0);
}`;

const LEVELS = 5;

export type Post = ReturnType<typeof createPost>;

export function createPost(renderer: THREE.WebGLRenderer) {
  const size = new THREE.Vector2();
  // 場面を描く絵。明るい値をそのまま持てる形（HalfFloat）で、ふちのぎざぎざを減らす MSAA（4点）つき。深さも絵として取っておく（霧に使う）
  const depthTexture = new THREE.DepthTexture(1, 1);
  // 深さは細かい数（32bit の小数）で持つ。遠くの水面と川底が、深さの粗さでちらつかないように
  depthTexture.type = THREE.FloatType;
  const sceneRT = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4, depthTexture });
  const mips: THREE.WebGLRenderTarget[] = [];
  for (let i = 0; i < LEVELS; i++) {
    mips.push(new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false }));
  }

  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  // 画面全体をおおう三角形1つ（四角2つより、斜めのつなぎ目が無いぶん少しだけ速い）
  const tri = new THREE.BufferGeometry();
  tri.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  tri.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
  const quad = new THREE.Mesh(tri);
  quad.frustumCulled = false;
  const fsScene = new THREE.Scene();
  fsScene.add(quad);

  const down = new THREE.ShaderMaterial({
    uniforms: { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uThreshold: { value: 0 } },
    vertexShader: FS_VERT, fragmentShader: DOWN_FRAG, depthTest: false, depthWrite: false,
  });
  const up = new THREE.ShaderMaterial({
    uniforms: { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() } },
    vertexShader: FS_VERT, fragmentShader: UP_FRAG, depthTest: false, depthWrite: false,
    blending: THREE.AdditiveBlending, transparent: true,
  });
  const final = new THREE.ShaderMaterial({
    uniforms: {
      ...skyUniforms,
      tColor: { value: sceneRT.texture },
      tDepth: { value: depthTexture },
      tBloom: { value: mips[0].texture },
      uProjInv: { value: new THREE.Matrix4() },
      uViewInv: { value: new THREE.Matrix4() },
      uCamPos: { value: new THREE.Vector3() },
      uFogDensity: { value: 0.004 },
      uFogFalloff: { value: 0.045 },
      uHaze: { value: 0.00028 },
      uBloom: { value: 0.07 },
      uExposure: { value: 1 },
      uVignette: { value: 0.3 },
      uSaturation: { value: 1.1 },
      uFade: { value: 1 },
    },
    vertexShader: FS_VERT, fragmentShader: FINAL_FRAG, depthTest: false, depthWrite: false,
  });

  let bloomOn = true;

  function resize() {
    renderer.getDrawingBufferSize(size);
    if (sceneRT.width === size.x && sceneRT.height === size.y) return;
    sceneRT.setSize(size.x, size.y);
    let w = size.x;
    let h = size.y;
    for (const m of mips) {
      w = Math.max(2, Math.floor(w / 2));
      h = Math.max(2, Math.floor(h / 2));
      m.setSize(w, h);
    }
  }

  function pass(material: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null) {
    quad.material = material;
    renderer.setRenderTarget(target);
    renderer.render(fsScene, cam);
  }

  return {
    uniforms: final.uniforms,
    get bloom() {
      return bloomOn;
    },
    set bloom(v: boolean) {
      bloomOn = v;
    },
    render(scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
      resize();
      renderer.setRenderTarget(sceneRT);
      renderer.render(scene, camera);

      const prevAuto = renderer.autoClear;
      if (bloomOn) {
        // 小さくしていく
        let src: THREE.Texture = sceneRT.texture;
        let sw = sceneRT.width;
        let sh = sceneRT.height;
        for (let i = 0; i < LEVELS; i++) {
          down.uniforms.tSrc.value = src;
          down.uniforms.uTexel.value.set(0.5 / sw, 0.5 / sh);
          down.uniforms.uThreshold.value = i === 0 ? 1.15 : 0;
          pass(down, mips[i]);
          src = mips[i].texture;
          sw = mips[i].width;
          sh = mips[i].height;
        }
        // 大きくしながら足していく（足す先の絵は消さない）
        renderer.autoClear = false;
        for (let i = LEVELS - 1; i > 0; i--) {
          up.uniforms.tSrc.value = mips[i].texture;
          up.uniforms.uTexel.value.set(1 / mips[i].width, 1 / mips[i].height);
          pass(up, mips[i - 1]);
        }
        renderer.autoClear = prevAuto;
      }
      final.uniforms.uProjInv.value.copy(camera.projectionMatrixInverse);
      final.uniforms.uViewInv.value.copy(camera.matrixWorld);
      final.uniforms.uCamPos.value.copy(camera.position);
      const bloomAmount = final.uniforms.uBloom.value as number;
      if (!bloomOn) final.uniforms.uBloom.value = 0;
      pass(final, null);
      final.uniforms.uBloom.value = bloomAmount;
    },
  };
}
