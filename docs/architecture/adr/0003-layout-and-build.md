# ADR-0003: Repo layout and build

- Status: accepted
- Date: 2026-12-19
- Machine/author: naezo
- Task: callgrid-7ab.1

## Context

We need one code layout for two machines and a reproducible build. The server is Node 24; the engine and the launcher are
browser code (SPEC §3.4–3.5, AC-0.1).

## Decision

- Layout per SPEC §3.5: `src/contracts/`, `src/modules/<m>/`, entry points `src/main.ts` (server) and
  `src/engine.ts` (browser) outside the modules; `tests/<m>/`, `e2e/`, `fixtures/`, `spec/`, `assets/`, `deploy/`.
- The server and scripts run directly (Node 24 type stripping): erasable syntax only, no `enum`,
  `namespace`, parameter properties. Enforced by: `erasableSyntaxOnly`, `verbatimModuleSyntax`.
- Relative imports are written with the `.ts` extension (`allowImportingTsExtensions`,
  `rewriteRelativeImportExtensions`); `module`/`moduleResolution` is NodeNext, `lib` is ES2024 + DOM
  (the engine is a browser).
- Browser bundles via `esbuild` (`scripts/build.mjs`): `dist/engine.js` (ESM, browser); `launcher.js`,
  `robot.js` add their own tasks.
- npm scripts: `build` = `tsc --noEmit && node scripts/build.mjs`; `dev` = `node --env-file-if-exists=.env
  src/main.ts`; `record` (recording LLM/Monid fixtures); `jitsi:dev`; `e2e:live` (Playwright over `e2e/live`, needs
  `JITSI_URL`; step `e2e-live` in verify); `lint`, `arch`, `test`, `e2e` as in ADR-0002.
- `.env` is read by `node --env-file`, no dotenv.

## Consequences

- Invariants: bundles contain no keys (SPEC §10), checked by a test on `dist/`; the server task will add it.
- Dependencies: `esbuild` (dev) in deps.allow.
- Affected modules: all; `tsconfig.json`, `scripts/build.mjs`, `package.json` belong to the `root` module.
