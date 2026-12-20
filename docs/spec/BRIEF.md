# BRIEF: CallGrid

> **Change 2026-12-19 13:30Z: one machine, `naezo`, does everything.** unwinned is not part of the project. Wherever the spec
> says `unwinned`, read `naezo`: modules engine, tiles, launcher, jitsi, U* tasks, spikes S0–S4 and S8, manual
> work (docker, VM and domain, manual UI checks, screen recording). `OWNERS` is one machine; contract approval by a neighbour
> is not needed. Monid is one naezo account (dev and prod), spend cap is mandatory. Scope ≈ 67 agent-hours for a single lead:
> critical path is the Jitsi side (S0–S3) first, P2 is not done, P1 only after P0 of its milestone; if a
> milestone is at risk, cut per the fallback plans in PHASE0/CONFLICTS; the 2026-12-20 16:00Z freeze does not move.

> Read instead of SPEC. Details: via `INDEX.md` into a `SPEC.md` section; contradictions and default decisions:
> `CONFLICTS.md`; acceptance: `ACCEPTANCE.md`; modules, split, spikes, milestones and human work: `PHASE0.md`.

## What we build (SPEC §1.1)

A video call instead of a chat window: a person alone in a real **Jitsi Meet** types a request in the call chat, the model answers in
**OpenUI Lang**, and each component joins the call as a separate participant: its "camera" shows a chart, a card, a
map. Data comes from **Monid** tools: they knock on the Lobby with a price from the free `inspect`; `Admit` = a real
run, `Deny` = $0. `Mute` on a filter recomputes neighbours via `$state` without the LLM and cuts the expert's voice; `Kick`
on a card is a local `mergeStatements`; `Kick` on a tool is failover; `Poll` is `$binding`; `Mute` on Switchboard is
`$0-only`. Track **Wildcard** + prize **Best Use of Monid**. Not a "meeting helper": there are no people, the call is the UI.

## How we win (SPEC §1.2, §1.4)

Wildcard: Originality, Real demo, Audience reaction. Criteria: **K1** stock Jitsi, tiles = participants; **K2**
a judge from a link is in the room in ≤ 15 s; **K3** tiles join as the stream goes; **K4** Mute/Poll/Kick → frame ≤ 150 ms in the engine,
≤ 300 ms on screen, 0 LLM; **K5** Kick/patch does not reconnect the others; **K6** two domains (≥ 3 different tile kinds);
**K7** OpenUI Lang lines are visible on Switchboard; **K8** discover→inspect→run, Lobby with prices, failover, cap, `$0-only`,
meeting ≤ $0.01; **K9** voice 2–3 s, cut on Mute; **K10** text ≥ 24 px at 640×360; **K11** Admit → tile ≤ 2 s,
pauses > 1 s show a status; **K12** exactly one permanent Monid tile.

## Architecture (SPEC §3)

1. **Brain** (Node 24, naezo): session, planner (LLM, JSON), Monid (discover/inspect, knock, run on Admit, extraction
   into capability rows, failover, ledger, cap), OpenUI runtime (`@openuidev/lang-core`: stream, `$state`, Query via
   `toolProvider`, `mergeStatements`), tile allocator (key = `id ?? statementId ?? componentId`, diff), TTS/STT
   via Monid. Keys live only here.
2. **Body** (unwinned): engine is a web page in headless Chromium on the server: lib-jitsi-meet bots (operator =
   Switchboard, view tiles, tool bots in the Lobby), canvas 640×360@15 → `captureStream`, TTS audio; tiles are our own
   Canvas 2D renderers; launcher (`/`, `POST /api/sessions`, JWT, limits, Playwright); docker-jitsi-meet (dev: local,
   prod: hourly VM, set up by humans).
3. The seam is WS JSON (SPEC §4.2): Brain→Body `tile.upsert/remove`, `tool.knock/status/bind/leave`, `speak`, `poll.open`;
   Body→Brain `lobby.admitted/denied`, `tile.muted/kicked`, `poll.answered`, `chat.received`, `metrics`.
4. An admitted tool "becomes" its host tile (FilterToggle, BarChart, MapView…); without a host it leaves with
   a badge. Data is a Query by capability (`prices`, `opinions`, `weather`, `places`, `search`); tools for
   them are discovered on every request. Mutation is not used (R-7).
5. Modes: `--replay`, `--fake-llm`, `--fake-monid` (dev/CI, forbidden in prod); `engine.html?mirror=1` shows tiles without
   Jitsi; the engine in the judge's browser (IFrame API) is the fallback.

## Contract (SPEC §4)

`src/contracts/`, owner **naezo**: `TileKind`/`TileSpec`/`TileProps` (10 kinds + `Tool`), WS protocol, ports
`JitsiAuth`, `EngineHost`, `Sessions`, `TileRenderer`, fixtures `scenario-a/b.jsonl`, `events.jsonl`. v0 by 2026-12-19
15:00Z, after that: a naezo ADR + unwinned approval.

## Modules and split (PHASE0 §1–2)

| Machine | Modules | agent-h |
| --- | --- | --- |
| naezo — "brain" | root, contract, server, brain, openui, llm, monid | 33 |
| unwinned — "body" | engine, tiles, launcher, jitsi | 34 |

They start in parallel on fakes: Body on `--replay`, Brain with a fake Body and `mirror`.

## Priorities (SPEC §1.5)

**P0**: all of K1–K12, chat as input, scenarios A and B, launcher with limits, expert voice. **P1**: voice input (STT),
🔥/private chat → `@ToAssistant`, clarifying model patches, filter unmute. **P2**: camera, Share Screen. Not doing:
Jitsi changes, our own UI on top of the call, accounts, mobile apps.

## Humans only (PHASE0 §7)

naezo: Anthropic and Monid (dev) keys by 14:00Z, live checks, video (script, voice, editing), README, form and post
(team lead). unwinned: second Monid (prod), docker for agents, VM + domain + `deploy/vm/setup.sh` by 2026-12-20 06:00Z,
manual Jitsi UI checks, screen recording. naezo ≈ 9 h, unwinned ≈ 8 h.

## Deadlines (UTC)

| Point | Deadline |
| --- | --- |
| Spikes S0–S8, go/no-go | 2026-12-19 16:00Z (contract v0 at 15:00Z) |
| M0 end-to-end path on recordings in real Jitsi | 2026-12-19 19:00Z |
| M1 live A-lite (LLM + Monid + Lobby + Mute/Kick + failover) | 2026-12-20 01:00Z |
| M2 scenario A in full, voice, cap, e2e-live | 2026-12-20 09:00Z |
| M3 / freeze: scenario B, launcher on the VM | 2026-12-20 16:00Z |
| Video | 2026-12-20 16:00–21:00Z |
| Submission | 2026-12-21 04:00Z (hard 07:59Z) |

## Main risks (CONFLICTS)

- Canvas cameras and 8 bots in one headless engine (S1, S2, S8) → iframes/pages, 6 tiles, engine in the judge's browser.
- Lobby: bypass for view bots, moderator Mute/Kick, how 4 knocks look (S3, R-8, R-11) → "Kick = Deny".
- VM, domain and money are humans only (R-3); the team VPS is not touched; fallback is JaaS + Fly/Render.
- LLM speed and validity (S6, R-17) → Sonnet 5.5, small prompt, start the UI on the first Admit.
- "$0 on empty" is not documented (R-5) → show the actual `cost`; Monid credits (R-6) → two accounts.
- The words assistant/copilot are forbidden in human-facing texts (R-18).
