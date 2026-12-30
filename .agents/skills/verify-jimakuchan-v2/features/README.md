# jimakuChan v2 verification map

Use this map to select a user-facing v2 journey. The legacy app at `/` is separate and is not covered here.

## Baseline preconditions

- Start the local server with `./.agents/skills/verify-jimakuchan-v2/scripts/server.sh start`.
- Run `./.agents/skills/verify-jimakuchan-v2/scripts/server.sh doctor` before browser actions.
- Use `http://localhost:4444/v2/` in ego-browser. Do not start a second server; the app uses fixed ports 4443 and 4444.
- Do not clear browser storage. Restore temporary UI changes through the visible controls before finishing.
- Run journeys that edit filter settings only in a disposable browser context; if that precondition is not available, report the journey as blocked.

## Driving conventions

- Use one ego-browser task space for the goal and finish it with `task.finish({ keep: [] })` in a new round.
- Take a snapshot before using a control. Prefer observed accessible role/name locators or refs.
- Exercise the browser UI, not app globals or test-only endpoints.
- When a route or state is blocked by microphone permission, installed OBS, or a network service, report the unmet precondition. Do not substitute an internal setter.

## Proof standards

- Save an action record and before/after screenshots in `../evidence/` for verified visual journeys.
- Record the route and visible version badge.
- Check the resulting user-visible state, not only that a click completed.
- Keep proof after the server and browser task space are cleaned up.

## Features

- [Preview controls](./preview-controls.md) covers preview size and background controls.
- [Sensitive-word preview](./sensitive-word-preview.md) covers a user-entered masking rule and its visible test result.
- [Display mode](./display-mode.md) covers hiding settings for a subtitle-only view and returning with Escape.