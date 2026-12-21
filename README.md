# CallGrid

**A video call instead of a chat window — every component of the answer joins the call as its own participant.**

[**Live Demo**](https://193-7-203-168.sslip.io/callgrid/) · [**GitHub**](https://github.com/nightloom-dev/callgrid) · [**Architecture**](docs/architecture/ARCHITECTURE.md) · [**Quick Start**](#quick-start) · [**Deployment**](#production-deployment)

![CallGrid — Your answer is in the call. Let it in.](assets/preview.png)

> Built for **Burn The Chat** (Wildcard track & Best Use of Monid).

---

## Overview

CallGrid turns a stock [Jitsi Meet](https://jitsi.org/jitsi-meet/) video call into a live, reactive interface. One person joins a real room and types a request in the call chat. Instead of replying with text bubbles, CallGrid streams an [OpenUI Lang](https://openui.com) program and spawns each UI component — comparison cards, bar/line/donut/radar charts, maps, itineraries, filters, and verdicts — as a separate participant whose camera feed renders that live Canvas 2D tile.

External data is fetched through [Monid](https://monid.ai) tools. Each candidate tool knocks on the Jitsi Lobby with its inspected price and latency before running: pressing **Admit** executes the paid run, while **Deny** skips it at `$0.00`. All interaction happens exclusively through standard Jitsi controls (`Admit`/`Deny`, `Mute`, `Kick`, `Poll`, chat, and private messages) — with no custom overlay and no other humans in the room.

---

## Controls Inside the Call

| Jitsi Action | What Happens in CallGrid |
| --- | --- |
| **Chat message** | Plans required data capabilities, knocks Monid tools in the Lobby, and streams OpenUI Lang tiles into the call. |
| **Lobby `Admit` / `Deny`** | `Admit` runs the tool within the spend cap and binds it to its host tile; `Deny` skips it for `$0.00`. |
| **`Mute` on a `FilterToggle`** | Toggles the bound `$state` variable and recomputes dependent charts/cards locally with **0 LLM tokens** (and cuts any active TTS clip). |
| **`Mute` on `Monid Switchboard`** | Enables **`$0-only` mode** — only free tools may run, and voice lines fall back to subtitles. |
| **Private `"on"` to a muted tile** | Re-enables the tile's audio track and switches the filter or Switchboard back to active / `PAID` mode ([ADR-0008](docs/architecture/adr/0008-unmute-private-on.md)). |
| **`Kick` on a card tile** | Applies a local statement patch (`tile = null`) and recalculates verdicts without reconnecting other participants. |
| **`Kick` on a running tool** | Triggers automatic failover to the next candidate tool for that capability. |
| **`Poll` answer** | Updates the bound `$state` variable (e.g., switching trip vibe across map, itinerary, and verdict) with **0 LLM tokens**. |

---

## Demo Scenarios

- **Product Comparison** — Ask to compare headphones (e.g. *Sony WH-1000XM5, AirPods Max, and Bose QC Ultra*). Price and review tools knock on the Lobby with per-call prices; admitting them brings in comparison cards, score bars, filter toggles, a verdict banner, and the live `Monid Switchboard` cost ledger. Muting a review filter recalculates scores immediately; kicking a card removes that option and updates the verdict.
- **Multi-Day Trip Planning** — Ask to plan 3 days in Lisbon under a budget. The grid transitions to a new domain with a map (`MapView`), daily schedule (`Itinerary`), weather forecast (`LineChart`), budget breakdown (`Donut`), rating filter (`FilterToggle`), and a Jitsi `Poll` that switches the trip focus live. Muting `Monid Switchboard` enforces `$0-only` spend mode.

---

## Architecture & Modules

CallGrid splits cleanly into a Node.js **Brain** (session orchestration, LLM planning/streaming, Monid tool lobby, OpenUI Lang runtime) and a headless Chromium **Body** (Canvas 2D tile renderers streamed as WebRTC video/audio tracks into Jitsi via `lib-jitsi-meet`), connected over a typed WebSocket protocol.

- [Architecture Overview](docs/architecture/ARCHITECTURE.md) — system boundaries, data flows, and runtime modes
- [Module Invariants](docs/architecture/INVARIANTS.md) — enforced via `dependency-cruiser` (`npm run arch`)
- [Architecture Decision Records](docs/architecture/adr/) — [Toolchain](docs/architecture/adr/0002-ts-baseline.md), [Layout & Build](docs/architecture/adr/0003-layout-and-build.md), [Jitsi Bots & Lobby Bypass](docs/architecture/adr/0004-jitsi-bots-scheme.md), [Runtime Dependencies](docs/architecture/adr/0005-brain-dependencies.md), [Dirty-Flag Rendering](docs/architecture/adr/0006-tile-animating.md), [Playwright EngineHost](docs/architecture/adr/0007-playwright-core-runtime.md), [Private Unmute](docs/architecture/adr/0008-unmute-private-on.md)

| Module | Responsibility | Documentation |
| --- | --- | --- |
| `contracts` | Tile specs, WebSocket protocol validators, planner schema, and module ports | [docs/modules/contract.md](docs/modules/contract.md) |
| `brain` | Session state machine, Jitsi event routing, spend ledger, and expert voice | [docs/modules/brain.md](docs/modules/brain.md) |
| `openui` | OpenUI Lang component library, custom functions, prompt builder, and runtime host | [docs/modules/openui.md](docs/modules/openui.md) |
| `llm` | Anthropic streaming provider, JSON planner, UI generator, argument mapper, and extractor | [docs/modules/llm.md](docs/modules/llm.md) |
| `monid` | Monid API client, Lobby knock/failover orchestration, spend caps, and TTS | [docs/modules/monid.md](docs/modules/monid.md) |
| `engine` | Browser Jitsi bots, operator, Canvas-to-WebRTC capture loop, and TTS playback | [docs/modules/engine.md](docs/modules/engine.md) |
| `tiles` | Canvas 2D renderers for all 11 tile kinds, typography, contrast, and animations | [docs/modules/tiles.md](docs/modules/tiles.md) |
| `server` | HTTP static file server, WebSocket hub, session registry, and fixture replay | [docs/modules/server.md](docs/modules/server.md) |
| `launcher` | Landing page (`/`), `POST /api/sessions`, HS256 Jitsi JWT auth, rate limits, and Chromium host | [docs/modules/launcher.md](docs/modules/launcher.md) |
| `jitsi` | Local `docker-jitsi-meet` stand, Prosody lobby-bypass plugin, and VM deployment | [docs/modules/jitsi.md](docs/modules/jitsi.md) |

---

## Quick Start

### Prerequisites

- **Node.js 24+** (native TypeScript type stripping)
- **Docker** with Compose plugin (for running a local Jitsi Meet instance)

### Local Setup

```bash
git clone https://github.com/nightloom-dev/callgrid.git
cd callgrid
npm ci
cp .env.example .env
```

1. **Start local Jitsi Meet** (stock `docker-jitsi-meet` with JWT auth, Lobby, and Prosody plugin):

   ```bash
   npm run jitsi:dev
   ```

2. **Run CallGrid** in either recorded (no API keys required) or live mode:

   ```bash
   # Recorded fixtures (no external API calls or billing)
   npm run dev -- --fake-llm --fake-monid

   # Live mode (requires ANTHROPIC_API_KEY and MONID_API_KEY in .env)
   npm run dev
   ```

   With `ENGINE_MODE=chromium`, the launcher serves the landing page on `http://localhost:<PORT>/` and clicking **Start my call** creates a session and redirects straight into the Jitsi room. With `ENGINE_MODE=manual`, the server prints direct engine and room URLs to stdout for debugging.

### Development & Verification

```bash
npm run build      # TypeScript type-check (tsc --noEmit) + esbuild browser bundles
npm run lint       # ESLint across source, tests, and config files
npm run arch       # Dependency boundary checks (dependency-cruiser)
npm test           # Unit & integration suite (Vitest — see tests/README.md)
npm run e2e        # Offline Playwright checks (see e2e/README.md)
npm run e2e:live   # Live Playwright suite against local Jitsi (see e2e/README.md)
```

---

## Production Deployment

A single idempotent script provisions Docker, stock `docker-jitsi-meet` with Let's Encrypt TLS, the custom Prosody lobby-bypass module, Nginx reverse proxying (`/callgrid/`), and the Node.js + Playwright Chromium container on an Ubuntu 22.04/24.04 VM:

```bash
sudo DOMAIN=<your-domain> LE_EMAIL=<your-email> bash deploy/vm/setup.sh
```

See [deploy/vm/setup.sh](deploy/vm/setup.sh) and [docs/modules/jitsi.md](docs/modules/jitsi.md) for firewall ports, `/opt/callgrid/app.env` configuration, and smoke verification.

---

## Tech Stack

- **Runtime & Language:** Node.js 24, TypeScript, esbuild
- **Video Transport:** [Jitsi Meet](https://jitsi.org/jitsi-meet/) (`lib-jitsi-meet`, Prosody JWT + custom Lua plugin)
- **Generative UI:** [OpenUI Lang](https://openui.com) ([`@openuidev/lang-core`](https://github.com/thesysdev/openui)), Canvas 2D
- **LLM & Tools:** [Anthropic TypeScript SDK](https://github.com/anthropics/anthropic-sdk-typescript), [Monid](https://monid.ai)
- **Browser Engine & Testing:** [Playwright](https://playwright.dev), Vitest, ESLint, dependency-cruiser, Knip
