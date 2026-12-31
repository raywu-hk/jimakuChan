# Speech-to-translation spacing verification

- Date: 2026-12-31
- Route: `http://localhost:4444/`
- Page: `jimakuChan: jimakuChan [🎥 Twitch stream]`
- Build badge: `v2026.12.30 13:37`

## Browser check

- Before the fix, the isolated browser regression measured a 56.8 px gap with the first spacing value set to 0.
- After removing whitespace-only line boxes, the saved profile migrated from 0 px to the 4 px default. The rendered caption gap was 4 px.
- The visible range control changed the gap to 60 px. I returned it to 4 px and confirmed the final rendered state.
- The migration test confirmed that nonzero custom spacing stays unchanged.

## Screenshots

- `caption-spacing-after.png`: migrated profile at the 4 px default.
- `caption-spacing-adjusted.png`: range control set to 60 px.
- `caption-spacing-restored.png`: final profile restored to 4 px.

## Automated checks

- `npm test -- --testNamePattern="Twitch preset|speech-to-translation spacing behavior"` passed both focused tests.
- `npm test -- --testNamePattern="saved preset migration behavior|TinyASR routing, timing, result, and cleanup behavior"` passed both affected migration tests.
- `npm run check` passed with no warnings or errors across 16 files.
- `npm run build` passed.
- `npm test` passed all 19 tests across 8 files.
- `git diff --check` passed.