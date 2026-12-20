# CONFLICTS: contradictions, risks, open questions

> References — `file:line` in `sources/` or a section of `research/*.md`. The default decision is already in `SPEC.md`
> (marked `⚠ R-<n>`). **Agents do not wait for people to answer**: they work by the default decision until a person
> changes it by editing SPEC. Leads do not argue over R-items — they write `to:human`. Rule: in product `DOD.md` wins, in
> mechanics — `IDEA.md`, in the language — `sources/research/openui/language.md`.

## Open questions for people (answer wanted before 2026-12-19 14:00Z)

### R-1 People's roles, team lead, manual workload
- sources/research/README.md §2: the team lead submits and gets the prize, the teammate is in the description and the post. Longhaul machines are `naezo`
  and `unwinned`; in the previous project the team lead was naezo.
- **Decision:** team lead — `naezo` (form, post, LLM/Monid keys, live checks, video editing and voice); `unwinned` —
  VM and Jitsi, manual UI checks, screen recording. Manual workload ≈ 8 h each (PHASE0 §7). To change — only
  the table in PHASE0 §7.

### R-2 Where Jitsi lives
- IDEA.md:5, DOD.md:9 — "real unmodified Jitsi Meet". `research/jitsi.md` §8: meet.jit.si requires the moderator to sign in
  via Google/GitHub and promises nothing to bots from a third-party origin; JaaS — 25 MAU free, each
  bot browser context is a separate MAU; self-hosted — needs a VM with UDP 10000 and a domain.
- Options: (a) meet.jit.si; (b) JaaS; (c) self-hosted docker-jitsi-meet with stock images.
- **Decision:** (c): dev — local docker on the machines (H4), prod — a VM (R-3). "Unmodified" = stock images,
  we change only `.env`/config. (b) — fallback if the VM fails (with MAU risk, R-26). (a) — only the manual spike S1.

### R-3 VM, domain and money
- Agents and I may not create VMs, spend money or touch the team VPS (live infrastructure runs on it). Option (c)
  from R-2 and the headless engine need a machine with a public IP, 443/TCP and 10000/UDP.
- **Decision:** people (H5, unwinned) create a **separate hourly VM 8 vCPU/16 GB** (Hetzner or DigitalOcean) for
  2026-12-20 06:00Z … 2026-12-22 08:00Z (≈ $5–10), domain — a subdomain of their own domain or DuckDNS; they run
  `deploy/vm/setup.sh`. The team VPS is not used. If there is no VM by 2026-12-20 12:00Z — fallback: JaaS + server on
  Fly.io/Render + engine in the judge's browser (R-4); if that fails too — we record the video from a developer machine, the description has
  run instructions (stop flag 6 is then not closed — people decide).

### R-4 Where the tile bots run
- IDEA.md:111–115: the judge follows a link into their own room. `research/jitsi.md` §9: in a background tab the canvas stream freezes;
  on a server a headless page counts as visible.
- Options: (a) headless Chromium on the server, the judge opens only Jitsi; (b) engine in the judge's browser —
  a launcher page embeds Jitsi full screen via the IFrame API; (c) a visible developer window (for the video).
- **Decision:** (a) by default (the link goes straight to the Jitsi domain — a stronger "real Jitsi", works from a phone);
  (b) — fallback if S1/S8 fail or there is no VM; (c) — dev and fallback for filming. The engine code is the same.

### R-5 "$0-on-empty / REFUNDED" is not confirmed by Monid documentation
- IDEA.md:85, :101, DOD.md:31 — badge `$0.00 REFUNDED` on an empty/kicked one. `research/monid.md` §3: free are non-2xx,
  `FAILED`, `STOPPED`, `TIMED_OUT`; nothing about an empty successful answer, there is no refunded field. Patchbay already promises
  "$0-on-empty refunds".
- **Decision:** we show the actual `cost.value` from the run with a reason: "$0.00 · empty", "$0.00 · stopped", "$0.0010 ·
  kicked". The word "refunded" — only if Monid explicitly returned zero cost after a charge (S7 will check). Kick
  of a running tool — `POST /runs/{id}/stop` before it finishes (STOPPED is not billed). The strength of the demo is the Lobby as a
  price tag before the charge (free inspect + Deny), not a promise of a refund.

### R-6 Monid credits
- sources/research/README.md §6: $10 to new accounts via a form, one per builder, until 2027-01-10, they expire after 30 days;
  monid.ai: "$1 free credit". The API has promo codes.
- **Decision:** both people register (2 × credits): naezo's key — dev/spikes, unwinned's key — prod/judges; on
  each workspace — budget control ~$5/day. No credits by 15:00Z — `--fake-monid`, `to:human`. Topping up
  with money — only a decision of the people.

## Contradictions in the spec

### R-7 `Mutation` for run (IDEA) vs Query (spec)
- IDEA.md:27 — "Admit starts a real run (OpenUI `Mutation`)". language.md §6.2: a Mutation runs only via
  `@Run` from a component action; there are no component buttons in the call. §6.1: a Query runs after the stream and on a `$var` change.
- **Decision:** data — `Query` by capabilities; the run starts on Admit (before the stream ends), `toolProvider` returns
  its result when the runtime starts the Query. Mutation is not used. If S5 shows that Query is awkward —
  data in the store (`$prices`), deviation in ASSUMPTIONS.

### R-8 How tile bots bypass the Lobby
- Lobby on → any non-moderator knocks. `research/jitsi.md` §3–4: a moderator with a JWT enters without knocking, but whether
  a person can kick/mute a moderator is unknown; room password and `muc_lobby_whitelist` are not checked.
- **Decision:** S3 checks in order: moderator JWT (if Mute/Kick work on them) → room password → whitelist
  of the bots' domain (self-hosted only). If nothing works → view bots join before the Lobby is turned on (the operator turns it on
  before the first knock and turns it off while new tiles join), record in ADR-0004.

### R-9 "Ask to Unmute" for bots
- IDEA.md:28 — `Mute / Ask to Unmute`. `research/jitsi.md` §4: without AV moderation no "ask to unmute" event was found.
- **Decision:** turning the filter back on — a private message "on" to the tile (P1), or by the event if S4 finds one.
  Not needed for the video (we show only Mute).

### R-10 Native Poll from a bot
- IDEA.md:30, :106; DOD.md:9. Polls go through the Prosody polls component; whether our build has it is unknown.
- **Decision:** the operator creates a poll via `getPolls().createPoll`; if not supported — the person creates the poll themselves following
  the operator's hint in chat (also native), the operator listens to the answers; if not at all — words in chat. Choice — ADR-0004.

### R-11 What the Lobby looks like with 4–5 knocks, and turning on Tile View
- IDEA.md:96, :122 — "4 tools knock". The UI may group the notifications ("4 people want to join"). Tile View
  may not turn on by itself.
- **Decision:** knocks staggered by 400 ms; in the video — the participants panel with the list of knockers; Tile View is turned on
  by config if there is an option, otherwise the person presses the button (one line in the launcher instructions). S3 result — a screenshot in
  a note.

### R-12 Number of tiles: 3×3 vs the cast of scenario A
- IDEA.md:39–55: a 3×3 grid = the person + 8 tiles. IDEA.md:97: BarChart, 3 ComparisonCard, Radar, Price Timeline,
  FilterToggle, VerdictBanner, Switchboard = 9 tiles (10 participants).
- **Decision:** ≤ 7 program tiles + Switchboard; in A: BarChart, 3 cards, FilterToggle, Radar or a second
  FilterToggle, VerdictBanner (Price Timeline drops out, LineChart is shown in B with weather). A second person makes
  a 4×3 grid — that is fine.

### R-13 Tool knocks vs the stop flag "Monid logs ≤ 1–2 slots"
- DOD.md:55; IDEA.md:27 — a tool "joins the call" after Admit. If each admitted one is a separate tile, 3–4
  log tiles on screen.
- **Decision:** an admitted tool becomes its own host tile (a chart/toggle that reads its data); without
  a host it leaves after delivery with a badge; ≤ 1 transit one at a time. The only permanent Monid tile is Switchboard
  (SPEC §5.7, AC-21).

### R-14 TTS is paid too — does it knock in the Lobby?
- DOD.md:34 — the expert's voice; IDEA.md:27 — every paid tool is approved in the Lobby.
- **Decision:** TTS does not knock (otherwise the Lobby is cluttered), it is chosen by discover once per session, shown as a separate row
  in the ledger, fits in the cap; off in `$0-only`. If they want "voice also through the Lobby" — one change in brain.

### R-15 Voice input and camera
- IDEA.md:95, :104, :121 — a request by voice or by an object in the camera; DOD requires only the expert's voice (DOD.md:34) and
  a clean presenter voice in the video (DOD.md:46).
- `research/llm-voice-hosting.md` §2: Chromium from Playwright probably has no Google Speech keys.
- **Decision:** chat — P0; voice (STT via Monid by phrases) — P1; camera and Share Screen — P2. In the video it is fine to
  type the request in chat (the presenter says it aloud off screen at the same time).

### R-16 "Now" and the length of the work
- ~43 h to the deadline, including people's sleep; estimate of agent work 33 + 34 agent-hours, manual — 8 + 8 h.
- **Decision:** vertical slices M0–M3 (PHASE0 §6), freeze 2026-12-20 16:00Z, P1 only after the milestone's P0, P2 — only
  with M3 closed before 14:00Z. If behind, we cut in order: P2 → P1 → MapView tiles → Radar → LineChart in A →
  premium candidate.

### R-17 LLM: provider, model, speed
- sources/research/README.md §6: Nebius $50, OpenUI Gateway 100 calls/day; the team has an Anthropic key (openui-rive
  ADR-0010). openui-rive measurement: Sonnet 5.5 with a large prompt — TTFT 0.9–12.9 s.
- **Decision:** Anthropic; `claude-haiku-5-5` (thinking off) for planner, mapping, extraction and UI; if S6 gives
  < 4/5 valid — UI on `claude-sonnet-5-5` (`thinking: between_tools`). Small prompt, prompt caching,
  UI generation starts on the first Admit. Nebius (OpenAI-compatible) — only if Anthropic is unavailable; we do not write a second
  provider in advance.

### R-18 The word "assistant" in OpenUI code
- DOD.md:10 — never "meeting copilot/assistant". The spec action is called `@ToAssistant`.
- **Decision:** `@ToAssistant` — only in the program and code; texts for people (README, launcher, operator, tiles,
  video) do not have these words (AC-3).

### R-19 "No mockups" vs recordings and fakes
- DOD.md:15 — "no prepared pictures". Fixtures are needed for CI and parallel work.
- **Decision:** `--replay`, `--fake-llm`, `--fake-monid` — dev/CI only; with `NODE_ENV=production` the server does not
  start with them (AC-6). The public link and the video — only live LLM and Monid.

### R-20 Readability vs bandwidth
- DOD.md:40 — 720p 3×3. A 640×360@15 tile without simulcast ≈ 300–600 kbit/s; JVB may send the person a smaller layer.
- **Decision:** 640×360, no simulcast, font ≥ 24 px, numbers ≥ 72 px; S8 decides whether 960×540 is possible. The 720p check is
  manual (AC-18).

### R-21 "≤ 300 ms" on screen vs video latency
- DOD.md:20, :44. The path click → XMPP → bot → server → frame → codec → JVB → person's decoder contains ~150–250 ms of video.
- **Decision:** we automatically measure event → frame in the engine (≤ 150 ms) and event → upsert in brain (≤ 50 ms); the person's
  screen — a manual check on the VM from a screen recording. Server and engine on the same machine as JVB.

## Risks and assumptions

### R-22 People's time zones
- Unknown. **Decision:** we assume people are available 06:00–21:00Z; video 2026-12-20 16:00–21:00Z, fallback window
  2026-12-21 04:00–06:00Z. To change — PHASE0 §6–7.

### R-23 Competitors and wording
- `research/competition.md`: Flock (component = OS window), PyroCam/Cue/Snowball (meeting helpers), Patchbay and
  Unsubscribe (Monid: discovery, failover, "$0-on-empty"), CalmOS on Kindle (Monid, 187 votes). Wildcard grew to 41.
- **Decision:** pitch "a video call instead of a chat: participants = components, moderation = controls"; Monid — "Lobby = price tag before
  the charge, Kick = failover, Mute = $0-only, an honest receipt". We do not write "refund" if there is none (R-5).

### R-24 lib-jitsi-meet without npm
- The npm package is outdated/unstable; official examples load `/libs/lib-jitsi-meet.min.js` from the server.
- **Decision:** we load it from our Jitsi (version = server), our own minimal `.d.ts` in the engine module; we do not add it
  to `deps.allow`.

### R-25 lang-core telemetry
- openui-rive `lang-core.md`: postinstall sends a ping to PostHog (hash of the remote URL, versions, OS).
- **Decision:** `DO_NOT_TRACK=1` in CI and `.env.example`, `OPENUI_TELEMETRY_DISABLED=1` in the app Docker image.

### R-26 MAU in JaaS (if the fallback is used)
- `research/jitsi.md` §8: MAU is counted by device localStorage; 8 bots in different contexts — 8 MAU; 25 free.
- **Decision:** in JaaS mode all bots of a session are in one browser context (fewer MAU if JaaS merges them —
  to check); if exceeded — people decide on paying $0.99/MAU.

### R-27 Second person
- IDEA.md:33 — the second person mutes and kicks on equal terms. A guest is not a moderator.
- **Decision:** the second person knocks in the Lobby, the first admits them and gives "Grant moderator" the standard way; no code needed, only
  telling people from bots (AC-22).

### R-28 Data quality
- Sentiment and prices are extracted by the LLM from the raw tool answer — risk of making things up.
- **Decision:** the capability schema requires `evidence` (a quote/fragment) per row, rows without it are dropped; 0
  rows — `empty` and failover. Prices are not made up in the program (prompt rule §5.6).

### R-29 "Tools are not hard-coded" with fixed capabilities
- DOD.md:30, :57 (stop flag 5).
- **Decision:** capabilities (`prices`, `opinions`, `weather`, `places`, `search`) are our data schemas; tools for
  them are found by discover from the planner's phrase on each request; `src/` has no provider/endpoint literals (AC-12).

### R-30 Cost of a meeting
- DOD.md:33 — level $0.003–0.006. Real prices of tools and TTS are unknown until S7.
- **Decision:** target ≤ $0.01 (K8): the cheapest candidates by default, the cheapest TTS, ≤ 2 lines per scenario;
  we show the real amount, we do not tune it.
