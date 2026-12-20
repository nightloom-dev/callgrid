# Module engine

- Owner: naezo (see OWNERS)
- Paths: src/modules/engine/ tests/engine/ src/engine.ts
- Related ADRs: ADR-0004 (accepted), ADR-0006 (dirty flag in `core.ts`), ADR-0008 (unmute is a private "on")

## Spikes S1–S2

Docker is unavailable (`docker ps`: permission denied), so Jitsi was not started. Everything that does not need it was checked.

Run: `CHROMIUM_PATH=<chrome-headless-shell> node src/modules/engine/probe/run.ts [bots] [seconds]`.
Setup: page `probe/probe.html` with N bots in one realm; each has a 640×360 canvas with a counter, redrawn by
`setInterval` at 15 Hz, `captureStream(15)` → `RTCPeerConnection` (loopback, VP8) → a receiver in the same page;
fps is counted from `framesDecoded` (getStats). In headless the page is always visible and focused (`visibilityState`/`hasFocus` are written to the result), there is no background-tab throttling; for bots in headless this is the answer.

| Bots | Time | fps at receiver | Chromium CPU | Peak RSS |
| --- | --- | --- | --- | --- |
| 1 | 15 s | 15.1 | 0.09 cores | 518 MB |
| 8 | 60 s | 15 for all 8 | 0.49 cores | 756 MB |

Conclusion: the "8 bots in one realm" setup fits in ≤2 cores and ≤1.5 GB, with no freezes in headless (the page there is always visible and focused; a background tab in headful is not checked).
Loopback load is close to real sending (same encoding), but without an SFU and network; a viewer receiving 8 tiles is not included.

Not checked: a background tab in headful / the judge's tab (R-4 b). Needs Jitsi (U1): joining via lib-jitsi-meet (`jitsi-join.ts` is written, not run),
distinct participant ids, a viewer in Tile View, `createLocalTracksFromMediaStreams` on a real JitsiLocalTrack,
simulcast/bitrate limits on the server. The choice of setup (realm / iframe / page) in ADR-0004 comes after a live check.

## Spikes S3–S4, live runner, S8

Full logs, measurements and "not checked" lists are in `docs/archive/engine-spikes.md`. Result: S8 is 0.80 cores and 906 MB per session, MAX_SESSIONS=4 (ADR-0004). S1–S3 passed live on the `.jitsi-dev` stand (e2e-live AC-1, ADR-0004); the S4 poll did not.

## U3b: operator and tool bots (callgrid-7ab.12)

Core (`core.ts`): `tool.knock` → `deps.knock` (a knock with the name from the message, e.g. "Reddit · $0.0010 · ~1.2s"; a price-tag camera on canvas);
resolve = `lobby.admitted` + `bot.joined{toolId}`, refusal = `lobby.denied`. A knock waits for the operator bot to join (it enables the lobby before the first knock).
Bot → protocol: `onKicked` → `tile.kicked`, `onMuted` → `tile.muted{muted,by}` (by `key` or `toolId`), chat → `chat.received`
(public: only from the operator bot; private: from the addressed tile with `toKey`); `chat.send` → operator `say`; `session.end` also removes tool bots.
`jitsi-bot.ts` is `wrapConference(JitsiMeetJS, conf)`: Kick = `KICKED`, Mute = `TRACK_MUTE_CHANGED` of its own audio track with actor ≠ null,
chat = `MESSAGE_RECEIVED`/`PRIVATE_MESSAGE_RECEIVED`. Join (`jitsi-join.ts`): `setLastN(0)`, `p2p.enabled=false`, `disableSimulcast`, a silent audio track
(noise, gain 0.001 = −60 dB) on each bot (Mute in the tile menu), operator: `enableLobby()` after joining, tool: `knockAsTool`
(`MEMBERS_ONLY_ERROR` → `joinLobby(name)`; `CONFERENCE_JOINED` = Admit, Deny = `CONFERENCE_ACCESS_DENIED` only after a knock; a repeated `MEMBERS_ONLY`, a `joinLobby` failure, `ACCESS_DENIED` before a knock, joining without a knock, or the operator not joined give `lobby.denied` without `by`).
Tests: `tests/engine/jitsi-bot.test.ts` (fake conference), `engine.test.ts` (core in Chromium with a fake join: knock, Admit/Deny, Mute, Kick, chat).

Not checked (no live Jitsi and no docker): the whole chain with the real lib-jitsi-meet: event and error names (`MEMBERS_ONLY_ERROR` as the "lobby enabled" signal,
which event the knocker gets on Deny), that `TRACK_MUTE_CHANGED` reaches the local track with an actor on remote mute, `joinLobby`/`enableLobby` with these JWTs,
private messages to tile bots, the real absence of echo of own messages, `createLocalTracksFromMediaStreams` for audio, `AudioContext` in headless without a gesture.
The operator's greeting in chat (SPEC §6.2), polls, `human.joined/left`, `tool.bind/leave` are not in U3b. Tail 7ab.23 is done: `setLastN(0)`, p2p off and `disableSimulcast` are in the module's `jitsi-join.ts`/`jitsi-config.ts` (not in `probe/`).

## U4: pool, tool.bind, reconnect, robot (callgrid-0fi.8)

`pool.ts`: 8 warmed-up `JitsiConnection`s (view JWT) on `session.init`; a view bot takes one (`conn` in `joinAsCanvasBot`); a dropped/expired one joins as before.
`tool.bind`: an admitted tool bot (`ToolBot` in `core.ts`) draws tile `key` into its camera in the **frame loop** without a new join (before the tile: the price tag), `rename` = `setDisplayName` from the tile's displayName;
`tool.status` updates `state`/`badge` of the Tool tile. WS: a drop → reconnect with pauses of 0.25–5 s; events during the drop are buffered (≤200); a repeated `session.init` recreates nothing. `metrics.frameMs` is the longest frame per second.
Robot (`robot.ts`, `src/robot.html`): `robot.start({libUrl, room, jwt, name})`, then `robot.api.admit/deny/mute/kick(name-substring)`, `whisper(name, text)`
("on" to a tile is unmute, ADR-0008), `knocking()`. Poll answers are in U10. The `robot.js` bundle is built by `scripts/build.mjs`; `tool.leave` is handled by `core.ts`.

## Live stand (M1–M2)

`e2e/live/` (AC-1, 2, 7, 8, 9, 10, 11, 13, 14, 15, 17, 20) runs the engine and robot in Chromium against `.jitsi-dev`:
knock, Admit/Deny, Mute, Kick, native poll (kqg.46) and voice (`speak`) are checked on the real lib-jitsi-meet.
At M3 there are no live fixme left, except the M0 stubs (`ac-0.*`). `tool.bind` was not checked live: on fixtures the run is instant,
so bind does not happen. The "not checked" lists above are M0 history.
ADR-0008: a private "on" to a tile in `wire` → `bot.unmute?.()` (`jitsi-bot`: unmute of its own audio track) and `tile.muted{muted:false}`.
Kick: the kicked bot's leave goes right after the frame with brain's reply (`afterFrame`), fallback deadline `KICK_LEAVE_MS` = 2 s
(AC-8); `session.end`/`stop` cancel pending leaves.
Host tile: `newEntry` creates a view bot for any tile with role≠tool; on `tool.bind` the key's view bot leaves, and the tile
is drawn by the tool bot (one participant per key, kqg.55; brain keeps "at most 1 transit"). The tool bot carries `key` and `toolId`:
`speak`/`speak.stop`, Mute, Kick and "on" for the bound tile go to it (hzf.26).
ADR-0006: the engine redraws a tile until `draw` returns `false` (tiles: since 0fi.61). There is no `generic.ts` fallback:
a tile without a renderer is not drawn (callgrid-kqg.53).
