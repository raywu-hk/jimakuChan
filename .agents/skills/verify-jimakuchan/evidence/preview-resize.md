# Preview resize proof

- Date: 2026-12-30
- Route: `http://localhost:4444/v2/`
- Page title: `jimakuChan: 音声認識字幕ちゃん [🎥 Twitch配信用]`
- Visible build badge: `v2026.12.30 13:37`
- Harness: ego-browser v2.3.1

## User action and result

1. Opened the v2 settings page and observed the preview card with the size button `大きく`.
2. Clicked the visible `大きく` button.
3. The button changed to `小さく`, and the preview card expanded vertically.
4. Clicked `小さく`; the button returned to `大きく` and the page returned to its original preview size.

## Evidence

- [Before the resize](./preview-before.png)
- [After the resize](./preview-after.png)
- The ego-browser snapshots showed the page title and build badge before the action, then the changed button name after the action.

The screenshots and this note are retained after browser and server cleanup.
