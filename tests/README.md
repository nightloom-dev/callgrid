# Tests

Unit and integration tests powered by Vitest.

## Layout

- `tests/<module>/*.test.ts` — Unit and integration tests grouped by module (`brain`, `contracts`, `engine`, `launcher`, `llm`, `monid`, `openui`, `root`, `server`, `tiles`).
- `tests/engine/probe/` — Standalone Jitsi probe scripts for manual testing against a local Jitsi instance.

## Running

```bash
# Run unit and integration tests
npm test

# Run Playwright end-to-end tests
npm run e2e

# Run live Jitsi end-to-end scenarios
JITSI_URL=http://localhost:8000 npm run e2e:live
```
