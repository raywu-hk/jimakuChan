# Project guidelines

- プランと回答は日本語で書く。

## セッション開始
- 最初の応答前に `.agent/memory/MEMORY.md` と `.agent/handoff/HANDOFF.md` を読み，読了を報告する。

## Memory and handoff
- 再利用できる知識は `.agent/memory/MEMORY.md` に記録する。内容を置き換える前に，現行ファイルを `.agent/memory/YYYY-MM-DD.md` にアーカイブする。
- `~/.claude/` 配下の自動メモリ機能は使わない。
- `HANDOFF.md` は AI が作成し，人間がレビューして必要な情報を残す。

## 仕様駆動開発
- 作業前に `.spec/PLAN.md` → `.spec/SPEC.md` → `.spec/TODO.md` → `.spec/KNOWLEDGE.md` の順に確認する。
- 実装前に SPEC の要件を確定し，TODO のタスク分解についてユーザーの承認を得る。
- 仕様が不明確な場合は作業を止め，ユーザーに確認する。
- 完了時に TODO を更新し，再利用できる学びを KNOWLEDGE に記録する。
