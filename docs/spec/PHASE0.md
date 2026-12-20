# Phase 0 and the plan to the deadline: CallGrid

> **Change 2026-12-19 13:30Z: one machine, `naezo`, does everything.** unwinned is not part of the project. Wherever the spec
> says `unwinned`, read `naezo`: modules engine, tiles, launcher, jitsi, U* tasks, spikes S0–S4 and S8, manual
> work (docker, VM and domain, manual UI checks, screen recording). `OWNERS` is one machine; contract approval by a neighbour
> is not needed. Monid is one naezo account (dev and prod), spend cap is mandatory. Scope ≈ 67 agent-hours for a single lead:
> critical path is the Jitsi side (S0–S3) first, P2 is not done, P1 only after P0 of its milestone; if a
> milestone is at risk, cut per the fallback plans in PHASE0/CONFLICTS; the 2026-12-20 16:00Z freeze does not move.

Assignment from the humans to the `naezo` and `unwinned` leads. Spec: `SPEC.md` (read `BRIEF.md`, then sections via `INDEX.md`),
acceptance: `ACCEPTANCE.md`, contradictions and default decisions: `CONFLICTS.md`. Hackathon mode: `gates = false`,
`verify = "ci"`. **Do not wait for anything: if a human or the neighbour is needed, put the task in `blocked` with a message and keep working against a
fake.** All times are UTC. Now 2026-12-19 ~12:10Z, hard deadline 2026-12-21 07:59Z.

## 1. Modules and OWNERS

```
root      naezo     tsconfig.json eslint.config.js vitest.config.ts playwright.config.ts .longhaul/verify.toml .github/ src/main.ts scripts/build.mjs README.md
contract  naezo     src/contracts/
server    naezo     src/modules/server/ tests/server/
brain     naezo     src/modules/brain/ tests/brain/
openui    naezo     src/modules/openui/ tests/openui/ spec/
llm       naezo     src/modules/llm/ tests/llm/ fixtures/llm/ scripts/record.ts
monid     naezo     src/modules/monid/ tests/monid/ fixtures/monid/
engine    unwinned  src/modules/engine/ tests/engine/ src/engine.ts
tiles     unwinned  src/modules/tiles/ tests/tiles/ assets/
launcher  unwinned  src/modules/launcher/ tests/launcher/
jitsi     unwinned  deploy/ scripts/jitsi-dev.sh
```

Paths do not nest; `scripts/` holds Longhaul files, so our scripts are listed file by file. Shared (not in OWNERS):
`package.json`, `package-lock.json` (a dependency is added by the lead of its machine together with an ADR and a line in
`docs/architecture/deps.allow`; npm scripts `dev`, `build`, `record`, `jitsi:dev`, `e2e:live` are set up by naezo in N1),
`e2e/` (each lead writes specs for their own ACs, §6), `docs/`, `.env.example`, `.gitignore`.

ADR: naezo — odd numbers from 0003 (0003 layout and build, 0005 brain dependencies, 0007 LibrarySpec generation — only
if S5 requires `react-lang`); unwinned — even numbers from 0004 (0004 Jitsi and the bot scheme per S0–S4, 0006 `playwright-core`
and the launcher, 0008 fallback engine-in-browser mode — if needed).

## 2. 50/50 work split

The cut: **naezo — "brain"** (decides: text, data, money): server, sessions, LLM, OpenUI runtime and allocator, Monid,
cap. **unwinned — "body"** (shows and connects): Jitsi, bots, canvas tiles, sound, launcher, VM. The seam is narrow:
`TileSpec` + WS protocol + 3 ports (SPEC §4). Why this and not literally "OpenUI vs Jitsi": the OpenUI runtime
stays on the server (≤ 300 ms reactivity and keys), and the tile renderers depend only on `TileProps` and go to the
"body" — that is ~8 agent-h, which is what evens out the halves. Both start on fakes (§5).

Estimate is in agent-hours (agent-h): worker sessions with review, excluding lead work.

| # | Piece | Module | Milestone | agent-h |
| --- | --- | --- | --- | --- |
| N1 | Skeleton: SPEC §3.5 layout, `scripts/build.mjs` (esbuild), npm scripts, `verify.toml` (`gates=false`, build = `tsc` + esbuild, step `e2e-live` with `needs_env="JITSI_URL"`), CI env `DO_NOT_TRACK=1`, `.env.example`, ADR-0003 | root | M0 | 2 |
| N2 | Contract v0 (SPEC §4.1–4.3), fixtures `scenario-a/b.jsonl`, `events.jsonl`; server: HTTP + WS hub, static files, `--replay`; ADR-0005 | contract, server | M0 | 2.5 |
| N3 | Spikes S5, S6, S7; notes `docs/architecture/contracts/{lang-core,llm,monid}.md`; recordings `fixtures/monid/`, `fixtures/llm/probe.jsonl` | openui, llm, monid | M0 | 3 |
| N4 | Runtime host core (SPEC §5.7): stream loop, allocator, keys, diff, Mute binding, Kick host patch, ticker; minimal session flow on `--fake-llm --fake-monid` (1 knock → Admit → stream) | openui, brain | M0 | 3.5 |
| N5 | Library §5.5 (components, `@Rank`, `@Without`, capability ToolSpec), prompt §5.6 + 2 examples, `spec/` | openui | M1 | 3 |
| N6 | LLM: provider (stream, structured outputs), planner §5.2, UI new/edit, args mapping, extraction; `scripts/record.ts` | llm | M1 | 3 |
| N7 | Monid §5.3: client, candidates, knocks, run on Admit, extraction into rows, failover, ledger | monid | M1 | 4 |
| N8 | Session flow §5.1, §5.8: states, planner → knocks → UI → live, event mapping, queue, TTL; session registry, `Sessions` port | brain, server | M1 | 3.5 |
| N9 | Advanced runtime: host tiles and `tool.bind`, Poll binding, patch stream, new domain, Switchboard props | openui | M2 | 2 |
| N10 | Cap and limits §5.4, `$0-only` | monid, brain | M2 | 1.5 |
| N11 | Voice §5.9: TTS (candidate, cache, `/api/audio`); STT (P1) | brain, monid | M2 | 2 |
| N12 | Polishing scenario A (M2) and B (M3) with the live LLM, re-recording fixtures; 🔥 → `@ToAssistant` (P1) | openui, llm | M2–M3 | 3 |
| U1 | Jitsi dev stand S0: `deploy/jitsi/.env.example`, `scripts/jitsi-dev.sh`, `JitsiAuth.mint` (HS256); ADR-0004 (draft) | jitsi, launcher | M0 | 2 |
| U2 | Spikes S1–S4, S8: probe page, `docs/architecture/contracts/jitsi.md`, choice of bot scheme and Lobby bypass | engine | M0 | 3.5 |
| U3 | Engine core §6.1: WS, operator (Lobby, chat), view bots, tool bots (knock and outcomes), mute/kick events, silent audio, generic tile renderer, `mirror` | engine | M0 | 4 |
| U4 | Engine in full: connection pool, `tool.bind`, reconnect, `metrics`, robot moderator | engine | M1 | 2.5 |
| U5 | Operator: polls, private chat, reactions, human join/left §6.2 | engine | M1 | 1.5 |
| U6 | Tile frame §6.3: tokens, font, tweens, enter/exit, skeletons, text fitting; Tool and Switchboard | tiles | M1 | 3 |
| U7 | A tiles: BarChart, ComparisonCard, FilterToggle (+wave), VerdictBanner, Radar | tiles | M1–M2 | 4.5 |
| U8 | Audio §6.4: TTS into a track, cut-off, wave; phrase capture (P1) | engine | M2 | 2 |
| U9 | Launcher §6.5: page, `/api/sessions`, limits, queue, `EngineHost` (Playwright); ADR-0006 | launcher | M2 | 3 |
| U10 | e2e-live on the robot moderator: Lobby, Mute, Kick, Poll, "no reconnect", latencies | engine | M2 | 2 |
| U11 | B tiles: LineChart, Donut, MapView (stylized, P1 — map tiles), Itinerary | tiles | M2–M3 | 3.5 |
| U12 | Prod: `deploy/vm/setup.sh`, compose Jitsi + app with Chromium, TLS, smoke; support for H5 | jitsi | M3 | 2.5 |

| Half | M0 | M1 | M2 | M3 | Total |
| --- | --- | --- | --- | --- | --- |
| naezo: root, contract, server, brain, openui, llm, monid | 11 | 13.5 | 7 | 1.5 | **33** |
| unwinned: engine, tiles, launcher, jitsi | 9.5 | 9.5 | 10.5 | 4.5 | **34** |

Capacity: the M0–M3 window ≈ 27 h, lead + up to 3 workers; 33–34 agent-h ≈ 1.3 workers on average. The bottleneck is M1 for naezo
(13.5 agent-h in 6 h): if behind, move edit mode (N6), the premium candidate and alternatives (N7) to M2. unwinned
peaks in M2 (launcher + e2e-live + tiles).

## 3. Spikes (first 2–3 hours, go/no-go 2026-12-19 16:00Z)

| Spike | Who, when | Works if | Does not work → fallback plan (keep the DOD meaning) |
| --- | --- | --- | --- |
| **S0** Jitsi dev | unwinned, 13:00–14:00 | `scripts/jitsi-dev.sh` brings up docker-jitsi-meet locally; a human joins with a moderator JWT, the Lobby turns on | no docker (H4) → S1 on meet.jit.si (a human logs in as moderator); S3/S4 on the VM as soon as it exists, or JaaS dev |
| **S1** canvas = camera | unwinned, 13:30–15:00 | a bot from headless Chromium publishes a 640×360@15 canvas with a counter; a human in Tile View sees ≥ 10 fps for 60 s straight, the engine page not in focus | headful Chromium under Xvfb on the server; for the video, the engine in a visible window; for judges, the engine in the judge's browser (IFrame API) |
| **S2** 8 bots from one engine | unwinned, 14:00–15:30 | 8 bots in one realm: 8 tiles, different participant ids, all alive; Chromium ≤ 2 cores, ≤ 1.5 GB | an iframe per bot → a Playwright page per bot → 10 fps, 480×270, ≤ 6 tiles |
| **S3** Lobby | unwinned, 14:00–15:30 | the operator turns on the Lobby; a tool knocks with the name "Reddit · $0.0010 · ~1.2s", the name is fully visible; Admit → `CONFERENCE_JOINED` ≤ 1 s; Deny → `accessDenied`; a view bot bypasses the Lobby (moderator JWT, while the human can still Mute and Kick it; otherwise a room password; otherwise a whitelist); we see how the UI shows 4 knocks | the Lobby cannot be controlled → "Kick = Deny": the candidate joins with a price-tag camera, Kick within 6 s = denial ($0), otherwise admitted; record it in ADR-0004 |
| **S4** Mute, Kick, Poll | unwinned, 15:00–16:00 | a bot with silent audio has Mute in its menu; Mute → `TRACK_MUTE_CHANGED` with the actor; Kick → `KICKED`; the operator creates a poll, the human sees it in the panel and answers → `POLL_ANSWER_RECEIVED` | no Mute → the audio track always carries TTS/noise at −60 dB; the bot cannot create a poll → the human creates it per a hint in chat, the operator listens for answers; none at all → words in chat (`food`/`museums`/`nightlife`) |
| **S5** lang-core | naezo, 13:30–15:30 | LibrarySpec of our components without React (or `react-lang` in a dev script), `generateSystemPrompt` works; streaming the compare example 20 characters at a time: first tile before 50 % of the text, keys are stable; `mergeStatements(p, "sony = null")` removes only sony; Query with a `toolProvider` promise updates props via `subscribe`; `@Rank` works; `store.set('$reddit', false)` changes the bars | LibrarySpec by hand + a parser test; Query is awkward → put data into the store (`$prices`), the prompt reads `$` variables (deviation in ASSUMPTIONS) |
| **S6** LLM | naezo, 14:00–15:00 (key H1) | Haiku 5.5, thinking off, our prompt: 5 requests (2 compare, 2 plan, 1 odd) — TTFT p50 ≤ 2 s, program ≤ 10 s, valid (no errors, has root, ≤ 7 tiles, FilterToggle with a binding) ≥ 4/5 | Sonnet 5.5 (`between_tools`); shrink the prompt; start UI generation during the knocks |
| **S7** Monid | naezo, 14:00–15:30 (key H2, spend ≤ $0.10) | discover gives ≥ 3 candidates for each of 5 phrases; inspect gives price and schema; a cheap Reddit run ≤ 8 s with data; recorded: cost of an empty answer, sync/async, how `maxCost` works, balance | weak search → planner gives 2 phrasings; long runs → 12 s timeout and progress; no credits → `--fake-monid` until H2/H3 (live M1 blocked, `to:human` message) |
| **S8** headless load | unwinned, 15:00–16:00 | the engine with 8 animated tiles and 8 WebRTC sends for 10 min headless on Linux: not a single frozen tile; CPU and memory per session recorded → `MAX_SESSIONS` and VM size | 10 fps, 480×270; headful under Xvfb; engine in the judge's browser |

At 16:00Z each lead sends `to:human` with the results of their spikes: "works / fallback plan / what is needed from humans".
ADR-0004 (unwinned) and the contracts notes record the choice.

## 4. Contract

- `src/contracts/` (tile types, protocol, ports, fixtures) — owner **naezo**. v0 by 2026-12-19 15:00Z, then
  frozen; changing exports needs a naezo ADR and approval from the unwinned lead (`approve <sha>` in the PR or a bd thread). unwinned
  asks for a change with a task on naezo and a message. The path is closed to workers by the profile — only the lead edits it.
- A new tile field goes into `TileProps` first, then the renderer (unwinned) and the library (naezo).
- Changed only by the owner's machines: `spec/` (naezo, by generation), `fixtures/llm|monid` (naezo, by recording),
  `deploy/` (unwinned). The other side only reads.

## 5. Parallel start and fakes

- **Body without brain**: `npm run dev -- --replay scenario-a` — the server plays the Brain→Body fixture into the engine
  (N2, first 2–3 h). Before that, its own `tile.upsert` generator in the U2 probe page.
- **Brain without Body**: a fake Body in `tests/brain/` (log of upsert/remove, feeding events from `events.jsonl`); for
  the eyes, `engine.html?mirror=1` as soon as U3 is ready.
- **Without keys**: `--fake-llm` (`fixtures/llm/`), `--fake-monid` (`fixtures/monid/`); first recordings come from S6/S7.
- **Without a VM**: local docker-jitsi-meet (S0); e2e-live runs locally (`JITSI_URL`).
- **Without final tiles**: a generic renderer (kind, title, 2–3 key numbers in large type) until U6/U7/U11.

## 6. Milestones and first steps

| Milestone | Deadline | Vertical slice | Acceptance |
| --- | --- | --- | --- |
| Spikes | 2026-12-19 16:00Z | S0–S8 resolved, contract v0 frozen (15:00Z) | AC-0.1…AC-0.10 |
| **M0** | 2026-12-19 19:00Z | **minimal end-to-end path on recordings**: `--fake-llm --fake-monid` + local Jitsi: request in chat → 1 knock with a recorded price → Admit → recorded stream → ≥ 3 tiles join as statements arrive (generic) → Mute on FilterToggle recomputes the bars → Kick on a card removes only that card | AC-1, AC-2 (partly) |
| **M1** | 2026-12-20 01:00Z | **live A-lite**: real planner, discover/inspect/run, 3–4 knocks, Deny/Admit, stream, failover on empty, ledger on Switchboard, A tiles in the frame | AC-7, AC-9, AC-12, AC-13, AC-14 |
| **M2** | 2026-12-20 09:00Z | **scenario A in full**: final A tiles, host tiles, voice and cut-off, cap and `$0-only`, launcher locally, e2e-live green, latency budgets | AC-8, AC-11, AC-15…AC-21 |
| **M3 / freeze** | 2026-12-20 16:00Z | **scenario B and the public link**: B tiles, Poll, rebirth, launcher on the VM with limits, judge in ≤ 15 s, README | AC-2, AC-3, AC-5, AC-6, AC-10, AC-22…AC-24 |
| Video | 2026-12-20 16:00–21:00Z | recording per SPEC §13 (humans) | AC-25 |
| Submission | 2026-12-21 04:00Z (hard 07:59Z) | form, post, accepted | AC-26 |

`gates = false`: a milestone demo is a `to:human` message with run instructions; tasks of the next milestone wait only for their own
dependencies, not for the neighbour to close the milestone. After the freeze, only bug fixes until 2026-12-21 02:00Z, a full e2e on `main`,
then `to:human` "ready for submission". P1 only after your own P0 of the milestone; P2 only if M3 is closed before 14:00Z.

e2e is written by the lead of the machine whose module the scenario checks: naezo — AC-0.1, AC-0.7…AC-0.9, AC-1 (shared: brain side),
AC-3, AC-6…AC-16, AC-21, AC-24, AC-27, AC-28; unwinned — AC-0.2…AC-0.6, AC-0.10, AC-1 (Jitsi side), AC-2, AC-5,
AC-17…AC-20, AC-23. Manual only: AC-4, AC-22, AC-25, AC-26.

**naezo, first steps:**
1. ADR-0003, `OWNERS` from §1, N1 — `scripts/verify` green (AC-0.1).
2. N2: contract v0 → PR, `to:unwinned` for approval by 15:00Z; fixtures and `--replay`.
3. N3 (workers): S5, then S6 and S7 as the keys arrive (H1, H2).
4. N4 against fakes; `plan-milestone`: epics M0–M3 (first `bd list -t epic`), tasks N5–N8 from N2.

**unwinned, first steps:**
1. Right away `to:human` (`human:unwinned`): H4 (docker), decision on the VM and domain (H5, by 2026-12-20 06:00Z).
2. U1 → S0; in parallel U2: S1, then S2/S3/S4/S8.
3. Approve contract v0; U3 against `--replay`.
4. 16:00Z: ADR-0004 and `jitsi.md`, `to:human` with go/no-go and the chosen bot scheme.

## 7. Humans only

| # | Who | What | Deadline (UTC) | h |
| --- | --- | --- | --- | --- |
| H1 | naezo | Anthropic key (the same one as in openui-rive) in `.env` on both machines | 2026-12-19 13:30Z | 0.25 |
| H2 | naezo | Monid: account, hackathon credits (form/promo code, CONFLICTS R-6), workspace budget control ~$5/day, dev key in `.env` on both machines | 2026-12-19 14:00Z | 0.5 |
| H3 | unwinned | Monid: a second account with its own credits, prod key for the VM (judges) | 2026-12-20 06:00Z | 0.25 |
| H4 | unwinned | docker access for agents (docker group) or running `scripts/jitsi-dev.sh` by hand | 2026-12-19 13:30Z | 0.25 |
| H5 | unwinned | hourly VM 8 vCPU/16 GB (Hetzner/DO), DNS (subdomain or DuckDNS), running `deploy/vm/setup.sh`, prod `.env` | 2026-12-20 06:00Z | 1.5 |
| H6 | both | decisions on CONFLICTS (R-1…R-6 — before 14:00Z), confirming `OWNERS` | 2026-12-19 14:00Z | 0.5 |
| H7 | unwinned | manual checks in the real Jitsi UI: M0 (Admit/Deny/Mute/Kick clicks), M2 (720p readability, latencies by eye), M3 (phone, a second person, the link from a clean machine) | per milestone | 1.5 |
| H8 | naezo | live checks with keys: scenarios A/B, plausibility of prices, cap, `$0-only`; the 5-second test on a fresh viewer | M1–M3 | 1.5 |
| H9 | naezo | video script, voice-over, a second person on a phone; final edit and upload | 2026-12-20 16:00–23:00Z | 3 |
| H10 | unwinned | screen recording (Jitsi window on the VM domain, 1080p), takes, rough 55–65 s edit with zooms | 2026-12-20 16:00–21:00Z (buffer 2026-12-21 04:00–06:00Z) | 3 |
| H11 | naezo (team lead) | README pitch without assistant/copilot, public repo, burnthechat.com form (Wildcard + Best Use of Monid + Leaderboard), X/LinkedIn post with `@openuidev`/`OpenUI` and a tag of unwinned, accepted | 2026-12-21 04:00–06:00Z | 1.5 |
| H12 | naezo | watch the cap and Monid balance during judging; delete the keys after 2026-12-22 08:00Z | until 2026-12-22 08:00Z | 0.5 |
| H13 | unwinned | the VM stays alive until 2026-12-22 08:00Z, then delete it | until 2026-12-22 08:00Z | 0.25 |
| H14 | both | milestone demos, `to:human` answers | M0–M3 | 1 + 1 |

Total: naezo ≈ 9 h, unwinned ≈ 8 h. If the humans decide one person records the whole video, only
this table changes.

## 8. Needed from humans by 2026-12-19 16:00Z

1. Anthropic key and Monid dev key in `.env` on both machines (H1, H2) — without them, no S6/S7 and no live M1.
2. Docker for agents (H4).
3. Decisions on CONFLICTS R-1…R-6: roles and team lead, where Jitsi runs, VM and money, where the engine runs, "$0" in wording, Monid
   credits. Without an answer the default decisions apply.
4. VM and domain by 2026-12-20 06:00Z (H5); if there is no VM by 2026-12-20 12:00Z, the R-3 fallback path.
