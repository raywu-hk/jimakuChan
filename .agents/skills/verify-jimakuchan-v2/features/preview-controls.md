# Preview controls

Preview controls let a user check the subtitle overlay and change its preview size or background before using it as an output.

## Sub-features

- `preview-open` loads the overlay in the settings page preview.
- `preview-size` expands the preview and restores its original size.
- `preview-background` cycles the preview background choices.

## How to get to it (user POV)

- Open `http://localhost:4444/v2/` and use the controls on the preview card above the settings tabs.
- Choose the preview size button (`大きく` in Japanese or `Larger` in English).
- Choose the preview background button (`背景: 緑` or its current localized label).

## Driving it with ego-browser

Preconditions:

- The server doctor check passes and the page title and header identify jimakuChan v2.
- The preview card is visible at the top of the page.

- **Observe baseline.** Take a page snapshot. The preview size button is `大きく` in the default Japanese UI. Save a screenshot to `/Users/raywu/Developer/jimakuChan/.agents/skills/verify-jimakuchan-v2/evidence/preview-before.png`.
- **Expand preview.** Run `await page.click('role:button[name="大きく"]')`. The visible button name changes to `小さく`, and the preview card grows. Save a screenshot to `/Users/raywu/Developer/jimakuChan/.agents/skills/verify-jimakuchan-v2/evidence/preview-after.png` and record the new snapshot.
- **Restore size.** Run `await page.click('role:button[name="小さく"]')`. The button returns to `大きく` and the preview card returns to its baseline size.
- **Change background.** In the default Japanese UI, run `await page.click('role:button[name="背景: 緑 (auto)"]')`. The visible label changes to `背景: 緑`; inspect the preview to confirm its background changed.
- **Proof.** Record the route, version badge, action, and visible label change in `../evidence/preview-resize.md`. Keep both screenshots after cleanup.

## Gotchas

- Button labels follow the current UI language. Use the label in the latest snapshot; do not reuse a stale ref after a state change.
- The preview is an iframe. Use its subtree snapshot only when checking rendered subtitle content inside it.
- A preview-size change is local UI state. It does not prove that OBS is connected or that a microphone works.