# Vite+ migration proof

- Date: 2026-12-30
- Route entered: `http://localhost:4444/`
- Route reached: `http://localhost:4444/v2/`
- Page title: `jimakuChan: 音声認識字幕ちゃん [🎥 Twitch配信用]`
- Visible build badge: `v2026.12.30 13:37`
- Harness: ego-browser

## User action and result

1. Opened the root route. It redirected to the v2 settings page.
2. The page loaded the TypeScript entry and overlay. The preview showed the Japanese sample speech and translation captions.
3. `npm ci` installed the locked Vite+ dependencies.
4. `npm run check` reported no TypeScript errors.
5. `npm test` passed the TinyASR, preset, language, overlay, audio, microphone recovery, and browser journeys.
6. `npm run build` emitted the root page, v2 page, overlay page, and TinyASR worker.
7. The production preview returned HTTP 200 for `/`, `/v2/`, `/v2/overlay.html`, and the Google site-verification file.

## Evidence

- [Development route and preview](./viteplus-migration.png)
- [Production route and preview](./viteplus-production.png)

The Vite preview server and browser task were stopped after verification. These proof files remain after cleanup.
