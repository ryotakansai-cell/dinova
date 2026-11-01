// パークの「道」「観察台」「入口のゲート」（2026-10-26。docs/guests.md）。
// 道はマス目（4m）のつながりで持つ。お客さんは道のマスをたどって歩き、次の段階（ツアーの車）でも同じ道のマスを車が走れるようにするため。
// 見た目は、道のマスの地面に沿った土の板・観察台・ゲート。決まり（つながり・建てられる所）と見た目をここにまとめ、お金は craft.ts が払う

import * as THREE from "three";
import { GUESTS } from "../data/economy";
import type { Flora } from "../flora";
import { CELL, GRID, cellAt, cellCenter, cellKey, type Cell } from "../grid";
import { heightAt } from "../terrain";
import { isWaterCell } from "../water";

const mid = GRID / 2;
// 入口のゲートのマス。地図の真ん中の南（最初のカメラの手前）。ゲートから北へ短い道が最初からある。
// 道は2つの池（(0, 36) と (-30, 2)。world/land.ts の PONDS）の間を通るので、水を飲みに来た恐竜が道から見える
export const GATE: Cell = { i: mid - 4, j: mid + 13 };
// 最初からある道（ゲートから北へ 11マス＝44m）
export const START_PATH: Cell[] = Array.from({ length: 11 }, (_, k) => ({ i: GATE.i, j: GATE.j - k }));
// 取り除けないマス（ゲートと、そのすぐ前）。全部取り除くと、お客さんが入れなくなるため
const PROTECTED = new Set([cellKey(GATE), cellKey(START_PATH[1])]);

// 観察台の床の高さ（m）。お客さんはこの上から見る
export const DECK_Y = 4;

const NEAR4 = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
const parseKey = (k: string): Cell => {
  const [i, j] = k.split(",").map(Number);
  return { i, j };
};

export type Park = ReturnType<typeof createPark>;

export function createPark(scene: THREE.Scene, flora: Flora) {
  const paths = new Set<string>();
  const lookouts = new Set<string>();
  // 道か観察台が変わるたびに増やす番号。お客さんは、番号が変わったら道のりを計算し直す
  let version = 0;
  // ゲートから道をたどって行けるマス（道と観察台）と、ゲートからの歩数
  let reach = new Map<string, number>();

  const group = new THREE.Group();
  group.name = "park";
  scene.add(group);

  // --- 見た目: 道（土の板）
  const pathMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 1,
    // 地面と同じ高さに重ねるので、少し手前に描いてちらつきを防ぐ
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
  });
  const pathMesh = new THREE.Mesh(new THREE.BufferGeometry(), pathMat);
  pathMesh.receiveShadow = true;
  group.add(pathMesh);

  // 道の板を作り直す（道が変わったときだけ。数百マスでも一瞬）。
  // 1マスを 4×4 に分けて、角ごとに地形の高さに合わせる（丘の上で板が浮いたり埋まったりしないように）
  function rebuildPathMesh() {
    const N = 4;
    const pos: number[] = [];
    const col: number[] = [];
    const idx: number[] = [];
    const c = new THREE.Color();
    for (const k of paths) {
      const p = cellCenter(parseKey(k));
      const base = pos.length / 3;
      for (let a = 0; a <= N; a++) {
        for (let b = 0; b <= N; b++) {
          const x = p.x - CELL / 2 + (CELL * a) / N;
          const z = p.z - CELL / 2 + (CELL * b) / N;
          pos.push(x, heightAt(x, z) + 0.06, z);
          // 踏み固めた土の色に、場所で少しむらを付ける（同じ色の板が並ぶと作り物に見えるため）
          const n = Math.sin(x * 1.7 + z * 0.9) * Math.sin(z * 1.3 - x * 0.6);
          // 色は画面で見える色（sRGB）で書く。書かないと計算用の色とみなされて、明るく白っぽく見えた
          c.setRGB(0.47 + n * 0.04, 0.39 + n * 0.035, 0.27 + n * 0.03, THREE.SRGBColorSpace);
          col.push(c.r, c.g, c.b);
        }
      }
      for (let a = 0; a < N; a++) {
        for (let b = 0; b < N; b++) {
          const v = base + a * (N + 1) + b;
          idx.push(v, v + 1, v + N + 1, v + 1, v + N + 2, v + N + 1);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    pathMesh.geometry.dispose();
    pathMesh.geometry = g;
  }

  // --- 見た目: 観察台・ゲート（木の柱と板を箱で組む）
  const wood = new THREE.MeshStandardMaterial({ color: 0x7a5a3a, roughness: 0.9 });
  const darkWood = new THREE.MeshStandardMaterial({ color: 0x5a3f28, roughness: 0.9 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x6b4a2f, roughness: 0.95 });
  function box(w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number): THREE.Mesh {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true;
    return m;
  }

  // 観察台: 4本の柱・床・手すり・屋根・道へ下りる階段。face は道のある向き（階段をそちらに付ける）
  function lookoutModel(c: Cell, face: { di: number; dj: number }): THREE.Group {
    const g = new THREE.Group();
    const s = 1.5;
    for (const [x, z] of [[-s, -s], [s, -s], [-s, s], [s, s]]) g.add(box(0.25, 7, 0.25, wood, x, 3.2, z));
    g.add(box(3.4, 0.2, 3.4, wood, 0, DECK_Y, 0));
    // 手すり（道の向きは階段があるので開ける）
    g.add(box(3.4, 0.12, 0.1, darkWood, 0, DECK_Y + 1, -s));
    g.add(box(0.1, 0.12, 3.4, darkWood, -s, DECK_Y + 1, 0));
    g.add(box(0.1, 0.12, 3.4, darkWood, s, DECK_Y + 1, 0));
    g.add(box(4, 0.15, 4, roofMat, 0, 6.75, 0));
    // 階段は、床のふちから道の方へ斜めに下ろす板
    const stair = box(1.1, 0.12, 5.4, darkWood, 0, DECK_Y / 2, s + 1.6);
    stair.rotation.x = -Math.atan2(DECK_Y, 3.2);
    g.add(stair);
    const p = cellCenter(c);
    g.position.set(p.x, heightAt(p.x, p.z), p.z);
    // 模型は +z に階段がある。道のある向きへ回す
    g.rotation.y = Math.atan2(face.di, face.dj);
    return g;
  }
  const lookoutModels = new Map<string, THREE.Group>();

  // 看板の文字を canvas に描く
  function signTexture(): THREE.CanvasTexture {
    const cv = document.createElement("canvas");
    cv.width = 512;
    cv.height = 160;
    const ctx = cv.getContext("2d")!;
    ctx.fillStyle = "#3b2a1a";
    ctx.fillRect(0, 0, 512, 160);
    ctx.strokeStyle = "#c9a86a";
    ctx.lineWidth = 8;
    ctx.strokeRect(8, 8, 496, 144);
    ctx.fillStyle = "#f1e3c0";
    ctx.textAlign = "center";
    ctx.font = "bold 72px sans-serif";
    ctx.fillText("DINOVA", 256, 82);
    ctx.font = "36px sans-serif";
    ctx.fillText("入口 ENTRANCE", 256, 134);
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  // ゲート: 道の両わきの太い柱・横木・看板・切符売り場。南（お客さんが来る方）を向く
  const gate = new THREE.Group();
  {
    const p = cellCenter(GATE);
    const y = heightAt(p.x, p.z);
    gate.position.set(p.x, y, p.z + CELL / 2 - 0.5);
    for (const x of [-2.6, 2.6]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.4, 7.5, 10), wood);
      post.position.set(x, 3.5, 0);
      post.castShadow = post.receiveShadow = true;
      gate.add(post);
    }
    gate.add(box(6.6, 0.4, 0.5, darkWood, 0, 6.4, 0));
    const signMat = new THREE.MeshStandardMaterial({ map: signTexture(), roughness: 0.8 });
    const sign = new THREE.Mesh(new THREE.BoxGeometry(4.6, 1.45, 0.15), [darkWood, darkWood, darkWood, darkWood, signMat, signMat]);
    sign.position.set(0, 5.4, 0);
    sign.castShadow = true;
    gate.add(sign);
    // 切符売り場（ゲートの横の小屋）
    gate.add(box(2.2, 2.4, 2, wood, 4.6, 1.2, 0.8));
    gate.add(box(2.8, 0.15, 2.6, roofMat, 4.6, 2.5, 0.8));
    group.add(gate);
  }

  // --- 植物: 道と観察台のマスの上の植物と岩を取り除く（道に木が生えていると、歩けないように見えるため）。
  // 根元がマスの中にあるものだけ。枝がかかるだけの木は残す（docs/safari.md「自動で消すのは幹や岩が道の上に重なるものだけ」）
  function clearCell(c: Cell) {
    const p = cellCenter(c);
    const h = CELL / 2;
    const found: { x: number; z: number }[] = [];
    // countBy は植物を1本ずつ group に渡すので、それを使ってマスの中の植物の位置を集める（数は使わない）
    flora.countBy((x, z) => {
      if (Math.abs(x - p.x) <= h && Math.abs(z - p.z) <= h) found.push({ x, z });
      return -1;
    }, 1, { x0: p.x - h, z0: p.z - h, x1: p.x + h, z1: p.z + h });
    for (const f of found) flora.cutAt(f.x, f.z);
  }

  // --- つながり
  function changed() {
    version++;
    // ゲートから幅優先でたどる。観察台は、となりの道から入れる（観察台から観察台へは行かない）
    reach = new Map([[cellKey(GATE), 0]]);
    const queue: Cell[] = [GATE];
    for (let q = 0; q < queue.length; q++) {
      const c = queue[q];
      if (lookouts.has(cellKey(c))) continue;
      for (const [di, dj] of NEAR4) {
        const n = { i: c.i + di, j: c.j + dj };
        const k = cellKey(n);
        if (reach.has(k) || (!paths.has(k) && !lookouts.has(k))) continue;
        reach.set(k, reach.get(cellKey(c))! + 1);
        queue.push(n);
      }
    }
  }

  const adjacentPath = (c: Cell) => NEAR4.find(([di, dj]) => paths.has(cellKey({ i: c.i + di, j: c.j + dj })));
  const inMap = (c: Cell) => c.i >= 0 && c.j >= 0 && c.i < GRID && c.j < GRID;

  // 道を引けるか。だめなら理由（子どもに見せる文）
  function pathProblem(c: Cell): string | null {
    const k = cellKey(c);
    if (!inMap(c)) return "遊べる範囲の外には道を引けない";
    if (paths.has(k)) return "";
    if (lookouts.has(k)) return "ここには観察台がある";
    if (isWaterCell(c)) return "水の上には道を引けない（橋はまだ無い）";
    if (!adjacentPath(c)) return "道は、今ある道につなげて引こう（入口のゲートから来るので）";
    return null;
  }
  // 観察台を建てられるか
  function lookoutProblem(c: Cell): string | null {
    const k = cellKey(c);
    if (!inMap(c)) return "遊べる範囲の外には建てられない";
    if (paths.has(k)) return "観察台は、道のとなりのマスに建てる（道の上ではなく）";
    if (lookouts.has(k)) return "ここにはもう観察台がある";
    if (isWaterCell(c)) return "水の上には建てられない";
    if (!adjacentPath(c)) return "観察台は、道のとなりのマスに建てる";
    return null;
  }

  function addPath(c: Cell) {
    paths.add(cellKey(c));
    clearCell(c);
  }
  function addLookout(c: Cell) {
    const k = cellKey(c);
    const [di, dj] = adjacentPath(c) ?? [0, 1];
    lookouts.add(k);
    clearCell(c);
    const m = lookoutModel(c, { di, dj });
    lookoutModels.set(k, m);
    group.add(m);
  }

  // まわりの道と観察台から、恐竜が見えるか（来る人数の「道から見える恐竜」に使う。木でさえぎられるかまでは見ない。軽さのため）
  function canSeeFromPark(x: number, z: number): boolean {
    for (const k of lookouts) {
      if (!reach.has(k)) continue;
      const p = cellCenter(parseKey(k));
      if (Math.hypot(p.x - x, p.z - z) <= GUESTS.viewLookout) return true;
    }
    const c = cellAt(x, z);
    if (!c) return false;
    const r = Math.ceil(GUESTS.viewPath / CELL);
    for (let di = -r; di <= r; di++) {
      for (let dj = -r; dj <= r; dj++) {
        const n = { i: c.i + di, j: c.j + dj };
        if (!reach.has(cellKey(n)) || lookouts.has(cellKey(n))) continue;
        const p = cellCenter(n);
        if (Math.hypot(p.x - x, p.z - z) <= GUESTS.viewPath) return true;
      }
    }
    return false;
  }

  return {
    group,
    gate,
    get version() {
      return version;
    },
    get reach() {
      return reach;
    },
    paths,
    lookouts,
    isLookout: (c: Cell) => lookouts.has(cellKey(c)),
    // 歩けるマス（ゲートからつながった道と観察台）のとなり
    walkNeighbors(c: Cell): Cell[] {
      if (lookouts.has(cellKey(c))) {
        return NEAR4.map(([di, dj]) => ({ i: c.i + di, j: c.j + dj })).filter((n) => paths.has(cellKey(n)));
      }
      return NEAR4.map(([di, dj]) => ({ i: c.i + di, j: c.j + dj })).filter((n) => reach.has(cellKey(n)));
    },
    // ゲートとつながった道のマスの数（来る人数・いられる人数に使う）
    connectedPaths(): number {
      let n = 0;
      for (const k of reach.keys()) if (paths.has(k)) n++;
      return n;
    },
    connectedLookouts(): number {
      let n = 0;
      for (const k of reach.keys()) if (lookouts.has(k)) n++;
      return n;
    },
    canSeeFromPark,
    pathProblem,
    lookoutProblem,
    addPath(c: Cell) {
      addPath(c);
      rebuildPathMesh();
      changed();
    },
    addLookout(c: Cell) {
      addLookout(c);
      changed();
    },
    // (c) の道か観察台を取り除く。取り除いたもの（"path" | "lookout"）か、取り除けない理由
    remove(c: Cell): "path" | "lookout" | string {
      const k = cellKey(c);
      if (lookouts.has(k)) {
        lookouts.delete(k);
        const m = lookoutModels.get(k)!;
        group.remove(m);
        lookoutModels.delete(k);
        changed();
        return "lookout";
      }
      if (!paths.has(k)) return "ここには道も観察台も無い";
      if (PROTECTED.has(k)) return "入口のすぐ前の道は取り除けない（お客さんが入れなくなるため）";
      paths.delete(k);
      rebuildPathMesh();
      changed();
      return "path";
    },
    // 保存から組み立てる（ゲートとすぐ前の道は、いつも入れる）
    load(pathKeys: string[], lookoutKeys: string[]) {
      paths.clear();
      for (const k of lookouts) group.remove(lookoutModels.get(k)!);
      lookouts.clear();
      lookoutModels.clear();
      for (const c of [GATE, START_PATH[1], ...pathKeys.map(parseKey)]) if (inMap(c) && !isWaterCell(c)) addPath(c);
      for (const c of lookoutKeys.map(parseKey)) if (!lookoutProblem(c)) addLookout(c);
      rebuildPathMesh();
      changed();
    },
    setVisible(v: boolean) {
      group.visible = v;
    },
  };
}
