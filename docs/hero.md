# 主人公のキャラクター（2026-11-04〜）

`docs/story.md` で決めたこと（2026-10-27・11-04）を、3Dモデルにする記録。今のアバター（`game/src/avatar.ts`。箱や球をコードで組んだ形。`docs/walk.md`）を置き換える。

## 決めてあること

- リアルではなく、愛嬌のあるキャラ。身長は 1.7m 前後（恐竜の大きさが比べて分かるように）
- 研究ノート・ハケ・調査用のベストをいつも持つ（後ろ姿でも古生物学者と分かるように）。しゃべらない
- AI の3D生成で作ってよい。既存のキャラ（マリオなど）に似ていないか1体ずつ確かめる
- 着せ替え（すがた）は残す。体と帽子・リュック・ベストを別の部品にし、色は部位ごとに塗り分ける
- 作る遊びは人の目の高さで、マインクラフトのように（2026-11-04）

## 参考画像（2026-11-04。Claude が Chrome の拡張で Gemini を操作）

人の形は、骨を入れやすいよう **正面・Aポーズ（腕を体から約30度開く）** にした（恐竜は真横だった）。
帽子とリュックは、着せ替えの別の部品にするので、体には付けない。

頼んだ文（新しい会話・英語。2×2 で4人）:
> Original character design for a video game, NOT based on any existing character or franchise. A friendly young paleontologist who travels to see living dinosaurs. Stylized 3D render, warm and charming like a modern animated film, but with realistic body proportions of about 6 heads tall (not chibi, not big-headed), adult height. Kind, curious face with a gentle smile, mouth closed. Outfit: a light field shirt with rolled-up sleeves, a sleeveless field vest with many pockets, sturdy trousers, hiking boots. A small field notebook and a soft paint brush tucked into the vest pockets. No hat, no backpack, no weapons. Pose: standing straight facing the camera, exact front view, A-pose with both arms held slightly away from the body (about 30 degrees), palms facing the thighs, legs slightly apart, full body visible from head to boots. Plain light grey background, soft studio lighting, NO outlines, NO ink lines. Show 4 different characters in a 2x2 grid, same style: (1) young woman with short dark bob hair and light brown skin, (2) young man with curly black hair and dark brown skin, (3) young woman with a red-brown ponytail and freckles, fair skin, (4) young man with straight black hair and glasses, East Asian.

結果: 4人とも、正面・Aポーズ・ベストのポケットにノートとハケ・約6頭身で、頼んだとおり。
アニメ映画のような柔らかい作りで、特定の作品のキャラクターに寄った所は見当たらない（Claude が見た範囲。オーナーにも見てもらう）。

## オーナーの希望（2026-11-04）: 髪型や目から、最初に自分で作りたい

AI の3D生成は、髪・顔・服が1つのかたまりの形になるので、あとから髪型や目だけを取り替えられない。作り方を考え直す。

| 案 | 中身 | 良い所 | 気になる所 |
| --- | --- | --- | --- |
| A. パーツ式（Claude の推し） | 骨の入った体を1つ、髪型は別の3Dの部品を頭の骨に付ける、目・まゆ・口は顔に貼る絵（2D）で取り替える | 髪型・目・口・肌・服の色を組める。顔が絵なので軽く、愛嬌も出しやすい | 体と髪の部品を合わせる手間がいちばん大きい |
| B. VRoid Studio（pixiv）で作り、VRM で読む（three-vrm は MIT） | アニメ風の人をソフトで作る | 髪型・目の作り込みがきれい | ゲームの中で組み替えるのではなく、作ったものを読むだけ。アニメ絵とリアルな恐竜が合うか。利用の条件は未確認 |
| C. 今のコードのアバターを作り直す | 顔の絵と髪の形を増やす | 早い | 「ちゃんとした3Dモデル」から遠い |

上の4案の画像は、A でも体と服の手本・髪型の参考として使える。

### オーナーの希望の追加（2026-11-04）: 考えうる限りの要素を変えたい

身長・性別・肌の色・まゆ毛の色・声などを、ゲームの最初に自分で作る。服はゲームの最中に作る方がよいか、も相談。

### B（VRoid）を調べた結果（2026-11-04。公式のガイドラインをアプリの中のブラウザで読んだ）

- VRoid Studio で作ったモデルは、商用でもゲームでも使える（特別な条件の無い素材なら）
- **ただし「キャラクター作成ツールを作るとき」の項に、VRoid Studio で作ったメッシュや絵を変形・組み合わせて、アバターなどを作れるアプリは作れない、とある。**
  作るなら pixiv から別のライセンスが要り、断られることもある（自分だけで使うなら要らない）。2023-12-21 の改定
  （https://vroid.com/en/studio/guidelines ）
- 体のもとの形・服・プリセットは pixiv のもの（CC0 ではない）。自分で一から作った絵と髪のメッシュだけが自分のもの
- → **B では、ゲームの中で組み替えるアバター作りはできない**（決まった姿を読み込むだけならできる）

### 見つけた別の道: MakeHuman（MPFB 2。Blender の追加機能）

- 人の体のもとの形・体つきを変える仕組み（targets）・肌などの基本の素材は **CC0**。閉じたソースのゲームに使ってよい
  （https://static.makehumancommunity.org/mpfb/faq/use_in_closed_source.html ）
- **公式の FAQ「自分のキャラクター作成の仕組みを作ってよいか」に「ぜひ。どんどん作ってほしい」**。Godot 用の例もある
  （https://static.makehumancommunity.org/mpfb/faq/build_other_chargen.html ）
- 性別・年齢・身長・体重・筋肉・体の比率・顔の形（目・鼻・口・耳など）を、なめらかに変える仕組みが最初からある。骨（ゲーム用の骨格）も付けて書き出せる
- 気になる所: 見た目はリアル寄りなので、愛嬌は目の大きさの調整・色・陰の付け方で出す必要がある。ブラウザに入れる体つきの仕組みは、選んで数を絞る（全部入れると重い）。
  プログラム本体は GPL / AGPL（資料によって書き方が分かれる）だが、ゲームに入れるのは CC0 の素材だけなので関係しない見込み（要確認）

## 次の手（4案から選ぶ形だったときのもの）

1. オーナーが選ぶ（1人にするか、何人かを「すがた」で選べるようにするか）
2. 選んだ案を、同じ会話で「ONE single image」に作り直してもらい、保存する
3. TRELLIS.2 で3Dに（正面の画像から）。帽子・リュックは別に作るか、コードで作って骨に付ける
4. 人の骨と動き（歩く・走る・立つ・しゃがんで観察する）。人の形の骨入れのスクリプトは、まだ無い（恐竜用の `rig_biped.py` を土台に作る見込み）

## 決めたこと（2026-11-05 オーナー）

- **主人公はしゃべらない**（前からの決定どおり）。声は、言葉ではなく「わあ！」「はっ！」のような短い声の、高さと種類を選ぶ
- 体は MakeHuman（MPFB 2）で試作する（B の VRoid は、ゲームの中で組み替えるアバター作りに pixiv の別のライセンスが要るため）

## 試作（2026-11-05）

### 用意したもの（オーナーの許可をもらってダウンロード）

| ファイル | 大きさ | どこから | 確かめたこと |
| --- | --- | --- | --- |
| `add-on-mpfb-v2.0.18.zip`（MPFB 2 本体。プログラムは GPL v3） | 45,956,992 バイト | extensions.blender.org | 配布元の SHA-256 と一致 |
| `makehuman_system_assets_cc0.zip`（髪型10・まゆ毛12・まつ毛4・目・肌・服など。CC0） | 280,737,770 バイト | files2.makehumancommunity.org | 案内どおりの大きさ |

- Blender のふだんの設定は変えていない。作業用の設定フォルダを `BLENDER_USER_RESOURCES` で指定し、そこに MPFB 2 と素材を入れた
  （`blender --command extension install-file -r user_default -e <zip>`、素材は `bpy.ops.mpfb.load_pack`）。zip はリポジトリに入れていない

### 作ったもの

- `tools/blender/hero_export.py`: MPFB 2 で人を作り、ゲーム用の骨（game_engine。53本）と部品（目・まつ毛・まゆ毛3種・髪4種・作業着・靴）を付け、
  体つきと顔を変えるキー（シェイプキー）を付けて GLB に書き出す
  - 性別・体重・筋肉は MakeHuman の大きなつまみ（真ん中 0.5 から端 0・1 へ動かした形の差）。顔は目・鼻・口・顔の丸さ・耳の target を 1 にした差。全部で16個
  - 部品にも同じ名前のキーを作る（体を変える → MPFB 2 で部品を合わせ直す → 差を記録）。体つきを変えても、髪や服が体に付いてくる
  - 身長はキーにせず、ゲームで全体の大きさを変える（キーにすると骨の位置と合わなくなる）
  - 肌は絵の無いアニメ風の肌（toon01）にし、色はゲームで掛ける。髪・まゆ毛・服の絵は、ゲームで明るさだけの絵にしてから色を掛ける（元の茶色のままだと明るい色にできない）
- `game/hero.html`・`game/src/hero/proto.ts`: つまみと色で変えられる試作のページ（開発中だけ `http://localhost:5173/hero.html`）。
  モデル（`src/hero/hero-proto.glb`）は public/ に置かない（public/ は公開版に必ず送られる）。ビルドにも入らないことを確かめた

### 確かめたこと（アプリの中のブラウザ）

- 読み込み 0.3〜0.8秒（手元）。描画命令 11回・約4.7万三角形
- ファイル 9.7MB → キーの「面の向きの変化」を書き出さない設定で 7.1MB（絵 3.0MB・形とキー 約4MB）
- 体つきを女性らしい方へ、髪をポニーテール・赤茶にすると、そのとおりに変わる。体を変えても髪と服が付いてくる

### 分かった課題

- **見た目がリアル寄りで、愛嬌が無い**。顔は本物の人に近く、少し無表情に見える
- 目が暗い赤茶に見える（目の素材の色と陰の付き方）。まゆ毛が細く薄い。髪の生え際がギザギザ（絵の透明な所を、はっきり切っているため）
- ファイルがまだ大きい（7.1MB）。動かない部分のキーを省く（glTF の sparse）・数字を小さくする（量子化）で減らせる見込み
- まだ無いもの: 目の色・顔の部品の形の種類・ひげ・帽子とリュック・服の種類・歩く動き

### 次の手の候補

1. 愛嬌を出す: 目を大きめの初めの値にする・肌と髪をアニメ風の陰（トゥーン）にする・目とまゆ毛を描き直した絵にする
2. 動き: MakeHuman は Mixamo の骨にもできるので、歩く・走るの動きを付ける
3. 軽くする: キーの省略と量子化
