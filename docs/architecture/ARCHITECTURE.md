# callgrid architecture

> Fixed in M0, approved at the M0 demo. Drift from the code is handled by `arch-auditor`.
> Last audit: M3, 2026-12-20 10:30Z (lead/naezo-close-m3 f08943f = origin/main 3fdbb23 + lead's e2e).

## Stack

Node 24 (type stripping, erasable TS), esbuild for browser bundles (ADR-0003); `@openuidev/lang-core`,
`zod`, `@anthropic-ai/sdk`, `ws` (ADR-0005). The engine (`dist/engine.html`) is a page in Chromium. In tests
and e2e it is driven by Playwright (dev dependency). Production: `ENGINE_MODE=chromium` is the launcher with `EngineHost` on
`playwright-core` (ADR-0007); otherwise `manual`: the engine and human links are printed to the console (SPEC §6.5).

## Modules

| Module | Purpose | Owner | Doc |
| --- | --- | --- | --- |
| contract | tile types, WS protocol + validators, planner (`Plan`), ports §4.3, fixtures | naezo | docs/modules/contract.md |
| server | HTTP + static files, WS hub, replay, session registry (`Sessions`), first messages to the engine (`bootstrap`) | naezo | docs/modules/server.md |
| brain | session flow §5.1, event mapping §5.8, expert voice | naezo | docs/modules/brain.md |
| openui | OpenUI Lang library, system prompt, runtime host (program → `tile.*`, `tool.bind`) | naezo | docs/modules/openui.md |
| llm | provider (Anthropic / replay / recording), planner, UI generation, args mapping and row extraction | naezo | docs/modules/llm.md |
| monid | Monid client, tool lobby (knock → run → failover), spend cap §5.4, TTS | naezo | docs/modules/monid.md |
| engine | Jitsi bots, operator, canvas loop, audio (`src/engine.ts`), robot for e2e | naezo | docs/modules/engine.md |
| tiles | canvas renderers `TileRendererMap` (all 11 kinds) | naezo | docs/modules/tiles.md |
| launcher | Jitsi JWT (`JitsiAuth`), the `/` page and `POST /api/sessions`, `EngineHost` | naezo | docs/modules/launcher.md |
| jitsi | `deploy/`: dev stand (Prosody module `callgrid_lobby_bypass`) and VM | naezo | docs/modules/jitsi.md |
| root | `src/main.ts` (wiring), `scripts/build.mjs`, configs | naezo | this file |

Paths are in `OWNERS`. Server: `src/main.ts`; browser: `src/engine.ts` (bundle `dist/engine.js`).

## Boundaries and contracts

- Contracts in code: `src/contracts/` (`index.ts` re-exports everything). `docs/architecture/contracts/` holds
  only a README. They change through an ADR; workers may not touch them (`worker_protected`).
- A module does not import another module: `src/modules/<a>` → `src/modules/<b>` is forbidden (INV-6); contracts are
  leaves (INV-7). Importing another module is allowed only for the wiring roots: `src/main.ts` and `src/engine.ts`.
- **Ports** (SPEC §4.3, `contracts/ports.ts`): `JitsiAuth`, `EngineHost`, `Sessions`/`SessionHandle`,
  `TileRenderer`/`TileRendererMap`. Only these are named contracts between processes and modules.
- **Structural seams** inside a process: the consumer declares the interface. These are `brain/session.ts` `SessionDeps`,
  `brain/voice.ts` `Synth`, `monid/lobby.ts` `LobbyDeps` (mapArgs and extractRows as functions), `server/server.ts`
  `ServerOpts`, `server/sessions.ts` `SessionsOpts`, `launcher/launcher.ts` `LauncherOpts`, `openui/host.ts`
  `HostOptions`, `engine/core.ts` `EngineDeps`. The provider implements them without importing them; compatibility is checked by
  `tsc` in `main.ts`/`engine.ts`. A module must not redeclare types and lists from `src/contracts`. This is currently
  violated: the `Out` type and the capability list live in three modules (callgrid-0fi.21, deferred).

## Data flows

Scenario A (SPEC §5.1), as in the code:

0. Session start: `POST /api/sessions` (launcher, `ENGINE_MODE=chromium`) or a session at startup (`manual`) →
   `server.createSessions().create` → `EngineHost.spawn`. The engine connects to WS, `ServerOpts.onConnect`
   sends `server/bootstrap`: `session.init` (JWT operator/view/tool from `JitsiAuth`), then `sessions.connect` →
   brain `connected()` sends the Switchboard tile. When its operator bot joins, the engine sends `engine.ready`.
1. The human types in the Jitsi chat. The operator bot (engine) sends `chat.received` over WS. `server` checks it with
   `parseBodyToBrain` and passes it to the session's `onEvent` (`Sessions` → `brain.createSession`).
2. brain: `llm.plan` (Haiku, structured output, `parsePlan`) → `Plan`. Limits §5.4: `limitsFromEnv` in
   `brainFor`: every LLM call goes through `spend.llmCall()`, the request count is `maxRequests` = `MAX_PROMPTS_PER_SESSION`.
   For each `need`, brain calls
   `monid.lobby.need`: discover → `pickPlan` → (`$0-only`: free only) → `tool.knock` + `tool.status`.
   Engine puts the tool bot into the lobby.
3. The human presses Admit/Deny in Jitsi. Engine sends `lobby.admitted`/`lobby.denied` (without `by`: a technical
   join failure, ADR-0004). Then lobby does `mapArgs` (llm) → `spend.canSpend`/`hold` → `monid.run`
   (`maxCost`) → `settle` → `extractRows` (llm). On an empty response, an error or a timeout: failover to an
   alternative. Rows stay in the session lobby; brain builds the Switchboard rows from `tool.knock`/`tool.status`.
4. After the first Admit (or after 8 s) brain streams the program: `generate` = `llm.generateUi` with the prompt
   `openui.buildSystemPrompt`. Chunks go to `openui.host`: lang-core parser → runtime → Query via
   `toolProvider` (rows from step 3) → `tile.upsert`/`tile.remove` (≤ 7 tiles, keys are stable).
   Capability hosts are known only after the stream ends: brain calls `host.bind(toolId, cap)` on
   `lobby.admitted` and after `host.end()`; if there is a host → `tool.bind`: the tool bot draws the tile, the key's view bot leaves
   (one participant per key, R-13). The lobby sends `tool.leave` to any tool when its run ends; brain swallows it for
   the bound one with `done` (it stays the host) and passes it through for the rest. At most 1 transient (hostless) tool: a second admitted
   tool without a host leaves at once (`tool.leave "no host · running"` from brain), the run continues.
5. Engine draws the tiles on canvas (`tiles`) and shows each one in the conference through a bot: a view bot, or, for a host tile after
   `tool.bind`, the tool bot: its events carry `key` and `toolId`; voice, Mute and Kick go to it (hzf.26).
   Kick, Mute, polls and `human.*` come back as events (§5.8). Tile unmute is a private "on", handled by the
   engine (ADR-0008). FilterToggle voice: `brain/voice` → `monid/tts` → `speak`; in `$0-only`
   (`spend.ttsAllowed()`) or with no room under the cap (`canSpend`/`hold` on `TTS_EST_USD` in `brainFor`): a subtitle without
   TTS. The actual TTS price goes to `spend.settle` and a ledger row in `session.ledger` (R-14). Switchboard (owned by brain):
   ticker from `host.onTicker`, `rows` from `tool.*` and TTS, `mode`/`capUsd`/`spentUsd` from `spend.board()`,
   `llmTokensLastAction` is the difference in `SessionDeps.llmTokens` (sum of the provider's `onUsage`, wrapper in `brainFor`)
   since the action started, `status` follows the request state (planning/knocking/streaming/ready).
6. End: the TTL and `session.end` from brain end the session in `server/sessions.ts` (`dispose`). Launcher (`sweep`
   every 2 s) sees that the session is gone and shuts the engine down with `killGraceMs` = 3 s: the bots have time to leave the MUC.
   Chromium crash: `EngineHost.onGone` → `sessions.end`. Prosody removes ghosts after
   `smacks_hibernation_time` = 10 s (`deploy/jitsi/.env.example`).

Dev modes of `src/main.ts`: `--replay <scenario>` (Body from a fixture, no brain), `--fake-llm`,
`--fake-monid[=empty|slow|timeout]` (recordings in `fixtures/`; forbidden in production).

**Known discrepancies at f08943f.** Everything from the M2 audit is merged: kqg.42 (ADR-0008), kqg.48, kqg.55, kqg.56,
kqg.57, kqg.58, 0fi.64, 0fi.66. New (M3 audit):
- After `tool.bind`, voice, Mute, Kick and "on" for the host tile did not arrive (tool bot events without `key`): hzf.26 merged.
- Idempotency-Key repeated across sessions (toolId, `tts-<seq>`): hzf.21 merged into origin/main 9f4e125, after f08943f.
- The ≤ 1 transient rule counts "host not known yet" (stream not finished) as "no host": a second tool admitted
  before the stream ends leaves at once and can no longer become a host (P2, no task).
- Modules read `DEMO_VIDEO_URL`, `LLM_MODEL_FAST`, `LLM_MODEL_UI` from `process.env` themselves; the names are not in `.env.example` (P3).
- Left over from M0–M1: `Out` in three modules, the capability list is duplicated (0fi.21, deferred). Exports used only
  by tests (`knip --production`: 13 of them, `pickCandidates`, `DEFAULT_LIMITS`, `replayProvider` and others): 0fi.65 (deferred).

## Decisions

See `adr/`. Only the outcome here, no history.

- ADR-0001: decisions go through ADRs in `adr/`.
- ADR-0002: TS profile toolchain: tsc, eslint, dependency-cruiser, vitest, Playwright, jscpd, knip, gitleaks;
  the single gate is `scripts/verify`.
- ADR-0003: layout `src/modules/<m>/`, contracts in `src/contracts/`, esbuild bundles in `dist/` (`engine.js`,
  `robot.js`). No keys in the bundles: test `tests/server/bundle-keys.test.ts`.
- ADR-0004 (accepted: S1–S3 live on the local stand, lobby via JWT with the Prosody module
  `callgrid_lobby_bypass`; poll S4 not run live, its fallback still applies): realm scheme for bots
  (one engine page, each bot has its own connection). JWT roles: operator and view are moderators, tool
  knocks in the lobby. A technical join failure = `lobby.denied` without `by` (brain does failover). Mute works
  through a quiet −60 dB audio track, the poll is the operator's `createPoll`, `MAX_SESSIONS` ≤ 4 (default 2).
- ADR-0005: brain and server runtime dependencies: lang-core, zod, Anthropic SDK, ws; `DO_NOT_TRACK=1`.
  lib-jitsi-meet, JWT, Monid and HTTP use no packages.
- ADR-0006: `TileRenderer.draw` returns `false` for a static frame; the engine redraws a tile only
  after an upsert or while an animation runs (dirty flag). Done in engine and tiles.
- ADR-0007: `playwright-core` is a runtime dependency, imported only by launcher (EngineHost). Browser:
  `npx playwright install chromium`.
- ADR-0008: tile unmute is a private "on" to the bot; the engine calls `bot.unmute?.()` and sends
  `tile.muted{muted:false}`, brain returns to `paid`. Done (kqg.42); robot sends "on" via `whisper`.
