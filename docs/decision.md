# swing-notes 設計判断

2026-12-29 更新。初期の [コンセプトと操作設計](./concepts.md) に対する判断をまとめる。現在の型と状態遷移は [データモデル設計](./data-model.md) を参照。

将来の機能案は [アイデア集](./ideas.md) に分けている。設計変更時は関連する案を確認し、明らかに衝突する場合は事前に相談する。採用する案は実装時に仕様書へ移す。

## 方針と実装状況

| 番号 | 論点 | 判断 | 内容 |
|---|---|---|---|
| 1 | 位置と長さ | 採用 | 拍は `Beats`、小節は `Bars`。位置と長さで型を分けない。 |
| 2 | セクションの識別子 | 継続 | 将来の複製を考慮して Guid を残す。位置による検索も維持する。 |
| 3 | セクション境界 | 採用 | 開始小節で必ず改段し、余白は最初の段だけに適用する。 |
| 4 | 曲の長さ | 採用 | 曲長・編集範囲・段幅を分離。入力で自動延長し、情報パネルからも小節数を指定できる。短縮時は削除対象を警告し、承認後のみ反映する。 |
| 5 | 歌詞の属性保持 | 採用 | 新規は Auto、既存の文字編集では表示長モードを維持。 |
| 6 | 歌詞の描画単位 | **保留** | 現在の使い勝手を優先し、拍ごとの描画とクリック領域を維持。段単位の割付けに変更しない。 |
| 7 | 同時編集 | 採用 | 拍とセクションを合わせて一度に1か所だけ編集する。セクション編集中は保存または取消まで他の編集を開始できない。 |
| 8 | 空文字と削除 | 採用 | コード・歌詞ともに空文字で確定すると削除する。意図的な空白の作り方は6とともに保留する。 |
| 9 | 日本語入力 | 採用 | IME の変換中は Enter・Escape による譜面の確定・取消を行わない。 |
| 10 | 先頭余白 | 継続 | 実小節との見分けやすさを優先し、操作できない空白を維持。 |
| 11 | 表示階層 | **再検討** | セクション単位のコピー・貼り付けを想定。現在は平坦な行リストを維持する。 |

### セクション単位のコピー・貼り付けに向けて

コピー範囲の候補は開始小節から次のセクションの直前まで。最後のセクションは曲末までとし、編集用に表示する残りの空き小節は含めない。表示上の余白は属性として扱い、コードと歌詞は開始位置からの相対拍で扱える。表示階層を変えずにこの範囲を扱えるか、実装時に検討する。

- [ ] 貼り付け時に小節を挿入するか、既存の小節を上書きするか。
- [ ] 名前・余白の引き継ぎと、複製先への新しい ID の発行をどう扱うか。
- [ ] セクションの境界を越える固定長の歌詞をどう扱うか。

---

## 初回照合時の記録

以下はコミット `58f3309` 時点の比較と当初案。本文中の「現在」は照合時点を指す。採用状況は冒頭の表を参照。

## データモデル

### 1. 位置と長さを別の型にするか

[データモデル §2.2、§4](https://github.com/VienosNotes/swing-notes/blob/58f3309/docs/data-model.md#22-単位型) では位置は `int`、長さは `Beats` や `Bars`。実際の [Types.fs](https://github.com/VienosNotes/swing-notes/blob/58f3309/src/Types.fs#L8) ではカーソルとイベントのキーにも `Beats` や `Bars` を使っている。

現行の2型は拍と小節の取り違えを防げる。一方、開始位置の `Beats 4` と長さの `Beats 4` は同じ型なので、位置同士の加算もできる。位置専用の `BeatIndex` と `BarIndex` を加えれば、位置同士の差が長さになることも表現できる。

**提案**　当面は2型を維持する。4型に分けるなら、保存形式や歌詞の範囲計算を固める前に、どの演算を許すかも決める。

### 2. セクションに Guid が必要か

[データモデル §5](https://github.com/VienosNotes/swing-notes/blob/58f3309/docs/data-model.md#5-セクションモデル検討中) では識別子の要否は未決定。[SectionEvent](https://github.com/VienosNotes/swing-notes/blob/58f3309/src/Types.fs#L39) には `id: Guid` があり、[新規作成時](https://github.com/VienosNotes/swing-notes/blob/58f3309/src/Main.fs#L16) に発行する。現在の検索・編集・削除にはすべて開始小節を使い、ID は参照していない。

小節に付けるラベルなら開始位置だけで識別できる。移動後も同じセクションを追跡したり、他のデータから参照したりするなら ID が役立つ。複製時に新しい ID を発行するかも含め、位置から独立した識別が必要な場面を確認したい。

### 3. セクション開始時に必ず改段するか

[コンセプト §6](https://github.com/VienosNotes/swing-notes/blob/58f3309/docs/concepts.md#6-実装時に決めること) では未決定。[layoutRows](https://github.com/VienosNotes/swing-notes/blob/58f3309/src/components/ScoreParts.fs#L169) はセクションごとに行を組むため、前段に空きがあっても次のセクションは新しい段から始まる。

例えば1段4小節で、Aメロが6小節、Bメロが4小節なら、各段は「1〜4」「5〜6」「7〜10」となる。先頭余白はセクションの最初の段だけに適用される。

**提案**　演奏中に区切りを見つけやすいので、現行の強制改段を採用する。

### 4. 曲の長さと編集可能な領域をどう分けるか

[データモデル §5.2](https://github.com/VienosNotes/swing-notes/blob/58f3309/docs/data-model.md#52-セクションの範囲) では最後のセクションは曲末まで続く。[Main.fs](https://github.com/VienosNotes/swing-notes/blob/58f3309/src/Main.fs#L73) では描画設定の `totalBars = Bars 80` が、編集可能な範囲と最後のセクションの終端を兼ねている。

例えば第29小節の頭に最後のコードを置き、4小節伸ばして第32小節で終える曲では、最後のイベント位置だけから曲末を推定できない。画面に80小節あることも、曲が80小節続くことを意味しない。

**提案**　曲の長さは楽曲データ、編集可能な範囲はエディタ、1段の小節数は表示設定で管理する。自動保存に何を含めるか決める前に整理したい。

## 歌詞

### 5. 文字だけを修正したときに表示長を維持するか

[データモデル §7.5](https://github.com/VienosNotes/swing-notes/blob/58f3309/docs/data-model.md#75-既存イベントの属性保持) と [コンセプト §3](https://github.com/VienosNotes/swing-notes/blob/58f3309/docs/concepts.md#3-譜面上での直接編集) はともに既存の表示長を維持する方針。[Commit](https://github.com/VienosNotes/swing-notes/blob/58f3309/src/Main.fs#L46) は歌詞を毎回 `{ text = draft; mode = Auto }` で作り直すため、固定長のデータがあれば再確定するだけで指定が失われる。

**提案**　新規作成時だけ `Auto` を初期値とし、既存イベントは `text` だけ更新する。固定長の歌詞を編集しても `FixedLength` が残ることをテストする。

### 6. 歌詞の入力位置と表示範囲をどう扱うか

[コンセプト §4](https://github.com/VienosNotes/swing-notes/blob/58f3309/docs/concepts.md#4-歌詞の割付け) と [データモデル §3.2](https://github.com/VienosNotes/swing-notes/blob/58f3309/docs/data-model.md#32-歌詞イベント) は、次の歌詞の開始位置と段末のうち早いほうまで自動で広げる設計。現在の [lyricCell](https://github.com/VienosNotes/swing-notes/blob/58f3309/src/components/ScoreParts.fs#L93) は小節内に1拍幅の要素を並べ、各要素が固定の文字間隔で歌詞を描画する。文字がセル外まで見えても、その範囲は次の歌詞や段末から計算されていない。

**提案**　現在の拍ごとのクリック領域を活かし、歌詞の表示範囲は `layoutRows` が決まった後に段単位で計算する。セクションや余白で改段位置が変われば表示幅だけを再計算し、開始拍や計算結果を重複して保存しない。

確認例は、段頭の歌詞Aが16拍に広がり、第3小節の4拍目にBを追加するとAが11拍、Bが5拍になり、Bを削除するとAが16拍に戻ること。Aの表示途中からAを修正する操作と、その拍にBを新設する操作の区別は別途決める。

## 編集操作

### 7. 「一度に1か所」にセクションを含めるか

[コンセプト §3](https://github.com/VienosNotes/swing-notes/blob/58f3309/docs/concepts.md#3-譜面上での直接編集) には一度に1か所とある。[Model](https://github.com/VienosNotes/swing-notes/blob/58f3309/src/Types.fs#L57) では拍の `cursor`・`draft` とセクションの `sectionDraft` が独立している。セクションのフォームを開いたまま拍の編集を始められ、別のセクションを開くと前の未保存の下書きが置き換わる。

全体で1か所なら、次のように排他的な状態で表現できる。

```fsharp
type Editing =
    | Idle
    | EditingBeat of Cursor * string option
    | EditingSection of Bars * SectionEvent
```

セクションを独立した設定パネルとして扱うなら現行の分離にも利点がある。どちらの場合も、編集対象を切り替えるときの確定・取消・下書き保持を決める必要がある。

### 8. 空文字の確定は削除か、意図的な空白か

[データモデル §7.4](https://github.com/VienosNotes/swing-notes/blob/58f3309/docs/data-model.md#74-none-と空文字列) と [更新処理](https://github.com/VienosNotes/swing-notes/blob/58f3309/src/Main.fs#L42) は一致している。`None` は削除、`Some ""` は空文字イベントの保存を意味する。ただし入力欄を空にすると `InputText ""` が送られるため、既存の文字を全消去して確定してもイベントは残る。

16拍の段で先頭にA、拍インデックス8にBがある場合、自動割付けでBを削除すればAは16拍に広がる。空のBを区切りとして残せば、Aは8拍で終わる。見た目が空でも結果が異なる。

**提案**　通常の削除と意図的に歌のない間を作る操作を区別する。後者を明示的な空白イベントで表すか、既存の固定長指定で十分かを検討する。コードでも空文字を残す理由があるかは別に判断する。

### 9. 日本語変換の確定で編集を終了するか

[コンセプト §3](https://github.com/VienosNotes/swing-notes/blob/58f3309/docs/concepts.md#3-譜面上での直接編集) では変換確定後も入力を続けられることを求めている。[入力欄](https://github.com/VienosNotes/swing-notes/blob/58f3309/src/components/ScoreParts.fs#L21) は変換状態を判定せず、Enter で常に `Commit` を送る。

**提案**　変換中の Enter は IME に委ねる。日本語を変換確定した後も同じ欄に追加入力できることを実ブラウザで確認する。今回の照合では実機での再現確認は行っていない。

## 表示構造

### 10. 先頭余白をどう見せるか

[コンセプト §2.2](https://github.com/VienosNotes/swing-notes/blob/58f3309/docs/concepts.md#22-セクションと行頭の余白) と [データモデル §5.3](https://github.com/VienosNotes/swing-notes/blob/58f3309/docs/data-model.md#53-セクションの先頭余白) はグレーアウトを指定している。[rowView](https://github.com/VienosNotes/swing-notes/blob/58f3309/src/components/ScoreParts.fs#L247) は左マージンで空ける。余白を操作できず、実小節の番号も変わらない点は一致する。

グレーアウトは列位置を把握しやすい反面、演奏すべき空小節に見える可能性がある。2小節のフックを右寄せする例で、現在の空白とどちらが読みやすいかを判断したい。

### 11. 表示階層に Section が必要か

[データモデル §6.1](https://github.com/VienosNotes/swing-notes/blob/58f3309/docs/data-model.md#61-view-の階層) は `Sheet → Section → Row → Bar → BeatCell` を想定する。[sectionView](https://github.com/VienosNotes/swing-notes/blob/58f3309/src/components/ScoreParts.fs#L259) はセクション境界を反映した平坦な `ScoreRow list` を描画し、開始小節の上にラベルを置く。

**提案**　現状の行リストを維持する。セクション単位でまとめて操作・表示する具体的な必要が生じた時点で、専用コンポーネントを検討する。
