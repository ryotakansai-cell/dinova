# 図鑑（2026-10-18 に作った）

DINOVA の売りの中心「研究に忠実な図鑑」の最初の版。今はトリケラトプスとティラノサウルスの2種。

## できること

- 画面下の道具の列に「📖 図鑑」のボタン。押すと図鑑が開く（もう一度押すか、✕・Esc で閉じる）
- 一覧: 種ごとのカード（3Dモデルから作った小さな絵・名前・草食／肉食・体長）と、「恐竜は本当によみがえる？」（DNA が残らない理由）
- 解説: 名前（日本語・英語・学名）、ひとこと、**回して見られる3Dモデル**（ゆっくり自動で回る。ドラッグで回す・ホイールやピンチで近づける。Idle の動きを再生）、
  かんたんデータ（名前の意味・時代・すんでいた所・体長・体重）、すんでいた環境（気温・植物・水）、食べ物、
  研究で分かっていること／研究が分かれていること／まだ分かっていないこと／DINOVA の復元で決めたこと、出典の一覧
- 文のうしろに出典の小さなリンク（例: 「Bell ら 2017」）。押すと論文や博物館のページが開く
- **パークで「見る」のときに恐竜をクリックすると、その種の解説が開く**。ドラッグでカメラを動かしたとき（押して離すまでに6ピクセルより動いたとき）は開かない
- 置き方: PC の幅では右側のパネル（幅460px。パークは見えたままで、道具の列は左側の真ん中に寄る）。641px より狭い幅（スマホ）では画面いっぱい

## ファイル

| ファイル | 役割 |
| --- | --- |
| `game/src/data/sources.ts` | 出典（論文・博物館）。id で参照する |
| `game/src/data/habitats.ts` | すんでいた環境（地層ごと）。今はヘル・クリーク層だけ。ゲームで使う条件（気温・植物・水）も持つ |
| `game/src/data/species.ts` | 恐竜のデータ。種を増やすときはここに1つ足す |
| `game/src/zukan/zukan.ts` | 図鑑の画面（一覧・解説・ボタン） |
| `game/src/zukan/viewer.ts` | 図鑑の中の3Dの表示（パークとは別の描画を1つ作って使い回す。閉じている間は止める） |
| `game/src/zukan/zukan.css` | 図鑑の見た目 |

`main.ts` と `ui.ts` の変更は最小限: `createZukan()` を呼ぶこと、恐竜をクリックしたら `zukan.open(種の id)` を呼ぶこと、「見る」のヒントに1行足したこと。

## データの形

```ts
type Fact = { text: string; sources: SourceId[] };        // 文1つと根拠。出典の無い文（「分かっていない」など）は []
type Range = { min: number; max: number; sources: SourceId[] }; // 体重 5〜9トンのように幅で持つ

type SpeciesInfo = {
  id: string;            // パークの恐竜（dinos.ts の SpeciesId）と同じ文字
  name: { ja; en; scientific; meaning: Fact };
  summary: string;       // ひとこと
  diet: "herbivore" | "carnivore";
  eraMa: Range;          // 何百万年前（Ma）
  habitat: HabitatId;    // habitats.ts の id
  lengthM: Range; weightT: Range;
  food: Fact[]; known: Fact[]; debated: Fact[]; unknown: Fact[]; dinova: Fact[];
  needs: { food: { plants: PlantKind[] } | { prey: string[] } }; // ゲームの「生態に合わないと育たない」用（まだ使っていない）
  model?: { url: string; clip: string };                          // 3Dモデルと、図鑑で再生する動き
};
```

- **出典の id は型で確かめる**: `SOURCES` を `as const satisfies Record<string, Source>` で書き、`keyof typeof SOURCES` を `SourceId` にした。
  存在しない出典の id を書くと `npm run build` で止まる（C# の enum に近い使い方）
- **環境は種と分けた**: 同じ地層の恐竜は同じ環境にすんでいたので、種ごとに書かない。
  ゲームの条件（`conditions`: 年の平均気温の範囲・植物・水）は、文とは別のデータとして持つ
- **ゲーム用の条件は図鑑の文と分けた**: 何を食べたかは研究で分からない所が多い（トリケラトプスはおなかの中身の化石が無い）。
  `needs` はゲームの目安で、図鑑の文（研究の話）とは混ぜない
- 種を増やす手順: `species.ts` に1つ足す → 足りない出典を `sources.ts` に、ちがう地層なら `habitats.ts` に足す →
  3Dモデルがあれば `public/models/` に置いて `model` を書く（無ければ `model` を書かない。3Dの表示が出ないだけ）
- 多言語: 今は文が日本語だけ（名前だけ英語・学名あり）。英語版を作るときは、`text: string` を `{ ja: string; en: string }` にするか、
  言語ごとにファイルを分けるかを決める必要がある

## 書き方の決まり

- 文は子どもも読むので短くする。「〜と考えられている」「決着していない」を使い、分かっていないことを言い切らない
- 事実の文には必ず出典を付ける。研究が分かれている所は「研究が分かれていること」に両方の研究を並べる
- CLAUDE.md にある DINOVA の復元の方針（唇・鱗・姿勢・色・寝方）は「DINOVA の復元で決めたこと」に書く。色は想像と書く

## 調べた出典（2026-10-18）

論文は全部 Crossref（論文の登録の公式データベース）の API で、DOI から題名・著者・年を確かめた。博物館のページは中身を読んで確かめた。

| 何に使ったか | 出典 | 分かったこと |
| --- | --- | --- |
| トリケラトプスの大きさ・時代・名前 | [ロンドン自然史博物館 Dino Directory](https://www.nhm.ac.uk/discover/dino-directory/triceratops.html) | 約9m・約10トン・約6,800万〜6,600万年前・「3本の角のある顔」・植物を食べる |
| ティラノの大きさ・時代・名前・歯 | [ロンドン自然史博物館 Dino Directory](https://www.nhm.ac.uk/discover/dino-directory/tyrannosaurus.html) | 約12m（大きいものは13m近く）・5〜7トン（大きいものは8トンより重い）・「暴君のトカゲ」・歯は60本・狩りも死体あさりもした |
| SUE | [Field Museum](https://www.fieldmuseum.org/blog/how-well-do-you-know-sue) | 40.5フィート（約12.3m）・約9トン・28歳で死んだ・骨の90% |
| 角で戦った | Farke ら 2009, PLoS ONE（10.1371/journal.pone.0004252） | えりかざりの骨（鱗状骨）のけがが、セントロサウルスより有意に多い |
| 前足の形（分かれている） | Paul & Christiansen 2000, Paleobiology／Thompson & Holmes 2007, Palaeontologia Electronica | サイのように体の下に下ろす説／真下でも横に張り出すのでもない中間で、ひじを曲げる説 |
| 食べる高さ | Mallon ら 2013, BMC Ecology（10.1186/1472-6785-13-14） | ダイナソーパーク層の草食恐竜の多くは約1mより低い所を食べた。角竜はよろいの恐竜より少し高い所まで（トリケラトプスとは別の地層の研究なので「近い仲間」と書いた） |
| トロサウルス（分かれている） | Scannella & Horner 2010, JVP／Longrich & Field 2012, PLoS ONE | トロサウルスは年を取ったトリケラトプス説／別の恐竜説 |
| トリケラトプスの皮膚 | [Smithsonian Magazine 2012](https://www.smithsonianmag.com/science-nature/triceratops-wasnt-toxic-53573135/) | 皮膚の跡のある化石（Houston の博物館の「Lane」）は、2012年の時点で論文になっていない。しっぽの「毛」も本物か不明 |
| ティラノの歯の跡 | Erickson & Olson 1996, JVP | トリケラトプスの腰の骨にティラノの歯の跡 |
| 生きた恐竜をおそった | DePalma ら 2013, PNAS（10.1073/pnas.1216534110） | エドモントサウルスのしっぽに、ティラノの歯がささったまま治った跡 |
| 成長 | Erickson ら 2004, Nature（10.1038/nature02699） | いちばん速いとき1日約2.1kg、約20年で大人、長くて28年 |
| 皮膚（鱗） | Bell ら 2017, Biology Letters | 首・腰・しっぽの皮膚の跡は鱗。ただし体の一部だけ |
| 羽毛（分かれている） | Xu ら 2012, Nature | 近い仲間のユウティラヌスには羽毛があった |
| 唇（分かれている） | Cullen ら 2023, Science | 口を閉じると歯が隠れたのがいちばんありそう。反対の研究者もいる（Carr ら。報道で確認） |
| 速さ | Hutchinson & Garcia 2002, Nature／van Bijlert ら 2021, Royal Society Open Science | 速くは走れない／好んで歩く速さは秒速1.28m（0.80〜1.64） |
| 指の数 | [Smithsonian Magazine 2011](https://www.smithsonianmag.com/science-nature/how-tyrannosaurus-lost-a-finger-165824277/) | 指は2本。ティラノの完全な前足は1989年に見つかった |
| 前足の使い道（仮説） | Padian 2022, Acta Palaeontologica Polonica | 群れで食べるとき、仲間のあごにかまれないよう短くなった、という仮説 |
| 環境 | [ノースダコタ州 地質調査所のポスター](https://www.dmr.nd.gov/ndfossil/Poster/hellcreek/pdf/Hell_Creek.pdf) | 海に近い低地の三角州。森・池・沼。トリケラトプスとティラノがいた |
| 植物 | Nichols 2002（GSA Special Paper 361）／Arens & Allen 2014（GSA Special Paper 503） | 花粉・胞子では花の咲く植物67・裸子植物8・シダの仲間19種類。ある1か所の葉では花の咲く植物が17種類中13、針葉樹とイチョウは少ない |
| 気温 | Arens & Allen 2014／Gray ら 2018（Goldschmidt の要旨）／Wilf ら 2003, PNAS | 葉の形から約7〜11℃（CLAMP という方法で11〜12℃±2）。ガーという魚の鱗から13℃→23℃（白亜紀の終わりのころに暖かくなった時期） |
| DNA | Allentoft ら 2012, Proc. R. Soc. B | モアの骨の DNA の半減期は約521年。-5℃でも680万年ほどで全部こわれるという計算（Scientific American の記事で確認） |

## 確かめたこと（2026-10-18。アプリのブラウザのペイン）

- PC の幅（1280×720）: 図鑑を開く → 一覧に2種の小さな絵が出る → 選ぶと解説と3Dの表示（自動で回り、Idle の動き）→ 「← 一覧」で戻る → ✕ で閉じる
- スマホの幅（375×812）: 図鑑が画面いっぱいになる。横にはみ出さない（中身の幅 375px ＝ 画面の幅）。3Dの表示は 343×257
- パークのティラノを本物のクリックで押す → ティラノの解説が開く。3体とも JS からのクリックでも正しい種が開いた
- コンソールにエラーなし。`npm run build` が通る（500kB を超えるという警告は、Three.js の大きさによるもの）

## 残っていること・気づいたこと

- **今のティラノの3Dモデルは、歯のある古い参考画像から作ったもの**（CLAUDE.md の記録どおり）。図鑑では「唇で歯が隠れる形にした」と書いているが、
  モデルの口の線には歯の白い点が見える。モデルを作り直せば合う
- **ゲームのティラノの歩く速さ（2.5m/秒）は、研究の推定（好んで歩く速さ 1.28m/秒）の約2倍**。今の速さは、足がすべらないように動きから計算した値。
  研究に合わせるなら、歩く動きをゆっくりにする（1歩を長くする）か、振り幅を小さくする必要がある
- トリケラトプスのくちばしは、出典を確かめられなかったので図鑑の文に入れていない（3Dモデルにはある）
- トリケラトプスの皮膚の化石「Lane」が 2012年より後に論文になったかは未確認
- 体長はロンドン自然史博物館の数字（トリケラトプス 約9m）で、パークのモデルの大きさ（8m）とはちがう
- 一覧の小さな絵は、開くたびに3Dから描く（最初の1回だけ。2回目からは覚えておく）。種が増えて重くなったら、絵のファイルにする
