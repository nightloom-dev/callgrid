# ADR-0002: TypeScript toolchain

- Status: accepted
- Date: 2026-12-19

## Context

Build, lint, tests, e2e, architecture checks, and static analysis should run the same way locally via npm scripts and in CI.

## Decision

- `typescript` (`tsc --noEmit`, strict) for type checking; `eslint` + `@eslint/js` + `typescript-eslint` for linting (`npm run lint`).
- `dependency-cruiser` for module boundaries (`npm run arch`): `src/modules/<m>/` imports other modules only through
  `src/contracts/`; no circular dependencies; production code does not import tests.
- `vitest` for unit and integration tests (`npm test`).
- `@playwright/test` for end-to-end tests (`npm run e2e`, `npm run e2e:live`) in `e2e/`.
- `@types/node` for Node.js runtime types.
- Static checks in CI: `jscpd` for duplicate detection in `src/`, `knip` for unused files, exports, and dependencies
  (`knip.json`), and `gitleaks` for secret scanning.
- Exceptions: duplicates use `/* jscpd:ignore-start */ … /* jscpd:ignore-end */` with a reason; knip uses
  `ignore`/`ignoreDependencies` in `knip.json`; secret false positives use `.gitleaksignore`.

## Consequences

- All checks run deterministically through npm scripts and CI.
- Code structure: `src/contracts/`, `src/modules/<module>/`, `tests/`, `e2e/`.
