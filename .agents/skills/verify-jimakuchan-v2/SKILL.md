---
name: verify-jimakuchan-v2
description: Verify jimakuChan v2's browser settings and subtitle overlay with ego-browser when changing preview, filtering, or display-mode behavior.
---

# Verify jimakuChan v2

Use this skill to drive the v2 browser app at `/v2/` and its subtitle preview with ego-browser. It does not verify the separate legacy v1 app at `/`.

## Launch

From the repository root, run:

```bash
./.agents/skills/verify-jimakuchan-v2/scripts/server.sh start
```

The helper uses `python3 run_server.py`. It needs `python3`, `openssl`, `lsof`, and `curl`. It refuses to start if either fixed port (`4443` or `4444`) is already in use. If both root-level localhost certificate files are absent, it creates a one-day local certificate and records that it owns the pair. It does not overwrite a partial or existing certificate pair.

Ready means the helper reports both listeners ready and `GET http://localhost:4444/v2/` returns HTTP 200. This is the app route used by the browser journeys. The HTTPS listener is available at `https://localhost:4443/` for the app's microphone flow, but this skill's mapped journeys do not need microphone permission.

## Doctor

Run the read-only ownership and route check before browser actions:

```bash
./.agents/skills/verify-jimakuchan-v2/scripts/server.sh doctor
```

It requires the PID recorded by `start`, checks that this same PID owns both listeners, and requires the v2 route to return HTTP 200. In ego-browser, confirm the page title identifies jimakuChan and the header shows a `v...` version badge. If a port owner or badge is unexpected, stop and investigate; do not drive that instance.

## Drive

Use ego-browser only. Do not import Playwright or start a second browser. Start one task space for this goal, take a snapshot before using an unseen control, and use refs or the visible role/name locators shown by the snapshot.

```bash
ego-browser nodejs <<'EOF'
const task = await createTaskSpace("jimakuChan v2 verification");
const page = task.page("p1");
await page.goto("http://localhost:4444/v2/");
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
./.agents/skills/verify-jimakuchan-v2/scripts/server.sh stop
```

The helper checks the recorded PID against the listeners before stopping it. If this run created the localhost certificate pair, `stop` removes only that pair. It removes its `.run/` state and log files, but never removes `evidence/`. Do not kill a process by name. When the browser goal is complete, finish its task space in a new ego-browser round:

```bash
ego-browser nodejs <<'EOF'
const task = await useTaskSpace("jimakuChan v2 verification");
await task.finish({ keep: [] });
EOF
```

## Helpers

`scripts/server.sh` is the server lifecycle helper. Its commands are `start`, `doctor`, and `stop`; use the exact invocations in the sections above. It owns only the process it starts and refuses to take over an unrelated listener.