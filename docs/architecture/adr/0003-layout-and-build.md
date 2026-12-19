# ADR-0003: Repo layout and build

- Status: accepted
- Date: 2026-12-19

## Context

We need a consistent code layout and a reproducible build. The server runs on Node 24; the engine and launcher are
browser code.

## Decision

- Layout: `src/contracts/`, `src/modules/<m>/`, entry points `src/main.ts` (server) and
  `src/engine.ts` (browser) outside the modules; `tests/<m>/`, `e2e/`, `fixtures/`, `assets/`, `deploy/`.
- The server and scripts run directly (Node 24 type stripping): erasable syntax only, no `enum`,
  `namespace`, or parameter properties. Enforced by `erasableSyntaxOnly` and `verbatimModuleSyntax`.
- Relative imports are written with the `.ts` extension (`allowImportingTsExtensions`,
  `rewriteRelativeImportExtensions`); `module`/`moduleResolution` is NodeNext, `lib` is ES2024 + DOM
  (the engine runs in a browser).
- Browser bundles via `esbuild` (`scripts/build.mjs`): `dist/engine.js` (ESM, browser) and `dist/robot.js`.
- npm scripts: `build` = `tsc --noEmit && node scripts/build.mjs`; `dev` = `node --env-file-if-exists=.env
  src/main.ts`; `record` (recording LLM/Monid fixtures); `jitsi:dev`; `e2e:live` (Playwright over `e2e/live`, needs
  `JITSI_URL`); `lint`, `arch`, `test`, `e2e` as in ADR-0002.
- `.env` is read by `node --env-file`, no `dotenv`.

## Consequences

- Bundles contain no secrets or API keys, verified by `tests/server/bundle-keys.test.ts`.
- Dependencies: `esbuild` (dev).
- Affected modules: all; `tsconfig.json`, `scripts/build.mjs`, `package.json` belong to `root`.
