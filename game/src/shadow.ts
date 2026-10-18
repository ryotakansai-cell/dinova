import * as THREE from "three";

// 太陽の影を描く範囲を、地図全体がちょうど入る大きさに合わせる。
// 影は太陽から見た四角い範囲（正射影のカメラ）に描く。前は「太陽から見て ±HALF の四角」にしていたが、
// 太陽は斜めから照らすので、地面の正方形は太陽から見るとひし形にゆがみ、角が四角からはみ出して影が切れることがあった。
// そこで、地図の箱（地面の正方形 × 低い所〜木のてっぺんの高さ）の8つの角を太陽から見た位置に直し、それが全部入る範囲にする。
// 範囲を必要以上に広げないので、影の絵（2048 画素四方）の1画素あたりの大きさも小さく保てる。
// 太陽を動かしたら（時間帯を変えるなど）、もう一度呼ぶ
export function fitShadowToMap(sun: THREE.DirectionalLight, half: number, minY: number, maxY: number) {
  const cam = sun.shadow.camera;
  // three.js が影を描く直前にするのと同じ置き方で、影のカメラを太陽の位置から太陽の向く先へ向ける
  sun.updateMatrixWorld();
  sun.target.updateMatrixWorld();
  cam.position.setFromMatrixPosition(sun.matrixWorld);
  cam.lookAt(new THREE.Vector3().setFromMatrixPosition(sun.target.matrixWorld));
  cam.updateMatrixWorld();
  const box = new THREE.Box3();
  const p = new THREE.Vector3();
  for (const x of [-half, half]) {
    for (const y of [minY, maxY]) {
      for (const z of [-half, half]) box.expandByPoint(p.set(x, y, z).applyMatrix4(cam.matrixWorldInverse));
    }
  }
  // カメラは -z の向きを見るので、近い面・遠い面は z の符号を反対にする。1m ずつ余裕を持たせる
  Object.assign(cam, {
    left: box.min.x - 1,
    right: box.max.x + 1,
    bottom: box.min.y - 1,
    top: box.max.y + 1,
    near: -box.max.z - 1,
    far: -box.min.z + 1,
  });
  cam.updateProjectionMatrix();
  // 1画素が何 m になったか（記録・確認用）
  return Math.max(box.max.x - box.min.x, box.max.y - box.min.y) / sun.shadow.mapSize.x;
}
