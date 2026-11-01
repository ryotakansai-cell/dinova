import * as THREE from "three";

// 画面の仕上げ: トーンマッピング（明るすぎる所を白く飛ばさずに丸める）と、空の映り込み（環境マップ）。
// 2026-11-01 に、The Isle のような空気感に近づける最初の一手として試した（docs/look.md）。
//
// 空の色は時間帯（daytime.ts）が毎フレーム決めた値を読むだけで、ここでは決めない:
//   地平線 = scene.background（霧と同じ色）、地面の側 = 半球の光の groundColor
//   天頂 = 地平線の色を少し濃い青へずらしたもの
// 空は「色1枚」ではなく、カメラについて動く大きな球（空のドーム）に描く。
// トーンマッピングは物の色にはかかるが、scene.background の色1枚にはかからない（three.js の WebGLBackground は
// 画面を塗りつぶすだけ）。そのままでは、霧で空の色になった遠くの地面と、空との間に境目が出るため。
// 同じ空を小さな場面にも置き、そこから環境マップを作る（水面や恐竜に空が映り、影の中も空の色で少し明るくなる）

export type ToneName = "none" | "neutral" | "aces" | "agx";
// dome: 空をドームに描く（false なら前と同じ、色1枚の空）
export type LookSettings = { tone: ToneName; exposure: number; env: number; dome: boolean };

const TONES: Record<ToneName, THREE.ToneMapping> = {
  none: THREE.NoToneMapping,
  neutral: THREE.NeutralToneMapping,
  aces: THREE.ACESFilmicToneMapping,
  agx: THREE.AgXToneMapping,
};

// 前の見た目（URL に ?look=old で戻せる。見比べる用）
export const OLD_LOOK: LookSettings = { tone: "none", exposure: 1, env: 0, dome: false };
// トーンマッピングは Neutral（Khronos PBR Neutral）。暗い所と中くらいの明るさの色はそのまま残し、明るすぎる所だけを丸める。
// 時間帯の色は画面で見比べて決めた値なので、それを崩さないものにした。ACES は昼はよいが、夕方の空が灰色にくすんだ。
// AgX は昼の空まで灰色になり、曇りの日に見えた（docs/look.md に見比べた結果）。
// 露出 1.15 は、斜め上から見た昼の画面の平均の明るさが、前の見た目と同じになる値（測った数字は docs/look.md）
export const NEW_LOOK: LookSettings = { tone: "neutral", exposure: 1.15, env: 0.5, dome: true };

// 天頂の色 = 地平線の色 × これ。昼の空で、地平線より上が少し濃い青になるくらい（画面で見て決めた）
const ZENITH_TINT = new THREE.Color(0.62, 0.75, 0.92);

const SKY_VERTEX = /* glsl */ `
varying vec3 vDir;
void main() {
  // 球の中心から見た向き。球はカメラについて動くので、向きだけで色を決められる
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const SKY_FRAGMENT = /* glsl */ `
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uGround;
uniform float uGroundMix;
varying vec3 vDir;
void main() {
  float y = normalize(vDir).y;
  vec3 c = y >= 0.0
    ? mix(uHorizon, uZenith, smoothstep(0.0, 0.55, y))
    // 地平線より下。見える空ではほとんど地面に隠れるので地平線の色のまま、環境マップ用では地面の照り返しの色にする
    : mix(uHorizon, uGround, uGroundMix * smoothstep(0.0, 0.2, -y));
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

function skyMaterial(groundMix: number) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uZenith: { value: new THREE.Color() },
      uHorizon: { value: new THREE.Color() },
      uGround: { value: new THREE.Color() },
      uGroundMix: { value: groundMix },
    },
    vertexShader: SKY_VERTEX,
    fragmentShader: SKY_FRAGMENT,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
}

type Parts = {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  hemi: THREE.HemisphereLight;
};

export function createLook(parts: Parts, initial: LookSettings) {
  const { renderer, scene, camera, hemi } = parts;

  // 見える空。半径は霧で真っ白になる距離（3800m）より遠く、カメラの描く距離（4500m）より近く
  const domeMat = skyMaterial(0);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(4200, 32, 16), domeMat);
  dome.frustumCulled = false;
  dome.renderOrder = -1; // 何よりも先に描き、深さも書かないので、全部の物の奥に見える
  scene.add(dome);

  // 環境マップを作るための、空だけの小さな場面
  const envMat = skyMaterial(1);
  const envScene = new THREE.Scene();
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), envMat));
  const pmrem = new THREE.PMREMGenerator(renderer);
  let envTarget: THREE.WebGLRenderTarget | null = null;
  // 最後に環境マップを作ったときの色。空の色がこれより変わったら作り直す
  const builtHorizon = new THREE.Color(-1, -1, -1);
  const builtGround = new THREE.Color();
  let sinceBuild = Infinity;

  let settings = { ...initial };
  function set(next: Partial<LookSettings>) {
    settings = { ...settings, ...next };
    renderer.toneMapping = TONES[settings.tone];
    renderer.toneMappingExposure = settings.exposure;
    // トーンマッピングの種類を変えたら、物の色の計算（シェーダー）を作り直させる
    scene.traverse((o) => {
      const m = (o as THREE.Mesh).material;
      if (!m) return;
      for (const mat of Array.isArray(m) ? m : [m]) mat.needsUpdate = true;
    });
    dome.visible = settings.dome;
    scene.environmentIntensity = settings.env;
    if (settings.env <= 0) scene.environment = null;
    else if (envTarget) scene.environment = envTarget.texture;
    builtHorizon.setRGB(-1, -1, -1); // 次の update で作り直す
  }

  function differs(a: THREE.Color, b: THREE.Color) {
    return Math.abs(a.r - b.r) + Math.abs(a.g - b.g) + Math.abs(a.b - b.b) > 0.01;
  }

  function buildEnv() {
    envTarget?.dispose();
    // 空はなめらかな色の変わり方だけなので、細かさは小さくてよい（作る時間を短くするため）
    envTarget = pmrem.fromScene(envScene, 0, 0.1, 100, { size: 64 });
    scene.environment = envTarget.texture;
    builtHorizon.copy(envMat.uniforms.uHorizon.value);
    builtGround.copy(envMat.uniforms.uGround.value);
    sinceBuild = 0;
  }

  set(initial);

  return {
    get settings() {
      return settings;
    },
    set,
    // 毎フレーム、時間帯（daytime.update）のあと・描く前に呼ぶ
    update(dt: number) {
      const horizon = scene.background as THREE.Color;
      for (const mat of [domeMat, envMat]) {
        mat.uniforms.uHorizon.value.copy(horizon);
        mat.uniforms.uZenith.value.copy(horizon).multiply(ZENITH_TINT);
        mat.uniforms.uGround.value.copy(hemi.groundColor);
      }
      dome.position.copy(camera.position);
      sinceBuild += dt;
      // 作り直しは1回 約2ms かかる（手元の 3060 Ti）。時間帯の色はゆっくり変わる（ゲームの1時間が本物の30秒）ので、
      // 色が変わったときだけ、多くても1秒に1回にする
      if (settings.env > 0 && sinceBuild > 1 && (differs(horizon, builtHorizon) || differs(hemi.groundColor, builtGround))) buildEnv();
    },
  };
}
