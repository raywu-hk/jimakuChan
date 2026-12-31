# Welcome preview sample proof

- Date: 2026-12-30
- Route: `http://localhost:4444/v2/`
- Page title: `jimakuChan: 音声認識字幕ちゃん [🎥 Twitch配信用]`
- Visible build badge: `v2026.12.30 13:37`
- Harness: ego-browser v2.3.1

## User action and result

1. Opened the v2 settings page. The preview showed sample speech and translation text instead of the app title and developer credits.
2. Clicked the visible `English` language control. The preview changed to `Your spoken words will appear here.` and `Translated captions will appear here.`
3. Clicked `日本語`. The Japanese sample text returned.
4. The first page in the existing browser task kept the old welcome text after navigation. A fresh page in the same task loaded the sample correctly.

## Evidence

- [Before the sample](./welcome-sample-before.png)
- [Japanese sample](./welcome-sample-after.png)
- [English sample](./welcome-sample-english.png)
- `node test_confirmed_only.ts` passed from `v2/tools/promo_video`. It verifies localized samples, confirmed-caption replacement, and that non-preview overlays ignore `previewText`.

The screenshots and this note are retained after browser and server cleanup.
