# Sensitive-word preview

The sensitive-word preview lets a user add a word to the masking list and see how the filter changes matching text.

## Sub-features

- `filter-open` opens the Filter & Dictionary settings tab.
- `filter-enable` enables masking and adds a user-defined word.
- `filter-test` shows the masked result for text entered in the preview field.

## How to get to it (user POV)

- Open `/` and choose the `フィルタ・辞書` tab (`Filter & Dictionary` in English).
- Enable the sensitive-word masking checkbox.
- Enter a test word in the extra words to mask field and enter matching text in the filter test field.

## Driving it with ego-browser

Preconditions:

- The server doctor check passes and the settings page is ready.
- Use a unique harmless test token such as `verifytoken` so the journey does not depend on downloaded word lists.
- The ego-browser context is disposable. Do not use an unknown or active user profile because filter settings are saved.

- **Open filter settings.** Take a snapshot and run `await page.click('role:button[name="フィルタ・辞書"]')` (or use the observed English name). The filter card and its test field appear.
- **Record starting values.** Read the visible field values and checkbox state with `page.evaluate()`. This is read-only. Keep the original `extraBad`, `filterOn`, and filter-test input values for restoration.
- **Add a masking token.** If `filterOn` was false, click `role:checkbox[name="不適切な語を *** に置き換える"]`. Fill `textarea[data-bind="extraBad"]` with the original words plus `verifytoken` on a new line.
- **Test the rule.** Fill `#filterTestIn` with `verifytoken appears here`. Wait for `text="→ *********** appears here"`; the eleven stars preserve the token's length, and the rest of the text stays visible.
- **Restore settings.** Fill `textarea[data-bind="extraBad"]` and `#filterTestIn` with their original values. If `filterOn` was false, click the checkbox again. Confirm the temporary token rule is gone before leaving the page.
- **Proof.** Capture the before/action/result snapshots and a screenshot of the masked output. Do not claim a match from the remote community list as proof of the user-defined rule.

## Gotchas

- The filter checkbox may already be enabled. Record its initial state and restore that state after the journey.
- The filter loads remote word lists even when a user-defined token is present. If the list request fails, report the unmet network precondition instead of bypassing it.
- The setting may be saved by the app. Restore the original field and checkbox state before leaving the page.
