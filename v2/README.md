# jimakuChan v2 (音声認識字幕ちゃん)

ブラウザだけで動く，配信者向けリアルタイム音声認識・翻訳字幕．インストール不要・無料・超軽量．  
**https://sayonari.github.io/jimakuChan/v2/**（β）／ 従来版：https://sayonari.github.io/jimakuChan/

## v2 の設計ポリシー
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
js/app.js         設定画面ロジック（設定 ⇄ DOM，エンジン制御，配信）
js/overlay.js     表示ページ（BroadcastChannel / DOM イベント / postMessage で受信）
js/recognizer.js  Web Speech API 音声認識（2 インスタンス交互・自動再開・ローカルモデル対応）
js/tinyasr.js     TinyASR adapter（Cantonese local mode, model cache, PCM and lifecycle）
js/tinyasr_worker.js  TinyASR WASM worker（local inference; microphone audio stays in-browser）
js/translator.js  翻訳（Chrome 内蔵 Translator API → GAS フォールバック）
js/chrome_translator.js  Chrome Translator API ラッパ（v1 から継承）
js/filter.js      伏字フィルタ（goodBadWordlist 読込・単語境界判定）
js/obs.js         obs-websocket v5 クライアント（依存なし）
js/presets.js     設定スキーマ・プリセット・保存/読込・v1 からの移行
js/i18n.js        UI 多言語（日本語 / English）
js/bouyomichan_client.js  棒読みちゃん WebSocket（キュー付き）
font/, font.css   同梱フォント
tools/promo_video/  紹介動画の全自動生成ツール（Playwright + ffmpeg + say）
```

## 動作の流れ
```
Chrome(index.html)  ── 音声認識 ──▶ 語句置換 → 伏字 → 表示メッセージ {type:'text', slot, text, interim}
      │                                          │
      │  postMessage      ┌───────────────────────┼─────────────────────────┐
      ▼                   ▼                       ▼                         ▼
 プレビュー iframe   表示ウィンドウ(popup)   OBS ブラウザソース          OBS テキストソース(任意)
 overlay.html        overlay.html?popup=1     overlay.html               SetInputSettings
                     (BroadcastChannel)      (obs-websocket → obs-browser emit_event)
```
- 表示設定も同じ経路で `{type:'config'}` として配るので，設定画面でいじった見た目が OBS 側にも即反映される
- ⚠️ obs-websocket の `emit_event` は libobs の `obs_data` を経由するため，**数値・文字列だけの配列は空配列に落ちる**（`obs_data_add_json_array` がオブジェクト以外の要素を捨てる）．
  そこで OBS 向けには各メッセージに `json: JSON.stringify(msg)` を同梱し，overlay 側は `json` があればそれを優先して読む（2026-08-17，「OBS だけ字幕が消えない」の原因）
- OBS 接続中は 10 秒ごとに `{type:'config'}` を再送し，overlay 側は受け取った設定を localStorage に保存する．
  再読み込み時は URL の `cfg`（ソース追加時点）と保存済み設定の `ts` を比べて新しい方を使う → OBS で「再読み込み」しても位置や見た目が戻らない
- OBS 連携は OBS 28+ 同梱の WebSocket（ツール → WebSocket サーバー設定）を使う．「現在のシーンに字幕を追加」を押すとブラウザソースを自動作成する
- 旧来の「ウィンドウキャプチャ＋クロマキー」は「表示モード」（設定を隠して字幕だけ，クリック／Esc で戻る）で．表示モードは記憶され，次回は同じ URL を開くだけで字幕画面になる（v1 と同じ運用）

## ローカル広東語認識
- 認識言語を広東語（`yue-Hant-HK`）にし，認識モデルを「ローカル（PC内）」にすると TinyASR の `yue` モデルを使う．他の言語のローカル認識とクラウド認識の動作は変わらない．
- 初回は「TinyASR モデルを取得」を押す．Cantonese モデルは約 40 MB，ほかに VAD と WASM runtime が必要．取得後はブラウザーの Cache Storage に保存する．
- TinyASR ではマイク音声をブラウザー内で推論し，音声をネットワークへ送らない．モデル取得と更新はネットワークを使う．モデル未取得や推論エラー時にクラウドへ自動で切り替えない．
- TinyASR は `eou` の確信度が `0.5` を超えると即時に確定する．`shortPause > 0` は EOU がない場合の予備タイマーで，認識テキストが変わらない状態が指定時間続くと確定する．`shortPause = 0` は予備タイマーを無効にし，EOU のみで確定する．
- TinyASR は連続ストリームを保つ．高信頼 EOU ごとに字幕を確定し，次の発話は新しい字幕として始める．Session UI は Continuous を示し，文ごとの再起動は無効にする．保存済みモードは TinyASR への切替だけでは変更しない．
- HTTPS または localhost と，WebAssembly／Worker／Cache Storage／`DecompressionStream` に対応するブラウザーが必要．`file://` では TinyASR を使えない．
- TinyASR のコード／モデルの出所とライセンスは [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md) を参照．

## 縁取りの描画（v1 の 3 層方式 → v2 の 2 層方式）
```html
<span class="txt" data-text="同じ文字列">同じ文字列</span>
.txt::before { content: attr(data-text); position:absolute; inset:0; -webkit-text-stroke: calc(縁 * 2) 色; z-index:-1 }
```
前面の塗りと同じ要素・同じ幅・同じフォントで擬似要素にストロークを描くため，改行位置は必ず一致し，
ストロークの内側半分は塗りに隠れて「外側にだけ太くなる」．（`paint-order: stroke fill` 対応ブラウザなら 1 層でも可）

## 1 行表示（行ごとの「1行表示」チェック）
「見た目 → 文字」の表で行ごとに **1行表示** をオンにすると，その行は折り返さず 1 行で表示し，長い文でも**最新の部分（右端）が常に見える**．
表示内容の更新・消え方は通常表示と同じ（新しい文で置き換わり，無音タイマーで消える）．認識行だけ 1 行にして，翻訳は複数行で折り返す，という組合せもできる．
実装：`.line[data-wrap="nowrap"]{direction:rtl}` で溢れを左側に逃がし，中の `.txt` を `direction:ltr` に戻す．
（2026-08-17 まで存在した「過去の確定文を同じ行に蓄積して左へ流す」動作は廃止：前の文が残って見えるため）

## 伏字（センシティブワード）
- 単語リストは [goodBadWordlist](https://github.com/sayonari/goodBadWordlist) から認識言語・翻訳言語ごとに取得
- ラテン文字などは**単語単位**，ハングルは語頭境界，日本語・中国語は部分一致＋GoodList 保護
- ユーザー独自の追加語／除外語も設定できる（フィルタ・辞書タブ）

## 開発
- ローカル確認：リポジトリ直下で `python run_server.py` → https://localhost:4443/v2/（OBS 用に http://localhost:4444/v2/ も併設）
- `file://` でも設定画面・プレビューは動く（BroadcastChannel は同一ブラウザ内の別ウィンドウで有効）
- 紹介動画：`cd tools/promo_video && npm i && node build.mjs`（`build/jimakuChan_v2_intro.mp4`）

## 開発者
- さぁたん（構想・助言）／ さよなりω・西村良太（実装，豊橋技術科学大学）
- ライセンス：GPL-3.0-or-later（詳細はルートの `LICENSE` と [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md) を参照）
