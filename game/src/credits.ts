// クレジット（使わせてもらっている道具と、そのライセンス）。道具の列の最後に「クレジット」のボタンを足し、押すと小さな枠を開く。
// 画面の隅に常に文字を出すと、スマホでは道具の列やパークに重なって邪魔になるため、ボタンにした。
//
// 書く理由（CLAUDE.md の「TRELLIS.2」の項）:
// - Three.js は MIT License。使うときは著作権の表示とライセンスを残す決まり（ビルドした JS の中にも残る）
// - 恐竜の3Dモデルは TRELLIS.2（Microsoft、MIT License）で作った。TRELLIS.2 は中で DINOv3（Meta）を使う。
//   DINOv3 License の「Built with DINOv3」の表示は、出力（3Dモデル）を配るだけなら要らないと読めるが、
//   費用はかからないので書いておく、と決めた（2026-10-18）

type Credit = { what: string; name: string; url: string; note: string };

const CREDITS: Credit[] = [
  {
    what: "恐竜の3Dモデル",
    name: "TRELLIS.2",
    url: "https://github.com/microsoft/TRELLIS.2",
    note: "Microsoft・MIT License。画像から3Dを作る AI。骨と動きは DINOVA が Blender で付けた",
  },
  {
    what: "（TRELLIS.2 の中で使われている部品）",
    name: "DINOv3",
    url: "https://github.com/facebookresearch/dinov3",
    note: "Meta・DINOv3 License",
  },
  {
    what: "3Dの表示",
    name: "three.js",
    url: "https://threejs.org/",
    note: "MIT License・Copyright © 2010-2026 three.js authors",
  },
  {
    // CC0 なので表示は要らないが、使った素材の出どころが分かるように書いておく（2026-11-01）
    what: "地面の写真の素材（三畳紀のフィールド）",
    name: "ambientCG",
    url: "https://ambientcg.com/",
    note: "CC0（Ground068・Ground080・Ground100・Ground103）",
  },
];

export function createCredits() {
  const dialog = document.createElement("dialog");
  dialog.id = "credits";
  dialog.setAttribute("aria-label", "クレジット");
  const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  dialog.innerHTML = `
    <h2>クレジット</h2>
    <ul>
      ${CREDITS.map(
        (c) => `<li><span class="cr-what">${esc(c.what)}</span>
          <a href="${esc(c.url)}" target="_blank" rel="noopener">${esc(c.name)}</a>
          <span class="cr-note">${esc(c.note)}</span></li>`,
      ).join("")}
    </ul>
    <p lang="en">3D models generated with TRELLIS.2 (Microsoft, MIT License), which uses DINOv3 (Meta).</p>
    <p>図鑑の文章の出典は、図鑑の各ページの下にある。恐竜の色は化石から分かっていないので想像。</p>
    <form method="dialog"><button>閉じる</button></form>`;
  document.body.appendChild(dialog);
  // 枠の外（暗い所）を押しても閉じる
  dialog.addEventListener("click", (e) => {
    if (e.target === dialog) dialog.close();
  });

  const button = document.createElement("button");
  button.type = "button";
  button.className = "credits-open";
  button.textContent = "クレジット";
  button.onclick = () => dialog.showModal();
  document.getElementById("toolbar")!.appendChild(button);
}
