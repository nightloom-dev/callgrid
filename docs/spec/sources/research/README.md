# Burn The Chat (OpenUI Buildathon): everything about the tracks

Collected 2026-12-16 from https://www.burnthechat.com/ (home page, all side panels, `config.js`), the leaderboard API (updated 2026-12-19 10:26 UTC), the OpenUI documentation and the `thesysdev/openui` repository. This document is the base for finding ideas and writing the spec.

Files next to it:

- [leaderboard.md](leaderboard.md) — all 301 submitted projects by track (snapshot 2026-12-19, projects new since December 16 are marked), with description and repo; [leaderboard.json](leaderboard.json) — raw data.
- [ideator-vocab.md](ideator-vocab.md) — the organizers' idea generator vocabularies by track (124 candidate stacks for Renderer, 105 "surfaces" for Wildcard, 40 scenarios for Application).
- [openui/language.md](openui/language.md) — the formal OpenUI Lang 1.0 specification (from the repository's `spec/`). Next to it: `overview.md`, `prompt.md` (the LibrarySpec format and prompt generation), `conformance-fixtures-README.md` (how the conformance test suite is organized).
- [openui/openui-docs-full.txt](openui/openui-docs-full.txt) — the whole openui.com documentation in one file (llms-full.txt, 1.1 MB), [openui/openui-docs-index.txt](openui/openui-docs-index.txt) — its table of contents.

---

## 1. Summary

| | |
|---|---|
| What | An online buildathon by OpenUI (an open-source project of the company Thesys). Theme: AI answers not with a wall of text but with a real interface |
| Slogan | "Burn the chat": burn the chat answer and replace it with UI |
| Format | Online, free, 18+, solo or team, no limit on the number of projects |
| Prize pool | "Up to $30K": hardware $13,874 + PS5 bundle + $1,500 cash (Monid) + $15K in OpenUI Cloud credits |
| Old projects | Allowed, if OpenUI does real work in them |
| Tools | AI coding tools and open-source code are allowed |
| Models | Any: OpenAI, Anthropic, Gemini, local |
| Help | Discord https://discord.com/invite/Pbv5PsqUSv (OpenUI developers and team search are there) |

### Dates (Pacific time, in December this is PST = UTC−8)

| Date | Event |
|---|---|
| Dec 8, 9:00 AM PT | Start, submissions and voting open |
| **Dec 20, 11:59 PM PT** (= Dec 21, 07:59 UTC) | **End of submissions and edits** |
| Dec 21, 11:59 PM PT (= Dec 22, 07:59 UTC) | End of voting, judging ends |
| Dec 22 | Winners announced (only winners are announced, scores are not published) |

As of 2026-12-19 10:26 UTC, about 45.5 hours were left until the submission deadline.

---

## 2. How to submit

1. **Save the build on the site** (sign-in by email code, no password). Fields:
   - name and one line on what it does;
   - track;
   - link to the repo or package;
   - demo video of about a minute (YouTube or Loom);
   - Renderer: plus install steps and a working example;
   - Wildcard: a video of it working on "the real thing";
   - Application: a "try it" link is optional, deployment is not required;
   - Best Use of Monid checkbox (if we go for the $1,500);
   - Leaderboard checkbox (keep it on to take part in Hottest Build).
2. **A public post on X or LinkedIn** tagging `@openuidev` (X) / `OpenUI` (LinkedIn) with a link to the build. The post is checked; the Share button alone is not enough. If the post was not found, paste its link into the checker on the site.
3. After the post is checked, the project goes onto the leaderboard ("you're on fire"). The first 150 makers with an accepted build get $100 in credits.

Submission rules:

- OpenUI must do real work in the project.
- Any number of projects, each with its own post. The same code or demo does not count twice.
- Edits are allowed until submissions close. Changing the repo/package link requires a new post and a new check.
- Team: the team lead submits under their own name, teammates are listed in the description and tagged in the post. The team lead receives the prize.
- Status, votes and rank of your builds: the My submissions page.

---

## 3. Prizes

| Prize | What | Value |
|---|---|---|
| Best Renderer | Mac Studio M5 Max, 40-core GPU, 64 GB, 1 TB | $3,799 |
| Best Application | 14-inch MacBook Pro M5 Max | $3,599 |
| Best Wildcard | Apple Vision Pro M5 | $3,699 |
| Hottest Build (People's Favourite) | PS5 Pro bundle: PS5 Pro with disc drive, 65″ LG C5 OLED, DualSense Edge, GTA VI Ultimate, GTA V, GTA Trilogy, 12 months of PS Plus Premium | $2,777 |
| Best Use of Monid | $1,500 in cash, any track | $1,500 |
| Credit pool | $100 OpenUI Cloud for the first 150 makers with an accepted build (once per person) | $15,000 total |

- One build wins at most one track prize. Hottest Build and Monid stack with a track prize.
- Hottest Build: the most valid upvotes at the moment voting closes, across all tracks. Anyone can vote, one vote per person per project. Downvotes do not reduce the count. Vote manipulation leads to disqualification.
- If a prize is unavailable, it is replaced with an equivalent or a gift card of the same value. The winner must respond within 14 days.

---

## 4. Judging (general)

Judges score each track on three criteria, each from 1 to 5, equal weights. Judges can move a project to the track it fits better. If an idea fits two tracks, submit it to the one it fits better.

---

## 5. Tracks

### 5.1 Renderer — "Firestarter" (01)

**Essence:** make OpenUI render where it does not work yet: write an OpenUI Lang renderer for a stack that does not have one.

**Counts if:**

- it reads OpenUI Lang and draws real native UI of that stack;
- it renders while the answer streams, not only at the end;
- another person can install and run the example.

**Does not count:** a second renderer for a stack that already has one (React, Vue, etc.), even if it is better; swapping the model; yet another React app. That is the Application track. Everything on openui.com/integrations (official or community) counts as taken.

**Does not have to be a UI framework:** an editor, game engine, 3D tool or terminal fits, if the answer is drawn natively.

**Submit:** a repo with install steps and a working example + a short demo video.

**Criteria (1–5 each):**

| Criterion | What it means |
|---|---|
| Spec coverage | How much of OpenUI Lang works. Not everything is required, but this is a third of the score. Start with the most common components: cards, text, lists, buttons |
| Streaming quality | Renders live as the answer arrives |
| The code | Native to the platform, easy to pick up and use |

**Prize:** Mac Studio M5 Max ($3,799).

**Organizers' examples:** "Vim, Go, Godot, Blender, Unity: pick one". All five are already taken by participants (see below).

#### Stacks already taken

Official renderers: React, React Native, Vue, Svelte, Angular, SwiftUI (iOS/macOS), Kotlin/Jetpack Compose (Android), Lynx, Slack, Teams, Discord, Telegram, WhatsApp channels (`@openuidev/channels`).

Community on the integrations page: Flutter (two packages), HarmonyOS ArkUI, Elixir/Phoenix LiveView (two), Rails/Hotwire (ERB), .NET, Blazor, MudBlazor, Laravel, Python (genui-py, openui-server), Rust (engine-agnostic runtime `openui-rs`, parser `openui-lang`), terminal (pi), VS Code (`.openui` preview), Telegram Mini App, Open WebUI, Nuxt UI, Inglorious Web, Preact (Kamod UI), assistant-ui, Volcengine ChatKit, Stream Chat iOS, Plotly, Convex, Handsontable, React Email, Material UI, ShadCN.

Renderers submitted to the hackathon (87 projects as of 2026-12-19, some stacks taken several times):

| Stack | Projects |
|---|---|
| Godot 4 | 7 (+ Godot in the Wildcard "Worldsmith") |
| Blender | 4 (plus Blender in the Application "Inkform") |
| GPUI (Zed, Rust) | 5 |
| Terminal/TUI | Go (2), Vim, Python Textual (2), Python TUI, terminal for Claude, Zig, Native Shell (NSH) |
| Minecraft / Luanti | 3 (server-side without mods, a city of blocks, Luanti) |
| Qt | Qt6/PySide6, Qt Quick, Loomprint (Qt) |
| Excel | 2 (+ FormulaBurn in Wildcard) |
| Home Assistant | 2 |
| Unity | UI Toolkit, uGUI |
| LVGL (embedded) | 2 |
| SolidJS | 1 (track leader, 1,309 votes) |
| Python desktop | Tk/Tkinter (2), Dear PyGui, Gradio |
| Other (one each unless stated) | JavaFX (OpenUI/FX, 328 votes), Nintendo 3DS, FLTK (C++), RPG Maker MV, World of Warcraft add-on (Lua), MyGo, motion graphics (Kintax), 3D mission (OpenUI Spatial), Figma/FigJam (2), Three.js and WebXR (2), web components (custom elements), Canvas+Rough.js, Canvas 2D retro console, Expo, LÖVE 2D, Drupal, WordPress/Gutenberg, Notion, Excalidraw, Obsidian, Jupyter, Emacs, Dear ImGui, GTK4, Avalonia, WPF, PowerShell, Rune (2), Effect/UI, RealityKit, PICO Spatial, AppKit, Telegram Loom, NaxUI, MoUI, video (fframes), vector graphics (Egaku) |

#### Stacks from the organizers' list that nobody had taken as of 2026-12-19

Of the 124 candidate stacks in the idea generator ([ideator-vocab.md](ideator-vocab.md), slot `K`), as of 2026-12-19 these look free:

- **Game engines and games:** Unreal UMG, Bevy, Roblox, Playdate SDK, Ren'Py, PICO-8, Phaser, Twine, GameMaker, Defold, MonoGame, Pygame, Garry's Mod, Factorio mods, Stardew Valley mods, GBA homebrew, Scratch extensions. (RPG Maker and World of Warcraft add-ons were taken on December 17–19.)
- **Desktop and OS:** WinUI 3, egui, Slint, Rainmeter, macOS menu bar, GNOME Shell extensions, KDE Plasma widgets, Hammerspoon, Raycast extensions.
- **Editors and tools:** Neovim (unless vi counts as taken), Helix, JetBrains plugins, Zed extensions, Logseq, Tiptap, tmux status bars, Zellij plugins, k9s.
- **Embedded and hardware:** MicroPython on a Pico, Flipper Zero, Arduino + TFT, ESP32 + e-paper, Raspberry Pi kiosk, Zephyr RTOS, ESPHome, Garmin Connect IQ, Apple Watch complications, Wear OS tiles.
- **TV and media:** Roku SceneGraph, tvOS, Android TV, LG webOS, Kodi skins, Jellyfin, OBS overlays, Twitch extensions, StreamElements, Stream Deck plugins, Discord Activities.
- **Creative and audio:** TouchDesigner, Processing, p5.js, openFrameworks, Max/MSP, JUCE, VCV Rack, Sonic Pi, Houdini, Lens Studio, Babylon.js.
- **Data and notebooks:** Streamlit, R Shiny, marimo, Observable, Grafana panels, Metabase, Google Sheets sidebars, Airtable extensions, QGIS, MapLibre, Kepler.gl, Kubernetes dashboards, Node-RED.
- **Web without React:** htmx, Elm, Qwik, Alpine.js, Gleam, WebAssembly.
- **E-ink and cars:** KOReader on Kindle, reMarkable, Boox, CarPlay templates, Android Auto, Meta Quest.

Risk: judges may count stacks built on top of React (Ink, Raycast, React Three Fiber) as "yet another React". Check the list of submissions right before submitting: the leaderboard keeps growing.

#### Quality benchmarks (what strong submissions claim)

- Passing the official 1.0 conformance test suite: "72/72", "71/71", "59/59", "12 interaction conformance cases". The suite is in the `thesysdev/openui` repository, folder `spec/fixtures/1.0/` (areas: grammar, entry, evaluation, state, actions, errors, editing, streaming; 76 JSON files). Test runners: `packages/lang-core/src/__tests__/conformance.test.ts` and `packages/lang-core/src/runtime/renderer/__tests__/conformance.interactions.test.ts`.
- A full port of the standard library: "all 82 standard components" (react-ui), some have 86–108.
- Native without WebView/Electron, one-command install (cargo, pip, Hex, NuGet, pub.dev).
- Parser: either a port of `lang-core` to the platform's language, or a call to the official JS parser.

---

### 5.2 Application — "Slow Burn" (02)

**Essence:** a useful app people come back to ("one people would open again tomorrow"). Every answer is the right screen, not a chat with a couple of embedded components.

**Counts if:**

- it solves a real problem for real people;
- every answer is the right screen for that moment;
- people click and tap it, not only type.

**What good looks like (organizers' example):** ask the inbox "what needs me today?" and get "reply, sign, pay" cards. Say "quiet at night, but let Mum through" and get exactly those settings, already set.

**FAQ:** it does not have to be a chat; a question can be the input, but the answers are interfaces. You can add OpenUI to an existing app, if it does real work. Any model.

**Submit:** a demo video. A link to a working version is a bonus, deployment is not required.

**Criteria (1–5 each):**

| Criterion | What it means |
|---|---|
| Usefulness | Solves a real problem |
| Interface fit | The right screen for every answer |
| UX polish | Feels finished |

**Prize:** 14-inch MacBook Pro M5 Max ($3,599).

**Organizers' examples:** a video editor with an OpenUI side panel (in-house), Curio — a reader that explains any word (community, https://curio-landing-phi.vercel.app), an inbox that turns into a to-do board (concept), a trip planner that builds an itinerary (in-house, https://www.openui.com/demo/trip-planner/planner). More demos: https://www.openui.com/demos.

**Competition:** the most crowded track, 173 projects as of 2026-12-19 (+61 in three days). Top by votes: Wat (terminal assistant, 1,627), Simulation Lab (physics experiments, 567), RackSmith (audio tracks, 438), PorchLight (hospital discharge from a photo, 393), Sensei (visual tutor, 391), Austere-axi (review of a coding agent's work, 390), RedlineBench (contract redlining, 350). Already plenty of: finance and budgets, trip planners, study and quizzes, dashboards for coding agents, SQL/data, "what to choose" decisions, legal documents, 3D studios.

---

### 5.3 Wildcard — "Playing with Fire" (03)

**Essence:** OpenUI where nobody expects it. "Weird is good".

**The only rule:** very unconventional. A web or mobile app is fine too, as is a game, a receipt printer, a fridge door, a car dashboard, a tiny screen on a desk. OpenUI can draw the interface, or be the format the model answers in while something else acts on it.

**Counts if:**

- OpenUI is in the loop: it draws the interface or is the model's answer format;
- it works live, without mockups.

**FAQ:** no special hardware is needed (a browser, phone, game or an existing screen will do). It needs "a real surface outside the usual chat window": a printer, a Minecraft server or a game. It can be a bit silly: audience reaction is a third of the score.

**Submit:** a video of it working on the real thing.

**Criteria (1–5 each):**

| Criterion | What it means |
|---|---|
| Originality | How unexpected it is |
| Real demo | On the real thing, without mockups |
| Audience reaction | "Why would you even do that?" |

**Prize:** Apple Vision Pro M5 ($3,699).

**Organizers' examples:** Endless Craft — a 3D world drawn by OpenUI (Minecraft, https://github.com/vishxrad/openui-minecraft), a tiny desk screen for a coding agent (https://github.com/knoopx/waveshare-genui), Pixel Atelier — the model draws pixel by pixel (https://github.com/AbhinRustagi/pixel-artist), a fridge door (concept). The organizers' "favourite example" links to a Rick Roll.

**Competition (2026-12-19):** the emptiest track, 41 projects (+16 in three days), median 2 votes. Top: Burn The Cartridge (OpenUI over Link Cable into a Game Boy ROM, 373), kui (a Rust OS where Gemini writes OpenUI apps, 282), Sensei Ink (a Chrome extension that turns pages into manga, 214), OpenUI Phosphor (oscilloscope + synthesizer, 205), Splitwire (co-op heist on two consoles, 199), CalmOS on Kindle (an old Kindle as a home controller and reader, Monid, 187, new), Screenless Computer (a voice computer that builds its interface as you speak, 168, new), Clamshell (the MacBook lid as a detail zoom, 130).

Surfaces and ideas already taken: Game Boy, DOOM, DNS packets, RP2040/KiCad circuit board, webcam, OS windows as controls, ESP32 OLED, VR cabin, paper via AR, Kindle, voice without a screen, RollerCoaster Tycoon 2, Football Manager, a desktop pet on Windows, a font with OpenType rules that draws OpenUI, sending screens by sound to a phone with no internet (Cicada), a keypad phone over SMS (Revive), an Android launcher, a round kitchen screen with a thermal camera, a racing sim, a driving game on your own street, **receipt printer** (Expense Claim Court, the organizers' example is already taken), hand gestures via camera, hand-drawn buttons (PaperOS Duet), a gravity lab in Godot, Excel formulas (FormulaBurn), a Eurorack synthesizer (Patchbay).

---

## 6. Partners and free resources

| Resource | What it gives | How to get it |
|---|---|---|
| OpenUI free plan | 3,000 API calls per month via Gateway. Some models have no token fees (about 100 calls per day, data may be used for training) | `npx skills add thesysdev/skills` (installs a skill for the coding agent and issues a key) |
| OpenUI Cloud credits | $100 for the first 150 makers with an accepted build | Automatically after acceptance |
| Nebius Token Factory | $50 for all participants + up to $50 via the AI Builder Program ($25 Token Factory + $25 GPU) | Form after registering on the site; bonus: https://dev.nebius.com/builders |
| Monid | $10 for new accounts, one per builder until 2027-01-10, expire after 30 days | The same form after registration |

**Monid** (https://monid.ai): a marketplace of 4,500+ tools and APIs for agents (scraping Reddit/TikTok/YouTube/Amazon, people search, web search via Exa, video and voice generation, etc.); the agent picks the tool itself. Setup: `set up https://monid.ai/SKILL.md`. For the $1,500 prize, tick Best Use of Monid and show Monid in the demo. Example: Reddit Times — a Reddit thread turns into an interactive newspaper (https://github.com/thesysdev/burn-the-chat-cookbook/tree/main/monid).

**Nebius:** a cookbook with a trip planner on Token Factory (https://github.com/thesysdev/burn-the-chat-cookbook/tree/main/nebius).

Gateway pricing beyond the free tier: Build $49/month (25k calls), Autofix $0.02 per fix, web search and image search 200 free per month. BYOK (your own OpenAI/Anthropic/Google key) on all plans.

---

## 7. OpenUI in a nutshell (for the spec)

OpenUI is an open-source toolkit for generative UI (https://github.com/thesysdev/openui, about 16K stars). The developer describes components (Zod schemas), a system prompt is generated from the library, the model answers in **OpenUI Lang**, and the renderer turns the answer into an interface as it streams. It claims up to 67% fewer tokens than JSON.

OpenUI Lang example:

```text
root = Stack([title, form])
title = TextContent("Sign up", "large-heavy")
form = Form("signup", actions, [nameField, emailField])
nameField = FormControl("Name", Input("name", "Your name", "text", {required: true}))
emailField = FormControl("Email", Input("email", "you@example.com", "email", {required: true, email: true}))
actions = Buttons([submitBtn, cancelBtn], "row")
submitBtn = Button("Submit", @ToAssistant("Sign me up"), "primary")
cancelBtn = Button("Cancel", @ToAssistant("Cancel sign up"), "secondary")
```

Key points of the 1.0 specification ([openui/language.md](openui/language.md)):

- Line by line: `identifier = Expression`. The entry point is `root`; without it, the first call of a library root component is used (warning `no-root`).
- Arguments are positional, in Zod key order; `null` skips an optional one. Forward references are allowed; if a name repeats, the last one wins.
- Expression types: component call, string, number, bool, null, array, object, reference; ternary and operators.
- Reactive state: `$variables`, bindings to inputs, `Query` and `Mutation` to host tools.
- Functions `@Name(args)` (built-in and custom, pure and synchronous) and actions: `@ToAssistant(message, context?)`, `@OpenUrl`, `@Set`, `@Reset`, `@Run`, custom `@Name`; several via `Action([...])`.
- Incremental editing: the model sends a patch, `mergeStatements` merges by name.
- Streaming: the result after the stream ends equals parsing the whole text at once; errors are shown only after the stream ends.
- Error codes: `unknown-component`, `missing-required`, `null-required`, `type-mismatch`, `excess-args`, `inline-reserved`, `unknown-function`, `no-root`, `parse-failed`, `runtime-error`.
- Message storage format: markers `]]>openui:content`, `]]>openui:context`, `]]>openui:end`.

Common components of the standard library (`@openuidev/react-ui`): `Stack`, `Card`, `CardHeader`, `TextContent`, `Form`, `FormControl`, `Input`, `Select`, `Button`, `Buttons`, `Tabs`, `TabItem`, `Table`, `Col`, `BarChart`, `Stat` and others (about 82 in total).

Quick start:

```bash
npx skills add thesysdev/skills
```

```bash
npx @openuidev/cli@latest create
```

The backend can be in any language: there is a FastAPI example, and the skill contains backend templates in Python, Go, Rust, C#, Java, Ruby, PHP and Elixir.

---

## 8. Leaderboard observations for choosing a track

Captured 2026-12-19 10:26 UTC, 301 projects (207 on 2026-12-16, +94 in three days):

| Track | Projects | Total votes | Median | ≥50 votes | 0 votes |
|---|---|---|---|---|---|
| Renderer | 87 | 3,399 | 1 | 8 | 28 |
| Application | 173 | 5,751 | 1 | 14 | 85 |
| Wildcard | 41 | 1,820 | 2 | 8 | 16 |

- Votes are highly concentrated: most projects have 0–5 votes, the leaders have hundreds. Hottest Build will almost certainly go to one of the current leaders (Wat 1,627, openui-solid 1,309).
- Track prizes are decided by judges, not votes. Votes only affect the PS5 bundle.
- **Wildcard** — the fewest competitors (41) for a prize of the same level. But the track grows fastest in percentage terms: +16 in three days (+64%), there will be more by the submission deadline. A third of the score is audience reaction, so a viral demo and "why did you even do that" matter.
- **Renderer** — 87 submissions, but many repeats (Godot ×7, GPUI ×5, Blender ×4). A free stack + passing the conformance suite + a full component port + one-command install stand out. Several authors submitted 5–12 projects each in bulk, with uneven quality.
- **Application** — the most crowded track; winning will take polish and real usefulness in a narrow niche.
- The $1,500 Monid prize stacks with a track prize. Monid is mentioned by 29 of 301 projects (it was 8 of 207), so competition for this prize has grown. Notable: OpenUI/FX (Renderer, 328 votes), Where Science Happens (Application, 282), CalmOS on Kindle (Wildcard, 187). Also in Wildcard: Patchbay, OpenUI runs DOOM, ONE STAR, ECLIPSE, Expense Claim Court, Revive.

---

## 9. Links

- Hackathon: https://www.burnthechat.com/ · leaderboard https://www.burnthechat.com/leaderboard/ · API `https://www.burnthechat.com/api/leaderboard?cursor=N`
- OpenUI: https://www.openui.com · docs https://www.openui.com/docs · getting started https://www.openui.com/docs/getting-started
- Specification: https://www.openui.com/docs/openui-lang/specification · syntax https://www.openui.com/docs/openui-lang/syntax · repository `spec/` https://github.com/thesysdev/openui/tree/main/spec
- Integrations (taken stacks): https://www.openui.com/docs/integrations
- Demos: https://www.openui.com/demos
- Agent skill: https://github.com/thesysdev/skills/tree/main/skills/openui
- Browser bundle: https://www.jsdelivr.com/package/npm/@openuidev/browser-bundle
- Partners' cookbook: https://github.com/thesysdev/burn-the-chat-cookbook
- Monid: https://monid.ai · Nebius AI Builder Program: https://dev.nebius.com/builders
- X: https://x.com/openuidev · LinkedIn: https://www.linkedin.com/showcase/openui-com/ · hashtag `#BurnTheChat`
- Discord: https://discord.com/invite/Pbv5PsqUSv
