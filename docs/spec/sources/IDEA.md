# CallGrid (Kick to Cancel)

> **One-line pitch:**  
> *Burn the chat inside a real Jitsi Meet call: every OpenUI component joins as a live video participant, Monid tools knock in the Waiting Room with their price tags before you Admit or Deny them, Mute toggles reactive filters, and Kick deletes options live.*

- **Main track:** Wildcard — *"Playing with Fire"* (Apple Vision Pro M5)
- **Extra prize:** Best Use of Monid ($1,500 in cash, stacks with the track prize)
- **Platform:** a real, unmodified **Jitsi Meet** (a real video room in Tile View grid mode)

---

## 1. Main idea and anti-chat manifesto

**CallGrid is NOT an assistant for work calls.**  
You join an empty **Jitsi Meet** video call alone — because **the video call itself is your interface instead of a chat window**.

Instead of reading a wall of text in a chat, you talk to the call, and the AI answers in **OpenUI Lang** — and each interface element literally **joins your call as a separate tile**. Charts, cards, maps, filters and live data sources become "meeting participants" that you control **only with the standard video call buttons**: admit from the Lobby, mute, kick, vote in a poll, send an emoji reaction.

---

## 2. How the standard Jitsi Meet buttons control OpenUI and Monid

No custom control panels on top of the call — all interaction is built on native Jitsi Meet actions:

| Native Jitsi Meet action | What happens in OpenUI + Monid |
|---|---|
| **Lobby: `Admit` / `Deny`** | **Monid paid gateway (`discover → inspect → run`).** Free search and inspection bring the API tools found into the Lobby with their exact price and latency. `Deny` rejects an expensive tool for `$0.00`. `Admit` approves the price and starts a real `run` (OpenUI `Mutation`) — the expert joins the call with live data. |
| **`Mute` / `Ask to Unmute` on a tile** | **OpenUI reactive filters (`$state`) and Spend Cap.** Mute a filter tile (for example, *"Reddit complaints"*) → the toggle in its "webcam" clicks to `MUTED`, the expert goes silent mid-word, and the charts and the winner on the neighbouring tiles rebuild instantly **without a new request to the model**. Mute the `Paid Tools` tile → strict `$0-only` mode turns on. |
| **`Kick / Remove` on a tile** | **Node removal (`mergeStatements`) and live Monid Auto-Failover.** Kick an option card (for example, a product that is too expensive) → the participant drops out of the call, the charts and the result are recalculated. Kick a slow/useless Monid API expert → the recruiter searches on the fly for an alternative tool in the catalog of 4,500+ APIs and knocks on the Lobby with it as a replacement. |
| **Built-in poll (Jitsi Native Poll)** | **Tabs and selection (`Tabs` / `Select`).** Switches the mode on all call tiles at once (for example, *Food / Museums / Nightlife* on the map and in the itinerary). |
| **Voice into the mic / Call chat / `🔥` reaction** | **Prompt and targeted patch (`@ToAssistant`).** Ask to dig deeper into the winner or change the topic — unneeded tiles politely say goodbye and leave the call, new ones join in their place. |
| **Your webcam / `Share Screen`** | **A visual prompt without a single typed word.** Hold an object up to the camera (headphones, a gadget, a receipt) or share a page — the call recognizes the object and assembles a live panel of experts and a dashboard around it. |
| **Inviting a 2nd person by link** | **Real multiplayer out of the box.** A second live person joins the same Jitsi Meet room and mutes filters and kicks options on equal terms with you. |

---

## 3. Visuals: 75% of the screen is a live, rich OpenUI interface

To win specifically in **Wildcard** (and not look like an API admin panel), **7 of the 9 tiles in the 3×3 grid are bright, animated OpenUI visual components**, not dry logs.

### Example 3×3 grid in the middle of a call
```text
┌──────────────────────┬──────────────────────┬──────────────────────┐
│ 1. YOU (webcam)      │ 2. BarChart (live)   │ 3. Card: Sony XM5    │
│ A real person in     │ Glowing bars,        │ Photo, $298, ring    │
│ a real Jitsi Meet    │ smooth sorting       │ 9.1/10, TOP badge    │
├──────────────────────┼──────────────────────┼──────────────────────┤
│ 4. Card: AirPods Max │ 5. Sentiment Radar   │ 6. FilterToggle      │
│ Photo, $549, 7.8/10  │ Radar/gauges: sound, │ "Reddit" toggle +    │
│ (we kick it out!)    │ comfort, breakage    │ live voice waveform  │
├──────────────────────┼──────────────────────┼──────────────────────┤
│ 7. Price Timeline /  │ 8. Verdict Banner    │ 9. Monid Switchboard │
│    MapView (by topic)│ Main takeaway:       │ Compact bill $0.004  │
│ Price line or map    │ "Saved $251"         │ + OpenUI AST pulse   │
└──────────────────────┴──────────────────────┴──────────────────────┘
```

### Visual language and 10 types of component tiles
Each tile is styled like a **sports TV scoreboard / Bloomberg / Apple Keynote**: a dark high-contrast background, giant numbers and headings (readable even in a small video call square), colour-coded statuses and smooth animations:

1. **`BarChart`** — animated bars that smoothly change height and order in the same split second you mute or kick a neighbouring tile.
2. **`LineChart / Sparkline`** — a trend curve (prices, forecast, budget) with a delta badge.
3. **`DonutChart / Gauge`** — radial rings (budget breakdown, 0–100 scoring).
4. **`Sentiment Radar / Breakdown`** — multi-dimensional comparison on key criteria (sound, comfort, reliability, etc.).
5. **`ComparisonCard`** — an option card with an image, a large price, a score ring, pros/cons chips and a leader/underdog badge.
6. **`MapView`** — a stylized dark map with glowing pins and a route (joins in scenarios about places/trips).
7. **`Timeline / Itinerary`** — step-by-step schedule or stage cards.
8. **`FilterToggle` (talking expert control)** — a large glowing `ON/OFF` toggle and a live audio waveform. When it joins the call, the expert reports the main insight **out loud for 2 seconds**, and when you press `Mute`, it is cut off mid-word in a funny way, the toggle goes dark, and the neighbouring charts are recalculated.
9. **`VerdictBanner`** — the final winner screen with the main number and a recommendation.
10. **`MonidSwitchboard`** — just **one** compact tile with the status of active API tools, latency, `$0` refunds, the meeting's total bill and a compact indicator of the live OpenUI Lang stream (so the judges see the spec doing real work).

### Three main visual effects
- **Streaming right before your eyes:** from the first line of the OpenUI Lang answer, slot tiles fly into the call, and then inside the "webcams" frames are drawn, headings are typed, chart bars grow and rings fill in real time.
- **Cross-tile choreography:** a `Mute` or `Kick` click on one tile triggers a synchronized wave of rebuilding across all other tiles in a split second (local OpenUI reactivity without calling the AI).
- **Full rebirth of the interface in the same call:** a second prompt from a completely different area makes the old tiles say goodbye and leave, and a completely new set of visualizations joins in their place (map, budget donut, weather, itinerary).

---

## 4. Why Monid here is the main contender for the $1,500

Instead of "pulled data from the web and wrote a price in the corner", **Monid's economics and mechanics are turned into live theatre inside the call**:

- **A real dynamic `discover → inspect → run` loop:** for any user request, the agent itself searches for suitable tools among the 4,500+ APIs in the catalog, instead of calling one hard-coded service.
- **The Lobby = a free `inspect` before any money is charged:** the user literally sees each tool's price list at the call's door and decides who to let in (`Admit`) and who to turn away (`Deny` — `$0.00` saved).
- **Live Auto-Failover and `$0-on-empty` on screen:** an empty tool, or one rejected by a kick, flashes a `$0.00 REFUNDED` badge, leaves the room, and a backup provider immediately knocks on the Lobby.
- **Budget control via `Mute`:** mute `Paid Tools` — only the free `$0` endpoints remain.
- **A multimodal marketplace:** different classes of tools work in parallel (search, social media/reviews, prices, weather/places, expert voices).
- **A strong closing argument for the sponsor:** *"Assembled a live panel of 6 API experts in a real video call, cut off the expensive one, survived a failover — the bill for the whole meeting: `$0.0049`"*.

---

## 5. Two contrasting demo scenarios (in one call)

### Scenario A: A purchase with live complaints, prices and voice Mute
1. **Request:** by voice (or by showing headphones to the camera): *"Compare Sony XM5, AirPods Max and Bose QC Ultra by live prices and the main complaints from Reddit and YouTube"*.
2. **Monid Lobby:** 4 tools knock with prices (`$0.0010`, `$0.0008`, `$0.0015`, `$0.0800`). We press `Deny` on `$0.08`, `Admit` on the 3 cheap ones.
3. **UI streaming:** into the call fly `BarChart`, 3 `ComparisonCard`, `Sentiment Radar`, `Price Timeline`, `FilterToggle: Reddit` (starts voicing a complaint about the headband out loud), `VerdictBanner`, `MonidSwitchboard`.
4. **Interaction:**
   - **`Mute`** on `FilterToggle: Reddit` → the voice is cut off mid-word, the toggle goes dark, the figures on `Radar` and `BarChart` are recalculated instantly without the LLM.
   - **`Kick`** on `Card: AirPods Max ($549)` → the tile drops out of the call, the chart rescales, `VerdictBanner` crowns the winner.
   - **Failover:** we kick a slow/empty source (`$0.00 refunded`) → a backup API knocks on the Lobby → `Admit` → the price chart updates.

### Scenario B: Instant rebirth of the call for another task
1. **Request:** by voice in the same call: *"Enough about headphones — plan 3 days in Lisbon under $1,200 with live weather and ideas"*.
2. **Patch of the room's line-up:** the headphone tiles leave the call; `MapView` (a map of Lisbon with pins), a budget `DonutChart`, daily `Weather`, `Itinerary` join.
3. **Native Jitsi Poll:** a tab poll `Food / Museums / Nightlife` appears → a click on `Nightlife` instantly rebuilds the pins on the map and the schedule.

---

## 6. Interactive experience for the judges ("Try it yourself in 10 seconds")

Besides the 60-second video, the project description gives a **public launcher link**:
- The judge presses one button → their own room opens in **Jitsi Meet**.
- The judge asks any question themselves, presses `Admit`/`Deny` in the Lobby themselves, mutes and kicks components themselves.
- Each public session has a **strict protective Monid budget limit (spend cap)**, visible right on the `MonidSwitchboard` tile, so the balance does not run out before judging ends.

---

## 7. Storyboard of the 60-second demo video

- **`0:00–0:04` — Hook (zero intros):** you alone in a real Jitsi Meet (the address bar/interface is visible), you ask Scenario A (or show an object to the camera).
- **`0:04–0:11` — Monid in the Lobby:** 4 tools knock with prices → `Deny` on `$0.08` (`$0.00 saved`) → `Admit` on the 3 cheap ones.
- **`0:11–0:22` — OpenUI visual explosion:** 7 bright animated tiles burst into the 3×3 grid, charts grow as the stream arrives, the `Reddit` expert starts complaining out loud.
- **`0:22–0:35` — `Mute` / `Kick` comedy + Failover:** `Mute` cuts off the voice and instantly rebuilds `Radar`/`BarChart` (0 LLM); `Kick` throws the `AirPods Max` card out of the call; a 4-second scene with an empty/kicked API (`$0.00 refunded`) and a backup tool in the Lobby.
- **`0:35–0:52` — Scenario B (rebirth of the call):** old tiles leave → `MapView`, `DonutChart`, weather, itinerary join → a click on the native `Poll` rebuilds the map.
- **`0:52–1:00` — Final knockout:** close-up of `MonidSwitchboard` + the live OpenUI Lang stream (*"6 live tools · 1 denied · 1 failover · Total: $0.0049 · Zero chat bubbles"*) and a link for the judges to join and kick things themselves.

---

## 8. Why this is radically different from all 301 projects

- **Versus `PyroCam`, `Cue`, `Snowball`:** theirs is an overlay/assistant on top of a regular meeting or your webcam. We have **no meeting with people** — the video call participants themselves are the OpenUI tree split into tiles, and the moderation buttons (`Lobby`, `Mute`, `Kick`, `Poll`) became the interface's system controls.
- **Versus `Flock`:** instead of abstract OS windows on one screen — a universal, highly readable multiplayer video call that a judge can join by link from any device.
- **Versus `Unsubscribe` and `Patchbay` (competing for Monid):** theirs is a web dashboard and a synth; we turned `discover → inspect → run`, refusing an expensive API, `$0-on-empty` and `auto-failover` into a memorable comedy show with a Lobby and experts dropping out of the call.
