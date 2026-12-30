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
