# Contracts between modules

Shared types, ports, and protocol schemas at module boundaries live in `src/contracts/` (re-exported from `src/contracts/index.ts`).
Modules communicate only through these contracts rather than importing each other directly.
Changes to shared contracts should be documented with an ADR in `docs/architecture/adr/`.
