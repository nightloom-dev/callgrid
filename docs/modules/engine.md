# Module engine

- Paths: src/modules/engine/ tests/engine/ src/engine.ts
- Related ADRs: ADR-0004 (accepted), ADR-0006 (dirty flag in `core.ts`), ADR-0008 (unmute is a private "on")

## Headless canvas benchmark

Run: `CHROMIUM_PATH=<chrome-headless-shell> node src/modules/engine/probe/run.ts [bots] [seconds]`.
Setup: page `probe/probe.html` with N bots in one realm; each has a 640×360 canvas with a counter, redrawn by
`setInterval` at 15 Hz, `captureStream(15)` → `RTCPeerConnection` (loopback, VP8) → a receiver in the same page;
fps is counted from `framesDecoded` (`getStats`). In headless the page is always visible and focused (`visibilityState`/`hasFocus` are written to the result), so there is no background-tab throttling.

| Bots | Time | fps at receiver | Chromium CPU | Peak RSS |
| --- | --- | --- | --- | --- |
| 1 | 15 s | 15.1 | 0.09 cores | 518 MB |
| 8 | 60 s | 15 for all 8 | 0.49 cores | 756 MB |

Conclusion: the "8 bots in one realm" setup fits in ≤2 cores and ≤1.5 GB, with no freezes in headless.
Loopback load is close to real sending (same encoding), without an SFU or network overhead.

## Resource footprint

Measured live session footprint: ~0.80 cores and ~906 MB per session, `MAX_SESSIONS=4` (ADR-0004).

## Operator and tool bots

Core (`core.ts`): `tool.knock` → `deps.knock` (a knock with the name from the message, e.g. "Reddit · $0.0010 · ~1.2s"; a price-tag camera on canvas);
resolve = `lobby.admitted` + `bot.joined{toolId}`, refusal = `lobby.denied`. A knock waits for the operator bot to join (it enables the lobby before the first knock).
Bot → protocol: `onKicked` → `tile.kicked`, `onMuted` → `tile.muted{muted,by}` (by `key` or `toolId`), chat → `chat.received`
(public: only from the operator bot; private: from the addressed tile with `toKey`); `chat.send` → operator `say`; `session.end` also removes tool bots.
`jitsi-bot.ts` is `wrapConference(JitsiMeetJS, conf)`: Kick = `KICKED`, Mute = `TRACK_MUTE_CHANGED` of its own audio track with actor ≠ null,
chat = `MESSAGE_RECEIVED`/`PRIVATE_MESSAGE_RECEIVED`. Join (`jitsi-join.ts`): `setLastN(0)`, `p2p.enabled=false`, `disableSimulcast`, a silent audio track
(noise, gain 0.001 = −60 dB) on each bot (Mute in the tile menu), operator: `enableLobby()` after joining, tool: `knockAsTool`
(`MEMBERS_ONLY_ERROR` → `joinLobby(name)`; `CONFERENCE_JOINED` = Admit, Deny = `CONFERENCE_ACCESS_DENIED` only after a knock; a repeated `MEMBERS_ONLY`, a `joinLobby` failure, `ACCESS_DENIED` before a knock, joining without a knock, or the operator not joined give `lobby.denied` without `by`).
Tests: `tests/engine/jitsi-bot.test.ts` (fake conference), `engine.test.ts` (core in Chromium with a fake join: knock, Admit/Deny, Mute, Kick, chat).

## Connection pool, tool.bind, reconnect, and robot

`pool.ts`: 8 warmed-up `JitsiConnection`s (view JWT) on `session.init`; a view bot takes one (`conn` in `joinAsCanvasBot`); a dropped/expired one joins as before.
`tool.bind`: an admitted tool bot (`ToolBot` in `core.ts`) draws tile `key` into its camera in the **frame loop** without a new join (before the tile: the price tag), `rename` = `setDisplayName` from the tile's `displayName`;
`tool.status` updates `state`/`badge` of the Tool tile. WS: a drop → reconnect with pauses of 0.25–5 s; events during the drop are buffered (≤200); a repeated `session.init` recreates nothing. `metrics.frameMs` is the longest frame per second.
Robot (`robot.ts`, `src/robot.html`): `robot.start({libUrl, room, jwt, name})`, then `robot.api.admit/deny/mute/kick(name-substring)`, `whisper(name, text)`
("on" to a tile is unmute, ADR-0008), `knocking()`. The `robot.js` bundle is built by `scripts/build.mjs`; `tool.leave` is handled by `core.ts`.

## Live integration and runtime behavior

`e2e/live/` runs the engine and robot in Chromium against `.jitsi-dev`:
knock, Admit/Deny, Mute, Kick, native poll, and voice (`speak`) are verified against real lib-jitsi-meet.
`tool.bind` is not exercised in fixture-based live runs because fixture runs complete immediately.
ADR-0008: a private "on" to a tile in `wire` → `bot.unmute?.()` (`jitsi-bot`: unmute of its own audio track) and `tile.muted{muted:false}`.
Kick: the kicked bot's leave goes right after the frame with brain's reply (`afterFrame`), fallback deadline `KICK_LEAVE_MS` = 2 s;
`session.end`/`stop` cancel pending leaves.
Host tile: `newEntry` creates a view bot for any tile with role≠tool; on `tool.bind` the key's view bot leaves, and the tile
is drawn by the tool bot (one participant per key; brain keeps "at most 1 transit"). The tool bot carries `key` and `toolId`:
`speak`/`speak.stop`, Mute, Kick and "on" for the bound tile go to it.
ADR-0006: the engine redraws a tile until `draw` returns `false`. There is no `generic.ts` fallback:
a tile without a renderer is not drawn.
