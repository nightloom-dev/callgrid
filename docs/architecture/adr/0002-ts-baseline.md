# ADR-0002: Base toolchain for the TS profile

- Status: accepted
- Date: 2026-12-19
- Machine/author: Longhaul template (ts profile)

## Context

`scripts/verify` is the only Done gate: build, lint, tests, e2e and architecture must be checked
by machine the same way locally and in CI.

## Decision

- `typescript` (`tsc --noEmit`, strict) for the build; `eslint` + `@eslint/js` + `typescript-eslint` for lint.
- `dependency-cruiser` for module boundaries: `src/modules/<m>/` imports other modules only through
  `src/contracts/`; no cycles; production code does not import tests.
- `vitest` for unit/integration; `vitest list` gives the test count for `verify:test-count`.
- `@playwright/test` for e2e from the `ACCEPTANCE.md` scenarios, files `e2e/ac-<n>.spec.ts`.
- `@types/node` for runtime types.
- Before review, deterministic (each reject costs another worker+reviewer round): `jscpd` for duplicates in `src/`,
  `knip` for unused files, exports and dependencies (`knip.json`: entry points are module `index.ts` files and
  contracts), `gitleaks` for secrets in the branch commits (a Go binary, not an npm package: always installed in CI;
  locally, without it, the step is "not run"). Red only for findings in lines the branch added.
- Exceptions: duplicate: `/* jscpd:ignore-start */ … /* jscpd:ignore-end */` with the reason next to it; knip:
  `ignore`/`ignoreDependencies` in `knip.json`; secret false positive: fingerprint in `.gitleaksignore`. Editing
  these files is up to the lead; the worker has read-only access.

## Consequences

- All the packages listed are in `deps.allow` with a reference to this ADR; any new dependency needs a new ADR.
- Code structure: `src/contracts/`, `src/modules/<module>/`, `tests/`, `e2e/`.
