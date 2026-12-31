# jimakuChan (音声認識字幕ちゃん)

ブラウザだけで動く，配信者向けリアルタイム音声認識・翻訳字幕．インストール不要・無料・超軽量．  
**https://sayonari.github.io/jimakuChan/**（現在のアプリ）．`/` から直接開けます．

## 設計ポリシー

1. **導入が簡単**（ここに全振り）：Chrome で開く → マイク許可 → 「認識をはじめる」
2. **機能は絞る**：認識・翻訳（最大3言語）・見た目・伏字・OBS 連携・棒読みちゃん
3. **安定・超軽量**：Web Speech API を基本にし，広東語のローカル認識だけ TinyASR を使う
4. **縁取りは外側にだけ伸びる**：同じ文字列を同じボックスに重ねて描画（後述）．改行位置がずれない

## ファイル構成

```
index.html        設定画面 ＋ エンジン（認識・翻訳・伏字・タイマー・OBS 送信）
overlay.html      字幕の表示専用ページ（プレビュー iframe／表示ウィンドウ／OBS ブラウザソース で共通）
css/app.css       設定画面のスタイル
css/overlay.css   字幕表示のスタイル（縁取り・テーマ・アニメ）
js/main.ts        Vite module entry; loads the app modules in order
js/app.ts         設定画面ロジック（設定 ⇄ DOM，エンジン制御，配信）
js/overlay.ts     表示ページ（BroadcastChannel / DOM イベント / postMessage で受信）
js/*.ts           TypeScript modules for audio, recognition, translation, OBS, presets, and i18n
js/tinyasr_worker.ts  TinyASR WASM worker（local inference; microphone audio stays in-browser）
js/tinytranslate_worker.ts  TinyTranslate WASM worker（local inference; caption text stays in-browser）
js/globals.d.ts   Browser API and cross-module contracts
css/font.css      同梱フォント定義
tests/            Vite+ unit and browser tests
tools/promo_video/  紹介動画の全自動生成ツール（Playwright + ffmpeg + say）
```

Existing `jimakuChan_v2_*` browser-storage keys remain in place so saved settings keep working. They are data-format names, not separate app versions.

## 動作の流れ

```
Chrome(index.html)  ── 音声認識 ──▶ interim {type:'interim'} ──▶ 途中字幕
      │                    └─ 確定結果 → 翻訳 → {type:'text'} ──▶ 確定字幕
      │  postMessage / BroadcastChannel / obs-websocket
      ▼
 プレビュー iframe ・ 表示ウィンドウ(popup) ・ OBS ブラウザソース ・ OBS テキストソース(任意)
 overlay.html          overlay.html?popup=1       overlay.html            SetInputSettings
```

- 表示設定も同じ経路で `{type:'config'}` として配るので，設定画面でいじった見た目が OBS 側にも即反映される
- ⚠️ obs-websocket の `emit_event` は libobs の `obs_data` を経由するため，**数値・文字列だけの配列は空配列に落ちる**（`obs_data_add_json_array` がオブジェクト以外の要素を捨てる）．
  そこで OBS 向けには各メッセージに `json: JSON.stringify(msg)` を同梱し，overlay 側は `json` があればそれを優先して読む（2026-08-17，「OBS だけ字幕が消えない」の原因）
- OBS 接続中は 10 秒ごとに `{type:'config'}` を再送し，overlay 側は受け取った設定を localStorage に保存する．
  再読み込み時は URL の `cfg`（ソース追加時点）と保存済み設定の `ts` を比べて新しい方を使う → OBS で「再読み込み」しても位置や見た目が戻らない
- OBS 連携は OBS 28+ 同梱の WebSocket（ツール → WebSocket サーバー設定）を使う．「現在のシーンに字幕を追加」を押すとブラウザソースを自動作成する
- 旧来の「ウィンドウキャプチャ＋クロマキー」は「表示モード」（設定を隠して字幕だけ，クリック／Esc で戻る）で．表示モードは記憶され，次回は同じ URL を開くだけで字幕画面になる

## ローカル広東語認識

- 新規プロファイルとリセット後は，認識言語が広東語（`yue-Hant-HK`），認識モデルがローカルとなり TinyASR を使う．既存プロファイルの設定は変わらない．自動開始はオフなので，初回は「TinyASR モデルを取得」を押し，取得後に認識を開始する．
- Cantonese モデルは約 40 MB，ほかに VAD と WASM runtime が必要．取得後はブラウザーの Cache Storage に保存する．
- TinyASR ではマイク音声をブラウザー内で推論し，音声をネットワークへ送らない．モデル取得と更新はネットワークを使う．モデル未取得や推論エラー時にクラウドへ自動で切り替えない．
- TinyASR は `eou` の確信度が `0.5` を超えると即時に確定する．`shortPause > 0` は EOU がない場合の予備タイマーで，認識テキストが変わらない状態が指定時間続くと確定する．`shortPause = 0` は予備タイマーを無効にし，EOU のみで確定する．
- TinyASR は連続ストリームを保つ．高信頼 EOU ごとに字幕を確定し，次の発話は新しい字幕として始める．Session UI は Continuous を示し，文ごとの再起動は無効にする．保存済みモードは TinyASR への切替だけでは変更しない．
- HTTPS または localhost と，WebAssembly／Worker／Cache Storage／`DecompressionStream` に対応するブラウザーが必要．`file://` では TinyASR を使えない．
- TinyASR のコード／モデルの出所とライセンスは [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md) を参照．

## クラウド音声認識

- 「クラウド（Google）」は Chrome の Web Speech API を使う．この API では，クラウドを選んでも Chrome がローカルモデルを選ぶ場合がある．サイトから Chrome の設定で取得したすべてのモデルを検出することもできない．
- クラウドを選んでいるのに認識結果が返らない場合は，「基本」タブの「認識モデル」にある削除手順を確認し，Chrome のローカル音声モデルを削除して Chrome を再起動する．このアプリから Google の認識先を強制することはできない．

## 翻訳

- 翻訳は TinyTranslate のみを使う．Chrome の組み込み翻訳には依存しない．
- TinyTranslate は WASM で端末内推論を行う．初回は選んだ言語ペアに必要なモデルパックを `raw.githubusercontent.com` から取得し，Cache Storage に保存する．設定の「翻訳モデルをダウンロード」で先に準備できる．モデル取得にネット接続は必要だが，字幕本文は翻訳サービスへ送らない．
- 現在の翻訳先にある中国語地域コード（`zh-CN`／`zh-TW`／`zh-HK`）は TinyTranslate の `zh` モデルを使う．広東語 `yue-Hant-HK` は `yue` モデルを使う．
- 旧設定の `translationMethod: "gas"` または `"chrome"` は TinyTranslate に移行し，保存済み GAS デプロイ ID は読み込み時に削除する．すべての保存済みプリセットを TinyTranslate に移行する．
- 途中翻訳も TinyTranslate を使い，最大 1 秒に 1 回，最新の認識文を翻訳する．
- TinyTranslate の WASM／モデルの出所，固定 revision，ライセンスは [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md) を参照．

## Twitch Stream プリセット

新規プロファイルでは Twitch Stream が選択される．Gaming プリセットと保存済みプロファイルは変更しない．見た目は暗い紫色のボックス，中央寄せ，下寄せの lower-third で，ゲーム HUD と重なる場合は設定で位置を調整する．

- **Sentence break (`shortPause`) は 1000 ms**．Web Speech は途中結果が 1 秒変わらないときに文を区切る．TinyASR は高信頼 EOU（`p > 0.5`）で即時確定し，この値は EOU がない場合の予備待機だけに使う．
- **Clear after (`timer`) は 5000 ms**．確定した認識字幕と翻訳字幕をそれぞれ約 5 秒表示してから消す．長い訳文には短いことがあるため，利用者が調整できる．DCMP の放送字幕ガイドは約 1.33〜6 秒を示すが，これはゲーム overlay 専用の基準ではない（[DCMP Captioning Key](https://dcmp.org/learn/597-captioning-key---text)）．
- 途中の認識字幕は音声認識の更新に合わせて表示し，確定結果で置き換える．途中翻訳は TinyTranslate を使い，最大 1 秒に 1 回，最新の認識文を翻訳する．
- 1000 ms の pause は対話システムで使われる 0.5〜1 秒の baseline の上端で，文中の pause による早すぎる区切りを抑える側の初期値である（[SRI end-of-utterance study](https://www.sri.com/wp-content/uploads/2021/12/is_the_speaker_done_yet.pdf)）．Twitch 固有の普遍的な最適値ではない．実際の話速，言語，配信画面に合わせて値を調整する．

## 入力の音声処理・声量反応・ミュート（すべて既定オフ）

`SpeechRecognition.start(audioTrack)` に対応した Chrome だけで有効（未対応なら自動で無効表示）．設定は「基本」タブのマイク欄．

- **入力の調整**（折りたたみ）：音量（-12〜+24 dB）／ノイズゲート（しきい値 -70〜-30 dBFS，閉じるときは約 200ms でなめらかに）／**2 つ目の入力**（コラボ相手・ゲームの音声を混ぜる＋音量 0〜200%）．端末依存なので UI ストレージ（`jimakuChan_v2_ui`）に保存し，プリセットには入れない
  - 経路：`source → GainNode → ミックス → ゲート(AudioWorklet) → ミュート → MediaStreamAudioDestinationNode`．処理後の track を認識に渡し，メーターも処理後の音を表示（ゲートで閉じている間は表示を暗くして「ゲート閉」）
  - 音量 0 dB・ゲートなし・2 つ目なしのときは**生の track**を渡す．AudioContext が suspended（ページを開いて最初の操作の前）の間も生の track（処理後 track は無音になるため）．最初のクリック／キー操作で running になったら処理後 track に切り替えて認識を 1 回だけ再起動する．処理後 track を `start(track)` が拒否したら生の track にフォールバック（`recognizer.ts` の `fallbackTrack` / `trackrejected`）
  - ゲートの AudioWorklet は Blob URL（file:// では data URL）から読み込む．読み込めなければゲートだけ無効
- **声の大きさで字幕が反応**（見た目タブ「声の大きさ」）：オンにすると，エンジンが約 15Hz で `{type:'level', v:0〜1}` を overlay へ送り，発話中に表示中の確定済み認識字幕を拡大＋グロー（弱 1.18 倍／中 1.35 倍／強 1.6 倍＋軽い揺れ）．翻訳行は動かさない．`v` は数値 1 個だけ（OBS の `emit_event` は配列を落とすため）．オフのときは何も送らない．設定（`loudReact` / `loudStrength`）はプリセットに入る
  - 縁取りの 2 層方式（`.txt::before`）を壊さないよう，`transform` は行コンテナ（`.line.loud-live`）にかけ，`transform-origin` は配置（左/中央/右・上/中/下）に合わせる
- **ミュート**：マイク欄のボタン／`Ctrl+Shift+M`（ページにフォーカスがあるとき）．ミュート中は track を無音（`track.enabled=false`＋gain 0）にし，字幕を消して，結果を受けても表示しない．メーター横に「ミュート中」を表示．`start(track)` 未対応の Chrome では認識を stop/start する
- テスト：リポジトリ直下で `npm test`（Chromium のフェイクマイクを使うブラウザーテストを含む）．初回は `npm run test:install` で Chromium を入れる

## 縁取りの描画

```html
<span class="txt" data-text="同じ文字列">同じ文字列</span> .txt::before { content: attr(data-text);
position:absolute; inset:0; -webkit-text-stroke: calc(縁 * 2) 色; z-index:-1 }
```

前面の塗りと同じ要素・同じ幅・同じフォントで擬似要素にストロークを描くため，改行位置は必ず一致し，
ストロークの内側半分は塗りに隠れて「外側にだけ太くなる」．（`paint-order: stroke fill` 対応ブラウザなら 1 層でも可）

## 1 行表示（行ごとの「1行表示」チェック）

「見た目 → 文字」の表で行ごとに **1行表示** をオンにすると，その行は折り返さず 1 行で表示し，長い文でも**最新の部分（右端）が常に見える**．
表示内容の更新・消え方は通常表示と同じ（新しい文で置き換わり，無音タイマーで消える）．認識行だけ 1 行にして，翻訳は複数行で折り返す，という組合せもできる．
実装：`.line[data-wrap="nowrap"]{direction:rtl}` で溢れを左側に逃がし，中の `.txt` を `direction:ltr` に戻す．
（2026-08-17 まで存在した「過去の確定文を同じ行に蓄積して左へ流す」動作は廃止：前の文が残って見えるため）

## 途中字幕と確定字幕

- Web Speech と TinyASR は，更新された認識途中のテキストを `interim` イベントでアプリへ渡す．TinyASR の発話中状態は別の `activity` イベントでも通知する．
- 途中の認識字幕は provisional として表示する．確定結果で認識字幕を置き換え，確定翻訳は選択中の翻訳方式で表示する．
- 途中翻訳も TinyTranslate を使い，最大 1 秒に 1 回，最新の認識文だけを処理する．
- `<<`／`>>` の途中マーカーと設定は削除した．既存プロフィールや URL に値が残っても表示には使わない．Settings revision 6 removes old marker and live-translation values.
- テスト：リポジトリ直下で `npm test`（ブラウザーの認識イベントと翻訳はモック）

## 伏字（センシティブワード）

- 単語リストは [goodBadWordlist](https://github.com/sayonari/goodBadWordlist) から認識言語・翻訳言語ごとに取得
- ラテン文字などは**単語単位**，ハングルは語頭境界，日本語・中国語は部分一致＋GoodList 保護
- ユーザー独自の追加語／除外語も設定できる（フィルタ・辞書タブ）

## 更新履歴（2026-10 以降の主なもの）

| 日付       | 内容                                                                                                                                                             |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-31 | TinyTranslate を唯一の翻訳方式にし，Chrome Translator と GAS を削除（保存済み方式は移行）．途中翻訳も TinyTranslate で最大 1 秒に 1 回表示                        |
| 2026-12-30 | Twitch Stream プリセットを追加．新規既定，1000 ms 区切り fallback，5000 ms 表示時間，紫系 lower-third                                                            |
| 2026-12-30 | 字幕と翻訳を確定結果だけに変更．途中マーカーと逐次翻訳表示を削除                                                                                                 |
| 2026-11-28 | 逐次翻訳：確定訳の最低表示時間（1〜3 秒）／途中の訳の末尾 2 語を出さない／Google 翻訳 (GAS) では既定オフ・オンにするときに回数制限の注意・更新は 2 秒に 1 回まで |
| 2026-11-27 | 逐次翻訳（話している途中から翻訳を出す）を追加・更新間隔つき．既定をオンにし，既存の利用者も一度だけオンにそろえた                                               |
| 2026-10-14 | 音声入力に「Chrome のタブの音声」を追加，欄名を「音声入力」に．伏字を単語境界方式に統一                                                                          |
| 2026-10-11 | マイクを選ぶと認識が始まらない環境への対処（Issue #14）：マイクのプルダウンに「マイク選択を使わない」を追加，検出したら自動で切り替えて保存                      |
| 2026-10-09 | マイク選択・入力レベルメーター，音量／ノイズゲート，2 つ目の入力，ミュート，声の大きさで字幕が反応．Edge は 16kHz 化                                             |
| 2026-10-09 | ローカル音声認識モデルの混入対策（クラウド選択時の警告・英語モデル同時取得・無反応検出・削除案内）                                                               |
| 2026-10-06 | 日本語・中国語の認識結果で形態素間のスペースを詰める（韓国語・英語はそのまま）                                                                                   |

## 開発

- Node.js `22.18` 以上と npm が必要．リポジトリ直下で `npm install` の後に `npm run dev` を実行する．`http://localhost:4444/` はアプリを直接表示する．
- `npm run build` は `dist/` に本番用ファイルを生成し，`npm run preview` はビルド結果を配信する．`npm run test:fast` はブラウザーを起動しない速いフィードバックを実行し，`npm test` は TinyASR とブラウザーの全確認を実行する．
- `file://` ではなく Vite のローカルサーバーから開く．TypeScript module entry と TinyASR／TinyTranslate workers は Vite が処理する．初回のブラウザーテスト前に `npm run test:install` を実行する．
- 紹介動画：`node tools/promo_video/build.ts`（`tools/promo_video/build/jimakuChan_intro.mp4`）

## 開発者

- さぁたん（構想・助言）／ さよなりω・西村良太（実装，豊橋技術科学大学）
- ライセンス：GPL-3.0-or-later（詳細はルートの `LICENSE` と [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md) を参照）
