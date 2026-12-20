# Module tiles

- Owner: naezo (see OWNERS)
- Paths: `src/modules/tiles/`, `tests/tiles/`, `assets/` (Inter fonts, OFL: `assets/fonts/OFL.txt`)
- Contracts: `src/contracts/tiles.ts` (TileSpec/TileProps), `src/contracts/ports.ts` (TileRenderer)
- Related ADRs: ADR-0003, ADR-0006 (`draw` → `false` for a static frame)

## Purpose

Draws tiles on a 640×360 canvas (SPEC §6.3, §7): the frame (border, title, body, bottom line), tokens,
tweens, enter/exit, a skeleton for `partial`. Depends only on TileSpec and the TileRenderer port. All 11 kinds are done (10 from SPEC §7 and the service kind `Tool`).

## Public API

- `tileRenderers`: `TileRendererMap` (all 11 kinds): `draw(ctx, spec, now)` → `true` while an animation runs, `false` for a static frame (ADR-0006); `now` in ms; tween/enter state is kept by `spec.key`.
- `loadFonts(base?)`: FontFace Inter (latin+cyrillic, 400/700) before the first frame.
- `startExit(key, now)`: start the exit ("👋" 600 ms). **The engine must call `forget(key)` after the exit**, otherwise
  the key's state leaks and a repeated enter with the same key is not animated.
- `forget(key)`: reset the key's state.

## Depends on

Only `src/contracts`. Browser canvas 2D, no new npm dependencies.

## Notes for the worker

- Text ≥ 24 px, main numbers ≥ 72 px; fitting is done by `fitText` (shrink down to 24, then "…").
- AC-18 contrast (lead's decision): for TEXT (and fills under text) red is `C.outsiderText` `#FF9BAB`
  (9.6:1 against background `#0B0F1A`); `#FF5370` (6.1:1) is only for non-text elements (bars, borders, dots).
- The Switchboard ticker is monospace (AC-11), `MONO`.
- Switchboard: up to 6 lines; on overflow 5 lines + "+N more" with the sum of `costUsd` of the hidden ones.
- The test `tests/tiles/chromium.test.ts` measures text in a real Chromium; without a browser it is skipped
  (`CHROMIUM_PATH` is your own binary).
