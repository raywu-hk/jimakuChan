---
name: verify-caption-display
description: Check caption row state, interim-to-final replacement, and clear-timer ordering when changing the app-to-overlay display path.
---

# Verify caption display

Use this skill when a change touches caption state, `interim`/`text`/`clear` overlay messages, resynchronization, or caption expiration in `js/app.ts`, `js/overlay.ts`, `js/globals.d.ts`, or `css/overlay.css`.

## Promises and harm

- A confirmed caption must not remain marked as provisional. If it does, users see the wrong state cue.
- A clear timeout may clear only the fade that scheduled it. If an older timeout clears a newer caption, text disappears too soon.
- A late interim translation must not replace a newer caption. If it does, the displayed text goes backwards.

## Model scope

`CaptionDisplay.tla` models one representative overlay slot, interim and confirmed text updates, hard clears, soft clears, and independent firing of the 360 ms soft-clear callbacks. It conservatively permits a superseded callback to run after a newer caption or fade, even though the implementation cancels its timeout, then checks that the callback's owner token prevents it from changing the row. The row transitions and timer callback are per-slot in `js/overlay.ts`, so the timer race is local to one slot. Slot bounds and clear-message fan-out across slots remain code-reviewed, not model-checked.

The checked finite bound has one slot, two interim text tokens, two confirmed text tokens, and at most two pending timeout tokens. The model treats each message handler as one atomic browser task. It does not model real time, browser transport internals, CSS pixels, `obs-websocket` delivery, external text-source write ordering, or the translation algorithm. It checks every ordering within this finite state space, not every behavior of the complete app.

## Invariant inventory from the caption path

| Invariant | Evidence and status |
| --- | --- |
| Accepted caption messages use only known message kinds and slots 0 through 3. | `parseOverlayMessage` validates `text` and `interim` slots and rejects unknown kinds; `clear` filters slots. Code-reviewed, not a TLA property. |
| Caption content is inserted as text, not parsed as HTML. | `parseOverlayMessage` requires strings for interim text and `paint` writes with `textContent`. Code-reviewed, not a TLA property. |
| Each row's text and display kind stay consistent; a final row is not provisional. | `handle` sets `state[i].interim` for `interim` and clears it for `text`; `render` updates the class before its same-text fast path. `LineStateConsistent` is model-checked; the browser test checks visible provisional and final states. |
| Hard clear empties selected rows and removes provisional state. | `handle`'s non-soft `clear` branch resets row state. Code-reviewed, not a TLA transition property. |
| A preview-only sample must not appear in a non-preview overlay. | `showLine` sends `previewText` only to local preview, and `handle` uses it only when `isPreview`; the browser check verifies the standalone overlay result. |
| Resynchronization sends each row's current cached text and interim/final kind. | `engine.shown` is updated by `showLine`, `showInterimLine`, and `clearLines`; `resendState` sends the matching message kind. Code-reviewed; transport ordering is outside the model. |
| A delayed interim translation cannot overwrite a newer interim result. | `queueInterimTranslation` advances `generation`; `processInterimTranslation` rejects a result with an old generation. The browser check delays and releases the older translation. |
| A delayed final translation cannot overwrite a newer utterance or a muted state. | `onFinal` captures `utteranceSeq` and checks it after awaiting translation. The browser check releases an older final after a new interim caption. |
| An older soft-clear timeout cannot erase a later caption or a later fade. | `clearTimers` cancels the previous timeout on interim, final, hard-clear, and new soft-clear messages; each callback also checks that it still owns the row's timer. The browser regression sends the sequence through the `jimakuChan` event and checks both that the stale timeout does not erase the new fade and that the current timeout still clears it. `NoStaleTimerErase` is model-checked. |

This inventory covers the app-to-overlay caption state path. It is not a claim that every visual, timing, browser API, or OBS invariant in the repository has been enumerated.

## Run the model

The repository includes the official TLA+ command-line tools version 1.8.0. Java 11 or later is required. Run both checks from the repository root:

```bash
java -cp .agents/skills/verify-caption-display/tla2tools-1.8.0.jar tlc2.TLC -config .agents/skills/verify-caption-display/CaptionDisplayStructure.cfg .agents/skills/verify-caption-display/CaptionDisplay.tla
java -cp .agents/skills/verify-caption-display/tla2tools-1.8.0.jar tlc2.TLC -config .agents/skills/verify-caption-display/CaptionDisplay.cfg .agents/skills/verify-caption-display/CaptionDisplay.tla
```

Both configurations must pass. `CaptionDisplayStructure.cfg` checks the type and row-state invariants. `CaptionDisplay.cfg` also checks that a stale timeout cannot erase a newer row. If `NoStaleTimerErase` fails, treat it as a product counterexample, not as a passing verification run. Read every TLC result with the `/statechart` skill. It presents violations as shortest paths and draws the state chart after a passing run.

## Check a counterexample against the code

For each reported path, map each action to the named handlers in the code. A model bug is likely if a step cannot happen in the browser, if an atomic model action spans multiple JavaScript tasks, or if an assumption excludes a valid message. Do not remove an invariant just to make TLC pass. Reproduce a plausible trace against `window.jimakuOverlay.handle` or with a browser test before treating a counterexample as a confirmed user-visible bug.

The former TLC counterexample used two soft clears with a newer interim caption between them:

1. A soft clear adds `fade-out` and schedules timeout A for 360 ms.
2. After 80 ms, a new interim caption removes `fade-out` and cancels A.
3. A second soft clear adds `fade-out` and schedules timeout B.
4. If A reaches its callback after ownership changes, it must return without clearing the row; B clears the row after its own 360 ms delay.

The browser regression waits 320 ms after the second clear, which is after A's original deadline but before B's deadline. It checks that the new caption remains visible and fading, then checks that B clears it. The same cancellation and owner check apply if a `text` message replaces the interim caption.

## Keep the model in sync

The model covers `js/overlay.ts` `parseOverlayMessage`, `handle`, and `render`, plus the state updates and resynchronization in `js/app.ts` `showLine`, `showInterimLine`, `clearLines`, and `resendState`. Review those functions whenever this skill applies. Update the transition model and invariant inventory when their behavior changes, then rerun both TLC checks and the relevant browser test. Read all TLA+ results with `/statechart`.

Sync commit: `a5596ef000db6612c3d6a371833fb4ee343fc5ca` is the current `HEAD`. The caption changes described here are also present as uncommitted working-tree changes, so this is not a clean-commit sync point. Move the sync commit forward only after verifying that the model still describes the committed code. For other covered changes that are not rechecked, use `/maintain-formal-verification-skill`.