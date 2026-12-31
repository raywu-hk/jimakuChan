# Full verification

- Date: 2026-12-31
- Route: `http://localhost:4444/`
- Page title: `jimakuChan: 音声認識字幕ちゃん [🎥 Twitch配信用]`
- Visible build badge: `v2026.12.30 13:37`

## Browser journeys

- Preview controls: the preview grew when expanded, changed through its background options, and returned to 240 px with `背景: 緑 (auto)`.
- Sensitive-word preview: with the built-in filter enabled, adding `verifytoken` masked `verifytoken appears here` as `→ *********** appears here`. The eleven stars preserve the token length. The temporary rule and test text were cleared after the check.
- Display mode: the settings controls hid while the subtitle preview stayed visible. `Escape` returned to settings.
- Final state: preview height 240 px, automatic green background, filter enabled, and empty custom rule and test fields.

## Screenshots

- Baseline: `full-verify-before.png`
- Preview: `full-verify-preview-before.png`, `full-verify-preview-expanded.png`, `full-verify-preview-background.png`
- Filter: `full-verify-filter-result.png`, `full-verify-filter-restored.png`
- Display mode: `full-verify-display-before.png`, `full-verify-display-active.png`, `full-verify-display-restored.png`

## Automated checks

- `npm run check`: passed with zero warnings, lint errors, or type errors across 16 checked files.
- `npm test`: passed, 8 test files and 17 tests.
- `npm run build`: passed.
- The grapheme regression failed against the old code (`7` stars) and passed with the `Intl.Segmenter` fix (`1` star).

## Limits

- Manual verification did not connect a physical microphone or OBS. The automated browser suite includes fake-device audio checks.