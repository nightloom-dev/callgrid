# CallGrid — Quality criteria (Definition of Done for winning)

A strict checklist for the check before recording the video and submitting. The project is ready only if **all items** are closed with no compromises.

---

## 1. Wildcard track (Originality · Real Demo · Audience Reaction)

- [ ] **100% real Jitsi Meet:** the video clearly shows the native Jitsi Meet interface (grid, Lobby, `Mute`/`Kick` buttons, native `Poll`), without the slightest feeling of a "fake React page dressed as a call".
- [ ] **Zero feeling of an "AI meeting helper":** the name, pitch and video never say *"meeting copilot / assistant"* — only *"a video call instead of a chat, participants = UI components"*. This rules out a move to `Application`.
- [ ] **First 5 seconds test:** the main joke (*tools knock on the Lobby with price tags → charts join the call → you kick a card / mute a talking expert*) gets an instant laugh and a "why did they make this?!" even when watched cold.
- [ ] **"Touch it yourself" demo for the judge:** from a public link the judge gets into a personal Jitsi Meet room in ≤15 seconds and can personally press `Admit`, `Mute`, `Kick` and see a real reaction without installing software.
- [ ] **Real work without mockups:** there are no prepared images or edits over a broken state in the frame — everything happens live.

---

## 2. OpenUI Lang 1.0 depth (so the OpenUI judges give 5/5)

- [ ] **Real streaming and hoisting:** tiles join the call and finish drawing headings/charts *during* OpenUI Lang streaming, rather than appearing all at once after a pause.
- [ ] **`$state` reactivity with 0 LLM calls:** pressing `Mute` (filter) or choosing in `Poll` recomputes neighbouring charts and cards **in <300 ms** locally — and this is clearly visible (and when the AST indicator is shown, it is confirmed by the `0 LLM tokens` label).
- [ ] **Honest `mergeStatements`:** on a `Kick` of one card or a clarifying patch, unchanged participants **do not reconnect** and do not flicker — only removed ones leave and only new ones join.
- [ ] **Proof of universality ("Burn The Chat"):** in the 60-sec video and in the live room at least **2 radically different domains** work with different sets of visual components (Comparison/Charts/Radar → Map/Budget/Timeline).
- [ ] **Visible proof of OpenUI Lang:** for 2–3 seconds (on a tile or in a compact line) the real live OpenUI Lang driving the grid is shown.

---

## 3. Best Use of Monid prize ($1,500 — to beat `Unsubscribe` and `Patchbay`)

- [ ] **Dynamic `discover → inspect → run`:** the agent really searches for tools for an arbitrary user request, instead of calling a hardcoded list of URLs.
- [ ] **The Lobby magic works live:** candidate tools appear in the Lobby **with real prices from `inspect`** before any charge; `Deny` really leaves `$0.00`, `Admit` starts a real `run`.
- [ ] **Real Auto-Failover and `$0-on-empty`:** the video clearly shows the moment when a denied/empty provider leaves with a `$0.00` badge, and an alternative tool from the catalog knocks on the Lobby to replace it.
- [ ] **Spend Cap (`Mute` on paid tools):** there is a working switch to `$0-only` mode and a hard spend limit for each public session (protecting the balance until December 22).
- [ ] **Transparent economics in the frame:** the `MonidSwitchboard` tile readably shows the providers, latency and the final micro-price of the meeting (around `$0.003–$0.006`).
- [ ] **Multimodal wow touch:** different classes of tools are used (data/search/reviews + a short expert voice that is comically cut off on `Mute`).

---

## 4. Visual and audio polish (TV-Grade Polish)

- [ ] **Readability in compressed 720p on a 3×3 grid:** every tile is readable from a laptop screen without squinting — large numbers, high contrast, minimal text (no paragraphs and no 12px fonts!).
- [ ] **Live animations without jitter:** `BarChart` bars, `Gauge`/`Donut` rings and `FilterToggle` switches transition smoothly; a grid rebuild looks like one choreography, not flickering slides.
- [ ] **Speed and no "dead pauses":**
  - tile entry from the Lobby into the grid: **≤1–2 sec**;
  - chart reaction to `Mute`/`Kick`/`Poll`: **≤300 ms**;
  - expert voice line: exactly **2–3 sec** (enough to hear it and mute it for laughs, without dragging the clip out).
- [ ] **A perfect 60-sec video:** length **55–65 sec**, 0 seconds of intro logos, a clean presenter voice, sharp large zooms on the `Admit`/`Deny`/`Mute`/`Kick` clicks and on the final receipt.
- [ ] **Hackathon submission:** the **Wildcard**, **Best Use of Monid** and **Leaderboard** checkboxes are on, a public post on X/LinkedIn with the `@openuidev` / `OpenUI` tag is published, and the *accepted* status is checked before the deadline (Dec 20, 11:59 PM PT).

---

## 5. Stop flags (with any of them the project is NOT ready for submission)

1. In a 3×3 mini-tile the text is blurry, or you have to explain in words what is drawn on it.
2. After pressing `Mute` or `Kick`, more than 1–2 seconds of silence pass before neighbouring charts update.
3. Monid log tiles take more than 1–2 of the 9 slots, pushing out the OpenUI visualization itself.
4. All scenarios come down to one template (no clear change of chart type on the 2nd prompt).
5. Monid tools are hardcoded instead of being found via `discover → inspect → run`.
6. The public link for judges goes down, needs complex setup or has no spend cap.
