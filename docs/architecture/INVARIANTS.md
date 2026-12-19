# Architecture Invariants

Module boundary and dependency rules enforced by `.dependency-cruiser.cjs` via `npm run arch`:

- **`no-cross-module`** — A module imports another module only through `src/contracts/`.
- **`contracts-are-leaves`** — `src/contracts/` does not depend on `src/modules/`.
- **`no-circular`** — No circular dependencies.
- **`no-test-imports-in-src`** — Production code under `src/` does not import from `tests/` or `e2e/`.
