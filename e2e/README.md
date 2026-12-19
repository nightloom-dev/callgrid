# E2E Tests

Playwright end-to-end test suites for CallGrid.

## Layout

- `e2e/m0/` — Offline skeleton checks against the local engine page.
- `e2e/live/` — Live Jitsi scenarios using the shared test harness in `e2e/live/stand.ts`.

## Running

```bash
# Run all Playwright tests
npm run e2e

# Run live Jitsi scenarios (requires a running Jitsi instance, e.g. `npm run jitsi:dev`, and `npm run build`)
JITSI_URL=http://localhost:8000 npm run e2e:live
```
