# Research: Monid (discover → inspect → run)

Taken 2026-12-19. Tags: **[V]** — verified against a source, **[A]** — assumption, checked by spike S7.

## 1. API

- [V] REST, base URL `https://api.monid.ai`, header `Authorization: Bearer monid_live_…`, JSON body. The key
  is shown once and is created in the dashboard. https://monid.ai/docs/guide/quickstart-api , https://monid.ai/openapi.json
- [V] Endpoints: `POST /v1/discover {query}`, `POST /v1/inspect {provider, endpoint}`,
  `POST /v1/run {provider, endpoint, input:{body, queryParams, pathParams}, maxCost?}`, `GET /v1/runs/{runId}`,
  `POST /v1/runs/{id}/stop`, `GET /v1/wallet/balance`. https://monid.ai/docs/api/overview
- [V] There is a CLI `@monid-ai/cli` and an MCP `https://mcp.monid.ai/v1` (OAuth); no JS/TS SDK. https://monid.ai/SKILL.md ,
  https://monid.ai/docs/llms.txt → we write the client on `fetch` (3–5 functions), no dependency needed.
- [V] The Reddit Times cookbook calls Monid with plain `fetch`: `POST /v1/run`, provider `scrapecreators`, paths
  `/reddit/post-comments`, `/reddit/search`, `MONID_API_KEY`, `maxCost: 0.002`, synchronous response, one-hour cache, its own
  errors on 429/402/`MAX_COST_EXCEEDED`.
  https://raw.githubusercontent.com/thesysdev/burn-the-chat-cookbook/main/monid/reddit-times/src/monid.ts

## 2. Responses

- [V] discover: text search; parameters `query`, `limit` (5 by default), `category`, `tags`, `minScore`,
  `includeUnavailable`; response `items[]` with `provider`, `endpoint`, `price`, `score`, `metrics.status`
  (healthy/stable/degraded/outage/unknown), `metrics.runTimeMs{p50,p95}`; `total`. https://monid.ai/openapi.json
- [V] inspect (free): price `{type, amount{value, currency:"USD"}, tiers/variants}`, health with percentiles,
  input schema (body/query/path), notes. https://monid.ai/docs/cli/inspect.md , https://monid.ai/tools/elevenlabs.md
- [V] Price types: `PER_CALL`, `PER_RESULT` (+`flatFee`), `METERED`, `PER_UNIT` (token/character/second/image).
- [V] run: synchronous 200 or asynchronous 202 + `runId`, then `GET /v1/runs/{id}`; statuses READY, RUNNING, STOPPING,
  COMPLETED, FAILED, BLOCKED, STOPPED, TIMED_OUT. Fields: `runId, status, output, providerResponse.httpStatus, price,
  cost{value,currency}, resultCount, billedUnits`; parameters `output=inline|omit|slice|link`, header
  `Idempotency-Key`, `tag`. https://monid.ai/docs/api-reference/runs/start-an-endpoint-run.md ,
  https://monid.ai/docs/api-reference/runs/get-a-run.md , https://monid.ai/docs/cli/run.md
- [A] Latency — from `metrics.runTimeMs` (no numbers found for Reddit/ScrapeCreators).

## 3. Prices and "$0"

- [V] Payment per call or per result; the actual charge is `cost` in the run response. https://monid.ai/docs/guide/pricing
- [V] Examples: Reddit — litescrape `/reddit/search` $0.00015/call, anyapi `reddit.search` $0.00034–0.0012,
  TikHub $0.001 (https://monid.ai/tools/reddit.md); the catalog has Amazon (28), YouTube (71), web search (58: Tavily,
  Exa, Parallel…) (https://monid.ai/tools.md).
- [V] Voice: ElevenLabs TTS $0.04–0.08 per 1K characters, STT $0.22–0.34 per hour, `List Voices` free
  (https://monid.ai/tools/elevenlabs.md); HeyGen TTS $0.004–0.03/1K characters, Fish Audio, StepFun, MiniMax — 25
  Speech & Voice endpoints in total (https://monid.ai/tools/speech.md). A 2–3 s phrase ≈ 40–60 characters ≈ $0.0002–0.005.
- [V] Not billed: provider errors (non-2xx), `FAILED`, `STOPPED`, 408 `TIMED_OUT`, 502, 400
  `MAX_COST_EXCEEDED`. https://monid.ai/docs/cli/run.md
- **[A] "$0 on an empty result" is NOT confirmed in the docs**; there is no separate refunded field, there are `cost`,
  `billedUnits`, `resultCount`; there is `monid dispute`. Patchbay (a competitor for the Monid prize) already writes about "$0-on-empty
  refunds" — we show the actual `cost` (CONFLICTS R-5).

## 4. Credits, limits, budget

- [V] monid.ai home page: "$1 free credit, no card". Hackathon README: $10 for new accounts via a form after
  sign-up, one per builder, until 2027-01-10, expires after 30 days. The API has promo code redemption
  (`RedeemPromoCodeRequest`). The mismatch — CONFLICTS R-6.
- [V] The rate limit is not given as a number (code `RATE_LIMITED`, 429, "pooled rate limits"). https://monid.ai/llms.txt
- [V] Budget controls per workspace (time window) and a run cap; status `BLOCKED` — a limit was hit; `balance` and `held`
  (the estimate is reserved for the duration of a run). The controls are per workspace, not per key.
- Our own spend cap per session ([A], adopted in SPEC §5.4): inspect → price; estimate `amount × limit + flatFee`;
  check `spent + estimate ≤ cap`; `maxCost = estimate`; after the run count `cost.value`; for async — at a
  terminal status; safety net — the workspace budget control.

## 5. What to check live (S7, budget ≤ $0.10)

1. Credits: $1 or $10, how they arrive (promo code?).
2. inspect response for 3–4 typical tools (Reddit, prices/Amazon, weather, places, TTS): price, p50, input schema.
3. Synchronous or asynchronous run; the cost of an empty response (`cost` with 0 results or 404).
4. Whether `maxCost` works as a ceiling; rate limit with 6–8 parallel calls.
5. TTS: in what form the audio arrives (`output=link`?), format, response duration.
