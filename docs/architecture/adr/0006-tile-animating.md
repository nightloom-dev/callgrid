# ADR-0006: The tile reports that it is animating

- Status: accepted
- Date: 2026-12-19
- Machine/author: naezo
- Task: callgrid-vcz

## Context

SPEC §6.1: the frame loop (15 fps) draws a tile only if its props changed or an animation is running. Right now
the engine redraws all tiles on every tick (leftover from callgrid-7ab.24): 8 bots × 15 fps burn headless Chromium
CPU (AC-0.10). Only tiles knows about animation: enter and exit, number tweens, spinner,
skeleton on `partial`. The `TileRenderer` port has only `draw`.

## Options

1. `draw(...)` returns a `boolean`: `true` means an animation is running and the next tick is needed. The renderer learns this
   while drawing (the `anim.ts` helpers mark that an animation has not finished). The logic is in one place.
2. A separate method `animating?(spec, now)`. It repeats in tiles what `draw` already computes,
   and can drift from it.
3. Draw everything every tick (as now). This disagrees with SPEC and costs CPU with 8 bots.

## Decision

Option 1. `TileRenderer.draw(ctx, spec, now): boolean | void`.
- `true`: an animation is running; the engine draws the tile on the next tick.
- `false`: the frame is static; the engine draws it next only on a new `tile.upsert` for this tile.
- `void` (old renderers, `drawGeneric`): treated as `true`, behaviour unchanged.

The engine keeps a `dirty` flag on the tile: `tile.upsert` and a `true` result set it, a `false` result
clears it. `startExit` (exit) keeps `dirty` set until the exit animation ends. A frame in which no tile
was drawn does not increase `frames` in `metrics`.

## Consequences

- Contract: `src/contracts/ports.ts`, the `draw` result type. Compatible: existing renderers
  compile and draw as before.
- tiles: `drawFrame` and the `anim.ts` helpers (enter, exit, tween), spinner, skeleton return or
  mark "animation running". Renderers return the result.
- engine: `core.ts`, the `dirty` flag and skipping the draw (callgrid-7ab.24).
- No invariants or dependencies.
