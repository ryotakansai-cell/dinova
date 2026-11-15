// 水面の材質（2026-11-15）。地形の塊と同じ形（頂点）を、この材質でもう一度描く（terrain.ts の waterMaterial）。
// 頂点シェーダーで高さを水面にそろえ、もとの地面の高さとの差を「水の深さ」として受け取る。深さが分かるので:
//   - 浅い所は透けて川底が見え、深い所ほど水の色が濃い
//   - 岸の線がやわらかく消える（前は、水面の板が地面にくっきり切られて「置いた板」に見えた）
//   - 浅い所はさざ波が小さい
// 空の映り込みは、空の色の関数（sky.ts の skyBase）をそのまま使う。見る角度が浅いほどよく映る（フレネル）。
// 太陽の照り返しはとても明るい値にして、まわりへにじませる（post.ts）

import * as THREE from "three";
import { WATER_Y } from "../world/land";
import { SKY_GLSL, skyUniforms } from "./sky";

// さざ波の向き（法線）の絵。くり返しても つなぎ目が出ないよう、絵の幅でちょうど何周かする波だけを重ねて作る
function rippleTexture(): THREE.DataTexture {
  const N = 256;
  const waves: [number, number, number, number][] = [];
  let seed = 12345;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let k = 0; k < 28; k++) {
    const fx = Math.round((rnd() - 0.5) * 22);
    const fy = Math.round((rnd() - 0.5) * 22);
    const f = Math.hypot(fx, fy);
    if (f < 1.5) continue;
    waves.push([fx, fy, rnd() * Math.PI * 2, 1 / f]);
  }
  const h = new Float32Array(N * N);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      let v = 0;
      for (const [fx, fy, ph, amp] of waves) v += amp * Math.sin(((fx * x + fy * y) / N) * Math.PI * 2 + ph);
      h[y * N + x] = v;
    }
  }
  const data = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const dx = h[y * N + ((x + 1) % N)] - h[y * N + ((x + N - 1) % N)];
      const dy = h[((y + 1) % N) * N + x] - h[((y + N - 1) % N) * N + x];
      const k = (y * N + x) * 4;
      data[k] = Math.max(0, Math.min(255, 128 + dx * 110));
      data[k + 1] = Math.max(0, Math.min(255, 128 + dy * 110));
      data[k + 2] = 255;
      data[k + 3] = 255;
    }
  }
  const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

export function createWaterMaterial() {
  const uniforms = {
    ...skyUniforms,
    uRipples: { value: rippleTexture() },
    uTime: { value: 0 },
    uWaterY: { value: WATER_Y },
    uLight: { value: new THREE.Color(1, 1, 1) }, // 水の色にかける明るさ（空と太陽の光の強さ）
    uSunColor: { value: new THREE.Color(1, 1, 1) },
    uLightDir: { value: new THREE.Vector3(0, 1, 0) },
    uShallow: { value: new THREE.Color(0x6f8a5c) }, // 浅い所: 川底の泥が透けた、緑がかった茶色
    uDeep: { value: new THREE.Color(0x1f3d38) }, // 深い所: 沼や川の、濁った深い緑
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: true, // 霧（post.ts）が、水の向こうの川底ではなく水面までの距離でかかるように
    vertexShader: /* glsl */ `
      uniform float uWaterY;
      varying float vDepth;
      varying vec3 vWorld;
      void main() {
        // もとの頂点は地面の高さ。水面より低いぶんが水の深さ
        vDepth = uWaterY - position.y;
        vWorld = vec3(position.x, uWaterY, position.z);
        gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      ${SKY_GLSL}
      uniform sampler2D uRipples;
      uniform float uTime;
      uniform vec3 uLight;
      uniform vec3 uSunColor;
      uniform vec3 uLightDir;
      uniform vec3 uShallow;
      uniform vec3 uDeep;
      varying float vDepth;
      varying vec3 vWorld;
      void main() {
        if (vDepth < -0.04) discard;
        vec3 V = normalize(cameraPosition - vWorld);
        float dist = length(cameraPosition - vWorld);
        float d = max(vDepth, 0.0);
        // さざ波: 大きさと流れる向きのちがう2枚を重ねる。浅い所と、遠く（1画素に波がいくつも入る所）は弱める
        vec2 uv = vWorld.xz;
        vec2 r1 = texture2D(uRipples, uv * 0.09 + uTime * vec2(0.011, 0.017)).xy * 2.0 - 1.0;
        vec2 r2 = texture2D(uRipples, uv * 0.23 - uTime * vec2(0.026, 0.009)).xy * 2.0 - 1.0;
        float calm = (0.35 + 0.65 * smoothstep(0.0, 0.6, d)) / (1.0 + dist * 0.012);
        vec3 N = normalize(vec3((r1.x + r2.x * 0.6) * 0.16 * calm, 1.0, (r1.y + r2.y * 0.6) * 0.16 * calm));
        float NdV = max(dot(N, V), 0.0);
        float F = 0.02 + 0.98 * pow(1.0 - NdV, 5.0);
        vec3 R = reflect(-V, N);
        R.y = abs(R.y);
        vec3 refl = skyBase(R);
        // 太陽（月）の照り返し
        vec3 H = normalize(V + uLightDir);
        float spec = pow(max(dot(N, H), 0.0), 420.0);
        // 水の色: 深いほど濃い
        vec3 body = mix(uShallow, uDeep, 1.0 - exp(-d * 1.7)) * uLight;
        float alpha = 1.0 - exp(-d * 3.4);
        vec3 col = mix(body, refl, F) + uSunColor * spec * 3.0;
        alpha = max(alpha * 0.94, F);
        // 岸のすぐそば: ぬれた縁が少し明るく見える細い線
        float edge = smoothstep(0.09, 0.0, vDepth) * (0.5 + 0.5 * r1.x);
        col = mix(col, uLight * vec3(0.75, 0.78, 0.72), edge * 0.3);
        alpha = clamp(alpha + edge * 0.25, 0.0, 1.0) * smoothstep(-0.04, 0.03, vDepth);
        gl_FragColor = vec4(col, alpha);
      }`,
  });
  return { material, uniforms };
}
