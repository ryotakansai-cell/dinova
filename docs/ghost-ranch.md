# 三畳紀のフィールド: ゴースト・ランチ（2026-11-01 下調べ）

物語の旅は三畳紀から始まる（`docs/scenario.md`）。第1話の候補「1か所に千頭のコエロフィシス」の場所、
ニューメキシコ州ゴースト・ランチのコエロフィシスの化石の掘り場（ホイッテイカー・クオリー）を、2つ目のフィールドにする前の下調べ。
**まだ何も作っていない。** 調べたのは Claude（検索。論文の本文はほとんど読んでいない）。「要確認」は、作る前に一次資料で確かめる。

## 年代: 研究が分かれている

- 化石の掘り場の地層は、チンル層群のいちばん上の**ロック・ポイント層**とされることが多い（オウル・ロック層とする説もある）
- 背骨のある動物の化石からは「アパッチアン」という時期（ノーリアン期の終わり〜レーティアン期）とされる。
  ワニに似たフィトサウルスの仲間 *Redondasaurus* がこの時期の目印（Heckert ら 2008 の要旨）
- 磁気の記録からレーティアン期（または次のジュラ紀の初め）とする研究と、**ノーリアン期だとする研究**（Lucas ら。ニューメキシコ地質学会の要旨）がある
- 図鑑は今、Bugos & McDavid 2024 にならってレーティアン期（2億570万〜2億140万年前）にしている（`game/src/data/habitats.ts`）。
  フィールドも同じにするなら、図鑑に「ノーリアン期とする研究もある」と書く（もう書いてある）

**フィールドの決まり（期でくくる）との関係**: プラテオサウルス（トロッシンゲン）はノーリアン期なので、レーティアン期のフィールドには入らない。
今の種で入れられるのはコエロフィシスだけになる。第1話はコエロフィシスが主役なので困らないが、ほかの生き物を足す必要がある（下の表）。

## 環境

- ロック・ポイント層: 赤茶色や灰色がかった赤の、塊のような泥岩（シルト岩）と細かい砂岩。厚さ最大 70m（Wikipedia「Rock Point Formation」。要確認）
- **風で運ばれた砂丘と砂の原（砂床）が主で、細い川の跡と、風で積もった細かい土（レス）が少し**（チンル層の土壌の化石の研究。ResearchGate「Deposystems, Paleosols, and Climatic Variability…」。著者と年は要確認）
- 気候: チンル層の初めは熱帯の雨季のある気候で、**上（新しい時代）ほど乾いていき、半乾燥**になった。雨は季節で大きく変わる（同上・ユタ州リスボン・バレーの研究）
- 化石の掘り場そのものは、氾濫原の使われなくなった川の跡で、死体は川で運ばれてきた（Schwartz & Gillette 1994。図鑑にもう書いてある）

→ **見た目の方向: 赤い砂と泥の、乾いた季節のある平原。** 川や池のまわりだけ緑が濃く、そこから離れると植物はまばら。
今の白亜紀の終わりの「どこまでも緑の湿った低地」とは、はっきり違う景色になる。

- 今のゴースト・ランチの赤や黄色の崖（ジョージア・オキーフが描いた景色）は、三畳紀より後の地層もふくめて、のちにけずられてできたもの。
  **三畳紀の景色に、今の崖を使わない。** 現代の発掘の場面（プロローグ）には使える

## 植物: ゴースト・ランチだけの記録は少ない

ロック・ポイント層から植物の化石（葉と木）が出ることは書かれているが、種の一覧は見つけられなかった。
チンル層の植物の記録は、もっと古く湿った時代の所（化石の森国立公園など。ノーリアン期）が中心。下はチンル層全体の植物で、ゴースト・ランチの時代にあったかは要確認。

| 仲間 | 例 | 出典（要確認） |
| --- | --- | --- |
| トクサ（大きなもの） | *Neocalamites*・*Equisetites* | 化石の森の植物の一覧（Ash 1989 など） |
| 針葉樹 | *Agathoxylon*（化石の木。ナンヨウスギに近い）・*Pelourdea* | 化石の森の一覧・ニューメキシコの高地の植物（1998） |
| シダ | *Phlebopteris*・*Cynepteris* | 化石の森 |
| ベネチテス類（ソテツに似た、絶えた仲間） | 葉が多く見つかる | UCMP |
| ソテツ・イチョウの仲間 | | チンル層の植物の年代の研究 |

- **花の咲く植物と草は無い**（どの資料も同じ）
- アメリカ南西部の三畳紀後期の植物の化石は、ほとんどが湿った所の植物（1998 の高地の植物の論文の要旨）。乾いた所の植物は分かっていないことが多い
- → 作るなら「川のそば: トクサとシダが密」「少し離れて: 針葉樹がまばら」「乾いた所: ほぼ裸の赤い地面に、低い植物が少し」。
  乾いた所の植物は「分かっていない」と図鑑に書く

## いっしょにいた生き物（ホイッテイカー・クオリー）

| 生き物 | どんなもの | 出典 |
| --- | --- | --- |
| コエロフィシス | ほとんどがこれ（千頭以上） | Schwartz & Gillette 1994 |
| *Effigia okeeffeae* | 恐竜に似た二足の体で、歯の無いくちばし。でも**ワニの側の仲間**（シュヴォサウルスの仲間）。1940年代に掘った石の塊の中から、2004年ごろに見つかった | Nesbitt & Norell 2006・AMNH |
| *Hesperosuchus* の仲間 | 細い足の、陸を走るワニの遠い親せき（ワニ形類） | Clark ら 2001 |
| *Vancleavea* | 体をよろいのようなうろこでおおった、変わった爬虫類 | 2006 の学会の要旨（くわしくは要確認） |
| ドレパノサウルスの仲間 | 木に登る小さな爬虫類（肩の骨） | 2002 JVP |
| *Whitakersaurus* | ムカシトカゲの仲間 | Heckert ら 2008 |
| フィトサウルス | ワニに似た、水辺の大きな爬虫類 | 掘り場からの記録あり（種は要確認） |
| シーラカンス・レッドフィールディウスの仲間 | 魚 | 2006 の学会の要旨 |

- 第1話の「共食い」の話とつながる: コエロフィシスのおなかの骨は、のちにワニ形類の骨と分かった（Nesbitt ら 2006。`docs/scenario.md`。要確認）。
  そのワニ形類（*Hesperosuchus* の仲間）がフィールドを歩いていれば、遊ぶ人が「正体」を自分の目で見られる
- *Effigia* は「恐竜にそっくりなのに恐竜ではない」。子どもにも分かりやすい学びになる
- 恐竜はまだ少なく、ワニの側の仲間が多い時代だった、という景色そのものが三畳紀らしさになる

## 前の返事で確かめると言ったこと: ヘル・クリーク層の植物

- **葉の化石の種の約9割が、花の咲く植物（被子植物）**（Johnson 2002 の分け方を使ったあとの研究。アメリカ地質学会の要旨 2002・2006・2024）。
  残りは針葉樹（メタセコイア・ヌマスギの仲間・ナンヨウスギの仲間）・ソテツの仲間（*Nilssoniocladus*）・イチョウ・シダ・トクサ・コケ
- 場所によっては針葉樹とまざった森もあった（2022 の要旨）
- **今の白亜紀の終わりのフィールドは、針葉樹・シダ・ソテツだけで、花の咲く木が無い。** 研究とずれている（`docs/todo.md` の「直したいところ」に足した）

## 今のコードで、時代ごとに差し替えが要る所

フィールドは今、白亜紀の終わり1つを前提に書いてある。

- `world/land.ts`: 地形の数式（波・川・池）と地面の色（コケ・シダ・土・泥…）が定数。地形は Worker（`terrain-worker.ts`）でも同じものを使う
- `flora.ts`: 植物の種類（針葉樹・ソテツ・岩・シダ）が Flora の中に固定。種類の名前は `genki.ts`・`genki-view.ts`・`craft/`・`data/species.ts`・`data/habitats.ts`・`main.ts` も使う
- → まず「フィールドの決め（地形の数字・地面の色・植物の種類と生える所）」を1つのデータにまとめ、白亜紀の終わりをその1つ目にする。
  見た目が変わらないことを確かめてから、三畳紀の2つ目を足す。地面の写真の素材（CC0）も、このデータに入れる

## 作ったこと（2026-11-01。最初の版）

オーナー「いろんなフィールドを作りたいから、ヘル・クリーク層は残しつつ、三畳紀のフィールドを作ろう。物語は昔から白亜紀後期へ」。

- **フィールドを差し替えられる作りにした。** 大地の見た目は `game/src/world/fields.ts`（地面の色・水辺の緑・森の濃さと幅のゆらぎ・沼の少なさ・植物の生え方）、
  放せる生き物は `game/src/data/field.ts`（期でくくる。`rhaetian` を足した）。名前（id）は両方で同じ
  - 地形の数式（川・丘・池の形）は全部のフィールドで同じ。地形を作る Worker には、塊を頼むたびにフィールドの名前を渡す（Worker は URL も保存も読めないため）
  - **白亜紀の終わりは前と同じ見た目のまま。** 前の `land.ts`（git の HEAD）と今のものを esbuild で並べて、4万か所の高さ・地面の色・森の濃さをくらべ、差は 0
- 選び方: ☰ メニューの「フィールド」（ブラウザに保存して読み込み直す）か、URL の `?field=rhaetian`。経営のパークはフィールドごとに別に保存する（`dinova.manage.v1.rhaetian`）
- 三畳紀の終わり（レーティアン期）の見た目: 赤茶色のシルトと砂の地面、丘の上は明るい砂、水の縁から 25m ほど（場所でゆらす）がトクサやシダの緑、
  森は水辺とところどころの林だけ、沼は少なめ。針葉樹は森だけ、ソテツの形（ソテツとベネチテス類の代わり）は少し、シダは水辺に集まる
- 放せる生き物: 今の図鑑ではコエロフィシスだけ（プテラノドンも出ない）。「自由に作る」は柵を置かず、コエロフィシス4頭
- 時間帯の空と光は、白亜紀と同じ

### つまずいたこと

- 池のまわりの緑が、きれいな円の帯になって作り物に見えた。原因は水辺の緑ではなく、**水辺の森の暗さ（`forestAt`）が水の縁からの距離だけで決まる**こと。
  森の幅を、池より短い波（16m）でゆらした（`forest.wobble`。白亜紀の終わりは 0 のまま）
- **経営モードで、JS から試しに恐竜を置くと、パークのセーブに入る**（ページを閉じるときにも書き込む）。アプリの中のブラウザのセーブに、試しの恐竜とそのぶんのお金が入った。
  確かめ終わったら、`Storage.prototype.setItem` を空にしてからセーブを消し、開き直して戻した。次からは「自由に作る」で試すか、終わったら同じように戻す

## 三畳紀の植物（2026-11-01）

`world/fields.ts` の `plants: "chinle"` のフィールドだけ、植物の形と葉の絵を変える（`flora.ts`）。白亜紀の終わりは前のまま。

| 植物 | 研究で分かること | ゲームの形 |
| --- | --- | --- |
| 針葉樹（化石の木 *Agathoxylon*。前の名前 *Araucarioxylon arizonicum*） | いちばん太い幹は根元 約3m で、高さ 約59m と推定。まっすぐな1本の幹で、枝は根元からてっぺんまで不規則につく。今のナンヨウスギにはあまり似ていない。**葉は分かっていない**（幹といっしょに見つかる葉が無い）（Ash & Creber 2000, Palaeontology） | 高さ 20〜38m・横幅は高さの 0.55〜0.85 倍の細長い木。枝の高さ・長さ・向きをばらつかせ、下の方はまばら。葉はチンル層に多い錐のような葉（*Pagiophyllum*）の枝にした |
| 大きなトクサ（*Neocalamites*・*Equisetites*） | チンル層のトクサの茎は太さ 7〜16mm（*Equisetocaulis*。化石の森、ノーリアン期）。高さの記録は見つけていない | 新しい種類「トクサ」。水際に密に生える株（茎 11本）。高さ 1〜2.4m（今の大きなトクサくらい。推定）。節ごとに細い葉が輪のようにつき、先に穂 |
| シダ・ソテツ | （前と同じ） | 前と同じ形。ソテツの形は、チンル層のソテツとベネチテス類の代わり |
| 岩 | ロック・ポイント層は赤茶色の砂岩とシルト岩 | 赤茶色にし、上の緑（コケ）を薄くした |

- 遠くの針葉樹の絵（1枚の板）も、細長く茂みが不規則な形にした
- トクサは、まだ「植える」道具に入れていない（食べる恐竜もまだいない）。区画の植物の数にも数えない
- 重さ: 斜め上から見て1フレーム 約1.1ms（手元の 3060 Ti。描画命令 102回・約68万三角形）

### つまずいたこと（植物）

- 最初の針葉樹（枝 26本・短い枝）は、まばらで枯れ木や竹のように見えた → 枝 40本・長さ約1.3倍・板の幅を広げた
- トクサの茎を十字の板にするのに、葉の板（`frond`）のひねりを使うと、ほぼ垂直の茎では板の幅がつぶれる（横の向きを上へ回すと、茎と同じ向きになるため）。
  茎の軸に直角な2方向へ板を張る `stemCard` を作った

### まだのこと（次の手）

- 針葉樹の枝は、近くで見ると平たい羽のような形。枝ぶりをもっと立体にする余地がある
- ベネチテス類の形（今はソテツの形で代用）
- 地面の写真の素材（CC0）。赤い砂・ひび割れた泥・砂岩
- いっしょにいた生き物（*Effigia*・*Hesperosuchus* の仲間・フィトサウルスなど）の3Dモデル
- 灰色でてっぺんがコケの緑の岩が、赤い地面の上で浮いて見える。岩の色もフィールドごとにする
- 経営モードの発掘場は、どのフィールドでも同じ（川岸の崖）

## いっしょにいた生き物の3Dモデル（2026-11-01 準備）

作り方は `docs/3d-models.md`（Gemini で参考画像 → TRELLIS.2 → Blender）。参考画像はオーナーが Gemini で作る。

### 選んだ順番（Claude の案）

1. **ワニの遠い親せき（*Hesperosuchus agilis*）**: 第1話「共食い？」の答えそのもの。コエロフィシスのおなかの中の骨は、
   子どものコエロフィシスではなく、初期のワニ形類の骨だった（太ももの骨の形と、骨の中の組織が *Hesperosuchus* と合う。Nesbitt ら 2006, Biology Letters）
2. ***Effigia okeeffeae***: 恐竜そっくりなのに、ワニの側の仲間（Nesbitt & Norell 2006）。「似ているのに仲間ではない（収れん）」の学び

### 研究で分かること（見た目のチェック）

*Hesperosuchus agilis*
- 小さく身軽な4本足。足は体の真下にまっすぐ（今のワニのように横へ張り出さない）、つま先で立つ（Wikipedia の Description。Clark ら 2000 などを引く）
- 後ろ足は大きく強く、前足は小さく細い。指は5本。しっぽはしっかりしていて、体の釣り合いをとる
- 背中に、少し重なる四角い鱗板（骨の板）が2列。首の後ろから大きくなり、胴から先は背骨1つに1対。板にはまっすぐな稜
- 頭は高く幅のせまい三角形で、口先へ細くなる（今のワニより獣脚類に近い形）。歯は笹の葉の形でふちがぎざぎざ。唇で隠れていた、という考えもある
- 大きさ: ジャッカルくらい（Margulis-Ohnuma ら 2026 の報道）。体長の数字は確かめられていない
- **2026年の新しい研究**: ゴースト・ランチで1948年に掘られた、2頭のワニの親せきが入った石を CT で調べ直し、口先の短い方を新しい属 *Eosphorosuchus lacrimosa* にした
  （Margulis-Ohnuma ら 2026, Proceedings of the Royal Society B。ScienceDaily の記事で確かめた。論文の本文は読んでいない）。
  「2頭とも *Hesperosuchus* と思われていた」。恐竜ニュースや図鑑の「最近分かったこと」に使える

*Effigia okeeffeae*
- 二足で歩く。首が長く、歯の無いくちばしの頭（上あごの前の骨に歯が無く、角質のくちばしがあったかもしれない。Nesbitt 2007 の要旨）
- 前足は小さく、体を支えない（紹介記事。要確認）
- 食べ物: やわらかい植物を食べた草食、という考えが今の主流。ダチョウのようについばんだ説は、頭の骨の強さの計算から疑われている（Wikipedia）
- 大きさ: 約2m とする紹介が多い。論文の数字は確かめられていない
- **鱗板（骨の板）があったかは、資料が食い違う**。目立つ鱗板は付けず、図鑑に「分かっていない」と書く

色はどちらも分かっていない。赤い砂と泥の半乾燥の平原（`docs/ghost-ranch.md` の「環境」）なので、砂色・赤茶・オリーブの、背中が濃くお腹が淡い形が理にかなう。
コエロフィシス（明るい黄土色に赤茶のしま）と見分けられる色にする。

### Gemini への頼み方（新しい会話・英語）

*Hesperosuchus*（2×2 の色違い）:
> Photorealistic 3D render like a museum scientific model of Hesperosuchus agilis, a small Late Triassic crocodile relative (an early crocodylomorph), about the size of a jackal. Slender and lightly built. It walks on four legs held straight under the body, NOT sprawled sideways like a modern crocodile, standing on its toes. Hind legs long and strong, front legs shorter and thinner, five fingers. Tall, narrow, triangular skull that tapers to a narrower snout. Mouth closed, lips cover the teeth, no teeth visible. Two rows of small, square, slightly overlapping bony armor plates with a low ridge run along the neck, back and tail. Long tail held off the ground. Scaly skin, no feathers. Exact side view, head on the left, full body visible, legs slightly apart, plain light grey background, soft studio lighting, NO outlines, NO ink lines. Show 4 color variations in a 2x2 grid, all with a darker back and paler belly, suited to a dry red-sand floodplain: (1) sandy beige with dark brown blotches, (2) reddish brown with faint dark bands, (3) olive grey with speckles, (4) dusty tan with a dark stripe along each side.

*Effigia*（2×2 の色違い）:
> Photorealistic 3D render like a museum scientific model of Effigia okeeffeae, a Late Triassic reptile that looks like an ostrich dinosaur but is a crocodile relative, about 2 meters long. It walks on two long hind legs held straight under the body. Very small, short arms that do not touch the ground. Long slender neck. Small head with large eyes and a toothless horny beak, no teeth at all. Long tail held straight back, off the ground. Scaly skin, no feathers, no large armor plates. Exact side view, head on the left, full body visible, legs slightly apart, plain light grey background, soft studio lighting, NO outlines, NO ink lines. Show 4 color variations in a 2x2 grid, all with a darker back and paler belly, suited to a dry red-sand floodplain: (1) warm grey with rust-colored neck, (2) pale ochre with brown spots, (3) reddish brown with a cream throat, (4) olive tan with thin dark stripes.

選んだら、前の種と同じく、その1枚を切り出して新しい会話に添付し、「Recreate this exact … as ONE single image (not a grid)」で1枚にしてもらう（`docs/morrison.md`）。

### 作ったこと（2026-11-01。Claude が Chrome の拡張で Gemini を操作）

上の2つの文で 2×2 を1回ずつ。4つとも研究のチェックを通った（Hesperosuchus: 足が体の真下・前足が細い・背中の骨の板・口を閉じる。Effigia: 二足・腕が地面につかない・くちばし・骨の板なし）。
Claude の推しは Hesperosuchus 2（赤茶）・Effigia 1（灰色に赤さびの首）だったが、**オーナーが選んだのは Hesperosuchus 3（オリーブ灰色に斑点）・Effigia 3（赤茶にクリームののど）**
（Hesperosuchus はワニのように水辺の緑で待ちぶせ、Effigia は赤い地面に溶けて、のどの色は仲間への合図、と説明できる）。

今回は、切り出して新しい会話に添付せず、**同じ会話のまま「Recreate variation (3) … as ONE single image (not a grid, no text, no labels, no numbers)」と頼んだら、1回で1枚になった**（2×2 を引きずらなかった）。

- Effigia: 1回でチェックを全部通った
- Hesperosuchus: 1回目は **前足が宙に浮いて指がぶら下がった（二足の姿勢）** のと、**口の線に歯が見えた**。1つずつ直してもらった:
  - 「Change only one thing: it is a four-legged walker, so BOTH front legs must stand on the ground. …」→ 4本とも地面に
  - 「Change only one thing: the mouth is fully closed and covered by scaly lips like a lizard, so NO teeth at all are visible …」→ 歯が消えた

**できた参考画像**: `references/hesperosuchus-ref-v1.jpg`・`references/effigia-ref-v1.jpg`（2752×1536・各 約2.2MB）。
Gemini の「フルサイズの画像をダウンロード」で落とした（オーナーの許可をもらって。保存は `.jfif` だったので名前を変えた。中身は JPEG）。
### 3Dにした（2026-11-01）

| 段階 | Hesperosuchus | Effigia |
| --- | --- | --- |
| 背景を消す（rembg） | 体の範囲 (84, 336)〜(2711, 1446) | (241, 128)〜(2710, 1451) |
| TRELLIS.2（seed 0・1024・30万面） | 65.5秒、面 297,424 | 65.0秒、面 289,605 |
| 2万面に減らす | 0.94MB（向きはそのまま。頭が -Y） | 0.93MB |
| 色の明るさ（モデル ÷ 参考画像） | 0.914（R 0.945・G 0.924・B 0.865） | 0.861（R 0.880・G 0.859・B 0.830） |

- 横・斜め・前から撮って確かめた（`models/trellis2/<種>/renders/`）。Hesperosuchus: 4本足が地面・前足はまっすぐ下・背中の骨の板の列・口を閉じる。
  Effigia: 二足・小さな腕は体の前で宙・くちばし・しっぽは地面につかない。前から見ても、体に厚みがあり足は左右に分かれる
- 色は参考画像より少し暗い。前の種と同じく、骨と動きを付けたあとに `tools/glb/texture_brightness.py` で明るくする
### 骨と動き・ゲームに入れた（2026-11-04）

種のファイル `tools/blender/species/effigia.py`（二足。`rig_biped.py`・biped_motions）・`hesperosuchus.py`（四足。`rig_quadruped.py`・hadrosaur_motions。ステゴサウルスと同じ形）。
骨の位置は、モデルを輪切りにして測った（作業用の Blender スクリプトで、y ごとの体の上下と、高さごとの左右の足のまとまりを出した）。

| | Effigia | Hesperosuchus |
| --- | --- | --- |
| 足の骨の長さ | 太もも・すね 0.118（左を測り、右のひざは余弦定理） | 太もも 0.095・すね 0.102（左右の平均。ひざは両方とも余弦定理） |
| 地面のチェック（最初） | 立ち姿で 0.024 沈む・水を飲む口先 0.079 | 歩き・立ち姿の沈み ほぼ 0・口先 0.030 |
| 直したこと | `STAND_RAISE = 0.024`・飲む角度を 胸22°・首40°・頭32° に | なし |
| 地面のチェック（最後） | Walk −0.002〜+0.016・Idle 0.000・Drink 口先 0.070（コエロフィシスとほぼ同じ）・LieDown の途中だけ −0.024・Sleep −0.006 | Walk −0.001・Idle −0.002・Drink 口先 0.030・Sleep −0.0095（たたんだ足の先。`SLEEP_DROP` を変えても変わらない） |
| 色（`texture_brightness.py --per-channel`） | 0.861 → 0.994 | 0.914 → 0.995 |
| ゲームの体長・速さ | 1.8m（AP通信 2006 の「約6フィート」）・0.54m/秒 | 1.2m（「ジャッカルくらい」からの目安）・0.34m/秒 |

- Hesperosuchus の後ろ足は、すねが長く前へ伸びる形で、輪切りの数字だけではひざの前後を決めにくかった。左右で同じ骨の長さにすると、
  測った足のまとまりの真ん中と 0.02 ほどで合った
- 動きの確認画像（`models/trellis2/<種>/preview/`）で、歩く・水を飲む・伏せる・眠るの形が崩れていないことを見た
- ゲーム（`game/src/`）: `dinos.ts` に2種、`walk.ts` に体の当たり判定、`data/species.ts` に図鑑、`data/sources.ts` に出典 6つ
  （Nesbitt & Norell 2006・Nesbitt 2007・Bestwick ら 2021・Clark ら 2000・Margulis-Ohnuma ら 2026・AP通信 2006。論文は Crossref で題名・著者・年を確かめた）
- **図鑑の「なかま」に「ワニの側の仲間（恐竜ではない）」を足した**（`Group` の `pseudosuchian`）
- **体重は2種とも、ヘスペロスクスは体長も、確かめられる数字が無い**。体重を「無くてもよい」項目にし、図鑑には「分かっていない」と出す。
  元気の食べ物の量（体重から計算する）は、ゲームの目安として、コエロフィシス（2m・27kg）から体長の3乗で見積もる（`genki.ts`）
- エフィギアの食べ物は「やわらかい植物」（Bestwick ら 2021）。ゲームではシダとソテツの形の植物を目安にした
- 「自由に作る」の三畳紀のフィールドの最初の生き物に、エフィギア2頭・ヘスペロスクス1頭を足した
- 確かめたこと（アプリの中のブラウザ）: 三畳紀のフィールドに7頭が出る・コンソールのエラーなし・3種を並べて形を見た・図鑑の解説と出典が出る

**本文を読んでいないもの**: Hesperosuchus の体の特徴（足の立て方・骨の板・歯の形）は Wikipedia（Clark ら 2000 などを引く）の説明で確かめ、Clark ら 2000 の本文は読んでいない。
「2本足と言われた根拠の骨は、のちに別の動物のもの」も Wikipedia の説明で、出典は付けていない

### 見た目の直し（2026-11-04。オーナーの感想から）

オーナーの感想: 「草とかもっときれいにならないかな（トクサはリアルできれい）」「砲台の上に草が生えているのがあらい」「木がきたなくてあらい」「遠目に見ると同じ風景が並んでいる」。

- **遠くの景色のくり返し**: 地面のまだら（`land.ts` の n1・n2）を sin の波で作っていたので、上から見ると斜めのしまが同じ間かくで並んでいた。
  なめらかな乱数の地図（fbm）に置き換え、しまは消えた（白亜紀のフィールドも同じ数式なので、両方とも変わった）
- **木**（三畳紀の針葉樹）: 枝の絵が「暗く塗りつぶした扇の上に短い葉」で、近くで見ると平たい魚の骨のようだった。
  うろこの葉でおおわれた、ひものような小枝が二度枝分かれする絵に描き直し（ふちを暗く・真ん中を明るく・先の若い所を黄緑に）、
  1本の枝を3枚の板（水平と左右に傾けた2枚）にして、近い形は枝先を少し上へ反らせた
- **「砲台」に見えたのはソテツ**: 太い円柱（根元 0.15・上 0.11）のてっぺんに葉が乗っていた。幹を上へすぼめ（0.13 → 0.075）、角を 7 → 10 に、
  葉を 14 → 20 枚にし、外の葉を幹の上の端より少し下から出して、てっぺんを葉で包んだ（白亜紀のフィールドのソテツも同じ形）
- 確かめたこと（アプリの中のブラウザ）: 上から見てしまが無い・ソテツと針葉樹を目の高さで見た・白亜紀のフィールドも崩れていない・エラーなし

**まだ足りないこと**: 「もっとリアルに」には、絵を手で描く今のやり方の限界がある。次の手の候補は、CC0 の写真の葉の素材（地面と同じ ambientCG など）や、
植物の3Dモデル（Poly Haven の CC0 のシダ・低木など）を使うこと。三畳紀に無かった植物（草・花の咲く植物）は使えないので、種類を選ぶ

### まだのこと（生き物）

- エフィギア（高さ約0.9m）はシダやトクサ（0.8〜2.4m）の中でほとんど隠れる。研究どおりの大きさだが、見つけにくければ考える
- 左上の「🦕 恐竜 7頭」は、恐竜でない生き物も数えている（言い方を「生き物」にするか）
- 図鑑の「ちがう時代の恐竜と一緒にしたら？」の文も「恐竜」と書く

## 地面の写真の素材（2026-11-01 候補）

ambientCG（CC0。作者の表示は要らず、ゲームに入れて配ってよい。https://docs.ambientcg.com/license/ ）から、見本を見比べて三畳紀の4つの使い道に選んだ。
色はフィールドの地面の色（`fields.ts` の ground）を掛け合わせて赤みを出すので、素材は「模様と凹凸」を主に見て選んだ。

| 使い道 | 素材 | 見た目 | 1K-JPG の zip |
| --- | --- | --- | --- |
| 平原の土（シルト） | Ground103 | きめの細かい茶色の土 | 9.6MB |
| 丘の上の砂（風で積もった砂） | Ground080 | 風の波もようの砂 | 6.9MB |
| 水辺の緑（コケ） | Ground068 | コケと、赤みのある土と石 | 10.1MB |
| 水際の泥 | Ground100 | 層になったぬれた泥（川底） | 6.1MB |

- 草が入った素材（Ground037 など）は、三畳紀に草が無いので使わない
- ゲームに入れるのは、色（Color）と凹凸（NormalGL）の2枚だけを 1024px の WebP にしたもの（`game/public/textures/ground/`。8枚で 1.9MB）。
  オーナーの許可をもらって zip を落とし（2026-11-01。合計 32.8MB、案内どおりの大きさ）、作業用フォルダで Pillow で WebP にした（zip はリポジトリに入れない）
- クレジットに ambientCG を足した（CC0 なので要らないが、出どころが分かるように）

### 貼り方（`game/src/ground-material.ts`）

- 地面の頂点ごとに、4つの素材の割合（土・砂・コケ・泥）を持たせる。割合は、地面の色を混ぜるのと同じ順番・同じ量で混ぜる（`land.ts` の `groundAt` に `layers` を渡す）ので、色と素材がずれない。
  計算は地形の Worker の中（`terrain-worker.ts`）
- 素材の色は、地面の色に「模様と明暗」として掛ける（素材の色 ÷ 素材の平均の色）。色あいはフィールドの地面の色が決めるので、素材の茶色が赤い地面を濁さない。
  平均の色は、作業用のスクリプトでリニアの色にして測った（`fields.ts` の `textures.avg`）
- 真上から投影（世界の x・z）。絵1枚 4m。くり返しを崩すため、2.7倍の大きさで 37度回したもう1枚を重ねる
- 凹凸の絵は、シェーダーの中で地面の向きから横・縦の向きを作って当てる（地形に接線が無いため）
- 素材のフィールドだけシェーダーを変える。**白亜紀の終わりは前と同じ**（地面の数式を、前の land.ts と4万か所くらべて差 0。素材も貼られない）

### 確かめたこと（アプリの中のブラウザ）

- 歩くモードの目の高さ: 素材なしは平らな茶色、素材ありは土の粒・小石・コケのまだら・凹凸が見える
- 斜め上から: 同じ模様のくり返しは目立たない
- 重さ: 1フレーム 約1.1ms で、素材の強さ 0 と同じ（手元の 3060 Ti）
- スマホの実機・性能の低いノートパソコンでは確かめていない（絵が 8枚ふえる。読み込みは 1.9MB）

## 決めたこと（2026-11-01 オーナー）

- 年代はレーティアン期（今の図鑑と同じ）で作った
- 三畳紀の生き物と、地面の写真の素材を進める（生き物の順番は上の「選んだ順番」が Claude の案）
- **経営モードは物語のゲームに入れない**（別のゲームにする。前からの決定）。これからは経営のための作業をしない。
  フィールドごとのセーブ（`dinova.manage.v1.rhaetian`）は作ってしまったが、今のコードを消すかは決めていない

## 出典（今回見たページ）

- [Heckert ら 2008, Palaeontology（*Whitakersaurus*）](https://onlinelibrary.wiley.com/doi/full/10.1111/j.1475-4983.2008.00786.x)
- [ニューメキシコ地質学会の要旨（ノーリアン期とする研究）](https://nmgs.nmt.edu/meeting/abstracts/view.cfm?aid=564)
- [Schwartz & Gillette 1994](https://www.researchgate.net/publication/272152866_Geology_and_taphonomy_of_the_Coelophysis_Quarry_Upper_Triassic_Chinle_Formation_Ghost_Ranch_New_Mexico)
- [Rock Point Formation（Wikipedia）](https://en.wikipedia.org/wiki/Rock_Point_Formation)
- [Deposystems, Paleosols, and Climatic Variability…（チンル層）](https://www.researchgate.net/publication/259841939_Deposystems_Paleosols_and_Climatic_Variability_in_a_Continental_System_The_Upper_Triassic_Chinle_Formation_Colorado_Plateau_USA)
- [Ash 1989（化石の森の植物）](https://www.npshistory.com/publications/cach/ash-1989.pdf)
- [Plant megafossil biostratigraphy, Chinle Group](https://www.researchgate.net/publication/280880438_PLANT_MEGAFOSSIL_BIOSTRATIGRAPHY_AND_BIOCHRONOLOGY_UPPER_TRIASSIC_CHINLE_GROUP_WESTERN_USA)
- [An Upper Triassic upland flora from north-central New Mexico（1998）](https://www.sciencedirect.com/science/article/abs/pii/S003466679800075X)
- [UCMP のチンル層のページ](https://ucmp.berkeley.edu/mesozoic/triassic/chinle.txt)
- [Effigia（Wikipedia）](https://en.wikipedia.org/wiki/Effigia)・[AMNH](https://www.amnh.org/science/papers/crocodile.php)
- [ホイッテイカー・クオリーの生き物（2006 の学会の要旨）](https://gsa.confex.com/gsa/2006AM/webprogram/Paper113973.html)
- [ドレパノサウルスの仲間の肩の骨（2002）](https://cactus.utahtech.edu/jharris/Drepanosaurid_Pec_Girdle.pdf)
- ヘル・クリーク層: [GSA 2002](https://gsa.confex.com/gsa/2002AM/webprogram/Paper46248.html)・[GSA 2006](https://gsa.confex.com/gsa/2006AM/webprogram/Paper116412.html)・[GSA 2022](https://gsa.confex.com/gsa/2022AM/webprogram/Paper383445.html)・[GSA 2024](https://gsa.confex.com/gsa/2024AM/webprogram/Paper400635.html)
