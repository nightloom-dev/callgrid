# Module monid

- Owner: naezo (see OWNERS)
- Paths: src/modules/monid/ tests/monid/ fixtures/monid/
- Contracts: `planner.ts` (`Capability`, `CapabilityArgs`), `protocol.ts` (`tool.*`)
- Related ADRs: ADR-0004 (`lobby.denied` without `by` → failover)

## Purpose

Monid client on `fetch` (discover, inspect, run sync/async, balance). The lifecycle of a tool in the lobby
(SPEC §5.3): knock → Admit → run → rows → failover, Deny, Kick. Spend cap (§5.4). TTS (§5.9).

## Public API

- `createMonid({apiKey, baseUrl?, fetch?, runTimeoutMs?}): Monid` (`client.ts`): `discover`, `inspect`,
  `run` (`maxCost`, `idempotencyKey`, `signal`; 202 → polling `GET /v1/runs/{id}`), `balance`. The
  `Idempotency-Key` header is the key as is if it is printable ASCII ≤ 64, otherwise sha256 hex (`headerKey`, hzf.20).
  Helpers: `estimatePrice`, `pickPlan` (primary, alternatives, premium), `knockData` (knock name).
- `createLobby(LobbyDeps)` (`lobby.ts`) returns `need(cap, args, query) → Row[] | null`, `admit`,
  `deny(toolId, failed?)`, `kick`. `LobbyDeps`: `monid`, `mapArgs`/`extractRows`
  (from llm via `main.ts`), `emit` (`tool.knock`/`tool.status`/`tool.leave`), `canSpend`, `perRunMaxUsd`,
  `zeroOnly?` (`$0-only`: only free tools knock), `hold?`/`settle?` (spend), `progressMs?`.
  The lobby sends `tool.leave` on done to any tool; for one bound to a host tile brain swallows it (kqg.64).
  Tool state is `ToolState` from contracts; the lobby's `ledger`/`totalUsd` and `spend.prompt` were removed (kqg.58).
- `createSpend(limits, createDaily())` (`spend.ts`, §5.4): `canSpend`/`hold`/`settle`, `setMuted` (`$0-only`),
  `board()`, `llmCall()`, `ttsAllowed()`, `limitsFromEnv` in production; brain counts the request limit.
- `createSynth(monid)` (`tts.ts`): `Synth` for `brain/voice.ts`.
- `monidFromEnv(argv, env)` (`fake.ts`): `--fake-monid[=empty|slow|timeout]` → `fixtures/monid/` (forbidden in production; the AC-14 scenario applies to the first run: `empty` is an empty answer → failover, `slow` is a "working" run that waits for Kick, `timeout` is a 12 s timeout; TTS `download_link` is a data: mp3 from `fixtures/monid/tts-hello.mp3`), otherwise `MONID_API_KEY`.

## Depends on

`fetch`, `src/contracts`. LLM functions come in as dependencies (INV-6).

## Spike S7 (2026-12-19 13:2xZ, AC-0.9)

Spent $0.00564 by balance ($1.00 → $0.99436; the early estimate from price lists ≈ $0.0075 is too high, we trust the balance) of the $0.10 limit; the credit is $1, not $10: R-6. Answers are in `fixtures/monid/`
(run answers cut to 3 posts, without authors).

**The API response differs from research:** discover returns `results[]` (not `items`), `count`, without `total`; a price can be
`TIERED` (with `default` and `tiers`). `metrics.runTimeMs` is often `null` for new providers. Balance: `{balance:{value}, held:{value}}`.
Run input: `input.queryParams` (GET) or `input.body` (POST).

**Discover, 5 phrases, limit 5: 5 candidates for each (≥3 exist):**

| Phrase | Best candidates (price, p50) |
| --- | --- |
| product prices comparison | litescrape `/google/shopping` $0.00015, p50 10.6 s; serpapi `/google/shopping` $0.015; dataforseo `/amazon/products` $0.0033, 30 s |
| reddit opinions discussions | scrapecreators `/reddit/search` $0.00188, p50 7.7 s; sft `/free/reddit/comments` $0 (limit 50/h, 200/day per workspace); litescrape `/reddit/post` $0.00015 |
| weather forecast | crawl4ai `/open-meteo/forecast` $0.00095, p50 2.6 s; accuweather $0.05 |
| places nearby restaurants | litescrape `/apple-maps/places` $0.00015 (by id only, not search); everyinfra `/tripadvisor/restaurants` $0.0014/result; parallel `/place-search` TIERED $0.001 |
| web search | exa `/search` TIERED $0.004, p50 2.5 s; search1api `/search` TIERED $0.001, 3.8 s; surf $0.006, 3.7 s |

Places need text search: litescrape requires an id, so we take parallel `/place-search` or tripadvisor (not inspected).

**Inspect** (free): price, `metrics`, input JSON schema (`input.body`/`queryParams`), `notes`, `method`, `offer` (free-tier limits).

**Live runs:**

| Run | HTTP | Time | cost |
| --- | --- | --- | --- |
| scrapecreators reddit/search, data | 200 | 3.2 s | $0.00188 |
| crawl4ai open-meteo (Lisbon, 3 days) | 200 | 3.6 s | $0.00095 |
| reddit/search with `after` past the end | 200 | 17 s (spread!) | $0.00188 |
| sft free reddit comments, nonexistent post | 200 (provider 404) | 3.7 s | $0 |

- **Reddit run ≤ 8 s with data:** 3.2 s and 5.7 s, yes; but there was a 17 s outlier (p95 18 s) → client timeout 12 s + progress.
- **Empty answer (R-5):** scrapecreators with `comments: []` (unrealistic phrase, filter=comments) is **charged** in full
  ($0.00188, `resultCount:1`), despite the note about "empty page free". Only a provider 404 is free (cost 0,
  `resultCount:0`, status COMPLETED, `output:null`, `providerResponse.httpStatus:404`). Conclusion: we do not show "refunded";
  `$0.00 · empty` is honest only when `cost.value == 0`.
- **sync/async:** all runs are synchronous 200 (`status:COMPLETED`, up to 17 s); 202 did not occur → the client still must
  support 202 + `GET /v1/runs/{id}` (GET checked, 200). Async was not reproduced live.
- **`maxCost`:** works before start: 400 `MAX_COST_EXCEEDED` in 0.46 s, "estimated cost ~$0.00188 is above maxCost
  $0.0001", nothing charged. The ceiling is checked against the price from inspect, not the actual cost → `maxCost = price from inspect`.
- **Balance:** `GET /v1/wallet/balance` → `{balance:{value:1}, held:{value:0}}`; after 6 paid runs −$0.00564 at the first
  check (`0.99436`): charged immediately.
- **Not checked:** rate limit at 6–8 parallel; TTS (audio format); `POST /runs/{id}/stop`; the async branch.
