# Module contract

- Owner: naezo (see OWNERS)
- Paths: src/contracts/ (tests in tests/contracts/)
- Contracts: the whole module; `docs/architecture/contracts/README.md` describes how to change them
- Related ADRs: ADR-0003 (layout), ADR-0004 (JWT roles in `JitsiAuth`)

## Purpose

Types and checks at the seams between modules and processes (SPEC §4). There is no logic here except validators. A
worker must not change the code (`worker_protected`); any change goes through an ADR.

## Public API

Everything is imported from `src/contracts/index.ts`; `import type` directly from a contract file (engine, tiles) is also allowed.

- `tiles.ts`: `TileKind` (10 kinds + the service kind `Tool`), `ToolState`, `TileSpec<K>`, `TileProps` (SPEC §4.1, §7).
- `protocol.ts`: `BrainToBody`, `BodyToBrain` (discriminator `t`, required `ts`), `Parsed<T>`,
  `parseBrainToBody`, `parseBodyToBrain`. Messages are checked by the server (WS input, replay) and the engine.
- `planner.ts`: `Capability`, `CapabilityArgs`, `Plan`, `parsePlan` (SPEC §5.2).
- `ports.ts` (SPEC §4.3): `JitsiAuth`, `EngineHost`, `SessionMeta`, `SessionHandle`, `Sessions`,
  `TileRenderer`, `TileRendererMap`.
- `check.ts`: mini validators (`obj`, `str`, `num`, `oneOf`, `list`, …); the `parse*` functions are built on them.
- `fixtures/`: `scenario-a.jsonl`, `scenario-b.jsonl` (Brain → Body for replay), `events.jsonl` (Body → Brain).
  Checked by `tests/contracts/fixtures.test.ts`.

## Depends on

Nothing: contracts are leaves (INV-7).

## Notes for the worker

- The other seams inside the process are structural; the consumer declares them (ARCHITECTURE.md, "Boundaries").
  Modules must not repeat the types declared here or runtime lists (capabilities, `Out`): callgrid-0fi.21.
- The comment in `tiles.ts` about approval by "unwinned" is outdated: since commit 29a0a4f all modules are owned by naezo.
