// 小さな演出（2026-11-15）: 足元の土ぼこり・水しぶきと、空気の中をただよう小さな粒（花粉や小さな虫）。
// どちらも点（Points）で描くので軽い。粒は、朝夕の逆光で光って、空気があるように見える

import * as THREE from "three";

const PUFFS = 96;
const MOTES = 320;
const BOX = 44; // 粒をただよわせる箱の大きさ（m）。カメラのまわりでくり返す

export function createFx(scene: THREE.Scene) {
  // --- 土ぼこり・水しぶき（決まった数の点を使い回す）
  const pos = new Float32Array(PUFFS * 3);
  const data = new Float32Array(PUFFS * 4); // 経った割合・大きさ・明るさ・寿命
  const vel = new Float32Array(PUFFS * 3);
  for (let i = 0; i < PUFFS; i++) data[i * 4] = 1;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("aData", new THREE.BufferAttribute(data, 4));
  const puffUniforms = { uLight: { value: new THREE.Color(1, 1, 1) }, uScale: { value: 600 } };
  const puffs = new THREE.Points(
    geo,
    new THREE.ShaderMaterial({
      uniforms: puffUniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        attribute vec4 aData;
        uniform float uScale;
        varying float vAlpha;
        varying float vTone;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          float age = aData.x;
          gl_PointSize = aData.y * (0.5 + 1.6 * age) * uScale / max(0.5, -mv.z);
          vAlpha = age >= 1.0 ? 0.0 : (1.0 - age) * (1.0 - age) * smoothstep(0.0, 0.08, age);
          vTone = aData.z;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uLight;
        varying float vAlpha;
        varying float vTone;
        void main() {
          float r = length(gl_PointCoord - 0.5) * 2.0;
          float a = vAlpha * smoothstep(1.0, 0.25, r) * 0.42;
          if (a < 0.004) discard;
          // 土は茶色、水しぶきは白っぽく
          gl_FragColor = vec4(mix(vec3(0.34, 0.28, 0.2), vec3(0.8, 0.86, 0.9), vTone) * uLight, a);
        }`,
    }),
  );
  puffs.frustumCulled = false;
  puffs.renderOrder = 3;
  scene.add(puffs);
  let next = 0;

  // --- ただよう粒
  const mp = new Float32Array(MOTES * 3);
  const ms = new Float32Array(MOTES);
  for (let i = 0; i < MOTES; i++) {
    mp[i * 3] = Math.random() * BOX;
    mp[i * 3 + 1] = Math.random() * 9;
    mp[i * 3 + 2] = Math.random() * BOX;
    ms[i] = Math.random();
  }
  const mgeo = new THREE.BufferGeometry();
  mgeo.setAttribute("position", new THREE.BufferAttribute(mp, 3));
  mgeo.setAttribute("aSeed", new THREE.BufferAttribute(ms, 1));
  const moteUniforms = {
    uTime: { value: 0 },
    uCam: { value: new THREE.Vector3() },
    uColor: { value: new THREE.Color(1, 1, 1) },
    uSunView: { value: new THREE.Vector3(0, 1, 0) },
    uScale: { value: 600 },
    uGround: { value: 0 },
  };
  const motes = new THREE.Points(
    mgeo,
    new THREE.ShaderMaterial({
      uniforms: moteUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute float aSeed;
        uniform float uTime;
        uniform vec3 uCam;
        uniform vec3 uSunView;
        uniform float uScale;
        uniform float uGround;
        varying float vAlpha;
        void main() {
          // ゆっくり流れながら、ふわふわ上下する。箱の端を出たら反対側から入る（カメラのまわりに、いつも同じ数だけある）
          vec3 p = position;
          p.x += uTime * (0.25 + 0.3 * aSeed) + sin(uTime * 0.7 + aSeed * 40.0) * 0.6;
          p.z += uTime * 0.12 + cos(uTime * 0.5 + aSeed * 31.0) * 0.6;
          p.y += sin(uTime * 0.9 + aSeed * 50.0) * 0.5;
          p.xz = mod(p.xz - uCam.xz + ${(BOX / 2).toFixed(1)}, ${BOX.toFixed(1)}) - ${(BOX / 2).toFixed(1)} + uCam.xz;
          p.y += uGround + 0.3;
          vec4 mv = viewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          float d = -mv.z;
          gl_PointSize = (0.035 + 0.05 * aSeed) * uScale / max(0.5, d);
          // 太陽の方を見たとき（逆光）に、よく光る
          float back = pow(max(dot(normalize(mv.xyz), uSunView), 0.0), 4.0);
          vAlpha = (0.12 + 0.9 * back) * smoothstep(${(BOX / 2).toFixed(1)}, ${(BOX / 4).toFixed(1)}, d) * smoothstep(0.6, 2.5, d);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        varying float vAlpha;
        void main() {
          float r = length(gl_PointCoord - 0.5) * 2.0;
          float a = vAlpha * smoothstep(1.0, 0.0, r);
          if (a < 0.004) discard;
          gl_FragColor = vec4(uColor * a, a);
        }`,
    }),
  );
  motes.frustumCulled = false;
  motes.renderOrder = 4;
  scene.add(motes);

  // --- 雨。カメラのまわりの箱の中を、細い線になって落ちる（点を縦長に描いて、真ん中の細い所だけ残す）
  const RAIN = 1500;
  const rp = new Float32Array(RAIN * 3);
  const rs = new Float32Array(RAIN);
  for (let i = 0; i < RAIN; i++) {
    rp[i * 3] = Math.random() * 32;
    rp[i * 3 + 1] = Math.random() * 22;
    rp[i * 3 + 2] = Math.random() * 32;
    rs[i] = Math.random();
  }
  const rgeo = new THREE.BufferGeometry();
  rgeo.setAttribute("position", new THREE.BufferAttribute(rp, 3));
  rgeo.setAttribute("aSeed", new THREE.BufferAttribute(rs, 1));
  const rainUniforms = { uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uScale: { value: 600 }, uRain: { value: 0 }, uColor: { value: new THREE.Color(1, 1, 1) } };
  const rainDrops = new THREE.Points(
    rgeo,
    new THREE.ShaderMaterial({
      uniforms: rainUniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        attribute float aSeed;
        uniform float uTime;
        uniform vec3 uCam;
        uniform float uScale;
        varying float vAlpha;
        void main() {
          vec3 p = position;
          p.y = mod(p.y - uTime * (17.0 + 6.0 * aSeed), 22.0);
          p.x += p.y * 0.12;
          p.xz = mod(p.xz - uCam.xz + 16.0, 32.0) - 16.0 + uCam.xz;
          p.y += uCam.y - 9.0;
          vec4 mv = viewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          float d = -mv.z;
          gl_PointSize = clamp(0.7 * uScale / max(0.5, d), 2.0, 90.0);
          vAlpha = smoothstep(16.0, 8.0, d) * smoothstep(0.4, 1.5, d);
        }`,
      fragmentShader: /* glsl */ `
        uniform float uRain;
        uniform vec3 uColor;
        varying float vAlpha;
        void main() {
          float w = abs(gl_PointCoord.x - 0.5);
          float a = vAlpha * uRain * 0.45 * smoothstep(0.035, 0.0, w);
          if (a < 0.004) discard;
          gl_FragColor = vec4(uColor, a);
        }`,
    }),
  );
  rainDrops.frustumCulled = false;
  rainDrops.renderOrder = 5;
  rainDrops.visible = false;
  scene.add(rainDrops);

  return {
    // (x, y, z) から、n 個の粒を出す。size は m、splash は水しぶきか
    puff(x: number, y: number, z: number, size: number, n: number, splash = false) {
      for (let k = 0; k < n; k++) {
        const i = next;
        next = (next + 1) % PUFFS;
        const a = Math.random() * Math.PI * 2;
        const r = Math.random() * size * 0.6;
        pos[i * 3] = x + Math.cos(a) * r;
        pos[i * 3 + 1] = y + 0.1 + Math.random() * size * 0.2;
        pos[i * 3 + 2] = z + Math.sin(a) * r;
        vel[i * 3] = Math.cos(a) * size * (0.4 + Math.random() * 0.5);
        vel[i * 3 + 1] = size * (splash ? 1.6 + Math.random() * 1.4 : 0.25 + Math.random() * 0.4);
        vel[i * 3 + 2] = Math.sin(a) * size * (0.4 + Math.random() * 0.5);
        data[i * 4] = 0;
        data[i * 4 + 1] = size * (splash ? 0.35 : 0.9) * (0.7 + Math.random() * 0.6);
        data[i * 4 + 2] = splash ? 1 : 0;
        data[i * 4 + 3] = splash ? 0.55 : 1.3 + Math.random() * 0.8;
      }
    },
    // light: 光の色（土ぼこりの明るさ）。day: 0 夜 〜 1 昼（粒は昼だけ）。sunView: カメラから見た太陽の向き
    update(dt: number, camera: THREE.PerspectiveCamera, light: THREE.Color, day: number, sunView: THREE.Vector3, ground: number, pixelHeight: number, rain = 0) {
      rainDrops.visible = rain > 0.02;
      rainUniforms.uTime.value += dt;
      rainUniforms.uCam.value.copy(camera.position);
      rainUniforms.uRain.value = rain;
      rainUniforms.uColor.value.copy(light).multiplyScalar(0.25).addScalar(0.45);
      for (let i = 0; i < PUFFS; i++) {
        const age = data[i * 4];
        if (age >= 1) continue;
        data[i * 4] = Math.min(1, age + dt / data[i * 4 + 3]);
        const splash = data[i * 4 + 2] > 0.5;
        pos[i * 3] += vel[i * 3] * dt;
        pos[i * 3 + 1] += vel[i * 3 + 1] * dt;
        pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
        // 水しぶきは落ちる。土ぼこりは、ゆっくり広がって止まる
        if (splash) vel[i * 3 + 1] -= 9.8 * dt * 0.6;
        else {
          const k = Math.exp(-dt * 2.2);
          vel[i * 3] *= k;
          vel[i * 3 + 1] *= k;
          vel[i * 3 + 2] *= k;
        }
      }
      geo.attributes.position.needsUpdate = true;
      geo.attributes.aData.needsUpdate = true;
      // 点の大きさを、m から画素に直す倍率
      const scale = pixelHeight / (2 * Math.tan((camera.fov * Math.PI) / 360));
      puffUniforms.uScale.value = scale;
      puffUniforms.uLight.value.copy(light).multiplyScalar(0.5).addScalar(0.12);
      moteUniforms.uScale.value = scale;
      rainUniforms.uScale.value = scale;
      moteUniforms.uTime.value += dt;
      moteUniforms.uCam.value.copy(camera.position);
      moteUniforms.uColor.value.copy(light).multiplyScalar(0.4 * day);
      moteUniforms.uSunView.value.copy(sunView);
      moteUniforms.uGround.value = ground;
      motes.visible = day > 0.05 && rain < 0.3;
    },
  };
}

export type Fx = ReturnType<typeof createFx>;
