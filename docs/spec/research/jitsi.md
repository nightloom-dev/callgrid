# Research: Jitsi Meet — "components = live participants"

Taken 2026-12-19 from the sources of `jitsi/lib-jitsi-meet` (master), `jitsi/jitsi-meet` (master), the handbook and the JaaS docs.
Tags: **[V]** — verified against a source (link next to it), **[A]** — assumption or memory, checked by a spike (PHASE0 §3).

## 1. A bot publishes a canvas as a camera

- [V] `JitsiMeetJS.createLocalTracksFromMediaStreams(tracksInfo): JitsiLocalTrack[]`, synchronous. Element:
  `{ mediaType, sourceType, stream, track, videoType? }`; exactly one track of the needed `mediaType` is taken from `stream`
  (0 or >1 — `JitsiTrackError`). Video: `canvas.captureStream(15)`, audio:
  `AudioContext.createMediaStreamDestination().stream`. Then `conference.addTrack(t)`.
  https://raw.githubusercontent.com/jitsi/lib-jitsi-meet/master/JitsiMeetJS.ts
- [A] Working `sourceType`/`videoType` (`camera`) — spike S1.
- [V] Receive nothing: `conference.setLastN(0)` and `setReceiverConstraints({ lastN: 0 })`.
  https://raw.githubusercontent.com/jitsi/lib-jitsi-meet/master/JitsiConference.ts
- [A] Other participants' audio still arrives — do not create `<audio>` for remote tracks.

## 2. Several participants from one process

- [V] It is not forbidden, but there are module singletons: `JitsiMeetJS.init` → `Settings.init`, `Statistics.init`,
  `RTC.init`; global `mediaDevices`, `window.connectionTimes`. No confirmation found that "8 `JitsiConnection` in one
  JS context work". (same source, `JitsiMeetJS.ts`)
- [A] Risk: a shared `Settings` (localStorage, id) for all bots. Fallback schemes: a same-origin iframe per bot (its own
  realm and lib-jitsi-meet globals), then a Playwright page per bot. Spike S2 decides.

## 3. Lobby (waiting room)

- [V] The knocking side: `conference.join()` fails with `conference.connectionError.membersOnly` (`MEMBERS_ONLY_ERROR`),
  then `conference.joinLobby(displayName, email): Promise<void>`.
  https://raw.githubusercontent.com/jitsi/lib-jitsi-meet/master/JitsiConferenceErrors.ts
- [V] `Lobby.js`: `displayName` goes into presence as `nick` — the string "Reddit · $0.0010 · ~1.2s" is passed through.
  How the moderator UI will show it — [A], S3. https://raw.githubusercontent.com/jitsi/lib-jitsi-meet/master/modules/xmpp/Lobby.js
- [V] Admit: the moderator sends an invite; the knocking side gets `INVITE_MESSAGE_RECEIVED` and joins by itself with
  `mainRoom.join(invitePassword)`. There is no separate "admitted" — success = `CONFERENCE_JOINED`.
- [V/A] Deny: the knocking side is thrown out of the lobby room (`MUC_DENIED_ACCESS`); in the conference errors it is
  `CONFERENCE_ACCESS_DENIED` (`conference.connectionError.accessDenied`). That the two names correspond — [A].
- [V] Moderator bot: `conference.enableLobby()` (moderator only), `lobbyApproveAccess(id | id[])`,
  `lobbyDenyAccess(id)`; events `LOBBY_USER_JOINED/LEFT/UPDATED`.
  https://raw.githubusercontent.com/jitsi/lib-jitsi-meet/master/JitsiConferenceEvents.ts
- [V] A `Lobby.js` detail: approve/deny fail until the moderator has joined the lobby room (it connects by itself
  when the user is a moderator and members-only is on).
- [A] How the moderator UI shows 4 simultaneous knocks (notification grouping, participants panel) — S3.
- [A] Lobby bypass for tile bots: a moderator with a JWT joins without knocking (JaaS FAQ:
  https://developer.8x8.com/jaas/docs/faq); room password; `muc_lobby_whitelist` (self-hosted) — S3.

## 4. Remote mute, kick, ask to unmute

- [V] `TRACK_MUTE_CHANGED(track, participantThatMutedUs | null)` — the muted bot knows the actor.
- [V] `conference.muteParticipant(id, mediaType='audio')` — technically video too. Whether the moderator has "Stop
  video" on someone else's tile in the UI — [A].
- [V] AV moderation: `AV_MODERATION_APPROVED/REJECTED(mediaType)` for the local user. No separate "ask to unmute"
  event without AV moderation was found — [A].
- [A] The Mute button in the tile menu exists only if the participant has an audio track → every bot gets a silent audio track.
- [V] Kick: `KICKED(actorParticipant, reason)`, `PARTICIPANT_KICKED(initiator, kicked)`.
- [A] Whether a moderator can kick/mute another moderator in the current UI — not found, S3 (matters if tile bots
  join as moderators to bypass the lobby).

## 5. Polls

- [V] Not JSON in the chat. `modules/xmpp/Polls.ts`: `createPoll(pollId, question, answers, options)`,
  `answerPoll(pollId, answers)`, `closePoll(pollId)` — JSON `{type:'polls', command:'new-poll'|'answer-poll'|...}`
  as a private message to `pollsComponentAddress` (a Prosody component).
  https://raw.githubusercontent.com/jitsi/lib-jitsi-meet/master/modules/xmpp/Polls.ts
- [V] Events `POLL_RECEIVED`, `POLL_ANSWER_RECEIVED`, `POLL_CLOSED`; fields `pollId, answers, senderId, question,
  history, closed, singleAnswer`; access via `conference.getPolls()`. `isSupported()` = the component address exists.
  https://raw.githubusercontent.com/jitsi/jitsi-meet/master/react/features/polls/middleware.ts
- [A] Whether the polls component is in docker-jitsi-meet/JaaS by default — S4.

## 6. Chat and reactions

- [V] `sendTextMessage` is marked deprecated → `sendMessage`; receiving via `MESSAGE_RECEIVED`.
- [V] Emoji reactions (🔥 etc.) — endpoint message `{name: ENDPOINT_REACTION_NAME, reactions, timestamp}`,
  received via `ENDPOINT_MESSAGE_RECEIVED`; the constant's value was not found — [A].
  https://raw.githubusercontent.com/jitsi/jitsi-meet/master/react/features/reactions/middleware.ts
- [V] Separately, XMPP reactions to chat messages (`urn:xmpp:reactions:0`, `REACTION_RECEIVED`) — a different thing.
  https://raw.githubusercontent.com/jitsi/lib-jitsi-meet/master/modules/xmpp/ChatRoom.ts

## 7. IFrame API (fallback mode: the engine in the judge's browser)

- [V] Events `knockingParticipant`, `participantKickedOut`, `participantMuted {participantId,isMuted,mediaType}`,
  `incomingMessage`, `participantJoined`; commands `answerKnockingParticipant(id, approved)`, `toggleLobby(bool)`,
  `kickParticipant`, `muteEveryone`, `sendChatMessage`.
  https://jitsi.github.io/handbook/docs/dev-guide/dev-guide-iframe-events ,
  https://jitsi.github.io/handbook/docs/dev-guide/dev-guide-iframe-commands
- Bots get their own events from their own lib-jitsi-meet session; the IFrame API is needed only by the page that embeds the UI.

## 8. Where to get Jitsi

| Option | Facts | Conclusion |
| --- | --- | --- |
| meet.jit.si | [V] since 24.08.2023 a room can be created only after signing in (Google/GitHub/Facebook), the first to join is the moderator: https://jitsi.org/blog/authentication-on-meet-jit-si/ . [A] a 5 min limit on embedding — only third-party mentions. The policy towards bots from a third-party origin is not described. | only spike S1, if there is no docker |
| JaaS (8x8.vc) | [V] Developer: 25 MAU free, Basic $99/300 MAU, overage $0.99/MAU; MAU is counted by the id in the device's localStorage (each bot browser context is a separate MAU); JWT `context.user.moderator`; lib-jitsi-meet is supported (https://github.com/jitsi/ljm-jaas-example); lobby exists (`WAIT_FOR_APPROVAL` by default), nothing about polls in the FAQ. https://developer.8x8.com/jaas/docs/faq , https://developer.8x8.com/jaas/docs/api-keys-jwt , https://cpaas.8x8.com/en/pricing/jitsi-as-a-service-pricing/ | fallback: 25 MAU ≈ a couple of sessions |
| self-hosted docker-jitsi-meet | [V] 443/TCP + 10000/UDP, `PUBLIC_URL`, `ENABLE_LETSENCRYPT=1`; JWT: `ENABLE_AUTH=1`, `AUTH_TYPE=jwt`, `JWT_APP_ID`, `JWT_APP_SECRET`; `ENABLE_GUESTS=1`; `ENABLE_LOBBY=1`. https://jitsi.github.io/handbook/docs/devops-guide/devops-guide-docker . Hardware: 4 cores/8 GB recommended, 2 GB for tests; 360p ≈ 500 kbit/s. https://jitsi.github.io/handbook/docs/devops-guide/devops-guide-requirements . JVB: 1056 streams at 20% CPU on 4 cores: https://jitsi.org/jitsi-videobridge-performance-evaluation | **default** (dev — local docker, prod — hourly VM) |

- [A] Bringing up docker-jitsi-meet on a clean VM with a domain — 1–2 h. The same image locally (http://localhost:8000,
  localhost counts as a secure context) and on the VM.
- lib-jitsi-meet is taken from the server itself: `https://<host>/libs/lib-jitsi-meet.min.js` (the version matches the
  server; the official examples ljm-getting-started and ljm-jaas-example do this) — no npm dependency needed.

## 9. Headless Chromium

- [A] `canvas.captureStream` + WebRTC work in the new headless; flags `--use-fake-ui-for-media-stream`,
  `--autoplay-policy=no-user-gesture-required` — S1/S8.
- [V] In a background tab rAF stops, and the `captureStream` stream stops updating:
  https://groups.google.com/a/chromium.org/g/chromium-dev/c/fOrNAVutSJw , https://codereview.chromium.org/1686823003 .
  Workaround: frame loop on `setInterval`/a worker timer, flags `--disable-background-timer-throttling`,
  `--disable-renderer-backgrounding`, `--disable-backgrounding-occluded-windows` ([A]). A headless page counts as
  visible ([A]).
- [V] Element Capture `restrictTo` (Chrome 132+, desktop, only capture of your own tab), Region Capture `cropTo`:
  https://developer.chrome.com/docs/web-platform/element-capture . Requires `getDisplayMedia` — not needed for bots,
  `canvas.captureStream` is simpler and more reliable. So tiles are drawn on Canvas 2D, not DOM.

## 10. Decision (carried over to SPEC §2.1, §3.3)

- Jitsi: by default self-hosted docker-jitsi-meet (stock images, we change only `.env`/config) with JWT; dev —
  local docker; fallback — JaaS. meet.jit.si — only the manual spike S1.
- Bots: the "engine" is a web page (lib-jitsi-meet + canvas). By default it runs in headless Chromium on the server
  next to the orchestrator; fallback — in the judge's browser (a launcher page embeds Jitsi via the IFrame API).
- Spikes: S1 canvas camera, S2 eight bots, S3 lobby and bypass, S4 mute/kick/poll, S8 headless load.

## Gaps

Not confirmed: 8 connections in one realm, "ask to unmute" without AV moderation, the value of `ENDPOINT_REACTION_NAME`,
lobby bypass by password/whitelist, a moderator kicking a moderator, the 5 min limit on meet.jit.si, whether a card is needed for JaaS,
the polls component in docker by default, automatic Tile View.
