# TODO - タスクリスト

## 優先度：高
- [x] 2026-08-17 OBS 側の不具合修正（消えない／再読み込みで戻る／言語表記／v1 の v2 リンク）実機テスト済 → push（ef4e11b）
- [ ] 西村による実機テスト（Chrome 実機でマイク認識・Chrome 翻訳・OBS 31 でブラウザソース追加・クロマキー窓）
- [x] v2 を v2/ に配置して main にマージ・push（2026-08-16 β公開 https://sayonari.github.io/jimakuChan/v2/）
- [x] goodBadWordlist の 2 コミット（ローカル main）を push（2026-08-16 確認：origin/main と同期済み）
- [x] 紹介動画・OBS ガイド動画を Twitter 投稿（2026-08-16）
- [ ] 将来：メイン URL を v2 に切替（ルートを v2 に置き換え，旧版は v1/ へ）

## 優先度：中
- [ ] OBS 30 以前（CEF 103）で overlay.html の描画確認（擬似要素方式なので動く想定）
- [ ] 英語 UI の文言見直し，使い方ガイド（sayonari.com）の v2 対応
- [ ] Chrome 翻訳モデル DL の UX（進捗表示）

## 優先度：低
- [ ] リリック風テーマなど追加テーマ（機能を増やしすぎない範囲で）
- [ ] 表示ウィンドウのサイズ記憶

## 今回の作業：zh-yue_en を Chrome の次候補にする（2026-08-19）
- [x] `yue_en` が無いとき `zh-yue_en` を先に試し，だめなら `zh-Hant` へ落とす
- [x] ブラウザ確認用テストに `zh-yue → en` を追加する
- [x] 正規化・availability テストを実行する

## 完了済み：yue_en 非対応時の Chrome フォールバック（2026-08-19）
- [x] Chrome に `yue_en` が無いことを再現するテストを追加する
- [x] `yue_*` が unavailable なら Chrome だけ `zh-Hant` に落とす
- [x] モデル状態・事前ダウンロードも同じ解決結果を使う
- [x] GAS は `yue` のままにする
- [x] 正規化・availability テストを実行する

## 完了済み：広東語翻訳コードを yue に切替（2026-08-18）
- [x] Chrome Translator の `yue-Hant-HK` 正規化先を `zh-Hant` から `yue` に変える
- [x] GAS フォールバックでも `yue-Hant-HK` を `yue` として扱う
- [x] 既存の `zh-HK` / `zh-TW` → `zh-Hant` は維持する
- [x] 正規化テストと availability テストを `yue` 前提に更新・実行する

## 完了済み：広東語コード分離（2026-08-17）
- [x] `v2/js/app.js` の香港向け音声認識ロケールを `yue-Hant-HK` に置き換え，翻訳セレクトは `zh-HK` のままにする（既定値 `ja` は維持）
- [x] `v2/js/chrome_translator.js` で `yue-Hant-HK` を翻訳 API 向けに正規化する
- [x] `v2/js/translator.js` の GAS フォールバックでも `yue-Hant-HK` を翻訳元として扱う
- [x] 伏字・CJK 整形・保存済み `zh-HK` 認識設定の移行を直す
- [x] 音声認識ロケールと翻訳 API のコード分離を検証するテストまたは検証スクリプトを追加・実行する
- [x] 変更対象の既存テスト，静的検査，ビルドを実行する

## 完了済み
- [x] 旧版精査（Claude 監査＋Codex GPT-5.6 Sol 監査）→ .output/ 参照
- [x] v2 再実装（設定画面・overlay・認識・翻訳・伏字・OBS・プリセット・i18n）
- [x] 伏字ルール見直し（単語境界）＋ goodBadWordlist 全言語更新（ローカルコミット済）
- [x] 紹介動画の全自動生成ツール

## 今回の作業：AGENTS.md no-prose 監査（2026-12-30）
- [x] `AGENTS.md` の各主張を分類し，重複する説明・不要な記述を除く
- [x] 機械的に検査できるメモリ行数上限をテストで検査し，違反入力で失敗することを確認する
- [x] 運用・安全ポリシーは未検証のコード案で置き換えず，必要なものだけ簡潔に残す
- [x] 監査後に残る文章が短い単一ファイルの運用・ポリシー制約だけかを判定し，スキルの該当例外に沿って報告する

## 今回の作業：TinyASR によるローカル広東語認識（2026-12-30）
- [x] TinyASR の upstream WASM API，`yue` モデル，VAD，ライセンスと固定バージョンを確定する
- [x] TinyASR 用アダプターを追加し，マイク音声を 16 kHz PCM に変換してブラウザー内で処理する
- [x] Cantonese のローカル認識だけ TinyASR に接続し，モデル取得・状態表示・失敗時の非クラウド動作を実装する
- [x] バックエンド選択，PCM 変換，開始／停止，異常系をテストし，既存の言語コード検査を実行する
- [x] ブラウザー UI の取得状態を確認し，固定 WASM／モデルを実 Worker に読み込んで無音 PCM を投入する
- [ ] ユーザー許可のある実マイク音声で途中結果・確定結果が字幕へ届くことを確認する
- [x] ライセンス／帰属と v2 README を更新し，既存変更を保持した差分を確認する

## 今回の作業：TinyASR の設定準拠（2026-12-30）
- [x] `shortPause` の EOU 優先・フォールバックタイマー仕様をテストで再現する
- [x] TinyASR で `recogMode` を明示的に無効化し，保存値を保持する UI を実装する
- [x] EOU／フォールバックの確定とタイマー取消し・二重確定防止を実装する
- [x] 途中結果・確定・訂正イベントが字幕と翻訳の既存経路へ届く動作をテストする
- [x] 対象テスト，既存言語コード検査，差分検査を実行する

## 今回の作業：TinyASR の起動と字幕区切り（2026-12-30）
- [x] `recognizer.js` の URL を cache-bust し，アプリと認識クラスの異なるキャッシュ版による起動例外を防ぐ
- [x] TinyASR の Session UI で Continuous を実効モードとして示し，Restart を無効にして EOU の字幕区切りを説明する
- [x] 古いスクリプト参照の回帰検査と，複数 EOU 後に次の発話が独立した字幕イベントになる動作テストを追加・実行する
- [x] TinyASR 以外のセッション設定と保存値が維持されることを検証する
- [x] 同じブラウザー面を再読み込みし，認識開始が古い `bindResultEvents` 例外なしにマイク取得まで進むことを確認する
- [x] 対象テスト，言語コード検査，JavaScript 構文検査，`git diff --check` を実行する

## 今回の作業：無効な Session ボタンの視覚表示（2026-12-30）
- [x] 無効なセグメントボタンを薄く表示し，既存の無効動作と通常ボタン表示を保つ
- [x] 対象スタイルを確認し，`git diff --check` を実行する

## 今回の作業：無効な Session ボタンの CSS キャッシュ更新（2026-12-30）
- [x] `v2/index.html` の `app.css` 参照をバージョン化し，古いブラウザーキャッシュを避ける
- [x] 同じブラウザー面を再読み込みし，Restart は不透明度 `.45` で無効表示，Continuous は有効表示のままと確認する
- [x] `git diff --check` を実行する

## 今回の作業：TinyASR Session ボタンの説明文（2026-12-30）
- [x] `v2/js/i18n.js` に TinyASR 用の短い日本語／英語 Session ラベルを追加する
- [x] `v2/js/app.js` で TinyASR 選択中だけ短いラベルへ切り替え，言語変更後も適用する
- [x] TinyASR と他の認識方式のラベル，Session 状態，保存値を対象テストで確認する
- [x] 対象テスト，JavaScript 構文検査，`git diff --check` を実行する

## 今回の作業：TinyASR 字幕の末尾ピリオド（2026-12-30）
- [x] TinyASR の末尾 `.` が元字幕と翻訳入力に残る動作テストを追加して修正前に実行する
- [x] TinyASR の字幕と翻訳入力から末尾 ASCII `.` を除き，他バックエンドを維持する
- [x] `app.js` の参照をキャッシュ更新し，対象テスト，JavaScript 構文検査，`git diff --check` を実行する

## 今回の作業：v2 asset URL のキャッシュバージョン削除（2026-12-30）
- [x] `v2/index.html` の script／stylesheet URL からすべての `?v=...` クエリを削除する
- [x] asset のパスと読み込み順序が変わっていないことを確認する
- [x] `v2/index.html` の asset URL に cache-version query が残っていないことと `git diff --check` の成功を確認する

## 今回の作業：JavaScript のレガシーパターン監査（2026-12-30）
- [x] URL parsing，UTF-8 decode，非破壊ソート，clone，timeout の動作検査を追加し，修正前のスキャンが 33 件を報告し，新しい UTF-8 helper の検査が失敗することを確認する
- [x] 26 件の空 `innerHTML` clear と 7 件の標準 API 置換を適用し，TinyASR の既存 stop テストと関連動作を維持する
- [x] 関連テスト，JavaScript 構文検査，`legacy-scan . --json` を実行し，51 ファイルで適用可能な finding が 0 件であることを確認する
- [x] `git diff --check` と変更差分を確認し，実測のない性能改善を主張しない
