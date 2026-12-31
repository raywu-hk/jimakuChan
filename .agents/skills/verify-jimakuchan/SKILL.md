---
name: verify-jimakuchan
description: Verify the browser settings and subtitle overlay with ego-browser when changing preview, filtering, or display-mode behavior.
---

# Verify jimakuChan

Use this skill to drive the TypeScript browser app at `/` and its subtitle preview with ego-browser.

## Launch

From the repository root, run:

```bash
./.agents/skills/verify-jimakuchan/scripts/server.sh start
```

The helper starts the repository's Vite+ dev server with `vp dev`. It needs the root npm dependencies, `lsof`, and `curl`. It refuses to start if port `4444` is already in use and does not create certificates.

Ready means the helper reports its listener ready and `GET http://localhost:4444/` returns HTTP 200. The localhost origin supports the app's microphone flow as a secure context.

## Doctor

Run the read-only ownership and route check before browser actions:

```bash
./.agents/skills/verify-jimakuchan/scripts/server.sh doctor
```

It requires the PID recorded by `start`, checks that this same PID owns port `4444`, and requires `/` to return HTTP 200. In ego-browser, confirm the page title identifies jimakuChan and the header shows a `v...` build badge. If a port owner or badge is unexpected, stop and investigate; do not drive that instance.

## Drive

Use ego-browser only. Do not import Playwright or start a second browser. Start one task space for this goal, take a snapshot before using an unseen control, and use refs or the visible role/name locators shown by the snapshot.

```bash
ego-browser nodejs <<'EOF'
const task = await createTaskSpace("jimakuChan verification");
const page = task.page("p1");
await page.goto("http://localhost:4444/");
console.log({ title: await page.title(), url: await page.url() });
console.log(await page.snapshot());
EOF
```

Use the feature index in `features/README.md` before choosing a journey. If a browser action fails, inspect the current snapshot before retrying. Do not clear cookies, cache, or storage; do not use internal app setters to simulate a user action.

## Evidence

Store durable proof in this skill's `evidence/` directory. For a UI journey, save the action and resulting state, plus screenshots before and after. Record the route and the observed app version in a short Markdown proof note. Do not treat a final screenshot alone as proof. Verify user-visible state, and check any file or other side effect when a journey claims one. Use mocks only at a production boundary that already supports them.

The initial preview-resize proof is in `evidence/preview-resize.md` with its two screenshots. Keep evidence after cleanup. Do not put run logs, PID files, or temporary certificates in `evidence/`.

## Cleanup

Stop only the server recorded by the helper:

```bash
./.agents/skills/verify-jimakuchan/scripts/server.sh stop
```

The helper checks the recorded PID against the listener before stopping it. It removes its `.run/` state and log files, but never removes `evidence/`. Do not kill a process by name. When the browser goal is complete, finish its task space in a new ego-browser round:

```bash
ego-browser nodejs <<'EOF'
const task = await useTaskSpace("jimakuChan verification");
await task.finish({ keep: [] });
EOF
```

## Helpers

`scripts/server.sh` is the server lifecycle helper. Its commands are `start`, `doctor`, and `stop`; use the exact invocations in the sections above. It owns only the process it starts and refuses to take over an unrelated listener.
