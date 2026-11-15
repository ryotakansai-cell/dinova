// 図鑑の中で、恐竜の3Dモデルを回して見る小さな表示。
// パークとは別の描画（WebGLRenderer）を1つだけ作り、解説を開くたびに同じものを使い回す。
// 図鑑を閉じている間は描画を止める（見えない所で GPU を使わないため）。

import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader, type GLTF } from "three/addons/loaders/GLTFLoader.js";
import * as SkeletonUtils from "three/addons/utils/SkeletonUtils.js";

const loader = new GLTFLoader();
const cache = new Map<string, Promise<GLTF>>();
function load(url: string): Promise<GLTF> {
  // 同じ恐竜を何度開いても、ファイルの読み込みは1回だけにする
  if (!cache.has(url)) cache.set(url, loader.loadAsync(url));
  return cache.get(url)!;
}

export class ModelViewer {
  readonly canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(30, 1, 0.01, 50);
  private controls: OrbitControls;
  private model: THREE.Object3D | null = null;
  private mixer: THREE.AnimationMixer | null = null;
  // THREE.Clock は 0.186 で非推奨になったので、代わりの Timer を使う
  private timer = new THREE.Timer();
  // 読み込みの途中で別の恐竜に切り替えたとき、古い方を表示しないための番号
  private request = 0;

  constructor() {
    // alpha: 背景を透明にして、図鑑の背景の色をそのまま見せる
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.canvas = this.renderer.domElement;
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x5a5040, 1.6));
    const sun = new THREE.DirectionalLight(0xffffff, 2.2);
    sun.position.set(2, 3, 2);
    this.scene.add(sun);
    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.enablePan = false;
    this.controls.enableDamping = true;
    // 何もしないときは、ゆっくり回して全体を見せる。さわったら止まり、指を離すとまた回る
    this.controls.autoRotate = true;
    this.controls.autoRotateSpeed = 1.2;
    this.controls.maxPolarAngle = Math.PI * 0.55; // 地面の下から見上げすぎないように
  }

  // 表示する恐竜を替える。モデルは体長 1・足の裏が y=0・頭が +Z で作ってある
  async show(url: string, clip: string) {
    const req = ++this.request;
    const gltf = await load(url);
    if (req !== this.request) return;
    if (this.model) this.scene.remove(this.model);
    // パークの恐竜とは別の複製を使う（同じ物を2か所に置くと、片方から消えるため）
    this.model = SkeletonUtils.clone(gltf.scene);
    this.scene.add(this.model);
    this.mixer = new THREE.AnimationMixer(this.model);
    const anim = gltf.animations.find((a) => a.name === clip);
    if (anim) this.mixer.clipAction(anim).play();
    this.frame(this.model);
  }

  // モデル全体が画面に入る距離に、斜め前からカメラを置く
  private frame(obj: THREE.Object3D) {
    const box = new THREE.Box3().setFromObject(obj);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const radius = size.length() / 2;
    const dist = radius / Math.sin(THREE.MathUtils.degToRad(this.camera.fov / 2));
    this.controls.target.copy(center);
    this.camera.position.copy(center).add(new THREE.Vector3(0.85, 0.35, 0.6).normalize().multiplyScalar(dist * 0.9));
    this.controls.minDistance = dist * 0.4;
    this.controls.maxDistance = dist * 2;
    this.controls.update();
  }

  // 一覧に出す小さな絵。横から見た止まった姿を1枚だけ描いて、画像（data URL）にする
  async snapshot(url: string, width: number, height: number): Promise<string> {
    const gltf = await load(url);
    const scene = new THREE.Scene();
    scene.add(...this.scene.children.filter((c) => c instanceof THREE.Light).map((l) => l.clone()));
    const model = SkeletonUtils.clone(gltf.scene);
    scene.add(model);
    const box = new THREE.Box3().setFromObject(model);
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const cam = new THREE.PerspectiveCamera(30, width / height, 0.01, 50);
    // 体長（Z）が横いっぱいに入る距離。少し前から見て、顔が分かるようにする。
    // 翼を広げた翼竜は体長より翼幅（X）の方が大きく、体長で決めると翼の先が切れたので、大きい方に合わせる
    // 1.2倍: 少し前から見るので、カメラに近い頭の方が大きく写り、ぴったりの距離だと頭の先が切れた（2026-11-15 オーナーが恐竜えらびの画面で気づいた）
    const dist = ((Math.max(size.z, size.x) * 0.5) / Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) / cam.aspect) * 1.2;
    cam.position.copy(center).add(new THREE.Vector3(1, 0.25, 0.35).normalize().multiplyScalar(dist));
    cam.lookAt(center);
    // 解説で使っている大きさを覚えておき、描いたあとに戻す
    const prev = this.renderer.getSize(new THREE.Vector2());
    this.renderer.setSize(width, height, false);
    this.renderer.render(scene, cam);
    // 描いた直後（同じ処理の中）なら、描画の中身を画像として取り出せる
    const data = this.canvas.toDataURL("image/png");
    this.renderer.setSize(prev.x, prev.y, false);
    return data;
  }

  // 表示の大きさを、置かれた場所に合わせる
  resize() {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (!w || !h) return;
    // 大きさが変わったときだけ作り直す（毎フレーム作り直すと無駄なため）
    const cur = this.renderer.getSize(new THREE.Vector2());
    if (cur.x === w && cur.y === h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  start() {
    this.timer.reset();
    this.renderer.setAnimationLoop(() => {
      this.timer.update();
      const dt = Math.min(this.timer.getDelta(), 0.1);
      this.resize();
      this.mixer?.update(dt);
      this.controls.update();
      this.renderer.render(this.scene, this.camera);
    });
  }

  stop() {
    this.renderer.setAnimationLoop(null);
  }
}
