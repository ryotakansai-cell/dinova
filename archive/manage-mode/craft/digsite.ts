// 地図の上の発掘場。川岸の崖に地層が見えていて、その前に発掘のマス目（ひもで区切った区画）がある。
// 本物の発掘でも、地面にひもでマス目を張り、どこから何が出たかを記録しながら掘る。発掘の遊び（dig.ts）のマス目はこれにならった。
//
// 崖の地層はヘル・クリーク層にならう: 砂岩・シルト岩・泥岩が重なり、黒い石炭（亜炭）の薄い層がはさまる。
// 化石は昔の川が運んだ砂の層からよく出る

import * as THREE from "three";
import { heightAt } from "../terrain";

// 置く場所（m）。川（water.ts の RIVER_POINTS）の南の岸。パークを作る真ん中からは離し、最初のカメラからも見える所にした
export const DIG_SITE = { x: -14, z: -50 };

// 崖の地層の絵（上から下へ）。[色, 厚さの割合]
const STRATA: [string, number][] = [
  ["#4f6a2e", 0.06], // 表土とコケ
  ["#6e5a3c", 0.1], // 土
  ["#2b2620", 0.05], // 石炭（亜炭）の薄い層
  ["#9a9384", 0.16], // 灰色の泥岩
  ["#b8a27a", 0.14], // 砂岩
  ["#857a68", 0.12], // シルト岩
  ["#c4ad80", 0.2], // 昔の川の砂の層（化石がよく出る）
  ["#7d715f", 0.17], // 泥岩
];

function strataTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 256;
  const ctx = c.getContext("2d")!;
  let y = 0;
  for (const [color, h] of STRATA) {
    ctx.fillStyle = color;
    ctx.fillRect(0, y, 64, h * 256 + 1);
    y += h * 256;
  }
  // 層の境目を少し波打たせ、点々を散らして、塗っただけの板に見えないようにする
  for (let k = 0; k < 500; k++) {
    ctx.fillStyle = `rgba(0,0,0,${Math.random() * 0.15})`;
    ctx.fillRect(Math.random() * 64, Math.random() * 256, 1 + Math.random() * 2, 1);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.set(3, 1);
  return tex;
}

// 「⛏ 発掘場」の札。遠くからでも場所が分かるように、いつもカメラの方を向く絵（Sprite）にする
function label(): THREE.Sprite {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 80;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "rgba(0,0,0,0.65)";
  ctx.beginPath();
  ctx.roundRect(4, 4, 248, 72, 16);
  ctx.fill();
  ctx.fillStyle = "#ffe9a8";
  ctx.font = "bold 40px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("⛏ 発掘場", 128, 42);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  // 霧で消えないようにする（遠くから探す目印なので）
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false, fog: false, toneMapped: false }));
  s.scale.set(9, 2.8, 1);
  return s;
}

export function createDigSite(): THREE.Group {
  const g = new THREE.Group();
  const { x, z } = DIG_SITE;
  const y = heightAt(x, z);
  g.position.set(x, y, z);
  g.name = "digsite";

  // 崖（地層の見える土手）。川の側（北＝ -z）に立て、発掘する面を南（パークの側）へ向ける
  const cliff = new THREE.Mesh(
    new THREE.BoxGeometry(14, 4.5, 3),
    [
      new THREE.MeshStandardMaterial({ color: 0x6e5a3c, roughness: 1 }), // 横
      new THREE.MeshStandardMaterial({ color: 0x6e5a3c, roughness: 1 }),
      new THREE.MeshStandardMaterial({ color: 0x4f6a2e, roughness: 1 }), // 上（コケ）
      new THREE.MeshStandardMaterial({ color: 0x6e5a3c, roughness: 1 }),
      new THREE.MeshStandardMaterial({ map: strataTexture(), roughness: 1 }), // 南の面（地層）
      new THREE.MeshStandardMaterial({ color: 0x6e5a3c, roughness: 1 }),
    ],
  );
  cliff.position.set(0, 1.6, -4.5);
  g.add(cliff);

  // 発掘のマス目: 明るい砂の地面に、杭とひもで 6×5 のマス目を張る（発掘の遊びと同じ数）
  const pit = new THREE.Mesh(new THREE.PlaneGeometry(12, 6), new THREE.MeshStandardMaterial({ color: 0xc9b48a, roughness: 1 }));
  pit.rotation.x = -Math.PI / 2;
  pit.position.set(0, 0.12, 0);
  g.add(pit);
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 6; i++) pts.push(new THREE.Vector3(-6 + i * 2, 0.2, -3), new THREE.Vector3(-6 + i * 2, 0.2, 3));
  for (let j = 0; j <= 5; j++) pts.push(new THREE.Vector3(-6, 0.2, -3 + j * 1.2), new THREE.Vector3(6, 0.2, -3 + j * 1.2));
  g.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0xfff4d0 })));

  // 掘り出しかけの骨（白い棒と丸）と、目印の旗
  const bone = new THREE.MeshStandardMaterial({ color: 0xe8e0c8, roughness: 0.8 });
  for (const [bx, bz, r, len] of [[-2, 0.5, 0.25, 2.4], [1.5, -1, 0.2, 1.6], [3.2, 1.4, 0.18, 1.2]]) {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.2, len, 8), bone);
    b.rotation.z = Math.PI / 2;
    b.rotation.y = bx;
    b.position.set(bx, 0.2, bz);
    g.add(b);
  }
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 4, 6), new THREE.MeshStandardMaterial({ color: 0xdddddd }));
  pole.position.set(-6.5, 2, 3.2);
  g.add(pole);
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.9), new THREE.MeshStandardMaterial({ color: 0xd8432f, side: THREE.DoubleSide }));
  flag.position.set(-5.8, 3.5, 3.2);
  g.add(flag);

  g.traverse((o) => (o.castShadow = o.receiveShadow = true));
  const tag = label();
  tag.position.set(0, 8, -2);
  tag.castShadow = false;
  g.add(tag);
  return g;
}
