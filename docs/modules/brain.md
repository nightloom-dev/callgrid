# Module brain

- Owner: naezo (see OWNERS)
- Paths: src/modules/brain/, tests/brain/
- Contracts: `protocol.ts`, `planner.ts`
- Related ADRs: ADR-0004 (`lobby.denied` without `by` = technical failure)

## Purpose

The conversation session: the request flow §5.1 (planner → knocks → UI → live), a queue of one request, mapping
of engine events §5.8, the expert voice (§5.6, FilterToggle). Nothing here calls the LLM or Monid directly: everything
comes in as dependencies.

## Public API

- `createSession(SessionDeps)` (`session.ts`) returns `{ state, end, ledger(label, costUsd), connected(),
  onEvent(e: BodyToBrain), dispose() }`. `ledger` is the TTS line on the Switchboard (R-14, kqg.57), `connected` is
  the initial Switchboard tile (kqg.59).
  `SessionDeps`: `emit`, `plan`, `generate` (stream of a program/patch), `makeLobby` (`need`/`admit`/
  `deny(toolId, failed?)`/`kick`), `makeHost` (openui runtime), `voice?`, `admitWaitMs?` (8 s),
  `setZeroOnly?` (Switchboard Mute), `board?` (`mode`/`capUsd`/`spentUsd` for the Switchboard), `llmTokens?`
  (session token total), `humanGoneMs?` (60 s), `maxRequests?` (8). `makeHost` also provides `bind` (→ `tool.bind`).
  brain swallows the lobby's `tool.leave` for a bound tool with `done` (the host stays); at most 1 transit tool without a host: the second
  one leaves at once with `no host · running` (kqg.55, kqg.64).
  Events: `chat.received` (without `toKey`), `lobby.admitted`/`lobby.denied`, `human.joined`/`human.left`,
  `tile.muted`, `tile.kicked` (tool: lobby; Switchboard: a reply and the engine re-joins the operator;
  otherwise: host), `poll.answered`.
- `createVoice({synth, onCost?})` (`voice.ts`): `speak(key, text)` → `speak` with `audioUrl`
  `/api/audio/:id` or `subtitle`; `audio(id)` for `ServerOpts.audio`. `Synth` is implemented by `monid/tts.ts`.

## Depends on

`src/contracts`. Dependency implementations (llm, monid, openui) are supplied by `src/main.ts` (`brainFor`).

## Notes for the worker

- TTL and session end are handled by `server/sessions.ts` (0fi.64); `onEnd` was removed.
- A bound tool sends events with `key` and `toolId` (hzf.26): Mute/Kick of the host tile and voice after bind work.
- brain sends the Switchboard operator tile (lines from lobby `tool.*`, ticker, `status` by request state):
  the initial one on `connected()` (right after session.init; after it the engine sends engine.ready), again on `engine.ready`. `session.init` is server/bootstrap. `llmTokensLastAction` is `SessionDeps.llmTokens`
  (difference from the request start, Mute/Kick/Poll → 0). The TTS line in the ledger is `session.ledger` from `onCost` (kqg.57).
- §5.4 limits are wired in `brainFor` (`limitsFromEnv`, `llmCall`, `ttsAllowed`; `maxRequests` =
  `MAX_PROMPTS_PER_SESSION`). Capability hosts are known only after the stream ends, so bind is late (kqg.55).
- `toolProvider` in `session.ts` keeps a third copy of the capability list, `Out` has its own: callgrid-0fi.21.
- `voice` is one per session (`brainFor`), clips are addressed by `randomUUID` and live until the process ends. `$0-only` and
  room under the cap are decided by the wrapper in main.ts (`ttsAllowed`, `canSpend`/`hold` on `TTS_EST_USD`); `paid`/`stop` were removed (kqg.58).
