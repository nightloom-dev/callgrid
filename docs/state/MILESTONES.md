# Milestones

A milestone = a vertical slice you can run and look at. The current one has `status: active`.
Statuses: planned · active · demo (waiting for gates) · done.
Gates are off (`gates = false`): a milestone demo is a `to:human` message. The M3 deadline is the freeze, it does not move.

## M0: End-to-end path on recordings in real Jitsi — status: done (2026-12-19 20:00Z; manual check of AC-1 is with the human)

- Epic: callgrid-7ab
- Deadline: 2026-12-19 19:00Z (spikes S0–S8 and go/no-go at 16:00Z, contract v0 at 15:00Z)
- Gates: —
- Goal: `--fake-llm --fake-monid` + local Jitsi: request in chat → knock with a recorded price → Admit → ≥ 3 tiles
  as statements arrive → Mute on FilterToggle recomputes the bars → Kick removes only the card.
- Milestone ACs: AC-0.1…AC-0.10 (spikes), AC-1, AC-2 (partly)
- Demo criteria: all spikes resolved or have a fallback plan; contract v0 frozen; AC-1 passes in e2e-live and manually.
- How to run the demo (manually, ~5 min):
  1. `npm run jitsi:dev` (stand at http://localhost:8000), then `npm run build`.
  2. `JWT_APP_SECRET=$(grep -m1 '^JWT_APP_SECRET=' .jitsi-dev/.env | cut -d= -f2-) npm run dev -- --fake-llm --fake-monid`
     prints two links: open `engine:` in Chromium and keep it open, open `human:` in another window (you are the moderator).
  3. In chat: "Compare Sony WH-1000XM5, AirPods Max and Bose QC Ultra". 🛒/💬 knock on the Lobby with a price: Admit.
  4. Tiles join one by one (≥ 3). Mute "Reddit reviews": bars recomputed, Switchboard shows "0 LLM tokens".
     Kick "AirPods Max": only the card leaves.
  Automatically: `JITSI_URL=http://localhost:8000 npm run e2e:live` (AC-1, ~16 s).
- Fallback plan: S1/S2 — headful under Xvfb, an iframe/page per bot, ≤ 6 tiles; S3 — "Kick = Deny"; no docker — meet.jit.si.
- New assumptions: A-11 (ComparisonCard without a photo), A-12 (mapArgs without strict structured output).
  The JWT Lobby bypass relies on our own Prosody module `callgrid_lobby_bypass` (ADR-0004): meet.jit.si does not have it.
- Arch audit report: 2026-12-19 16:10Z on 4ddf921 (docs 77959ef); critical — 7ab.36 (session.init and the operator tile are not wired in main.ts); tails 0fi.44–0fi.47. Details in bd comment callgrid-7ab.

## M1: Live A-lite — status: done (2026-12-20 10:00Z)

- Epic: callgrid-0fi
- Deadline: 2026-12-20 01:00Z
- Gates: —
- Goal: real planner, discover/inspect/run, 3–4 knocks, Deny/Admit, stream, failover on empty, ledger on Switchboard.
- Milestone ACs: AC-7, AC-9, AC-12, AC-13, AC-14
- Demo criteria: scenario A-lite live: tiles join as the stream goes, Kick does not reconnect the others, an empty answer goes to failover.
- How to run the demo: `npm run jitsi:dev` (local Jitsi, http://localhost:8000) → `npm run dev -- --fake-llm --fake-monid` (no keys; live — `npm run dev`, keys in `.env`, Monid only after the spend cap) → open the `human:` link from the server output → in chat "Compare Sony WH-1000XM5, AirPods Max and Bose QC Ultra" → in the Lobby Admit the knocking tools (Deny drops it from the plan) → tiles join as the stream goes; Kick a card — the others do not reconnect; failover — `--fake-monid=empty|slow|timeout` (an alternative knocks in ≤ 2 s). Auto check: `JITSI_URL=http://localhost:8000 npm run e2e:live` (AC-7, AC-9, AC-13, AC-14).
- Fallback plan: no Monid credits — `--fake-monid`; slow LLM — Sonnet 5.5, small prompt, UI on the first Admit.
- New assumptions: A-14 (Kick of a running tool — badge "$0.00 · kicked"); the Reddit host tile appears only with data (after the alternative is done); the `--fake-monid=empty|slow|timeout` scenarios apply to the first run; in prod fakes and `--replay` are forbidden (AC-6).
- Arch audit report: 2026-12-19 20:37Z on 22a3813 — passed with remarks. depcruise (INV-6..9), tsc, knip, jscpd clean; M0 findings closed. Mismatches → tasks: 0fi.62 (ledger on Switchboard: rows are always [] — milestone goal, in progress), 0fi.61 and 0fi.63 and 0fi.64 → M2 (ADR-0006 in tiles, §5.4 limits in prod, two TTL timers), 0fi.66 → M3 (setup.sh without the lobby_bypass module), 0fi.65 (INV-10 knip --production) deferred until after submission. ARCHITECTURE.md and docs/modules checked against the code.
- Not checked: AC-12 live (ledger in Monid dollars) — after the spend cap (wisp-93b, 0fi.59).

## M2: Scenario A in full — status: done (2026-12-20 10:00Z; 09:00Z deadline missed)

- Epic: callgrid-kqg
- Deadline: 2026-12-20 09:00Z
- Gates: —
- Goal: final A tiles, host tiles, voice and cut-off, cap and `$0-only`, launcher locally, e2e-live green, latency budgets.
- Milestone ACs: AC-8, AC-11, AC-15, AC-16, AC-17, AC-18, AC-19, AC-20, AC-21 (P1: AC-27)
- Demo criteria: Mute/Poll/Kick → frame ≤ 150 ms without the LLM; Switchboard shows OpenUI Lang lines and the economics; meeting ≤ $0.01.
- How to run the demo: as in M1 (`npm run jitsi:dev` → `npm run dev -- --fake-llm --fake-monid` → `human:` link) → request in chat → Admit → the room has the A tiles and Switchboard (OpenUI Lang lines, $, "0 LLM tokens" after Mute/Poll/Kick) → Mute Switchboard → `$0-only`, paid tools do not knock; "on" in a private message to Switchboard → `paid` again (ADR-0008); Kick a card → frame ≤ 150 ms. Auto check: `JITSI_URL=http://localhost:8000 npm run e2e:live` (AC-8, AC-11, AC-15, AC-17, AC-20).
- Fallback plan: cut P2 → P1 → MapView tiles → Radar → LineChart in A; voice — subtitles without sound.
- New assumptions: Kick takes the bot out of the room only after the frame with the brain's answer (fallback deadline 2 s, kqg.62); a ghost bot after a Chromium crash lives ≤ 10 s (Prosody `smacks_hibernation_time`, hzf.16); tile unmute is a private "on" to it in chat (ADR-0008); after Mute and unmute of Switchboard the mode on the tile updates right away (kqg.52).
- Not checked: live LLM (kqg.43) and Monid (kqg.49) — waiting for confirmation and the spend cap (wisp-93b); AC-16, AC-18, AC-19 manually by the human.
- Arch audit report: 2026-12-20 07:41Z on 9562c82 — not passed: blocker AC-21 (milestone P0). depcruise (INV-6..9), tsc, knip, jscpd clean. A host tile joins with its own view bot, the bound tool bot duplicates it and leaves the Lobby on `tool.leave` after done; there is no "transit ≤ 1" allocator; no unit test for AC-21 → kqg.55 (P1). P3: kqg.56 (`llmTokensLastAction` is always 0, the AC-8 "0 LLM tokens" check is empty), kqg.57 (TTS without a ledger row, §5.9), kqg.58 (test-only code: `spend.prompt`, `lobby.ledger`, `voice.stop`/`paid`). Dead prod code for the third time in a row → I propose raising 0fi.65 (INV-10 `knip --production`) after fixing the knip config. Landing: 0fi.64, kqg.42 (ADR-0008), kqg.48. ARCHITECTURE.md (flows 0, 2–5, ADR-0008) and docs/modules checked against the code. Result: blocker AC-21 closed by kqg.55 (737ad0b), kqg.56–58 and 0fi.64 merged; e2e-live AC-8/15/20 green twice in a row 2026-12-20 09:40Z.

## M3: Scenario B, public link, freeze — status: done (2026-12-20 11:28Z)

- Epic: callgrid-hzf
- Deadline: 2026-12-20 16:00Z (freeze)
- Gates: —
- Goal: B tiles, Poll, rebirth, launcher on the VM with limits, judge in ≤ 15 s, README without forbidden words.
- Milestone ACs: AC-2, AC-3, AC-5, AC-6, AC-10, AC-22, AC-23, AC-24 (P1: AC-28)
- Demo criteria: a judge from the link is in the room in ≤ 15 s, Admit/Mute/Kick work; two domains in one room; no secrets.
- How to run the demo: `npm run jitsi:dev` → `ENGINE_MODE=chromium npm run dev -- --fake-llm --fake-monid` → open `launcher:` from the console → "Start my call" (a Jitsi room opens) → request A ("Compare Sony WH-1000XM5, AirPods Max and Bose QC Ultra") → Admit → A tiles → "3-day plan in Lisbon" → B tiles (MapView, Itinerary, forecast, budget) join the same room → an answer in the Poll ("museums") changes the pins and steps. Live: without `--fake-*`, keys in `.env`.
- Fallback plan: VM not ready — JaaS + Fly/Render or the engine in the judge's browser (IFrame API); after the freeze, bug fixes only.
- e2e-live on fakes 2026-12-20 10:46Z: 21 passed, 5 skipped (fixme/P2); flaky only under load from neighbouring projects (load 10+): AC-17 "cut after Mute" 355 ms > 300, AC-23 third session — `engine.ready timeout`; separately 3/3 and 5/5. Live scenario A (live LLM + live Monid) — 5 runs: tiles, voice, ledger in $; found and fixed hzf.19–23, 26–29 (after hzf.28 prices in USD, after hzf.29 a separate price run per product). Live run 11:20Z: Litescrape `/google/shopping` answers in 7–8 s per product — right at the SPEC §9 budget "Run ≤ 8 s"; 2 of 3 runs timed out, BarChart from one product, verdict "$0" (Max−Min over one price). The `RUN_TIMEOUT_MS` knob from env — hzf.30; whether to raise the limit for the live demo is up to the human.
- New assumptions: program B on fakes is a recording of the current prompt (hzf.18): B tile names are English ("Budget", "Day plan"), Poll options food/museums/…; Itinerary (days) joins room B with its own bot; the Haiku answer JSON is also taken from prose (hzf.19); an Idempotency-Key with non-ASCII or longer than 64 becomes sha256 (hzf.20), the run key is unique per session (hzf.21); live Monid in M3 was checked only on a $1 test balance with a $0.03 session cap — SerpApi ($0.015) and Cars.com are blocked by the cap, data comes from Litescrape and EveryInfra; ghost bot ≤ 10 s (`smacks_hibernation_time = 10` in `.jitsi-dev/.env`: `deploy/jitsi-dev.sh` does not add new keys to an existing file).
- Not checked: VM + domain and a judge from the public link in ≤ 15 s (AC-2, AC-22) — waiting for the human; manually by the human: AC-1 (frame), AC-16, AC-18, AC-19; video.
- Arch audit report: 2026-12-20 10:30Z on f08943f — passed with remarks. depcruise (INV-6..9), tsc, knip, jscpd clean; ADR-0001..0008 followed; M2 mismatches merged. Task: hzf.26 (P1: after `tool.bind` the host tile lost voice, Mute, Kick) — merged (#184). No tasks: P2 "transit ≤ 1" treats "host not known yet" as "no host"; P3 DEMO_VIDEO_URL, LLM_MODEL_FAST, LLM_MODEL_UI are missing from `.env.example`. Details in bd comment callgrid-hzf.
