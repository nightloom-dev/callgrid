# SPEC: CallGrid (Kick to Cancel)

> Technical spec. Only a human changes it; agents record gaps in `ASSUMPTIONS.md`. Sources: `sources/IDEA.md`,
> `sources/DOD.md`, `sources/research/`; research notes: `research/*.md` (links and "verified/assumption" marks).
> Decisions on contradictions are marked `⚠ R-<n>` (`CONFLICTS.md`). Acceptance: `ACCEPTANCE.md`; milestones and split:
> `PHASE0.md`; path owners: `OWNERS`.

## 1. Product and scope

### 1.1 What we build

A video call instead of a chat window. One person joins a real **Jitsi Meet** room (Tile View) and types a request in the
call chat (P1: says it). The model answers in **OpenUI Lang**; each component of the answer joins the call as a
separate participant tile: its "webcam" is a drawn chart, card or map. Data comes from **Monid** tools: they knock on
the Lobby (waiting room) with a price tag from the free `inspect`, and the person presses `Admit`/`Deny`.
Control is only through standard Jitsi buttons:

| Action in Jitsi | What happens |
| --- | --- |
| Lobby `Admit` / `Deny` on a knocking tool | `Admit`: a real Monid `run`, the tool enters as a tile with data; `Deny`: `$0.00`, no run happened |
| `Mute` on a `FilterToggle` tile | the filter's `$state` → false: the expert goes silent mid-word, neighbouring charts recompute without the LLM |
| `Mute` on `MonidSwitchboard` | `$0-only` mode: paid tools no longer knock, TTS is off |
| `Kick` on a card/chart | local `mergeStatements` patch (`stmt = null`) + `$kicked`: the tile leaves, the others do not reconnect |
| `Kick` on a tool tile | the run stops, an actual-cost badge appears, an alternative knocks on the Lobby (failover) |
| Native `Poll` | the answer writes `$state` (`$vibe`): the map and route rebuild without the LLM |
| Call chat | a new request (new domain: the call's "rebirth") or a refinement (model patch) |
| 🔥 reaction / private message to a tile (P1) | `@ToAssistant` of that tile → patch |
| Link for a second person | they knock on the Lobby; the moderator admits them and can grant them moderator rights (standard feature) |

Not a "meeting assistant": there are no people in the meeting, the call itself is the interface (DOD §1, `research/competition.md`).

### 1.2 Hackathon

- Burn The Chat (OpenUI Buildathon), track **Wildcard** ("Playing with Fire", Apple Vision Pro M5) + **Best Use of
  Monid** ($1,500, stacks). Wildcard criteria, 1–5 each: Originality, Real demo (on the real thing, no
  mockups), Audience reaction ("why would you even do that?"). The Monid prize is for Monid shown in the demo
  (`sources/research/README.md` §3, §5.3, §6).
- Submission (humans, PHASE0 §7): build on burnthechat.com (name, one line, Wildcard track, repo, ~1 min video on
  YouTube/Loom, Best Use of Monid and Leaderboard checkboxes), a public post on X (`@openuidev`) or LinkedIn (`OpenUI`) with
  a link to the build; the team lead submits, the teammate is named in the description and the post; check the accepted status.
- Competition (2026-12-19): Wildcard has 41 projects and is growing fast; 29 of 301 mention Monid; Patchbay already promises
  "$0-on-empty refunds, auto-failover"; Flock is "component = OS window"; PyroCam/Cue/Snowball are meeting assistants.
  How we differ: a call instead of a chat, moderation as controls, the Lobby as a price tag before charging ⚠ R-23.

### 1.3 Timeline (UTC)

| Point | Time | Essence |
| --- | --- | --- |
| Agents start | 2026-12-19 ~13:00Z | repo created, `longhaul init` profile ts |
| Spikes go/no-go | 2026-12-19 16:00Z | S1–S8 (PHASE0 §3), contract v0 frozen by 15:00Z |
| **M0** | 2026-12-19 19:00Z | minimal end-to-end path on replay in real Jitsi |
| **M1** | 2026-12-20 01:00Z | live scenario A-lite: LLM + Monid + Lobby + Mute/Kick + failover |
| **M2** | 2026-12-20 09:00Z | full scenario A, final A tiles, voice, cap, e2e-live |
| **M3 / freeze** | 2026-12-20 16:00Z | scenario B, Poll, public launcher on the VM, polish |
| Video | 2026-12-20 16:00–21:00Z | shooting and editing by humans (backup window 2026-12-21 04:00–06:00Z) |
| Bug fixes | until 2026-12-21 02:00Z | fixes only, full e2e on `main` |
| Submission | 2026-12-21 04:00Z | form + post; accepted checked by 06:00Z |
| **Hard deadline** | 2026-12-21 07:59Z | Dec 20, 11:59 PM PT |
| Judging | until 2026-12-22 07:59Z | the judges' link and the VM stay up, keys have budget |

About 43 hours from kickoff, including the humans' sleep. Agents work at night; humans only do the manual tasks of PHASE0 §7.

### 1.4 Measurable criteria (from DOD)

- **K1 Real Jitsi.** Tiles are participants in a room of stock Jitsi Meet (official docker-jitsi-meet images, we change
  only `.env`/config); the person controls only the standard UI. No custom page "dressed as a call".
- **K2 The judge alone.** From clicking the public link to being in the room ≤ 15 s with no install; Admit/Mute/Kick work.
- **K3 Streaming and hoisting.** The first tile enters before the OpenUI Lang stream ends; titles and values are drawn in
  chunk by chunk; tiles do not all appear at once after a pause.
- **K4 Reactivity.** Mute/Poll/Kick → neighbouring tiles recompute locally: in the engine, event → new canvas frame
  ≤ 150 ms; on the person's screen ≤ 300 ms (with the server next to the JVB); 0 LLM calls, label `0 LLM tokens`.
- **K5 Honest merge.** A kick or patch does not reconnect unchanged tiles (same participant id).
- **K6 Two domains.** Scenarios A and B in the same room; the sets of tile kinds differ by at least 3 kinds.
- **K7 Visible OpenUI Lang.** The Switchboard shows the live program lines during the stream.
- **K8 Monid.** discover for an arbitrary request (not a hardcoded list); Lobby prices come from `inspect`; Deny: $0 and
  no run; Admit: run; failover; spend cap per session and global; `$0-only`; the Switchboard shows providers,
  latency, total; the meeting total ≤ $0.01 (DOD target $0.003–0.006).
- **K9 Voice.** An expert line lasts 2–3 s; Mute cuts it off within ≤ 300 ms.
- **K10 Readability.** Tile 640×360: text ≥ 24 px, main numbers ≥ 72 px, contrast ≥ 7:1; readable in 3×3 at 720p.
- **K11 No dead pauses.** Admit → tile in the grid ≤ 2 s; statement finished → tile entered ≤ 2 s; any pause > 1 s
  is explained by a status on the Switchboard or a tile.
- **K12 Monid does not crowd out the UI.** One permanent Monid tile (Switchboard), at most one transient one at a time.

### 1.5 Priorities and what we do not do

- **P0** (no video without them): all of K1–K12; chat as input; scenarios A and B; public launcher with limits.
- **P1**: voice input (STT); 🔥 and private chat → `@ToAssistant`; refinement patches by the model; auto-decision in
  the Lobby on timeout; dark map background; filter unmute.
- **P2**: object recognition from the camera, Share Screen; auto-failover by p95.
- **Not doing**: modifying Jitsi code; our own UI on top of the call; mobile apps; call recording; storing
  history between sessions; accounts; React at runtime; several LLM providers at once.

### 1.6 Terms

- **Brain**: the server side: sessions, LLM, OpenUI runtime, Monid, cap (machine `naezo`).
- **Body**: everything that becomes pixels and sound in the call: the engine page with bots, tiles, Jitsi, launcher
  (machine `unwinned`).
- **Engine**: a web page: lib-jitsi-meet bots + canvas tiles + audio. Holds no secrets.
- **Tile**: a bot participant that shows one component. **Tile key**: a stable identifier (§5.7).
- **Operator**: the service moderator bot, also the `MonidSwitchboard` tile: lobby, polls, chat.
- **Capability**: our data type (`prices`, `opinions`, `weather`, `places`, `search`); for it, on
  each request discover finds Monid tools. **Candidate**: a found tool with a price from inspect.
- **Host tile**: the program tile that an admitted tool "becomes" (§5.7).

## 2. External systems (summary of `research/`)

### 2.1 Jitsi Meet

- By default self-hosted **docker-jitsi-meet** with JWT (`ENABLE_AUTH=1`, `AUTH_TYPE=jwt`, `ENABLE_GUESTS=1`,
  `ENABLE_LOBBY=1`, prejoin off): dev is local docker, prod is an hourly VM ⚠ R-2, R-3. Backup: JaaS
  (25 MAU, each bot is a MAU) ⚠ R-26. meet.jit.si is only for manual spike S1 (the moderator must sign in via Google/GitHub).
- lib-jitsi-meet loads from the Jitsi server: `https://<host>/libs/lib-jitsi-meet.min.js`; our own minimal `.d.ts`
  ⚠ R-24.
- API used: `createLocalTracksFromMediaStreams`, `addTrack`, `setLastN(0)`/`setReceiverConstraints`,
  `joinLobby`, errors `membersOnly`/`accessDenied`, `INVITE_MESSAGE_RECEIVED`→`join`, `CONFERENCE_JOINED`,
  `enableLobby`, `LOBBY_USER_JOINED/LEFT`, `TRACK_MUTE_CHANGED(track, actor)`, `KICKED(actor)`,
  `getPolls().createPoll/answerPoll`, `POLL_ANSWER_RECEIVED`, `sendMessage`/`MESSAGE_RECEIVED`,
  `ENDPOINT_MESSAGE_RECEIVED` (reactions), `setDisplayName`. Unverified items: spikes S1–S4 (`research/jitsi.md`).

### 2.2 Monid

- REST `https://api.monid.ai`, `Authorization: Bearer`; `POST /v1/discover`, `/v1/inspect` (free), `/v1/run`
  (`maxCost`, sync 200 or async 202 + `GET /v1/runs/{id}`, `POST /v1/runs/{id}/stop`), `GET /v1/wallet/balance`.
  Client on `fetch`, no SDK.
- Price from inspect: `PER_CALL`/`PER_RESULT`(+`flatFee`)/`PER_UNIT`/`METERED`; the actual cost is `cost.value` in the run response. Not
  billed: non-2xx, `FAILED`, `STOPPED`, `TIMED_OUT`, `MAX_COST_EXCEEDED`. "$0 on empty" is not confirmed ⚠ R-5.
- Credits: $10 via the hackathon form or $1 from the home page ⚠ R-6; workspace budget controls are a safety net.

### 2.3 OpenUI Lang 1.0 and `@openuidev/lang-core`

We use: the streaming parser, the framework-free runtime (`createRendererRuntime`, store, `subscribe`), `$state` and
bindings, `Query` with `toolProvider`, built-in and 2 custom functions, `@ToAssistant`, `mergeStatements`,
`generateSystemPrompt` with `ToolSpec`. We do not use `Mutation` ⚠ R-7. Details and element keys:
`research/openui.md`.

### 2.4 LLM, TTS, STT

- Anthropic `@anthropic-ai/sdk` (the team has the key); models are config: `LLM_MODEL_FAST` and `LLM_MODEL_UI`, default
  `claude-haiku-5-5` with thinking off; `claude-sonnet-5-5` (`thinking: between_tools`) for UI if Haiku does not
  pass S6 ⚠ R-17. Planner and extraction use structured outputs (`output_config.format`), no prefill.
- TTS: a Monid tool (the cheapest "text to speech" from discover) → audio bytes → the bot's audio track. STT (P1):
  a Monid "speech to text" tool, phrase by phrase ⚠ R-15. Vision: P2.

## 3. Architecture

### 3.1 Processes and deployment

```
   human (judge) browser                            VM (prod) / developer machine (dev)
 ┌──────────────────────────┐   HTTPS        ┌──────────────────────────────────────────────────────┐
 │ launcher ── click ──────────────────────► │ server (Node 24): HTTP + WS                           │
 │ Jitsi Meet UI (stock)    │◄── redirect ── │   ├─ brain: session, planner, LLM, OpenUI runtime,    │
 │   Tile View 3×3          │                │   │         Monid, cap, ledger            [naezo]     │
 └──────────┬───────────────┘                │   ├─ launcher: /, /api/sessions, JWT, limits,         │
            │ WebRTC/XMPP                    │   │            engine launch (Playwright) [unwinned]  │
            ▼                                │   └─ WS /ws?session=…  ◄────────────┐                 │
 ┌──────────────────────────┐   WebRTC/XMPP  │ headless Chromium: engine.html     │ protocol §4.2   │
 │ docker-jitsi-meet        │◄───────────────│   ├─ lib-jitsi-meet bots (operator, tiles, tools)     │
 │ web, prosody, jicofo, jvb│                │   ├─ canvas tiles 640×360 → captureStream             │
 │ [unwinned, deploy/]      │                │   └─ audio: silent tracks, TTS   [unwinned]           │
 └──────────────────────────┘                └──────────────────────────────────────────────────────┘
                                                  ↕ fetch: api.anthropic.com, api.monid.ai (server only)
```

- One Node process `src/main.ts` assembles the modules through the contract ports (§4.3). The engine is a separate web page;
  it talks to the server only over WS `/ws` (JSON) and `GET /api/audio/<id>`.
- **Where the engine runs** ⚠ R-4: by default, headless Chromium on the same machine as the server (one page per
  session, all bots inside it or in its iframes, depending on S2). Backup: in the judge's browser: the launcher page
  embeds Jitsi full-screen through the IFrame API and is itself the engine (it still holds no secrets).
  Dev/presenter mode: the engine in a visible window of the developer's Chrome (`ENGINE_MODE=manual`).
- The engine's `mirror` mode (`engine.html?mirror=1`): tiles are drawn as a grid on the page itself, no Jitsi needed: CI,
  debugging, screenshots.

### 3.2 Data flow (scenario A, time targets)

```
t0  chat: "Compare Sony XM5, AirPods Max and Bose QC Ultra…"  (operator catches MESSAGE_RECEIVED → prompt)
t+1 planner (LLM, JSON): mode=new, domain=compare, needs=[prices, opinions:reddit, opinions:youtube, …]
t+2 discover ×N in parallel → candidates; inspect each → price, p50, input schema
t+3 tool.knock ×4: bots knock "Reddit · $0.0010 · ~1.2s" (staggered by 400 ms); Switchboard: "4 tools waiting"
    person: Deny $0.08 → ledger $0.00 denied; Admit ×3 → the bot enters as a Tool tile "⏳ fetching";
    brain: run (maxCost) starts on Admit; in parallel the LLM maps args → tool input
t+5 on the first Admit (or when all knocks are decided, or after 8 s) UI generation starts (LLM stream)
    chunks → parser → runtime → allocator → tile.upsert: tiles enter as statements arrive; Switchboard: running lines
    the admitted tool's Tool tile "becomes" its host tile (tool.bind)
t+12 end of stream → Queries run → toolProvider returns the run results (already done) → extraction into capability rows
    → charts animate to the data; FilterToggle gets speech → TTS → 2–3 s of voice
live: Mute/Kick/Poll → Body event → brain: store/patch → render → diff → tile.upsert/remove (no LLM)
```

### 3.3 Key decisions

1. **Tiles are drawn on Canvas 2D**, not DOM: `canvas.captureStream` is the only reliable path in headless without
   `getDisplayMedia` (`research/jitsi.md` §9). Our own renderers for 10 kinds, no chart libraries.
2. **The OpenUI runtime lives in the brain** (Node); the engine is "dumb": it receives ready tile props. Keys do not go to the
   browser; reactivity ≤ 300 ms is achieved because the server and the engine are on the same machine.
3. **Data comes through `Query` by capability**, not through `Mutation`: the run starts on Admit, `toolProvider` returns the
   result when the runtime runs the Query after the stream ⚠ R-7. Capabilities are fixed (our schemas); tools
   are found by discover on each request ⚠ R-29.
4. **An admitted tool becomes a tile** (host tile): there are no separate Monid "log tiles" ⚠ R-13.
5. **Kicking a card is a local patch** `mergeStatements(program, "<stmt> = null")` + `$kicked`; a refinement is a model patch
   in edit mode; a new domain is a new program. Diff by tile keys.
6. **One server process + one engine page per session**; Jitsi is stock, configured through `.env`.
7. **Keys only on the server**; the engine and the launcher get no secrets; Jitsi JWTs are short-lived and for one room.

### 3.4 Stack and dependencies

Node 24 (TypeScript runs directly, type stripping; erasable syntax only: no `enum` and `namespace`),
browser bundles via esbuild. The ts profile provides: typescript, @types/node, eslint, @eslint/js, typescript-eslint,
dependency-cruiser, vitest, @playwright/test, jscpd, knip (ADR-0002).

| Package | Why | Where | ADR |
| --- | --- | --- | --- |
| `@openuidev/lang-core` | parser, runtime, `mergeStatements`, `generateSystemPrompt` | brain (prod) | 0005 naezo |
| `zod` | lang-core peer; component schemas | brain (prod) | 0005 |
| `@anthropic-ai/sdk` | LLM: stream, structured outputs | brain (prod) | 0005 |
| `ws`, `@types/ws` | WS server (Node has only a client) | server (prod/dev) | 0005 |
| `esbuild` | bundles `engine.js`, `launcher.js`, `robot.js` | build (dev) | 0003 naezo |
| `playwright-core` | headless Chromium for the engine on the server | launcher (prod) | 0006 unwinned |
| `@openuidev/react-lang`, `react` | only if S5 says "no framework-free createLibrary": spec generation script | dev | 0007 naezo, per S5 |

Not dependencies: lib-jitsi-meet (from the Jitsi server), Monid (fetch), JWT (`node:crypto` HS256/RS256), `.env`
(`node --env-file`), HTTP (`node:http`), font (Inter, OFL, file in `assets/fonts/`).

### 3.5 Repo layout

```
src/contracts/            tile types, WS protocol, ports, fixtures         [contract, naezo]
src/main.ts               server assembly from modules via ports           [root, naezo]
src/modules/server/       HTTP, WS hub, session registry, static, --replay [server, naezo]
src/modules/brain/        session, planner, request flow, event mapping    [brain, naezo]
src/modules/openui/       library, prompt, runtime host, allocator         [openui, naezo]
src/modules/llm/          provider, planner/UI/extraction, recording       [llm, naezo]
src/modules/monid/        client, candidates, run, failover, cap, ledger   [monid, naezo]
src/engine.ts             engine browser entry (engine + tiles)            [engine, unwinned]
src/modules/engine/       bots, operator, audio, protocol, mirror, robot   [engine, unwinned]
src/modules/tiles/        canvas renderers, tokens, animations             [tiles, unwinned]
src/modules/launcher/     launcher, JWT, limits, engine launch             [launcher, unwinned]
deploy/                   docker-jitsi-meet (.env.example), VM script      [jitsi, unwinned]
assets/                   fonts, icons                                     [tiles, unwinned]
fixtures/llm/, fixtures/monid/   recorded responses for tests               [llm, monid, naezo]
spec/                     generated LibrarySpec                            [openui, naezo]
tests/<module>/, e2e/     unit and e2e (e2e are shared, written by the leads)
```

`src/modules/<m>/` imports another module only through `src/contracts/` (depcruise). The browser entry points
(`src/engine.ts`) and the server one (`src/main.ts`) live outside `src/modules/` and wire the modules together.

## 4. Contracts

### 4.1 `src/contracts/tiles.ts`

```ts
type TileKind = 'BarChart' | 'LineChart' | 'Donut' | 'Radar' | 'ComparisonCard' | 'MapView' | 'Itinerary'
  | 'FilterToggle' | 'VerdictBanner' | 'MonidSwitchboard' | 'Tool';          // 10 kinds from IDEA + service kind Tool
interface TileSpec<K extends TileKind = TileKind> {
  key: string;            // stable key (§5.7); for a tool before binding: `tool:<toolId>`
  kind: K;
  props: TileProps[K];    // already computed values; during the stream, partial (partial: true)
  partial: boolean;
  displayName: string;    // participant name in Jitsi (≤ 40 characters)
  role: 'operator' | 'view' | 'tool';
  order: number;          // entry order (= order in root)
}
interface TileProps {     // all strings are already in the display language; numbers are raw, Body formats them
  BarChart: { title: string; labels: string[]; values: number[]; unit?: string; highlight?: string };
  LineChart: { title: string; labels: string[]; values: number[]; unit?: string; delta?: string };
  Donut: { title: string; labels: string[]; values: number[]; center?: string };
  Radar: { title: string; axes: string[]; series: { name: string; values: number[] }[] };
  ComparisonCard: { id: string; name: string; price?: number; currency?: string; score?: number;
    pros: string[]; cons: string[]; image?: string; badge?: string };
  MapView: { title: string; pins: { name: string; lat: number; lng: number; tag?: string }[]; route?: boolean };
  Itinerary: { title: string; steps: { time: string; title: string; detail?: string }[] };
  FilterToggle: { label: string; on: boolean; source?: string; speech?: string; speaking?: boolean };
  VerdictBanner: { headline: string; value: string; caption?: string };
  MonidSwitchboard: { mode: 'paid' | '$0-only'; capUsd: number; spentUsd: number;
    rows: { tool: string; capability: string; state: ToolState; priceUsd: number; costUsd?: number; ms?: number }[];
    ticker: string[];       // last ≤ 3 lines of the OpenUI Lang program
    llmTokensLastAction: number;  // 0 after a local recompute → "0 LLM tokens"
    status: string };       // "4 tools waiting in the lobby", "streaming UI…", "ready"
  Tool: { name: string; capability: string; priceUsd: number; p50Ms?: number; state: ToolState; badge?: string };
}
type ToolState = 'knocking' | 'denied' | 'running' | 'done' | 'empty' | 'failed' | 'stopped' | 'blocked';
```

Changing the types takes a naezo ADR and approve from the unwinned lead (PHASE0 §4). A new field goes here first, then into the renderer.

### 4.2 WS protocol (`src/contracts/protocol.ts`)

One engine ↔ server connection per session: `wss://<host>/ws?session=<id>&token=<engineToken>`. JSON, field `t`.

**Brain → Body**

| `t` | Fields | Meaning |
| --- | --- | --- |
| `session.init` | `jitsi {domain, room, libUrl}`, `tokens {operator, view, tool}` (JWT), `limits {fps, width, height}` | the engine connects the operator and the pool |
| `tile.upsert` | `TileSpec` | create a tile (the bot enters) or update props; idempotent, ≤ 10/s per tile |
| `tile.remove` | `key`, `reason: 'program'\|'kicked'\|'session'`, `farewell?` | the tile shows "👋" for ≤ 600 ms and leaves |
| `tool.knock` | `toolId`, `capability`, `displayName`, `priceUsd`, `p50Ms` | the tool bot knocks on the Lobby |
| `tool.status` | `toolId`, `state`, `costUsd?`, `rows?`, `ms?`, `badge?` | visual state of the Tool tile |
| `tool.bind` | `toolId`, `key` | the admitted tool bot now draws tile `key` (the participant name changes) |
| `tool.leave` | `toolId`, `badge` | the bot shows a badge ("$0.00 · empty") for ≤ 2 s and leaves |
| `speak` | `key`, `audioUrl`, `text`, `durationMs` | play a line into the tile's audio track |
| `speak.stop` | `key` | cut the line off |
| `poll.open` / `poll.close` | `pollKey`, `question`, `options[]` | the operator creates/closes a native poll |
| `chat.send` | `text` | the operator writes to the chat (hints, "cap reached") |
| `session.end` | `reason` | all bots leave, the page closes |

**Body → Brain**

| `t` | Fields | Meaning |
| --- | --- | --- |
| `engine.ready` | `sessionId` | the operator is in the room, the lobby is on |
| `human.joined` / `human.left` | `participantId`, `name`, `moderator` | a live person in the room |
| `bot.joined` / `bot.left` | `key` or `toolId`, `participantId` | for metrics and the "no reconnect" check |
| `lobby.admitted` / `lobby.denied` | `toolId`, `by?` | outcome of a knock (at the bot: `CONFERENCE_JOINED` / `accessDenied`) |
| `tile.muted` | `key` or `toolId`, `muted`, `by` | remote mute/unmute of a tile (`TRACK_MUTE_CHANGED` with an actor) |
| `tile.kicked` | `key` or `toolId`, `by` | `KICKED` |
| `poll.answered` | `pollKey`, `option`, `by` | `POLL_ANSWER_RECEIVED` |
| `chat.received` | `text`, `from`, `toKey?` | public or private (to a tile) message |
| `reaction` | `emoji`, `from` | reactions (P1) |
| `utterance` | `audioId` (WAV uploaded via `POST /api/sessions/:id/utterance`) | a phrase from the person (P1) |
| `metrics` | `fps`, `cpu?`, `frameMs?`, `lastEventToFrameMs?` | K4/K11 measurements |

Timestamps `ts` (ms, `Date.now()`) are in every message; the §9 budgets are computed from them.

### 4.3 Ports (`src/contracts/ports.ts`), wired in `src/main.ts`

- `JitsiAuth { mint(room, role: 'human'|'operator'|'view'|'tool', name): string }`: launcher (unwinned).
- `EngineHost { spawn(sessionId, engineUrl): Promise<void>; kill(sessionId): Promise<void>; capacity(): number }`:
  launcher: Playwright or `manual` (prints the URL).
- `Sessions { create(meta): SessionHandle; get(id); end(id, reason) }`: server/brain (naezo); the launcher calls
  `create` on `POST /api/sessions`.
- `TileRenderer { draw(ctx, spec, now): void }` and `TileRendererMap`: tiles (unwinned) → engine.
- We do not add `Clock`/`Ids` (YAGNI).

### 4.4 Fixtures and fakes

- `src/contracts/fixtures/scenario-a.jsonl`, `scenario-b.jsonl`: Brain→Body time series (`{at, msg}`), written by
  naezo by hand in M0, then rewritten from the real brain. With them Body works without the brain: `npm run dev --
  --replay scenario-a`.
- `src/contracts/fixtures/events.jsonl`: typical Body→Brain events for brain tests.
- `fixtures/llm/*.jsonl`: `{t, chunk}` stream recordings; `fixtures/monid/*.json`: discover/inspect/run responses
  (including empty and error ones). Modes `--fake-llm`, `--fake-monid` for CI and development; forbidden in prod ⚠ R-19.
- The fake Body for brain tests lives in `tests/brain/` (it writes an upsert/remove log and feeds events).
- The robot moderator (`robot.html`, lib-jitsi-meet) for e2e-live lives in the engine module: Admit/Deny/Mute/Kick/poll
  answer programmatically.

## 5. Brain (naezo)

### 5.1 Session

States: `idle → planning → knocking → generating → live → (planning …) → ended`. A session = one Jitsi room,
one OpenUI program, one ledger, one cap. It ends on: TTL 10 min (`SESSION_TTL_S`), the person gone for > 60 s,
the request limit (8) used up, `session.end` from the launcher. Request queue: a new prompt during `generating`
is queued (at most one), and the Switchboard shows "queued".

### 5.2 Planner

One `LLM_MODEL_FAST` call with structured output:

```ts
{ mode: 'new' | 'patch'; domain: 'compare' | 'plan' | 'other'; title: string;
  needs: { capability: Capability; args: object; discover: string; why: string }[];  // ≤ 4
  items?: string[] }   // entities of the request (products, places): canonical ids for cards and args
```

Input: the request text, the tile names of the current program, the list of capabilities with descriptions. `discover` is a phrase for
searching the Monid catalog, written by the model ("reddit search posts comments"). Error/invalid JSON → one retry, then
`chat.send` "didn't get that, please rephrase".

### 5.3 Monid: candidates, knock, run, failover

- **Candidates** for a need: `discover(query, limit 8)` → drop `metrics.status=outage` and price > `PER_RUN_MAX_USD`
  ×10 → sort by `score`. The primary is the best; the alternatives are the next 3 (for failover). **Premium**:
  if there is a candidate ≥ 10× more expensive than the primary and with a higher score, it knocks too (a reason for Deny). At most 5 knocks in total.
- `inspect` each knocking tool (in parallel): price, p50, input schema. Price for the price tag: PER_CALL: `amount`;
  PER_RESULT: `amount × limit + flatFee` (limit = 10); PER_UNIT: by estimated length.
- **Knock**: `tool.knock` with `displayName` = `"<capability emoji> <short name> · $<price, 4 decimals> · ~<p50>s"`.
- **Admit** (`lobby.admitted`): cap check (§5.4) → if not allowed: `tool.status blocked`, `tool.leave "blocked by cap
  $0.00"`. Otherwise: the LLM maps `need.args` → input per the inspect schema (structured output) → `run` with `maxCost` = estimate
  ×1.2, `Idempotency-Key` = toolId, `output=inline`. Async → poll every 500 ms. Timeout `RUN_TIMEOUT_MS` = 8000 →
  `stop` → failover.
- **Extraction**: `output` (truncated to 12 KB) → LLM_MODEL_FAST, structured output per the capability schema (§5.5); rows
  without `evidence` are dropped ⚠ R-28. 0 rows → `empty`.
- **Deny** (`lobby.denied`): ledger `$0.00 · denied`, no run happened; the capability is marked denied (alternatives do not
  knock: the person said "no"); we do not offer it to UI generation.
- **Failover** (empty / failed / timed out / Kick of a tool): `tool.leave` with a badge of the actual `cost`
  ("$0.00 · empty", "$0.0010 · kicked"), the next alternative knocks on the Lobby; the host tile waits outside. No
  alternatives → dependent tiles show "no source".
- **Ledger**: `{toolId, provider, endpoint, capability, state, priceUsd, costUsd, ms, rows}` → Switchboard. The total is
  the sum of `costUsd` (Monid only; LLM is counted separately in the logs).

### 5.4 Spend cap and limits

| Parameter (env) | Default | Meaning |
| --- | --- | --- |
| `SESSION_CAP_USD` | 0.03 | hard Monid ceiling per session; counts `spent + held` |
| `GLOBAL_DAILY_CAP_USD` | 3.00 | for all sessions per UTC day; when used up, all sessions go `$0-only` |
| `PER_RUN_MAX_USD` | 0.01 (video: 0.10) | more expensive: Admit leads to "blocked by cap" |
| `MAX_PROMPTS_PER_SESSION` | 8 | beyond that: chat hint "session limit" |
| `MAX_LLM_CALLS_PER_SESSION` | 40 | all LLM calls of a session |
| `GLOBAL_DAILY_LLM_CALLS` | 2000 | overall fuse |
| Monid workspace budget control | set by a human, ~$5/day | safety net outside the code |

- `$0-only` (Mute on the Switchboard or the global cap): only candidates priced 0 knock; TTS is off (the line becomes a
  subtitle); new runs of paid tools already admitted do not start. Unmute on the Switchboard (if the cap allows) goes
  back to `paid`.
- Before each run: `spent + held + estimate ≤ cap`; after it, `cost.value` is recorded. The total and the ceiling are always
  visible on the Switchboard.

### 5.5 OpenUI library (`src/modules/openui/library`, LibrarySpec in `spec/`)

Components (argument order = key order, matches `TileProps`):

| Component | Signature | Tile |
| --- | --- | --- |
| `Call` (root) | `Call(tiles: Component[])` | — (layout) |
| `BarChart` | `(title, labels, values, unit?, highlight?)` | BarChart |
| `LineChart` | `(title, labels, values, unit?, delta?)` | LineChart (prices, weather °C) |
| `Donut` | `(title, labels, values, center?)` | Donut (budget; gauge = one value + remainder) |
| `Radar` | `(title, axes, series)` | Radar |
| `ComparisonCard` | `(id, name, price?, score?, pros, cons, image?, badge?, action?)` | ComparisonCard |
| `MapView` | `(title, pins, route?)` | MapView |
| `Itinerary` | `(title, steps)` | Itinerary |
| `FilterToggle` | `(label, on: $binding<boolean>, source?, speech?)` | FilterToggle |
| `VerdictBanner` | `(headline, value, caption?, action?)` | VerdictBanner |
| `Poll` | `(question, options, value: $binding<string>)` | not a tile: a native Jitsi poll |

`MonidSwitchboard` and `Tool` are not in the library: the brain builds their props from the ledger and the program.

Custom functions (pure, synchronous):

- `@Rank(prices, opinionSets, excluded) → rows`: merges `prices.rows` and the enabled `opinions.rows` sets by
  `item`; `score` = mean `sentiment` of the enabled sets (no data → 5); removes `item ∈ excluded`; sorts
  by `score` desc., then `price` asc.; row `{item, price, score, topComplaint, mentions}`.
- `@Without(rows, field, values) → rows`: rows whose `field ∉ values`.

Capabilities are `ToolSpec` for the prompt (Query name = capability name):

| Capability | Input | Output `rows[]` | discover example |
| --- | --- | --- | --- |
| `prices` | `{items: string[]}` | `{item, price, currency, store, evidence}` | "amazon product price search" |
| `opinions` | `{items: string[], source: 'reddit'\|'youtube'\|'web'}` | `{item, sentiment 0–10, mentions, topComplaint, evidence}` | "reddit search posts comments" |
| `weather` | `{city, days}` | `{day, tMax, tMin, summary, evidence}` | "weather forecast city" |
| `places` | `{city, kinds: string[]}` | `{name, kind, lat, lng, rating, price, evidence}` | "google maps places search" |
| `search` | `{q}` | `{title, snippet, url}` | "web search" |

### 5.6 UI generation prompt

`generateSystemPrompt({library, promptOptions: {tools: capabilities, toolCalls: true, bindings: true,
editMode: <patch>, additionalRules, examples}})`, cached (prompt caching). Rules (`additionalRules`):

1. The first line is `root = Call([...])` with all tiles by name (hoisting); at most 7 tiles.
2. Each tile is a separate named statement; one `ComparisonCard` per entity, `id` = the canonical id from the
   planner.
3. Data only through `Query` of the declared capabilities with the given args; do not make up price or score numbers.
4. For each `opinions` Query, a `FilterToggle` with a `$` variable, and that variable gates the set in `@Rank`.
5. For a comparison: `$kicked = []`, `board = @Rank(...)`, charts and verdict derive from `board`.
6. For a plan (places/days): a `Poll` with 3 options and `$vibe`, `@Filter(places.rows, "kind", "==", $vibe)`.
7. FilterToggle `speech` is a short phrase ≤ 60 characters from the data (`@First(reddit.rows).topComplaint`).
8. No prose, only the program.

Examples (`examples`): one program per domain, compare and plan (≈ 25 lines each), checked by the parser in tests.
User input: the request, `items`, the list of admitted/waiting capabilities with args. Edit mode: the current program +
the request → patch.

Fragment of the compare example:

```
root = Call([bars, sony, airpods, bose, reddit_toggle, verdict])
$kicked = []
$reddit = true
items = ["Sony XM5", "AirPods Max", "Bose QC Ultra"]
prices = Query("prices", {items: items}, {rows: []})
reddit = Query("opinions", {items: items, source: "reddit"}, {rows: []})
board = @Rank(prices.rows, [$reddit ? reddit.rows : []], $kicked)
bars = BarChart("Value score", board.item, board.score, "/10", @First(board).item)
sony = ComparisonCard("Sony XM5", "Sony XM5", @First(@Filter(board, "item", "==", "Sony XM5")).price, …)
reddit_toggle = FilterToggle("Reddit complaints", $reddit, "reddit", @First(reddit.rows).topComplaint)
verdict = VerdictBanner(@First(board).item + " wins", "$" + @Round(@Max(board.price) - @Min(board.price)), "saved vs priciest")
```

### 5.7 Runtime host and tile allocator

- **Loop**: `createRendererRuntime({library, toolProvider, callbacks})`; on each chunk, `render(text, true)`,
  at the end, `render(text, false)`; `subscribe` → redraw when the store/Query changes. After each render, the
  allocator runs.
- **Tiles** = elements of the `root` `Call` array (after evaluation). **Key** = `props.id ?? statementId ??
  componentId` (componentId shifts when a neighbour drops out, so only as the last option). A `Poll` from the array →
  `poll.open` (one per program).
- **Diff** by keys: a new key → `tile.upsert` (the bot enters); a missing one → `tile.remove`; changed props
  (deep comparison) → `tile.upsert`. Unchanged ones: nothing (K5). Partial props during the stream: `partial: true`,
  throttled to 100 ms per tile.
- **Limit**: > 7 tiles: the extra ones do not enter, a warning goes to the log (and to ASSUMPTIONS if it happens often).
- **Host tile** of a capability: for each Query pick the first tile in order whose props depend on it
  (transitively through statements), with kind priority: `opinions` → FilterToggle, then Radar; `prices` → BarChart,
  LineChart; `weather` → LineChart; `places` → MapView, Itinerary. ComparisonCard and VerdictBanner are never hosts.
  The host tile does not enter directly: the admitted tool "brings it in" (`tool.bind`); before Admit it is outside. If
  there is no host, the tool leaves after `done` (`tool.leave "✓ 12 rows"`): a transient tile, ≤ 1 at a time on
  screen; the other such tools leave right after Admit with the same badge ⚠ R-13.
- **Host patches** (no LLM): Kick of a program tile → `mergeStatements(program, "<statementId> = null")`; if it is a
  ComparisonCard, also `store.set("$kicked", [...$kicked, id])`. The new program is saved; the Switchboard shows
  the patch line in the ticker.
- **Bindings**: Mute/unmute of a FilterToggle → `store.set(<$var from prop on>, !muted)`; poll answer → `store.set(<$var
  from Poll.value>, option)`. After a local change, `llmTokensLastAction = 0`.
- **Model patch** (edit mode): during the stream we render `program + "\n" + patchSoFar` (the last definition
  wins, language.md §2.4); at the end, `mergeStatements(program, patch)`.
- **New domain**: a whole new program; old tiles leave with `farewell`; the new program's Queries run from scratch.
- **toolProvider**: `{prices: args => capabilityResult('prices', args), …}`: waits for the capability's admitted tool
  (the run is already going or done); denied/no candidates → throws `Error('denied')` (the Query stays on defaults).
- **Ticker**: the last 3 non-empty lines of the program text during the stream; after it, the line of the last patch/event.

### 5.8 Jitsi events → program

| Event | Target | Brain action |
| --- | --- | --- |
| `lobby.admitted` | tool | §5.3 run; `tile.upsert` Tool "⏳"; later `tool.bind` to the host tile |
| `lobby.denied` | tool | ledger denied, capability denied |
| `tile.muted` | FilterToggle | binding → false; `speak.stop` |
| `tile.muted` | Switchboard | `$0-only` on/off |
| `tile.muted` | others | no action (Jitsi shows the icon itself) |
| `tile.kicked` | ComparisonCard / program tile with no host | host patch `= null` (+`$kicked`) |
| `tile.kicked` | host tile / Tool | `stop` run, actual cost in the ledger, failover (§5.3); we do not delete the statement: the tile comes back with the alternative |
| `tile.kicked` | Switchboard | the operator rejoins after 2 s, in chat: "the accountant always comes back" |
| `poll.answered` | Poll | binding → option (the last answer wins) |
| `chat.received` public | — | request → planner (`new` or `patch`) |
| `chat.received` private `toKey` | tile | P1: if the tile has an `action`, `triggerAction` → `@ToAssistant`; otherwise "on"/"off" for FilterToggle ⚠ R-9 |
| `reaction` 🔥 | — | P1: VerdictBanner `action` (`@ToAssistant`) → patch |
| `utterance` | — | P1: STT → same as `chat.received` |
| `human.left` > 60 s | — | `session.end` |

### 5.9 Voice

- **TTS**: on the first FilterToggle in a session, `discover("text to speech")` → the cheapest `PER_UNIT`/`PER_CALL` with
  `status != outage` → `inspect`. A line: `speech` ≤ 60 characters → run → audio (inline/link) → cached in the server's
  memory → `speak {audioUrl: /api/audio/<id>, durationMs}`. Duration > 3.5 s: we will not cut on the server; we shorten the text
  to 50 characters and retry once. TTS does not knock on the Lobby; it is a separate ledger row ⚠ R-14; in
  `$0-only`, no voice, a subtitle instead.
- **STT (P1)**: the operator receives the person's audio (we do not turn audio off), a simple energy-based VAD, a 1–10 s phrase →
  WAV → `POST /api/sessions/:id/utterance` → a Monid "speech to text" tool (the candidate is chosen once per session) →
  text → same as chat. Phrases of < 3 words are ignored.

## 6. Body (unwinned)

### 6.1 Engine (`engine.html` + `src/engine.ts`)

- Connects over WS, receives `session.init`, loads lib-jitsi-meet from the Jitsi server, calls `JitsiMeetJS.init` once.
- **Bots** (layout per S2: one realm / an iframe per bot / a page per bot): each is a `JitsiConnection` +
  `JitsiConference`, `setLastN(0)`, no P2P; video is `canvas.captureStream(15)` 640×360 without simulcast; audio is a silent
  track (an oscillator with gain 0) or TTS; `setDisplayName`.
- **Roles**: operator: moderator JWT, joins first, `enableLobby()`; view: bypasses the lobby (method per S3: moderator
  JWT, room password or whitelist) ⚠ R-8; tool: guest JWT, knocks with `joinLobby(displayName)`.
- **Pool**: on `session.init`, bring up a `JitsiConnection` for 8 view bots in advance (without joining the conference) so that
  a tile's entry takes ≤ 1 s.
- **Events** → protocol §4.2 (`TRACK_MUTE_CHANGED` with actor ≠ null → `tile.muted`; `KICKED` → `tile.kicked`;
  a knocking bot: `CONFERENCE_JOINED` → `lobby.admitted`, `accessDenied` → `lobby.denied`).
- **Frame loop**: `setInterval` 1000/15 ms (not rAF: background); each tile is drawn if its props changed or an
  animation is running. The `lastEventToFrameMs` measurement → `metrics`.
- **mirror**: `?mirror=1`: canvases in a grid on the page, Jitsi is not touched (CI, debugging).
- **Robot moderator** (`robot.html`): a lib-jitsi-meet moderator for e2e-live: Admit/Deny/Mute/Kick/poll answer on
  command from the test.

### 6.2 Operator (also the Switchboard)

`enableLobby`; a room password if needed (S3); a greeting in the chat: "Type what you want to compare or plan.
Admit or deny tools in the lobby. Mute a filter, kick a card."; catches `MESSAGE_RECEIVED` (public and private),
reactions, `poll.open` → `getPolls().createPoll`, `POLL_ANSWER_RECEIVED` → `poll.answered`; `human.joined/left` from
`USER_JOINED/LEFT` (non-bots are recognised by the absence of our prefix in the JWT context/name). Poll fallback: S4 ⚠ R-10.

### 6.3 Tiles (`src/modules/tiles`)

- Canvas 640×360 (S8 may raise it to 960×540), safe zone 24 px, dark background `#0B0F1A`, accents: leader
  `#22E39B`, outsider `#FF5370`, neutral `#8BA4FF`, text `#F5F7FF`. Inter font (OFL) from `assets/fonts/`,
  loaded through `FontFace` before the first frame. Minimum text 24 px, main numbers ≥ 72 px, ≤ 12 words per tile.
- Animations: 250–400 ms tweens (ease-out) for numbers, heights, bar order (reordering with a smooth shift), rings,
  toggles; tile entry: "frame draws + title types out" 500 ms; exit: "👋" 600 ms; `partial`: a
  pulsing skeleton.
- Common frame: title on top, body, bottom line (source/status). Catalog: §7.

### 6.4 Audio

`speak` → `fetch(audioUrl)` → `decodeAudioData` → `AudioBufferSourceNode` → `MediaStreamDestination` (the same bot
track as the silent one) → a waveform on the FilterToggle from an `AnalyserNode`. Remote mute → lib-jitsi-meet silences the track; the engine
also calls `source.stop()` (cut off "mid-word"). `speak.stop` does the same.

### 6.5 Launcher (`src/modules/launcher`)

- `GET /`: one page: a title, one line, a "Start my call" button, 3 lines of "what to do", a link to the video.
  No words meeting/assistant/copilot (AC-3).
- `POST /api/sessions` → limits (concurrent `MAX_SESSIONS`=2, 3/hour per IP) → `Sessions.create` → room
  `cg-<6 characters>` → `EngineHost.spawn` → wait for `engine.ready` (≤ 6 s) → `{url}`: `https://<jitsi>/<room>?jwt=<human>
  #config.prejoinConfig.enabled=false`. Busy: a page "all rooms are busy, retrying in N s" with auto-retry.
- `JitsiAuth.mint`: HS256 (`node:crypto`), `aud/iss = JWT_APP_ID`, `sub = JITSI_DOMAIN`, `room`, `exp` 15 min,
  `context.user {name, moderator}`; for JaaS, RS256 with the JaaS key (same interface).
- `EngineHost` (Playwright): one warm Chromium per process (`--autoplay-policy=no-user-gesture-required`,
  `--disable-background-timer-throttling`, `--disable-renderer-backgrounding`,
  `--disable-backgrounding-occluded-windows`, `--use-fake-ui-for-media-stream`); per session, a new context + page
  `engine.html?session=…&token=…`; killed on `session.end`/TTL. `manual` mode prints the URL.

### 6.6 Jitsi: dev and prod (`deploy/`)

- `deploy/jitsi/`: `.env.example` for docker-jitsi-meet (stock images, pinned tag), `ENABLE_AUTH=1`,
  `AUTH_TYPE=jwt`, `JWT_APP_ID=callgrid`, `ENABLE_GUESTS=1`, `ENABLE_LOBBY=1`, prejoin off, P2P off, `PUBLIC_URL`;
  `scripts/jitsi-dev.sh` brings it up locally (http://localhost:8000).
- `deploy/vm/setup.sh` (idempotent, run by a human on a new VM): docker, compose of Jitsi + the app container
  (Node 24 + Playwright Chromium), Let's Encrypt, `.env` from the template, smoke check. We do not use the team VPS ⚠ R-3.
- Tile View: if it does not turn on by itself with ≥ 3 participants, config/a hint to the person (S3) ⚠ R-11.

## 7. Tile catalog

| # | Kind | What is visible | Data | Mute | Kick | Domain |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | `BarChart` | ≤ 6 glowing bars, values on the bars, leader highlighted, smooth re-sorting | `board`/`prices` | — | delete statement | A |
| 2 | `LineChart` | line with a gradient, last-value dot, delta badge; weather: °C by day | `prices`/`weather` | — | delete | B (A opt.) |
| 3 | `Donut` | ring of segments, big number in the center; gauge 0–100 | literals/`board` | — | delete | B |
| 4 | `Radar` | 3–6 axes, ≤ 3 series, morphing | `opinions` | — | delete | A |
| 5 | `ComparisonCard` | name, big price, score ring, 2 pros/2 cons as chips, TOP/OUT badge, photo (if any) | `board` | — | `$kicked` + delete | A |
| 6 | `MapView` | dark stylized map (P1: CARTO dark tiles), glowing pins, route | `places` | — | delete | B |
| 7 | `Itinerary` | ≤ 5 steps as a vertical timeline | `places`/literals | — | delete | B |
| 8 | `FilterToggle` | huge ON/OFF toggle, source, live voice waveform, subtitle | `opinions` | `$var` = false, voice cuts off | source failover | A |
| 9 | `VerdictBanner` | giant number ("$251"), winner headline, caption | `board` | — | delete | A, B |
| 10 | `MonidSwitchboard` | tool rows (name, price, ms, state), total `$0.0049`, cap bar, PAID/$0-ONLY mode, "0 LLM tokens", OpenUI Lang ticker | ledger, program | `$0-only` | rejoin | always |
| — | `Tool` | tool name, price, p50, spinner/state badge | ledger | — | failover | service |

## 8. Scenarios

### 8.1 Scenario A: shopping (video 0:00–0:35)

1. The person is alone in the room (the operator-Switchboard is already on a tile: "Type what you want…"). They type in the chat: "Compare Sony
   XM5, AirPods Max and Bose QC Ultra: live prices and top Reddit/YouTube complaints".
2. ≤ 3 s: 4–5 knocks in the Lobby with prices from inspect (e.g. prices, opinions:reddit, opinions:youtube and a premium
   review tool). Switchboard: "4 tools waiting · $0.0000".
3. Deny on the expensive one → badge `$0.00 · denied` in the ledger. Admit on three → each enters as a Tool tile "⏳", the run starts.
4. UI stream: tiles enter one by one as statements arrive: BarChart (skeleton, the title types out), three
   ComparisonCards, Radar or a second FilterToggle, VerdictBanner; the Tool tiles "become" BarChart and FilterToggle
   (`tool.bind`). The Switchboard ticker runs with program lines.
5. End of stream → data: bars grow, rings fill, verdict "Sony XM5 wins · $251". FilterToggle: Reddit
   out loud for 2–3 s: "The headband cracks after a year!".
6. Mute on the Reddit FilterToggle → the voice cuts off, the toggle goes dark, bars and verdict recompute (≤ 300 ms, "0 LLM
   tokens").
7. Kick the AirPods Max card → the tile leaves, the bars rescale, the verdict updates; the others do not flicker.
8. Failover: Kick a slow/empty tool (or it returns empty by itself) → actual-cost badge, it leaves;
   an alternative knocks on the Lobby → Admit → the tile comes back with data.

### 8.2 Scenario B: rebirth (video 0:35–0:52)

1. Chat: "Enough headphones — plan 3 days in Lisbon under $1,200 with live weather and ideas".
2. planner: `mode=new`, `domain=plan`, needs: weather, places. Knocks → Admit.
3. The old tiles say goodbye and leave; MapView (Lisbon pins), Donut (budget), LineChart (weather by day),
   Itinerary enter; the operator posts a native Poll "Food / Museums / Nightlife".
4. Answer Nightlife → `$vibe` → pins and route rebuild locally.
5. Finale (0:52–1:00): close-up of the Switchboard: "6 live tools · 1 denied · 1 failover · Monid total $0.00xx · 0 chat
   bubbles" and the judges' link.

## 9. Latency budgets

| Segment | Budget | How we hold it | Where we measure |
| --- | --- | --- | --- |
| Click in the launcher → person in the room | ≤ 15 s | warm Chromium, the operator joins in parallel with the redirect, prejoin off | e2e-live AC-5, manually |
| Request → first knocks in the Lobby | ≤ 3 s | planner on Haiku, discover/inspect in parallel | `ts` log |
| Admit → tile visible | ≤ 2 s | the bot is already connected (it knocked), the track is ready in advance | e2e-live AC-20 |
| First Admit → first UI chunk | ≤ 3 s | UI generation starts on the first Admit, prompt cache | log |
| Statement finished → tile in the grid | ≤ 2 s | connection pool of view bots | e2e-live |
| Mute/Kick/Poll → canvas frame | ≤ 150 ms | runtime in the brain next door, diff of changed items only, frame on event | `metrics.lastEventToFrameMs` |
| Mute/Kick/Poll → person's screen | ≤ 300 ms | plus JVB/codec ~150 ms | manually on the VM ⚠ R-21 |
| Expert line | 2–3 s | ≤ 60 characters, truncation | unit (audio duration) |
| Mute → voice cut off | ≤ 300 ms | `source.stop()` on the event | e2e-live |
| Tool run | ≤ 8 s, otherwise failover | `RUN_TIMEOUT_MS` | ledger |

Any pause > 1 s comes with a status (Switchboard `status`, Tool tile, skeletons): K11.

## 10. Keys and the public repo

- The repo is public. Secrets only in `.env` (in `.gitignore`): `ANTHROPIC_API_KEY`, `MONID_API_KEY`,
  `JWT_APP_SECRET` (or the JaaS key), `ENGINE_TOKEN_SECRET`. `.env.example` holds names only. CI has no secrets
  (`--fake-llm`, `--fake-monid`).
- Only the server reads the keys; the engine, launcher, robot and bundles do not get them (a test scans `dist/` for `sk-ant-`,
  `monid_live_`, values from `.env`). Logs redact `Authorization` headers.
- Jitsi JWT: for one room, `exp` 15 min; the engine's WS token is an HMAC of the session id and lives until the session ends.
- `gitleaks` in CI (profile), `DO_NOT_TRACK=1` (lang-core telemetry) in CI and `.env.example`.
- Recorded Monid fixtures are stripped of extras (only the needed fields), with no keys or headers.
- In prod the `--replay`, `--fake-*` flags are forbidden (the server fails at startup if `NODE_ENV=production`) ⚠ R-19.

## 11. Tests

- **unit (vitest)**: brain: allocator, diff, host tiles, host patches, bindings, cap, failover on fixtures,
  planner/extraction on recordings; openui: prompt examples are valid for the parser, `@Rank/@Without`; tiles: minimum
  text sizes, tweens, frame hashes from fixtures; launcher: JWT, limits; engine: mapping of lib-jitsi-meet events
  (on a fake conference object).
- **e2e (CI, Playwright)**: server `--replay`/`--fake-*` + engine `mirror`: tiles appear per the fixture, events
  from the test change frames, event→frame latency. Files `e2e/ac-<n>.spec.ts`.
- **e2e-live** (locally, a verify step with `needs_env = "JITSI_URL"`): real Jitsi (local docker or the VM),
  headless engine, robot moderator; checks Lobby, Mute, Kick, Poll, "no reconnect".
- **Manual**: humans, per ACCEPTANCE (UI clicks in real Jitsi, readability at 720p, phone, video).

## 12. Spikes

S0–S8 with "works / does not work" criteria and backup plans: PHASE0 §3. Results: ADRs and
`docs/architecture/contracts/{jitsi,lang-core,llm,monid}.md`.

## 13. Video and submission

Storyboard: `sources/IDEA.md` §7 (60 s): hook 0:00–0:04 (the address bar and the Jitsi interface are visible), Lobby 0:04–0:11,
tile explosion 0:11–0:22, Mute/Kick/failover 0:22–0:35, scenario B 0:35–0:52, Switchboard 0:52–1:00. Recorded with
a visible Jitsi window on the VM's domain; the engine runs on the server. Length 55–65 s, no intro, big zooms on clicks. Submission:
PHASE0 §7.

## 14. Out of scope

Object recognition from the camera and Share Screen (P2, only after a freeze candidate); changes to Jitsi code; our own
panels on top of the call; accounts and history; mobile clients; call recording; a second LLM provider (only if
Anthropic is unavailable ⚠ R-17); localization of the tile interface (English, for the judges).

## 15. Risks

Summary and default decisions: `CONFLICTS.md` (R-1…R-30). Top: S1/S2 (tile bots in headless), S3 (lobby and bypass),
VM and money (R-3), LLM speed (R-17), "$0 on empty" (R-5).
