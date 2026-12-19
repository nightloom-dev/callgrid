# callgrid architecture

## Stack

Node 24 (type stripping, erasable TypeScript), esbuild for browser bundles (ADR-0003); `@openuidev/lang-core`,
`zod`, `@anthropic-ai/sdk`, `ws` (ADR-0005). The engine (`dist/engine.html`) is a page in Chromium. In tests
and e2e it is driven by Playwright (dev dependency). Production: `ENGINE_MODE=chromium` runs the launcher with `EngineHost` on
`playwright-core` (ADR-0007); otherwise `manual` prints the engine and human links to the console.

## Modules

| Module | Purpose | Doc |
| --- | --- | --- |
| contract | tile types, WS protocol + validators, planner (`Plan`), ports, fixtures | docs/modules/contract.md |
| server | HTTP + static files, WS hub, replay, session registry (`Sessions`), first messages to the engine (`bootstrap`) | docs/modules/server.md |
| brain | session flow, event mapping, expert voice | docs/modules/brain.md |
| openui | OpenUI Lang library, system prompt, runtime host (program → `tile.*`, `tool.bind`) | docs/modules/openui.md |
| llm | provider (Anthropic / replay / recording), planner, UI generation, args mapping and row extraction | docs/modules/llm.md |
| monid | Monid client, tool lobby (knock → run → failover), spend cap, TTS | docs/modules/monid.md |
| engine | Jitsi bots, operator, canvas loop, audio (`src/engine.ts`), robot for e2e | docs/modules/engine.md |
| tiles | canvas renderers `TileRendererMap` (all 11 kinds) | docs/modules/tiles.md |
| launcher | Jitsi JWT (`JitsiAuth`), the `/` page and `POST /api/sessions`, `EngineHost` | docs/modules/launcher.md |
| jitsi | `deploy/`: local dev setup (Prosody module `callgrid_lobby_bypass`) and VM | docs/modules/jitsi.md |
| root | `src/main.ts` (wiring), `scripts/build.mjs`, configs | this file |

Server entry point: `src/main.ts`; browser entry point: `src/engine.ts` (bundle `dist/engine.js`).

## Boundaries and contracts

- Contracts in code: `src/contracts/` (`index.ts` re-exports everything). `docs/architecture/contracts/` holds
  only a README. Contract changes are documented via ADRs.
- A module does not import another module: `src/modules/<a>` → `src/modules/<b>` is forbidden (`no-cross-module`);
  contracts are leaves (`contracts-are-leaves`). See `INVARIANTS.md`. Importing another module is allowed only for
  the wiring roots: `src/main.ts` and `src/engine.ts`.
- **Ports** (`contracts/ports.ts`): `JitsiAuth`, `EngineHost`, `Sessions`/`SessionHandle`,
  `TileRenderer`/`TileRendererMap`. Only these are named contracts between processes and modules.
- **Structural seams** inside a process: the consumer declares the interface. These are `brain/session.ts` `SessionDeps`,
  `brain/voice.ts` `Synth`, `monid/lobby.ts` `LobbyDeps` (mapArgs and extractRows as functions), `server/server.ts`
  `ServerOpts`, `server/sessions.ts` `SessionsOpts`, `launcher/launcher.ts` `LauncherOpts`, `openui/host.ts`
  `HostOptions`, `engine/core.ts` `EngineDeps`. The provider implements them without importing them; compatibility is checked by
  `tsc` in `main.ts`/`engine.ts`. A module must not redeclare types and lists from `src/contracts`.

## Data flows

End-to-end session flow:

0. Session start: `POST /api/sessions` (launcher, `ENGINE_MODE=chromium`) or a session at startup (`manual`) →
   `server.createSessions().create` → `EngineHost.spawn`. The engine connects to WS, `ServerOpts.onConnect`
   sends `server/bootstrap`: `session.init` (JWT operator/view/tool from `JitsiAuth`), then `sessions.connect` →
   brain `connected()` sends the Switchboard tile. When its operator bot joins, the engine sends `engine.ready`.
1. The human types in the Jitsi chat. The operator bot (engine) sends `chat.received` over WS. `server` checks it with
   `parseBodyToBrain` and passes it to the session's `onEvent` (`Sessions` → `brain.createSession`).
2. brain: `llm.plan` (Haiku, structured output, `parsePlan`) → `Plan`. Session limits are configured via `limitsFromEnv` in
   `brainFor`: every LLM call goes through `spend.llmCall()`, and the request count is bounded by `maxRequests` = `MAX_PROMPTS_PER_SESSION`.
   For each `need`, brain calls `monid.lobby.need`: discover → `pickPlan` → (`$0-only`: free only) → `tool.knock` + `tool.status`.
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
   (one participant per key). The lobby sends `tool.leave` to any tool when its run ends; brain swallows it for
   the bound one with `done` (it stays the host) and passes it through for the rest. At most 1 transient (hostless) tool: a second admitted
   tool without a host leaves at once (`tool.leave "no host · running"` from brain), the run continues.
5. Engine draws the tiles on canvas (`tiles`) and shows each one in the conference through a bot: a view bot, or, for a host tile after
   `tool.bind`, the tool bot: its events carry `key` and `toolId`; voice, Mute and Kick go to it.
   Kick, Mute, polls and `human.*` come back as events. Tile unmute is a private "on", handled by the
   engine (ADR-0008). FilterToggle voice: `brain/voice` → `monid/tts` → `speak`; in `$0-only`
   (`spend.ttsAllowed()`) or with no room under the cap (`canSpend`/`hold` on `TTS_EST_USD` in `brainFor`): a subtitle without
   TTS. The actual TTS price goes to `spend.settle` and a ledger row in `session.ledger`. Switchboard (owned by brain):
   ticker from `host.onTicker`, `rows` from `tool.*` and TTS, `mode`/`capUsd`/`spentUsd` from `spend.board()`,
   `llmTokensLastAction` is the difference in `SessionDeps.llmTokens` (sum of the provider's `onUsage`, wrapper in `brainFor`)
   since the action started, `status` follows the request state (planning/knocking/streaming/ready).
6. End: the TTL and `session.end` from brain end the session in `server/sessions.ts` (`dispose`). Launcher (`sweep`
   every 2 s) sees that the session is gone and shuts the engine down with `killGraceMs` = 3 s: the bots have time to leave the MUC.
   Chromium crash: `EngineHost.onGone` → `sessions.end`. Prosody removes ghosts after
   `smacks_hibernation_time` = 10 s (`deploy/jitsi/.env.example`).

Dev modes of `src/main.ts`: `--replay <scenario>` (Body from a fixture, no brain), `--fake-llm`,
`--fake-monid[=empty|slow|timeout]` (recordings in `fixtures/`; forbidden in production).

## Decisions

See `adr/`. Only the outcome here, no history.

- ADR-0002: TypeScript toolchain: tsc, eslint, dependency-cruiser, vitest, Playwright, jscpd, knip, gitleaks;
  enforced via npm scripts and CI.
- ADR-0003: layout `src/modules/<m>/`, contracts in `src/contracts/`, esbuild bundles in `dist/` (`engine.js`,
  `robot.js`). No keys in the bundles: test `tests/server/bundle-keys.test.ts`.
- ADR-0004: realm scheme for bots (one engine page, each bot has its own connection). JWT roles: operator and view are
  moderators (bypassing lobby via the Prosody module `callgrid_lobby_bypass`), tool knocks in the lobby. A technical
  join failure = `lobby.denied` without `by` (brain does failover). Mute works through a quiet −60 dB audio track,
  polls use the operator's `createPoll` (with chat fallback), `MAX_SESSIONS` ≤ 4 (default 2).
- ADR-0005: brain and server runtime dependencies: lang-core, zod, Anthropic SDK, ws; `DO_NOT_TRACK=1`.
  lib-jitsi-meet, JWT, Monid and HTTP use no packages.
- ADR-0006: `TileRenderer.draw` returns `false` for a static frame; the engine redraws a tile only
  after an upsert or while an animation runs (dirty flag).
- ADR-0007: `playwright-core` is a runtime dependency, imported only by launcher (EngineHost). Browser:
  `npx playwright install chromium`.
- ADR-0008: tile unmute is a private "on" to the bot; the engine calls `bot.unmute?.()` and sends
  `tile.muted{muted:false}`, brain returns to `paid`; robot sends "on" via `whisper`.
