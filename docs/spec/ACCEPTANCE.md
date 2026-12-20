# Acceptance scenarios: CallGrid

> Read-only for workers. While a scenario is not implemented, its e2e sits with `test.fixme` — the lead removes it in the PR that closes the
> milestone. Criteria K1–K12 — SPEC §1.4; source — `sources/DOD.md` (section in brackets).
>
> Check types:
> - **cmd** — a command (`scripts/verify`, `npm run …`), exit code 0;
> - **unit** — vitest (`tests/**`, `src/**`);
> - **e2e** — Playwright `e2e/ac-<n>.spec.ts` in CI: server `--replay`/`--fake-llm`/`--fake-monid`, engine `mirror`;
>   time thresholds ×3 in CI, strict ones locally;
> - **e2e-live** — Playwright against a real Jitsi (`JITSI_URL`: local docker or VM), headless engine,
>   robot moderator (lib-jitsi-meet); a verify step with `needs_env`, run locally;
> - **manual** — a person (`naezo` or `unwinned`, PHASE0 §7) in the real Jitsi UI; result — a comment on the milestone epic.
>
> Who writes the e2e — PHASE0 §6. "Who" below is who confirms the result.

## Spikes (go/no-go 2026-12-19 16:00Z)

### AC-0.1 Skeleton and gate
Steps: fresh `main` → `scripts/verify`; `npm run build`; `npm run dev -- --replay scenario-a` and `engine.html?mirror=1`.
Expected: exit code 0 locally and in CI; bundles in `dist/`; mirror shows tiles from the fixture.
Check: cmd. Who: naezo. P0. SPEC §3.4–3.5.

### AC-0.2 Jitsi dev stand (S0)
Steps: `npm run jitsi:dev`; a person opens `http://localhost:8000/<room>?jwt=<moderator>`.
Expected: the room opens without prejoin, the person is a moderator, the Lobby is turned on from the security menu; images are
stock docker-jitsi-meet tags.
Check: cmd + manual. Who: unwinned. P0. SPEC §6.6.

### AC-0.3 Canvas as a camera (S1)
Steps: a bot from headless Chromium joins and publishes a 640×360@15 canvas with a counter; the engine page has no focus.
Expected: in the person's Tile View the tile updates at ≥ 10 fps for 60 s in a row, with no freezes.
Check: e2e-live (`e2e/ac-0.3.spec.ts`: robot receives the track, counts frame changes) + manual. Who: unwinned. P0.

### AC-0.4 Eight bots from one engine (S2)
Steps: the engine starts 8 view bots.
Expected: 8 participants with different ids, all frames live; CPU ≤ 2 cores, memory ≤ 1.5 GB (in a note); the chosen scheme
(realm / iframe / page) — in ADR-0004.
Check: e2e-live + `metrics`. Who: unwinned. P0. SPEC §6.1.

### AC-0.5 Lobby (S3)
Steps: the operator turns on the Lobby; a tool knocks with the name "Reddit · $0.0010 · ~1.2s"; robot does Admit, a second one —
Deny; a view bot joins by the chosen bypass method.
Expected: `lobby.admitted` ≤ 1 s after Admit; `lobby.denied` after Deny; the view bot joined without knocking and the person can
Mute and Kick it; in the moderator UI the name is fully visible (manual, screenshot of 4 simultaneous knocks in a note).
Check: e2e-live + manual. Who: unwinned. P0. SPEC §6.1–6.2.

### AC-0.6 Mute, Kick, Poll (S4)
Steps: the person (and robot) mutes a bot with quiet audio, kicks another one; the operator creates a poll, the person answers.
Expected: the tile menu has Mute; events `tile.muted` with `by`, `tile.kicked`, `poll.answered`; on failure —
the chosen fallback is recorded.
Check: e2e-live + manual. Who: unwinned. P0.

### AC-0.7 lang-core with our own library (S5)
Steps: `tests/openui/probe.test.ts`: generating the LibrarySpec and the prompt; streaming the compare example in 20-character chunks; patch
`sony = null`; Query with a deferred promise; `@Rank`; `store.set('$reddit', false)`.
Expected: the first tile — before 50 % of the text; keys are stable between chunks; the patch removes only `sony`; after the
promise resolves, props are updated via `subscribe`; the bars changed after `store.set`. Note `lang-core.md`.
Check: unit. Who: naezo. P0. SPEC §5.5–5.7.

### AC-0.8 LLM (S6)
Steps: `npm run record -- --probe` on 5 requests (2 compare, 2 plan, 1 odd).
Expected: TTFT p50 ≤ 2 s, program ≤ 10 s, valid ≥ 4/5; table of measurements and the chosen model — in `llm.md`.
Check: cmd + note. Who: naezo. P0. SPEC §2.4.

### AC-0.9 Monid live (S7)
Steps: discover on 5 phrases, inspect, a cheap run, an empty run; spend ≤ $0.10.
Expected: ≥ 3 candidates per phrase; price/p50/schema from inspect; run ≤ 8 s; cost of an empty run, sync/async, `maxCost`,
balance — in `monid.md`; responses recorded in `fixtures/monid/`.
Check: cmd + note. Who: naezo. P0. SPEC §2.2, §5.3.

### AC-0.10 Headless load (S8)
Steps: engine with 8 animated tiles and 8 senders for 10 min headless on Linux.
Expected: no frozen tiles; CPU/memory per session recorded; `MAX_SESSIONS`, fps, resolution, VM size chosen.
Check: e2e-live + note. Who: unwinned. P0. SPEC §6.1, §9.

## M0 — minimal end-to-end path

### AC-1 End-to-end path on recordings
Steps: `npm run dev -- --fake-llm --fake-monid`, local Jitsi; the person (or robot) writes a request in chat; Admit
for the knocker; waits for the stream; Mute on FilterToggle; Kick on a card.
Expected: a knock with the recorded price; after Admit ≥ 3 tiles join as statements arrive (not all at once); after Mute
BarChart changed without an LLM call; after Kick only the card left, the participant ids of the others are unchanged.
Check: e2e-live (`e2e/ac-1.spec.ts`) + manual (unwinned: the same by clicks in the UI). Who: naezo and unwinned. P0. SPEC §3.2.

## Wildcard (DOD §1)

### AC-2 Real Jitsi (K1)
Steps: scenario A in a room on the VM; inspection of the image versions and configuration.
Expected: all tiles are room participants (visible in the participants panel, each has the standard Mute/Kick menu); the person
does nothing outside the standard Jitsi UI; images are stock tags, changes only to `.env`/config; the frame shows
the grid, Lobby, tile menu, Poll.
Check: e2e-live (participants = tiles) + manual (unwinned). P0. M0 partly, M3 fully.

### AC-3 Not a "meeting helper"
Steps: a test scans the README, the launcher page, the operator and tile texts.
Expected: no words `assistant`, `copilot`, `meeting assistant` (except the identifier `@ToAssistant` in code/program);
pitch — "a video call instead of a chat, participants = components".
Check: unit + manual (naezo, README). P0. M3.

### AC-4 5-second test
Steps: the first 5 s of the video are shown to a person who does not know the project.
Expected: the viewer gets the joke (tools knock with a price → charts join the call → kick/mute) and
reacts; if not — the video hook is fixed.
Check: manual (naezo). P0. Video.

### AC-5 The judge on their own in ≤ 15 s (K2)
Steps: from a clean browser (and a phone) click "Start my call" on the public URL.
Expected: ≤ 15 s until they are in the room (no install, no prejoin); the operator is there; Admit, Mute, Kick work.
Check: e2e-live on the VM (time from click to `human.joined`) + manual (unwinned, phone). P0. M3.

### AC-6 No mockups
Steps: start the server with `NODE_ENV=production` and the flag `--replay` / `--fake-*`.
Expected: the server refuses to start; in prod all data is live LLM and Monid.
Check: unit. Who: naezo. P0. M3. SPEC §10.

## OpenUI Lang (DOD §2)

### AC-7 Streaming and hoisting (K3)
Steps: stream the compare example in chunks (fixture and live).
Expected: `root` as the first line with forward references; the first tile `tile.upsert` before the stream ends; titles
arrive `partial` and are completed; tiles join one by one with intervals, not as a batch at the end.
Check: unit (upsert log with `ts`) + e2e (mirror, frames change as it goes). Who: naezo. P0. M1. SPEC §5.7.

### AC-8 Reactivity without LLM (K4)
Steps: Mute FilterToggle, answer a Poll, Kick a card.
Expected: brain: event → `tile.upsert` of the neighbours ≤ 50 ms, 0 LLM calls, `llmTokensLastAction = 0` ("0 LLM tokens"
on Switchboard); engine: event → new frame ≤ 150 ms (`metrics.lastEventToFrameMs`); on the person's screen ≤ 300 ms.
Check: unit + e2e + manual (unwinned, VM, measured from a screen recording). Who: naezo. P0. M2.

### AC-9 Honest mergeStatements (K5)
Steps: Kick a card; a follow-up request "add Sennheiser" (model patch).
Expected: Kick — `mergeStatements` with `= null`, `tile.remove` only for it; patch — new tiles join, changed ones
update; the others get no `tile.remove` and keep the same participant id (`bot.joined` is not repeated).
Check: unit (diff) + e2e-live. Who: naezo. P0 (Kick) / P1 (model patch). M1.

### AC-10 Two domains (K6)
Steps: scenario A, then B in the same room (fixtures and live).
Expected: the old tiles left with a goodbye, new ones joined; the sets of kinds differ by ≥ 3 kinds (for example
Bar/Card/FilterToggle/Radar → Map/Donut/LineChart/Itinerary); the Poll rebuilds the map and the route.
Check: e2e (fixtures) + manual (naezo, live). P0. M3.

### AC-11 Visible OpenUI Lang (K7)
Steps: UI stream.
Expected: in the Switchboard props `ticker` — the last lines of the program, updated ≥ 2 times per second during the stream;
after Kick — the patch line; readable on the frame (monospace ≥ 24 px).
Check: unit + e2e (mirror). Who: naezo. P0. M2.

## Monid (DOD §3)

### AC-12 Dynamic discover → inspect → run
Steps: 3 different requests (headphones, laptops, a trip); a code search.
Expected: for each — its own discover phrases from the planner and different candidates; `src/` has no Monid provider/endpoint
literals (grep test; fixtures — only in `fixtures/`).
Check: unit + manual (naezo, live). P0. M1. SPEC §5.2–5.3.

### AC-13 Lobby with real prices
Steps: request → knocks; Deny for one, Admit for the rest.
Expected: the knocker's name contains the price from inspect (matches the inspect response); Deny — no `run` call, ledger
`$0.00 · denied`; Admit — `run` with `maxCost`, the Tool tile joins.
Check: unit (fixtures) + e2e-live. Who: naezo. P0. M1.

### AC-14 Failover and actual cost
Steps: fixture with an empty response; Kick a running tool; timeout.
Expected: the tool leaves with a badge of the actual `cost` ("$0.00 · empty", "$0.0010 · kicked"); the next
alternative knocks in ≤ 2 s; after Admit the host tile comes back with data; the word "refunded" only if Monid
returned zero cost.
Check: unit + e2e-live. Who: naezo. P0. M1.

### AC-15 Spend cap and `$0-only`
Steps: session cap 0.002 on fixtures; Mute Switchboard; global cap.
Expected: a run above the cap does not start ("blocked by cap $0.00"); in `$0-only` only free ones knock, TTS is off;
unmute brings back `paid`; the global cap switches all sessions to `$0-only`; the total and the ceiling on Switchboard.
Check: unit + e2e. Who: naezo. P0. M2. SPEC §5.4.

### AC-16 Economics on Switchboard
Steps: scenario A live.
Expected: tool rows (name, price, ms, state), meeting total ≤ $0.01, cap bar, mode; Switchboard is
one tile; readable in 3×3 at 720p.
Check: unit (props) + manual (naezo). P0. M2.

### AC-17 Expert voice
Steps: FilterToggle gets `speech`; Mute during the line.
Expected: audio 2–3 s (by `durationMs`); the bot's audio track level > 0 during the line; after Mute it cuts off in ≤ 300 ms;
in `$0-only` — a subtitle without sound.
Check: unit (duration) + e2e-live (level at robot) + manual (unwinned). P0. M2. SPEC §5.9, §6.4.

## Polish (DOD §4)

### AC-18 Readability
Steps: render all tile kinds from fixtures; screenshot of a 3×3 grid at 1280×720.
Expected: renderer check — minimum text size ≥ 24 px, main numbers ≥ 72 px, contrast ≥ 7:1, ≤ 12 words
per tile; on the screenshot everything is readable without squinting (stop flag 1).
Check: unit + manual (unwinned). P0. M2. SPEC §6.3.

### AC-19 Smooth animations
Steps: value changes, bar re-sorting, join/leave.
Expected: tweens without jumps (value is monotonic between frames, duration 250–400 ms); on Mute/Kick all
dependent tiles move at the same time.
Check: unit + manual (unwinned). P0. M2.

### AC-20 Latency and pauses (K11)
Steps: scenario A e2e-live with timestamps.
Expected: Admit → tile ≤ 2 s; statement completed → tile ≤ 2 s; request → first knocks ≤ 3 s; any pause > 1 s
comes with a status on Switchboard/Tool; stop flag 2 does not fire.
Check: e2e-live. Who: unwinned. P0. M2. SPEC §9.

### AC-21 Monid does not crowd out the UI (K12)
Steps: scenarios A and B on fixtures.
Expected: one permanent Monid tile (Switchboard); ≤ 1 transit Tool tile at a time; admitted
tools become host tiles (stop flag 3).
Check: unit (allocator). Who: naezo. P0. M2.

### AC-22 Second person
Steps: a second person opens the room link from a phone.
Expected: knocks in the Lobby, the moderator admits; after "Grant moderator" the second person can Mute/Kick tiles; brain
tells people from bots.
Check: manual (unwinned + naezo). P0. M3.

### AC-23 Public launcher
Steps: 3 sessions in a row from one IP with `MAX_SESSIONS=2`; a session until TTL; an engine crash.
Expected: the third gets a "busy" page with auto-retry; TTL closes the room and the engine; an engine crash ends
the session without hanging bots; the cap is in place (stop flag 6).
Check: e2e (limits, without Jitsi) + manual on the VM (unwinned). P0. M3. SPEC §6.5.

### AC-24 Secrets
Steps: `gitleaks`; a test scans `dist/` and `/api/*` responses for keys from `.env`.
Expected: no keys in the repo, bundles, logs or responses; `.env.example` — names only; JWT `exp` ≤ 15 min.
Check: cmd + unit. Who: naezo. P0. M3. SPEC §10.

### AC-25 Video
Steps: editing per SPEC §13.
Expected: 55–65 s, no intro, the address bar and the Jitsi UI are visible, zooms on Admit/Deny/Mute/Kick and the receipt, two domains,
clean voice; uploaded to YouTube.
Check: manual (naezo + unwinned). P0. Video.

### AC-26 Submission
Steps: burnthechat.com form, post.
Expected: Wildcard track, Best Use of Monid and Leaderboard checkboxes, link to the repo (public) and the video, teammate in
the description; post on X (`@openuidev`) or LinkedIn (`OpenUI`) with a link and a tag of unwinned; status accepted before
2026-12-21 07:59Z.
Check: manual (naezo). P0.

## P1

### AC-27 Voice input
Steps: the person says a request.
Expected: phrase → STT (Monid) → request, as from chat; phrases < 3 words and expert lines are ignored.
Check: unit (VAD/threshold on a recording) + manual (naezo). P1. M2–M3. SPEC §5.9.

### AC-28 `@ToAssistant` and follow-ups
Steps: 🔥 during scenario A; a private message to a tile; chat "add Sennheiser".
Expected: 🔥 → VerdictBanner action → model patch (edit mode) → new/changed tiles per AC-9; a private
"off"/"on" to FilterToggle switches the binding.
Check: unit + manual (naezo). P1. M3.
