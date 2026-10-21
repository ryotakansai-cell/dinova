import * as THREE from "three";

// 太陽の影を描く範囲を、カメラに映っている所に合わせる（2026-10-21 に、地図全体に合わせる形から変えた）。
// 影は、太陽から見た四角い範囲（正射影のカメラ）に、決まった画素数（mapSize）の絵として描く。
// 前は範囲を地図全体にしていたので、地図を広げるほど1画素が大きくなって影がにじみ、それを防ぐため画素を 4096 に増やすと、
// 影の絵を描く作業が重くなった（手元の測定で 2048 の3倍。docs/performance.md）。
// 映っている所だけにすれば、画素が少なくても近くの影は細かいまま、地図を広げても重さが変わらない。
//
// 範囲の決め方:
// 1. カメラに映る四角すいを、手前から「影を描く距離」までで切る（遠くの影は画面で小さいので描かない）
// 2. そのうち、地面の低い所〜木のてっぺん（minY〜maxY）の高さにある部分が、地面の上でどこからどこまでか（x と z の最小・最大）を求め、地図の中に収める
// 3. その箱の8つの角を太陽から見た位置に直し、全部入る四角を影の範囲にする
// 奥行き（near/far）だけは地図全体の箱で決める。映っている所の外の高い木も、日が低いときは映っている所へ影を落とすため

// 影を調べる位置を、面の向きへ少しずらす量（1画素の大きさの何倍か）。朝夕の低い日は地面に斜めに当たるので、
// 地面が自分の影を落として縞模様（シャドウアクネ）になった。1画素 約8.9cm のときに 0.1m で消えたので、その割合にする
// （縞の細かさは画素の大きさで決まるため、範囲が変わって画素が大きくなったら、ずらす量も増やす）
const NORMAL_BIAS_PER_TEXEL = 1.15;

const corners = Array.from({ length: 8 }, () => new THREE.Vector3());
// 切った四角すいの12本の辺（corners の番号。0〜3 が手前の面、4〜7 が奥の面で、同じ並びの手前と奥がつながる）
const EDGES = [[0, 1], [1, 3], [3, 2], [2, 0], [4, 5], [5, 7], [7, 6], [6, 4], [0, 4], [1, 5], [2, 6], [3, 7]];
const v = new THREE.Vector3();
const view = new THREE.Box3();
const map = new THREE.Box3();

// 毎フレーム呼ぶ（カメラも太陽も動くため。角を数十個計算するだけなので軽い）。distance は影を描く距離（m）。
// 戻り値は、影の1画素が何 m になったか（記録・確認用）
export function fitShadowToView(
  sun: THREE.DirectionalLight, camera: THREE.Camera, half: number, minY: number, maxY: number, distance: number,
): number {
  const cam = sun.shadow.camera;
  // three.js が影を描く直前にするのと同じ置き方で、影のカメラを太陽の位置から太陽の向く先へ向ける
  sun.updateMatrixWorld();
  sun.target.updateMatrixWorld();
  cam.position.setFromMatrixPosition(sun.matrixWorld);
  cam.lookAt(v.setFromMatrixPosition(sun.target.matrixWorld));
  cam.updateMatrixWorld();

  // 1. 画面の四隅を、手前の面と奥の面に戻した点。奥の面は、手前から distance m の所まで引き寄せる
  //    （同じ隅の手前と奥を結ぶ線の上では、カメラからの奥行きが一定の割合で増えるので、割合で引き寄せられる）
  camera.updateMatrixWorld();
  const { near, far } = camera as THREE.PerspectiveCamera;
  const t = Math.min(1, Math.max(0, (distance - near) / (far - near)));
  let k = 0;
  for (const y of [-1, 1]) {
    for (const x of [-1, 1]) {
      const a = corners[k].set(x, y, -1).unproject(camera);
      corners[k + 4].set(x, y, 1).unproject(camera).lerp(a, 1 - t);
      k++;
    }
  }

  // 2. 切った四角すいのうち、高さ minY〜maxY にある部分の、x と z の広がり。
  //    その部分の角は「高さの間にある元の角」か「辺が minY・maxY の高さを横切る点」のどちらかなので、それを全部調べればよい
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  const add = (p: THREE.Vector3) => {
    x0 = Math.min(x0, p.x);
    x1 = Math.max(x1, p.x);
    z0 = Math.min(z0, p.z);
    z1 = Math.max(z1, p.z);
  };
  for (const c of corners) if (c.y >= minY && c.y <= maxY) add(c);
  for (const [i, j] of EDGES) {
    const a = corners[i];
    const b = corners[j];
    for (const h of [minY, maxY]) {
      if ((a.y - h) * (b.y - h) < 0) add(v.lerpVectors(a, b, (h - a.y) / (b.y - a.y)));
    }
  }
  x0 = Math.max(x0, -half);
  x1 = Math.min(x1, half);
  z0 = Math.max(z0, -half);
  z1 = Math.min(z1, half);
  // 空だけを見ているなどで地面が映っていないときは、地図全体にしておく（めったに無い）
  if (!(x0 < x1 && z0 < z1)) {
    x0 = z0 = -half;
    x1 = z1 = half;
  }

  // 3. 太陽から見た範囲。映っている所の箱と、地図全体の箱の両方を測る
  const inv = cam.matrixWorldInverse;
  view.makeEmpty();
  map.makeEmpty();
  for (const y of [minY, maxY]) {
    for (const x of [0, 1]) {
      for (const z of [0, 1]) {
        view.expandByPoint(v.set(x ? x1 : x0, y, z ? z1 : z0).applyMatrix4(inv));
        map.expandByPoint(v.set(x ? half : -half, y, z ? half : -half).applyMatrix4(inv));
      }
    }
  }
  const size = sun.shadow.mapSize.x;
  // 広さは 2^(1/4) 倍（約1.19倍）ずつの段にする。カメラを回したり寄ったりするたびに広さが変わると、
  // 影のふちの画素の並びが毎フレーム変わって、影がちらちら揺れて見えるため。
  // 真ん中は1画素の大きさの整数倍にそろえる（平行に動かしても、画素の並びが地面に対してずれないように）。
  // 地図全体より広くなるなら地図全体にする（真ん中が動かないので、ちらつかない）。1m ずつ余裕を持たせる
  const fit = (lo: number, hi: number, mapLo: number, mapHi: number): [number, number] => {
    const w = 2 ** (Math.ceil(Math.log2(hi - lo + 2) * 4) / 4);
    if (w >= mapHi - mapLo + 2) return [mapLo - 1, mapHi + 1];
    const texel = w / size;
    const c = Math.round((lo + hi) / 2 / texel) * texel;
    return [c - w / 2, c + w / 2];
  };
  const [left, right] = fit(view.min.x, view.max.x, map.min.x, map.max.x);
  const [bottom, top] = fit(view.min.y, view.max.y, map.min.y, map.max.y);
  // カメラは -z の向きを見るので、近い面・遠い面は z の符号を反対にする
  Object.assign(cam, { left, right, bottom, top, near: -map.max.z - 1, far: -map.min.z + 1 });
  cam.updateProjectionMatrix();
  const texel = Math.max(right - left, top - bottom) / size;
  sun.shadow.normalBias = NORMAL_BIAS_PER_TEXEL * texel;
  return texel;
}
