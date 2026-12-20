# Assumptions

Gaps and contradictions in the spec that an agent closed with an assumption. Each one is shown at the next demo.
Statuses: `open` (waiting for the demo) · `confirmed` · `rejected` (→ rework tasks).

| ID | Gap in the spec | Assumption | Milestone | Status |
| --- | --- | --- | --- | --- |
| A-1 | §4.2: WS messages have only the `t` field, no time | every message has a required `ts` (ms, `Date.now()`); without `t` or `ts` the parser rejects the message | M0 | open |
| A-2 | §4.2: the fields of `tile.upsert` are "`TileSpec`", flat or nested is not said | nested: `{t, ts, tile: TileSpec}`, tile fields are not mixed with the envelope | M0 | open |
| A-3 | §4.2: `poll.open` / `poll.close` share one field line `pollKey, question, options[]` | `poll.close` carries only `{pollKey}` | M0 | open |
| A-4 | §4.2: `bot.*`, `tile.muted`, `tile.kicked` — "`key` or `toolId`" | at least one of the two, both allowed (a tool after `tool.bind`); neither — the parser rejects | M0 | open |
| A-5 | §4.1: `order` — "join order (= order in root)"; the place of Switchboard and of Tool tiles before binding is not set | `0` — Switchboard, `1..7` — position in root, `8+` — Tool tiles before binding, in join order | M0 | open |
| A-6 | §4.2, §5.7: a tool "brings in" a host tile — the message order and the fate of the `tool:<toolId>` key are not set | `tool.bind` arrives before the first `tile.upsert` of the host key; the `tool:<toolId>` key disappears on `tool.bind` / `tool.leave` without `tile.remove` | M0 | open |
| A-7 | §5.2: the need has `args: object` — the shape is not set | `args` = the capability input from §5.5 (`prices {items}`, `opinions {items, source}`, `weather {city, days}`, `places {city, kinds}`, `search {q}`), a union by `capability`, closed objects (structured outputs) | M0 | open |
| A-8 | AC-18 "≤ 12 words per tile" vs AC-16: Switchboard has tool rows (name, price, ms, state), total, cap, mode | for Switchboard the limit is ≤ 12 words per row, not per tile; other tiles — ≤ 12 words per tile | M2 | open |
| A-9 | §6.3: accent `#FF5370` on background `#0B0F1A` gives 6.1:1, AC-18 requires ≥ 7:1 | accent text is `#FF9BAB` (9.6:1); `#FF5370` only for non-text elements (bars, borders, dots); check — tests/tiles/contrast.test.ts | M2 | open |
| A-10 | §6.5: where the launcher lives in prod is not said; Jitsi takes the domain root | one domain: launcher and engine under `https://<domain>/callgrid/` (nginx of the Jitsi web container, `location ^~`); all launcher and engine URLs (`api/…`, `ws`, static) are relative, root `/api` and `/ws` are not hard-coded | M2 | open |
| A-11 | §7: ComparisonCard has "photo (if any)" — there is no image loader in the ADRs, and a foreign image taints the canvas (captureStream stops working) | the photo is not drawn: the ComparisonCard tile has no photo, a title and a rating instead; loading through a same-origin proxy is a separate task after an ADR | M1 | open |
| A-12 | §5.3: args mapping "(structured output)" — Monid tool input schemas (anyOf, pattern, open objects) do not pass strict structured output (400) | `mapArgs` — a plain JSON answer, the fence is stripped, on a parse error — `null` (the tool does not knock); structured output (closed `rowsSchema`) — only for extracting rows | M1 | open |
| A-13 | §7 (p. 616): Donut has "a big number in the centre", but AC-18/K10 require the budget number ≥ 72 px, and it does not fit inside a 640×360 ring | the number is drawn to the right of the ring above the legend (charts.ts), ≥ 72 px matters more than "in the centre"; test — tests/tiles | M3 | open |
| A-14 | §5.3: Kick of a running tool — Monid does not return what an interrupted run costs | badge "$0.00 · kicked", 0 in the ledger; a stop is not billed (e2e-live AC-14 slow) | M1 | open |
