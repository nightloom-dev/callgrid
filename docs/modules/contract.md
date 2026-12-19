# Module contract

- Paths: src/contracts/ (tests in tests/contracts/)
- Contracts: the whole module; `docs/architecture/contracts/README.md` describes how to change them
- Related ADRs: ADR-0003 (layout), ADR-0004 (JWT roles in `JitsiAuth`)

## Purpose

Types and checks at the seams between modules and processes. There is no logic here except validators.
Any change to contracts goes through an ADR.

## Public API

Everything is imported from `src/contracts/index.ts`; `import type` directly from a contract file (engine, tiles) is also allowed.

- `tiles.ts`: `TileKind` (10 kinds + the service kind `Tool`), `ToolState`, `TileSpec<K>`, `TileProps`.
- `protocol.ts`: `BrainToBody`, `BodyToBrain` (discriminator `t`, required `ts`), `Parsed<T>`,
  `parseBrainToBody`, `parseBodyToBrain`. Messages are checked by the server (WS input, replay) and the engine.
- `planner.ts`: `Capability`, `CapabilityArgs`, `Plan`, `parsePlan`.
- `ports.ts`: `JitsiAuth`, `EngineHost`, `SessionMeta`, `SessionHandle`, `Sessions`,
  `TileRenderer`, `TileRendererMap`.
- `check.ts`: mini validators (`obj`, `str`, `num`, `oneOf`, `list`, …); the `parse*` functions are built on them.
- `fixtures/`: `scenario-a.jsonl`, `scenario-b.jsonl` (Brain → Body for replay), `events.jsonl` (Body → Brain).
  Checked by `tests/contracts/fixtures.test.ts`.

## Depends on

Nothing: contracts are leaves (INV-7).

## Implementation notes

- The other seams inside the process are structural; the consumer declares them (ARCHITECTURE.md, "Boundaries").
  Modules must not repeat the types declared here or runtime lists (capabilities, `Out`).
