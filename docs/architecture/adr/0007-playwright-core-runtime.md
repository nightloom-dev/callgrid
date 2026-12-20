# ADR-0007: playwright-core as a launcher runtime dependency (EngineHost)

- Status: accepted
- Date: 2026-12-19
- Machine/author: naezo
- Task: callgrid-b2d

## Context

SPEC §6.5: `EngineHost` keeps one warm Chromium per process (`--autoplay-policy=no-user-gesture-required`)
and for each session opens an `engine.html` tab, then waits for `engine.ready` (≤ 6 s). Deployment per SPEC is
Node 24 and Chromium from Playwright. Right now the repo has only `@playwright/test` (dev, ADR-0002), and production
has no dev dependencies. No project module except the launcher controls a browser.

## Options

1. `playwright-core` in `dependencies`: the browser launch API without the test runner, without downloading browsers on
   install. Same version as `@playwright/test`, so the Chromium binary is shared (`npx playwright install
   chromium`). The package is already in `node_modules` transitively.
2. `@playwright/test` in `dependencies`: pulls the test runner into production and gives nothing beyond option 1.
3. Our own Chromium launch (`child_process` + CDP over WebSocket): no package, but ~200 lines of our own
   protocol (target, page, evaluate, waiting for an event). A risk on the critical path before the freeze.

## Decision

Option 1. `playwright-core` is a runtime dependency, imported only by `src/modules/launcher`
(EngineHost). Its version matches `@playwright/test`, and task U9 (callgrid-kqg.7) pins it in `package.json`
in the same commit as the first import. Otherwise knip would see an unused dependency.
The browser is installed by a separate command `npx playwright install chromium` (deployment, SPEC §6.5). We do not enable
the download on `npm ci`.

## Consequences

- Invariants: none new. Importing `playwright-core` from other modules breaks boundaries (INV-6, review).
- Dependencies: `playwright-core ADR-0007` in `deps.allow`.
- Affected modules and contracts: `launcher` (U9). Contracts do not change. `ENGINE_MODE=manual` stays
  for debugging without Chromium.
