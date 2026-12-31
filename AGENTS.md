# Project guidance

## Project shape

- The repository contains one browser app at the root. `index.html` is the settings page and `overlay.html` is the subtitle page. App TypeScript is in `js/`, styles are in `css/`, and static assets are in `public/`; source fonts remain in `font/`.
- Read `README.md` and `docs/usage.md` before changing app behavior.
- Root scripts use Vite+ (`vp`) for development, builds, checks, and tests. Promo-video tools live in `tools/promo_video/` and use the root dependencies.

## Working rules

- Treat the code as the source of truth. Confirm behavior in the implementation when documentation and code disagree, then update the relevant documentation if needed.
- Trace the affected behavior from its HTML entry point through the TypeScript modules to its visible output.
- Keep changes small and follow the style and structure of nearby code. Do not add a framework or dependency unless the task needs it.
- Before implementing HTML, CSS, or client-side JavaScript/TypeScript changes, search `modern-web-guidance` for the relevant browser capability or UI pattern, retrieve a matching guide, and verify the change against it. Include performance, accessibility, and security work.
- Use `modern-web-guidance`'s `legacy-scan` only for broad, open-ended modernization or legacy-pattern reviews. Do not use it for a specific feature or component.
- Preserve existing settings and data formats unless the task explicitly changes them.
- Keep UI text consistent with the app's Japanese and English language support.
- Avoid changing generated assets, bundled fonts, or model files unless the task requires it.

## Verification

- Run a focused check for the behavior you changed. Use root `npm run test:fast` for quick unit feedback and `npm test` for unit and browser checks, or a relevant script under `tools/promo_video/` for a narrower check.
- Before the first browser test on a new setup, run `npm run test:install` to install Chromium.
- For browser verification, follow `.agents/skills/verify-jimakuchan/SKILL.md` for the server lifecycle and user-driven journeys.
- Run `npm run dev` and verify `http://localhost:4444/` for browser changes.
- Do not report a test as passing unless you ran it. If no relevant automated check exists, state what manual check you performed.
