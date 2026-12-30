# Project guidance

## Project shape

- This repository contains two browser apps. The original app is at the repository root. The newer app is in `v2/`. Their code can overlap, but changes to one do not automatically update the other.
- Read the relevant `README.md` or `v2/README.md` before changing app behavior. Check both apps when a change is meant to apply to both.
- The apps use HTML, CSS, and vanilla JavaScript. The repository root has no package-based build step. The Node package used by v2's test and promo tools is in `v2/tools/promo_video/`.

## Working rules

- Treat the code as the source of truth. Confirm behavior in the implementation when documentation and code disagree, then update the relevant documentation if needed.
- Trace the affected behavior from its entry point to its output before editing. Do not assume v1 and v2 share a code path.
- Keep changes small and follow the style and structure of nearby code. Do not add a framework or dependency unless the task needs it.
- Before implementing HTML, CSS, or client-side JavaScript changes, search `modern-web-guidance` for the relevant browser capability or UI pattern, retrieve a matching guide, and verify the change against it. Include performance, accessibility, and security work.
- Use `modern-web-guidance`'s `legacy-scan` only for broad, open-ended modernization or legacy-pattern reviews. Do not use it for a specific feature or component.
- Keep v1 and v2 behavior separate unless the task explicitly asks for parity. Preserve each app's existing settings and data formats.
- Keep UI text consistent with the app's Japanese and English language support.
- Avoid changing generated assets, bundled fonts, or model files unless the task requires it.

## Verification

- Run a focused check for the behavior you changed. Use the relevant script under `v2/tools/promo_video/` for v2 browser behavior; check that directory's `package.json` for its tool requirements.
- For v2 browser changes, follow `.agents/skills/verify-jimakuchan-v2/SKILL.md` for the server lifecycle and user-driven verification journeys.
- For changes to browser behavior, use `python run_server.py` and verify the relevant page at `https://localhost:4443/` or `https://localhost:4443/v2/`.
- Do not report a test as passing unless you ran it. If no relevant automated check exists, state what manual check you performed.