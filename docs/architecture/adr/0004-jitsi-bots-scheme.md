# ADR-0004: Jitsi bot scheme — realm, lobby, Mute/Kick, poll

- Status: accepted
- Date: 2026-12-19

## Context

A tile is a Jitsi participant with a canvas camera. We need: N bots from one engine, tools entering via the lobby
with the price in the name, Mute/Kick by the human, and polls. Loopback benchmark: 8 bots, 60 s: 15 fps each,
0.49 cores, 756 MB. Local Jitsi: docker-jitsi-meet stable-11509-2 (`npm run jitsi:dev`).

## Options

1. **Realm**: one engine page in headless Chromium; each bot has its own `JitsiConnection` and `JitsiConference`, canvas
   640×360 → `captureStream(15)` → `createLocalTracksFromMediaStreams`.
2. An iframe per bot (a separate lib-jitsi-meet realm). More memory, but isolates the library's global state.
3. A Playwright page per bot; if short on resources, 10 fps, 480×270, ≤ 6 tiles.

## Decision

- **Bot scheme: 1 (realm).** If live Jitsi shows a lib-jitsi-meet global state conflict
  (one participant id for all, the second join fails), we fall back to option 2; if short on resources, option 3.
  Other code is unaffected: only how `src/modules/engine` starts a bot changes.
- **Roles via JWT** (`JitsiAuth.mint`, contract unchanged): operator and view bots use `operator`/`view` (moderators, skip the lobby);
  tools use `tool` (authenticated, not moderators, knock). Knock name: `"Reddit · $0.0010 · ~1.2s"`.
- **Lobby**: the operator enables it before the first knock. Admit → the bot joins by invitation itself. Deny and timeout: outcome $0.
  A technical join failure (`CONNECTION_FAILED`, `CONFERENCE_FAILED`, `joinLobby` failure, repeated `MEMBERS_ONLY`) is `lobby.denied`
  without `by`: brain marks the tool `failed` and knocks an alternative. A real Deny always has `by`.
  View-bot bypass order: moderator JWT (if the human can Mute/Kick a moderator) → room password →
  whitelist → view bots enter before the lobby is enabled.
- **Fallback "Kick = Deny"**, if the lobby is not controllable: the candidate enters with a price-tag camera; Kick within 6 s is
  a refusal ($0), otherwise admitted.
- **Mute**: each bot has a quiet audio track (noise −60 dB) so the tile menu has Mute; reacts to `TRACK_MUTE_CHANGED`.
  Unmute: private message `"on"`, handled by the engine (ADR-0008).
- **Poll**: the operator calls `getPolls().createPoll`. Otherwise the human creates a poll from a chat hint; failing that,
  keywords in chat (`food`/`museums`/`nightlife`).
- **Resources** (8 animated bots, 600 s, loopback): 0 frozen tiles, 0.80 cores and 906 MB per session.
  `MAX_SESSIONS=4` on an 8 vCPU / 16 GB VM next to Jitsi (CPU-bound). SFU and viewer-side receiving not measured.

**Verified live on local Jitsi:** operator and 6 view bots in one realm, a priced knock,
Admit of two tools, Mute of FilterToggle, and Kick of a moderator card by a human moderator. Findings:
- Jicofo grants the moderator role after `CONFERENCE_JOINED`: `enableLobby` runs only after `USER_ROLE_CHANGED` (`moderator()`
  in `jitsi-join.ts`), otherwise `"user is not moderator"`;
- stock Prosody does not let a moderator past the lobby via JWT (no `mod_token_lobby_bypass`). Our module `callgrid_lobby_bypass`
  (`deploy/jitsi/prosody-plugins-custom`, `XMPP_MUC_MODULES`) grants owner and moderator role in `muc-occupant-pre-join`
  with priority −3. Without the role the join hangs.
Polls were not verified live; the chat fallback above applies.

## Consequences

- Invariants: none new.
- Dependencies: none. `lib-jitsi-meet` loads from the Jitsi host (`/libs/lib-jitsi-meet.min.js`), not from npm.
- Modules: `engine` (realm, roles, lobby, quiet audio track, poll), `launcher` (JWT roles already in `ports.ts`),
  `jitsi` (lobby, polls and the Prosody module in `deploy/jitsi`). Contracts do not change.
