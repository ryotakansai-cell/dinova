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

## オーナーに決めてほしいこと

- レーティアン期（今の図鑑と同じ）でよいか
- フィールドに足す生き物の順番（Claude の案: *Effigia* → *Hesperosuchus* の仲間 → フィトサウルス。物語に要るものから）
- 地面の写真の素材（CC0）を、三畳紀から使い始めるか（白亜紀の終わりは今のままにして比べられる）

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
