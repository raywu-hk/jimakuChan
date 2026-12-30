# KNOWLEDGE - ドメイン知識・調査結果

## 業務・ドメイン知識
- jimakuChan は配信者向けリアルタイム音声認識字幕アプリ．西村ポリシー：導入簡単／機能を絞る／安定・超軽量／縁取りは外側にだけ伸び改行がずれない
- 競合：mojicast（ishiki-emo，pywebview＋ローカル ASR/翻訳モデル，OBS は http://localhost:8765）．こちらの差別化はゼロインストール・軽量

## 調査・リサーチ結果（2026-08-16）
- v1 の主なバグ：フォント select 値のバックスラッシュ不一致でプリセット破損／switchTranslationMethod の TypeError／isLoadingPreset TDZ／起動時 iframe 多重リロード／伏字が部分一致で過多（class→cl***）／404 テキストがワードリスト化／zh-CN 等のフォルダマッピング誤り／Chrome 翻訳失敗時の GAS フォールバック不成立／古い翻訳が新しい字幕を上書き／innerHTML XSS／postMessage 送信元未検証 など（詳細は .output/report_20260816.html と Codex 監査）
- goodBadWordlist：es/fr/de/pt が Latin-1 で保存されていた（UTF-8 で読むと非 ASCII 行が一致しない），zh-TW は破損．2026-08-16 に全面見直し
- Web Speech API：SpeechRecognitionPhrase の boost は 0〜10．オンデバイス認識は `SpeechRecognition.available({langs, processLocally:true})`
- Chrome Translator API：`Translator.availability()` が環境により応答しないことがある → 4 秒でタイムアウト．モデル DL はユーザー操作が必要
- obs-websocket v5：`CallVendorRequest{vendorName:'obs-browser', requestType:'emit_event', requestData:{event_name, event_data}}` で全ブラウザソースに DOM イベントを送れる．認証は sha256(base64(sha256(pw+salt))+challenge)
- Chrome の -webkit-text-stroke は角が尖る（miter）．v1 と同じ．`paint-order: stroke fill` は Chrome 123+ / OBS 31+ で HTML テキストに使えるが，CEF が古い OBS もあるので擬似要素 2 層方式を採用

## 技術的な知見
- `URLSearchParams` は重複キーの最初の値，`+` の空白化，空値と欠落の差を維持する．ページ起動後に URL を書き換える場合はキャッシュした query params を再評価する必要があるが，v1 `main.html` には `history.pushState`／`replaceState` がない．
- `TextDecoder('utf-8', { fatal: true })` は不正 UTF-8 を拒否する．`structuredClone` は設定の plain data 用，`toSorted` は入力配列を変更しないために使う．実測のない `legacy-scan` 結果を性能測定として扱わない．
- BroadcastChannel は file:// では別ウィンドウに届かないことがある → popup には postMessage も併用
- Playwright headless で `Translator.availability()` の Promise が GC される → タイムアウトで保護
- 動画：フレームを Playwright で描画→ffmpeg image2pipe．30fps 1280x720 で約 5fps の描画速度（70 秒動画≒7 分）

## 決定事項と理由
- エンジンを iframe(main.html) から index.html に移動：設定変更のたびの iframe リロード（＝認識再起動）をなくすため
- 表示は overlay.html に統一：プレビュー／ポップアップ／OBS で同じ描画コードにするため
- 秘密機能（パスワード）は廃止し「詳細」折りたたみに：混乱防止は保ちつつ簡素化
- v1 の設定は自動移行（localStorage jimakuChan_presets → jimakuChan_v2_presets）

## 2026-08-16 実機テスト初回フィードバックへの対応
- 日本語認識結果に形態素ごとの半角スペース → app.js `tidy()` で CJK 間（CJK–英数間も）のスペースを除去
- 途中結果表示時に前の確定文が残る → 途中結果のみ表示
- 2 文目の頭が切れる → `continuous=true` の 1 セッションを回す「連続モード」を既定に（recognizer.js mode='continuous'）．shortPause 経過で仮確定（soft）して字幕・翻訳を先出し，Chrome の本確定で差分だけ追加／訂正．従来方式は「文ごとに再起動」として残す
- PC 内フォント → `window.queryLocalFonts()`（Chrome 103+，初回に許可ダイアログ）で一覧をプルダウンに追加．option に font-family を付けてプレビュー
- OBS で表示されない → 原因の本命は OBS(CEF) が自己署名 https://localhost を拒否すること．run_server.py に http:4444 を併設し，localhost 時はそちらを登録．file:// 時は is_local_file で登録．テスト送信は vendor request の成否を表示，overlay は OBS 内で受信するまで「接続待ち」バッジを表示

## 2026-08-16 3 回目フィードバック
- v1 バナーに「このまま v1 を使う（次回から表示しない）」（localStorage jimakuChan_hideV2Banner）
- 表示モード：設定を隠して字幕だけ（body.display-mode，ui.displayMode に記憶．iframe 内クリック→postMessage / Esc で戻る）．別窓は残すが補助扱い
- 縁取り：-webkit-text-stroke の miter トゲ → 円周状 text-shadow の膨張（strokeMode round/sharp）

## 2026-08-17 広東語の認識・翻訳コード分離
- Web Speech API の香港向け音声認識には `yue-Hant-HK` を使う．既定の認識言語 `ja` は維持する．
- `S.recog` は認識 API のロケールとして保持し，翻訳 API へ渡す直前に `yue` へ変換する．Chrome に `yue_*` が無い場合は Chrome だけ先に `zh-yue` を試し，だめなら `zh-Hant` へ落とす．GAS は `yue` のまま．
- 翻訳言語セレクトの既存 `zh-HK` は維持し，Chrome Translator 側の従来の `zh-HK` → `zh-Hant` 正規化も壊さない．LANG_NAMES を `yue-Hant-HK` にすると翻訳先まで壊れる．
- 伏字は `yue-Hant-HK` → `zh-HK`．CJK スペース除去は `yue` も対象．保存済み認識 `zh-HK` は読込時に `yue-Hant-HK` へ付け替える．
- `v2/tools/promo_video/test_language_codes.mjs` は依存追加なしで実際の正規化関数・プリセット既定値・認識ロケール宣言を検証できる．

## 2026-08-19 Chrome に yue_en が無い
- Chrome Translator API は `yue` を言語キーとして持たない（`yue_en` は unavailable）．
- 正規化先は `yue` のままにし，availability が available / downloadable / downloading 以外なら Chrome だけ先に `zh-yue` を試し，それもダメなら `zh-Hant` へ落とす．GAS は `yue` を維持する．

## 2026-12-30 AGENTS.md no-prose 監査
- ルート `AGENTS.md` には，説明の重複やツール別の手順を置かず，実装・検査で保証できない運用とポリシーだけを簡潔に残す．
- `.agent/memory/MEMORY.md` の 200 行上限は `test_tools/test_agent_guidance.mjs` で検査し，201 行の入力を拒否することも同じテストで確認する．

## 2026-12-30 TinyASR ローカル広東語認識
- TinyASR の Cantonese runtime pack は `yue.tzf.gz` と Silero VAD を使い，WASM session には locale `yue` と mono 16 kHz float PCM を渡す．アプリ側の認識 locale `yue-Hant-HK` とは区別する．
- モデル／WASM は pinned upstream revision から取得し，Cache Storage へ保存する．ローカル認識の失敗をクラウドへ黙って切り替えない．
- 実 WASM Worker は無音 PCM で起動と入力まで確認できるが，字幕の実音声確認には明示的なマイク許可が必要．

## 2026-12-30 TinyASR 設定準拠
- TinyASR の高信頼 `eou` は即時確定する．正の `shortPause` はテキスト変化が止まったときだけ使う予備タイマーで，`0` は予備タイマーを無効にする．
- TinyASR は常時ストリーミングで `recogMode` の再起動方式を使わない．Session UI は Continuous を実効表示し，Restart を無効化する．モード保存値は TinyASR への切替だけでは変更しない．
- `replace` は session finish 時の訂正として `final` 詳細に保ち，認識字幕の置換と訂正テキストの翻訳に同じフローを使う．

## 2026-12-30 TinyASR 起動と字幕区切り
- 静的アプリで script 間の API を変更した場合は，entrypoint の変更対象 script URL に version query を付けて古い browser cache との混在を防ぐ．現場では unversioned `recognizer.js` が新しい app の必要メソッドを持たず，マイク取得前に例外を起こしていた．
- TinyASR の EOU は一つの `final` を出して蓄積テキストをクリアする．次の partial は次の字幕イベントとして始まるので，連続ストリームを切らず字幕境界を作れる．

## 2026-12-30 無効ボタンの CSS キャッシュ
- 静的ページの CSS 変更も URL を cache-bust する．無効ボタン用 CSS がソースにあっても，古い unversioned stylesheet では disabled ボタンの不透明度が `1` のままになる．

## 2026-12-30 TinyASR 字幕の末尾ピリオド
- EOU は認識文を確定する信号で，句読点を自動追加するものではない．TinyASR だけ正規化後の末尾 ASCII `.` を字幕表示と翻訳入力の前に除き，内部句読点と他バックエンドの文面は維持する．
## 2026-08-22 スペイン語認識の報告から学んだこと
- **利用者の画面キャプチャは数字を読む**．今回は右下の「6 translations」が決め手で，
  「翻訳が 6 回成功している＝認識経路は生きている」と分かり，切り分けが一気に進んだ
- **Chrome の音声認識は同じ言語でも地域コードで可否が変わることがある**．認識言語は
  地域バリアントを複数用意しておくと，利用者自身が回避できる
- **エラーを黙って握りつぶさない**．v2 は `language-not-supported` を無言で再起動し続けており，
  利用者からは「ただ字幕が出ない」ようにしか見えなかった．致命エラーは文言を分けて画面に残す
- **v1 と v2 で伏字の判定方式が違う**（v1＝全言語で部分一致，v2＝ラテン系は単語境界）．
  共有リソース（goodBadWordlist）を更新するときは，古い側のアルゴリズムでも検証する．
  検証は両方を再現した Node スクリプトで文例を通すのが速い

## 2026-10-01 長時間配信での停止対策・キーワード登録
- 認識セッションは黙って止まることがある（onstart も onend も来ず 'starting' のまま）．v2 には見張りが無く二度と再開しなかった → ウォッチドッグ（3 秒ごと，starting 8 秒／無反応 30 秒（連続モード 90 秒）で作り直し）
- `_build()` で作り直した後，古いインスタンスの遅れた onend が新しい状態配列を壊す → 各ハンドラで `this._instances[i] === rec` を確認
- Chrome 翻訳 `translate()` にタイムアウトが無く，返らないと翻訳が止まったままになる → 10 秒で打ち切り，翻訳器を捨てて作り直す
- 旧版の「1000 回ごとのクリーンアップ」は 20 分未使用の翻訳器しか消さないので，使い続けている翻訳器には効いていなかった → 300 回 or 20 分で裏で作り直して差し替え
- 2025-09 の STATUS_BREAKPOINT（約 1 時間でタブがクラッシュ）は Chrome 側の修正で 2025-10 に 30 分リロードを撤去済み．タブ自体が落ちる場合は JS では防げない
- phrases（コンテキストバイアス）：Chrome 142 出荷．オンデバイス認識のみ．Chrome 154 / macOS で ja-JP ローカルは available・phrases 設定でエラーなし，クラウドは phrases-not-supported（実測）
- **日本語のキーワード登録は効かない（2026-10-01 実測）**：Chrome 154 の ja-JP ローカル認識は phrases を受け付ける（エラーにならない）が，結果は変わらない．「受け付ける＝効く」ではない
- キーワード欄の「ローカル認識時のみ有効」は placeholder にしか書いていないので，語を入れると見えなくなる．公開版の先生の設定も recogModel=cloud だった（ローカル→クラウドの自動切替は設定を保存し直すので気づきにくい）
- 実機の音声テストは「afplay で TTS をスピーカーから流し，先生の Chrome のタブ（拡張経由）で認識」で回る．Playwright で起動した Chrome は偽音声ファイルが getUserMedia には届くが Web Speech には届かなかった

## 2026-12-30 DOM clear 回帰検査
- Trusted Types 制約を模擬する clear テストでは，空文字の `innerHTML` 代入も拒否する．最初の clear が例外で止まると後続箇所を実行しないため，複数の clear site は個別に実行して検査する．

## 2026-12-30 TinyASR 単語間スペース
- 固定 TinyASR revision の `Word.join: true` は，その語の前にスペースを入れない指定．worker は JSON の word object をそのまま転送するため，adapter は `join` を使い，`commit` と `partial` の境界も含めて文字列を組み立てる．

## 2026-12-30 TinyASR 新規プロファイル既定値
- 既定値を変えるときは，保存済みプロファイルのキー欠落も旧版の実効値として扱う．プリセットを補う前に旧保存 ID を記録し，一回限りの revision 移行で旧値を明示してから新しい `DEFAULTS` を適用する．
- v1 変換では，旧設定に保存されなかった値も当時の実効既定値へ変換する．このアプリでは v1 の `autoStart` 欠落は `true` だったため，新既定 `false` を漏れなく適用してしまわないよう変換時に補う．

## 2026-12-30 TinyASR 未取得時の取得ボタンフォーカス
- モデル未取得時の取得ボタンは基本タブ内の閉じた Advanced `details` にある．フォーカス前にタブと祖先 `details` を開き，モデル状態の更新後も TinyASR 選択・表示・有効状態を確認する．ブラウザー回帰テストは fake microphone を使う localhost で実行し，モデル取得リクエストが出ないことも確認する．

## 2026-12-30 v2 認識字幕フォントの既定
- Google Fonts の表示名は `Noto Sans Hong Kong`，CSS family は `Noto Sans HK`．`wght@100..900` は Chrome 向け CSS で variable range と `font-display: swap` を返す．
- `DEFAULTS.lines[0]` だけを変える既定値更新でも，既存保存データの `lines[0].font` 欠落は旧実効値として扱う．preset ID を builtin 補完前に保存し，load と import の revision migration で明示値を維持しつつ，欠落値には旧 `M PLUS Rounded 1c` を入れる．
- Overlay では Noto が認識行に選ばれた場合のみ `font-size-adjust: from-font` を適用し，別フォント選択時にクリアする．設定ページと overlay の両方で Google Fonts stylesheet を読む．

## 2026-12-30 Twitch Stream タイミング
- `shortPause` の意味は backend ごとに異なる．Web Speech は指定した pause 後に stop/finalize し，TinyASR は高信頼 EOU を即時確定して正の pause を EOU 不在時だけ使う．
- `timer` は確定した source caption と translation caption それぞれに適用する．Chrome live translation の `transLiveInterval` は途中翻訳開始の最短間隔で，1000 ms は UI 上の通常値，GAS は 2000 ms 以上の別制限がある．
- 新規 v2 store は初期 `current` だけで新 preset を選ぶ．既存 store には不足 builtin を足しても `current` と保存設定は変えず，既存 selection の Reset もその preset を維持する．

## 2026-12-30 TinyASR EOU 字幕ちらつき
- 表示済み TinyASR interim を EOU final で置き換えるとき `animate: true` を再適用すると，既存 `.txt` の fade が再スタートして不透明度が 0 になり，ちらついて見える．表示中 interim がある final だけアニメーションを止め，新規表示の fade と他バックエンドを維持する．回帰ではアプリの表示契約と Chromium の実 overlay 不透明度を確認する．

## 2026-12-30 翻訳字幕の確定時ちらつき
- `engine.shown[slot].interim` が空でないときは翻訳 interim が表示中である．final は本文を置き換えるが出現アニメーションを再生しない．空行への新しい final では既存の出現アニメーションを維持する．
- Modern Web Guidance の検索に専用の live-caption guide はなかった．Motion guide は reduced-motion への対応を求めるが，現在の `v2/css/overlay.css` には `prefers-reduced-motion` override がない．これは確定時ちらつきとは別の UI 課題である．

## 2026-12-30 TinyASR の文末境界
- TinyASR の `commit` は累積 transcript ではなく逐次追加のため，`wordsText` の出力を既存 accumulator に連結する．`。`／`！`／`？` で確定し，連続する文末記号は同じ文に残す．
- upstream は高信頼 EOU の後に同じ文を partial／commit で再送することがある．確定済み prefix のみ除いて後続文を残し，重複 final／translation を防ぐ．`、` は文境界にしない．
