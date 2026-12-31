# Green stage preview verification

- Date: 2026-12-31
- Cause: the settings preview started in `auto` mode. The default `bgTransparent` setting made the preview checkerboard, although the control label said green.
- Fix: the preview now starts in `color` mode. The explicit transparent checker option remains available, and OBS transparency settings are unchanged.

## Browser check

- The public page at `https://raywu-hk.github.io/jimakuChan/` showed `BG: green (auto)`, but the overlay had `--bg: transparent` and the checkerboard. Its visible build badge was `v2026.12.30 13:37`.
- The fixed local page at `http://localhost:4444/` showed `BG: green`, `--bg: #00ff00`, and no checkerboard.
- Clicking the local background button changed the label to `BG: transparent` and enabled the checkerboard. Reload restored the green stage.

## Screenshots

- Public page before deployment: `stage-green-live-verified.png`
- Local page after the fix: `stage-green-local-verified.png`
- Explicit transparent preview option: `stage-green-checker-verified.png`

## Automated checks

- Before the fix, the new browser regression reported:

  ```text
  AssertionError: the preview should start with the green stage
  + actual - expected

    {
  +   background: 'transparent',
  +   checker: true
  -   background: '#00ff00',
  -   checker: false
    }
  ```

- After the fix, the same browser test passed: `Test Files 1 passed | 7 skipped (8)` and `Tests 1 passed | 17 skipped (18)`.
- `npm run check`, `npm run build`, and `npm test` passed. The full suite passed 18 tests across 8 files.

## Deployment status

- The public page still serves the pre-fix build. It will show the green stage after this change is published through GitHub Pages.