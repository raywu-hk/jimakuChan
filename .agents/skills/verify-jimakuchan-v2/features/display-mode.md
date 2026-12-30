# Display mode

Display mode hides the settings and shows the subtitle-only surface for window capture or overlay use.

## Sub-features

- `display-enter` hides the settings through the visible Display mode control.
- `display-return` restores settings with Escape.

## How to get to it (user POV)

- Open `/v2/` and choose `表示モード` (`Display mode`) beside the preview controls.
- Press Escape to return to the settings page.

## Driving it with ego-browser

Preconditions:

- The server doctor check passes and the page title and version badge identify jimakuChan v2.
- The app is in its settings view, not already in display mode.

- **Enter display mode.** Take a snapshot and run `await page.click('role:button[name="設定を隠して字幕だけにする（クリック／Esc で戻る）"]')`. The settings tabs and cards are hidden, and the subtitle display remains visible.
- **Return to settings.** Run `await page.keyboard.press("Escape")`. The settings tabs and controls become visible again.
- **Proof.** Capture the user action and both visible states. Verify the app returns to settings before finishing the task space.

## Gotchas

- Display mode can be restored by clicking the subtitle surface as well as by pressing Escape. Use Escape for a stable return path.
- The app can remember display mode in UI state. Always return to settings before cleanup so the next open does not start in display mode.
- This verifies the local view only; it does not prove an OBS window capture or WebSocket connection.