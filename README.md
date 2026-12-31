# jimakuChan (音声認識字幕ちゃん)

リアルタイム音声認識・翻訳字幕アプリケーション  
ストリーマーやコンテンツクリエイター向けの多言語対応字幕ソリューション

## ✨ アプリ

アプリは TypeScript で書かれており，`/` から直接開きます．
OBS 連携，音声認識，翻訳，字幕表示の設定については [docs/usage.md](docs/usage.md) を参照してください．

## 🚀 デモ・体験版

以下で直接動かすことができます：  
**https://sayonari.github.io/jimakuChan/**

## 📖 機能概要

- Web Speech API による音声認識と，広東語向けのローカル TinyASR 認識
- 最大 3 言語への TinyTranslate ローカル翻訳
- 字幕の表示設定，プリセット，伏字フィルタ，棒読みちゃん連携
- 専用の字幕オーバーレイ，OBS Browser Source と obs-websocket 連携
- 途中の認識字幕と TinyTranslate による暫定訳を表示し，確定結果で置き換える

## 🏗️ システム構成

### ファイル構成

```
index.html          # 設定画面
overlay.html        # 字幕表示画面
js/*.ts             # TypeScript アプリケーション
css/                # アプリ・字幕スタイル・同梱フォント定義
tests/              # Native Vite+ unit and browser tests
tools/promo_video/  # Promo-video tools
vite.config.ts      # Vite+ multi-page build
```

### 技術スタック

- **フロントエンド**: HTML5, CSS3, TypeScript
- **音声認識**: Web Speech API (webkitSpeechRecognition)
- **翻訳**: TinyTranslate WASM（端末内推論）
- **音声出力**: WebSocket (棒読みちゃん連携)
- **開発・ビルド**: Vite+ (`vp`) と Vite

## 🛠️ セットアップ・使用方法

### 1. 基本セットアップ

```bash
npm install
npm run dev
```

### 2. ブラウザアクセス

```
http://localhost:4444/
```

`localhost` はブラウザーの secure context なので，マイク権限を使えます．`npm run check` は型を確認し，`npm run test:fast` はブラウザーを起動しない速いフィードバックを実行します．`npm test` はブラウザーテストを含む全テストを実行します．本番用ファイルは `npm run build` で `dist/` に出力します．`npm run preview` でビルド結果を確認できます．
ブラウザーのテストを最初に実行する前に `npm run test:install` で Chromium をインストールしてください．

GitHub Pages は `.github/workflows/pages.yml` から `dist/` を配信します．リポジトリ設定の Pages source を `GitHub Actions` にしてください．

### 3. 翻訳機能

1. 設定画面で Chrome 内蔵翻訳または TinyTranslate を選び，翻訳先を設定
2. TinyTranslate は初回利用時に必要な言語モデルを取得します．「翻訳モデルをダウンロード」で先に準備することもできます
3. TinyTranslate は字幕本文を端末内で翻訳します．モデル取得にはネット接続が必要です

### 4. 配信ソフトでの使用

1. 設定完了後、字幕表示画面のURLをコピー
2. OBS Studio等でBrowserSourceとして追加
3. マイクアクセスを許可して音声認識開始

## 📚 詳細設定ガイド

設定方法と開発時の確認方法は [docs/usage.md](docs/usage.md) を参照してください．

## 🤝 開発・貢献

### 開発者

- **さぁたん** - メイン開発
- **さよなりω/(大学教員)西村良太** - 共同開発

### ライセンス

プロジェクトのライセンス情報については、LICENSEファイルを参照してください。

### 課題・要望

GitHubのIssuesページで課題報告や機能要望を受け付けています。

---

**jimakuChan** - 音声認識字幕ちゃん  
Version 2026.12.30
