# engine module: spike protocols (from docs/modules/engine.md)

## Spikes S3–S4 (callgrid-7ab.7)

Status: **live run not done**: the agent has no docker access (`docker ps`: permission denied), and there is no U1 stand.
Only the run `tests/engine/probe/s3s4.ts` is written, and it is checked by compilation only (tsc, eslint); all the conclusions below come from
`research/jitsi.md` (based on the lib-jitsi-meet sources), not from measurements.

### How to run (for a human/agent with docker)

```bash
npm run jitsi:dev && set -a && . .jitsi-dev/.env && set +a
JITSI_HOST=localhost:8000 CHROMIUM_PATH=<chrome-headless-shell> node tests/engine/probe/s3s4.ts
```

The script (Playwright headless): the human = web UI with a moderator JWT; the robot operator and the bots = lib-jitsi-meet from
`/libs/lib-jitsi-meet.min.js` (domain `meet.jitsi`, muc `muc.meet.jitsi`, `ws://…/xmpp-websocket`). It prints a JSON report
and writes the screenshots `s3-four-knocks.png`, `s4-poll-human.png` to `.longhaul/tmp/` (`OUT=`). It lives in `tests/`, not in `src/`,
because it takes `JitsiAuth.mint` from launcher (INV-6).

What it measures: 4 knocks staggered by 400 ms with names like "Reddit · $0.0010 · ~1.2s" (LOBBY_USER_JOINED at the operator);
Admit → `CONFERENCE_JOINED` (ms); Deny → the outcome for the knocker; a view bot (moderator JWT, quiet audio track) enters without
knocking; Mute by a moderator → `TRACK_MUTE_CHANGED` with the actor; Kick of a moderator by a moderator → `KICKED`; `getPolls()`,
`createPoll` → `POLL_RECEIVED`, `answerPoll` → `POLL_ANSWER_RECEIVED`.

### Not verified (full list)

- Whether the lobby bypass via moderator JWT works for view bots (key for ADR-0004).
- Whether a moderator (the operator or a human in the UI) can Mute/Kick another moderator (a view bot).
- Room password and `muc_lobby_whitelist` as fallback bypasses: not tried.
- The full name "Reddit · $0.0010 · ~1.2s" in notifications and the participants panel; grouping with 4 knocks; Tile View.
- Admit → `CONFERENCE_JOINED` ≤ 1 s (per Lobby.js the bot enters on its own by invitation, no action needed); Deny → `CONFERENCE_FAILED`
  with `MEMBERS_ONLY_ERROR`/`CONFERENCE_ACCESS_DENIED` (which one, to be seen from a run).
- Mute/Kick by a human in the UI (the script checks only the robot); the Mute button in the tile menu of a bot with quiet audio.
- Whether stock docker-jitsi-meet has the polls component; the human sees the poll in the panel and answers.
- `enableLobby()` with a moderator JWT; exact signatures of `createPoll/answerPoll` (from memory, see Polls.ts).
- Not checked that a JWT with the `tool` role (authenticated, not a moderator) knocks rather than entering as a guest.

### Fallback plans (from PHASE0 §3, R-8, R-10)

- The lobby cannot be controlled → "Kick = Deny": the candidate enters with a price-tag camera; Kick within 6 s is a refusal ($0).
- The bypass did not work: room password → whitelist → view bots enter before the lobby is enabled (the lobby is enabled before
  the first knock).
- No Mute → the audio track always carries −60 dB noise / TTS. No poll from the bot → the human creates a poll from a chat hint;
  failing that, words in chat (`food`/`museums`/`nightlife`).

## Live S1–S2 runner against an external Jitsi (meet.jit.si / VM)

Run: `CHROMIUM_PATH=<chrome-headless-shell> node src/modules/engine/probe/run.ts --jitsi https://<host> --room <name> [bots=8] [seconds=60]`.
The page is served from the host's origin, `lib-jitsi-meet.min.js` is loaded from `https://<host>/libs/`; config: `muc conference.<host>`,
`wss://<host>/xmpp-websocket?room=<name>` (`localhost` is the U1 stand). JSON report: `perBot` (joined/error, participantId, fps from
`outbound-rtp.framesSent`), `joined`/`failed`, `cpuCores`, `peakRssMb`. A bot join waits for `CONFERENCE_JOINED` for up to 20 s.

Trial run 2026-12-19 (1 bot, meet.jit.si, no moderator): `joined:false`, error `connection.passwordRequired`: public
meet.jit.si does not let a guest in until a moderator has logged in (it never got to the room). No more live runs without a human were done.

Instructions for the human (S1/S2, ~15 min):
1. Pick a room (for example `callgrid-s2-<number>`), open `https://meet.jit.si/<room>` in a regular browser and **join first**,
   logged in (Google/GitHub): you are the moderator, the room is created.
2. Turn on Tile View. Tell the room name to whoever runs the runner; they start `run.ts ... --room <room> 8 60`.
3. Check by eye in Tile View: 8 different tiles `bot-0…bot-7` appeared, the counter on each runs at ≥10 fps (by eye: the number
   changes smoothly) for all 60 s, the tiles do not freeze when the runner tab is not in focus. The lobby on the room must be off.
4. The result (tiles, fps, freezes) goes as a comment on the task; attach the runner's JSON report.

## Spike S8: headless load (AC-0.10)

Run: `CHROMIUM_PATH=<chrome-headless-shell> node src/modules/engine/probe/run.ts 8 600 anim` (Linux, chrome-headless-shell 1259). `anim` = tiles like a real render: on each of the 8 canvases 640×360@15 a 3×2 grid (gradient, shadow, text, 3 bars
with easeInOut tweens every ~2 s, a moving marker), then the same loopback
`captureStream(15)` → VP8 → receiver. "Frozen tile" = <5 decoded frames in a 5 s window (normal is 75).

| Bots | Time | fps for each | Frozen windows | Chromium CPU (tree) | RSS |
| --- | --- | --- | --- | --- | --- |
| 8, anim | 600 s | 15 for all 8 | 0 of 120 (min. 75 frames/window) | 0.80 cores on average, 0.76–0.85 per 30 s, no drift | 800 MB at 30 s → 900 MB from 90 s, peak 906 MB, flat after that |

Conclusion: 10 min without frozen tiles; the fallback plan (10 fps, 480×270, Xvfb) is not needed. Per session (8 bots, one Chromium): **≈0.8 cores, ≈0.9 GB**
(≈0.1 cores and ≈110 MB per bot). No leak.

**MAX_SESSIONS for a VM with 8 vCPU / 16 GB: 4** (ceiling 5). Calculation: the VM also runs Jitsi (prosody, jicofo, JVB), the Node server and the OS, reserve 3 vCPU and 4 GB;
that leaves 5 vCPU / 12 GB; CPU is the bottleneck (RAM would be enough for 13): 5 × 0.7 (30 % headroom for peaks, codec on key frames) / 0.8 ≈ 4.4. With 4 sessions: ≈3.2 cores and ≈3.6 GB
for Chromium. If Jitsi is on another VM, 6–7 sessions; recalculate on the live stand.

Not verified: SFU/Jitsi (docker unavailable): no network sending, no JVB/prosody load and no load from lib-jitsi-meet itself (its WS/XMPP and signalling will add some, but not much);
viewer-side receiving of tiles; several Chromium instances in parallel (one was measured; on the VM the session count is assumed to scale linearly); Xvfb/headful;
real redraws driven by engine events (here the animation runs continuously, the worst case). The first run broke off because the tool stopped the process; the numbers are from the second, clean run.
