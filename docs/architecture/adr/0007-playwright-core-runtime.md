# ADR-0007: playwright-core as a launcher runtime dependency (EngineHost)

- Status: accepted
- Date: 2026-12-19

## Context

`EngineHost` keeps one warm Chromium per process (`--autoplay-policy=no-user-gesture-required`)
and for each session opens an `engine.html` tab, then waits for `engine.ready` (≤ 6 s). Production deployment uses
Node 24 and Chromium from Playwright, without dev dependencies (`@playwright/test`, ADR-0002). No project module
except `launcher` controls a browser.

## Options

1. `playwright-core` in `dependencies`: the browser launch API without the test runner, without downloading browsers on
   install. Same version as `@playwright/test`, so the Chromium binary is shared (`npx playwright install
   chromium`). The package is already in `node_modules` transitively.
2. `@playwright/test` in `dependencies`: pulls the test runner into production and gives nothing beyond option 1.
3. Our own Chromium launch (`child_process` + CDP over WebSocket): no package, but ~200 lines of custom
   protocol code (target, page, evaluate, event waiting) with unnecessary maintenance overhead.

## Decision

Option 1. `playwright-core` is a runtime dependency, imported only by `src/modules/launcher`
(`EngineHost`). Its version matches `@playwright/test` in `package.json`.
The browser is installed by a separate command `npx playwright install chromium` during deployment. We do not enable
automatic download on `npm ci`.

## Consequences

- Invariants: none new. Importing `playwright-core` from other modules breaks module boundaries.
- Dependencies: `playwright-core` (runtime).
- Affected modules and contracts: `launcher`. Contracts do not change. `ENGINE_MODE=manual` stays
  for debugging without Chromium.
