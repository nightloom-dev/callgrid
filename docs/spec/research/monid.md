# Исследование: Monid (discover → inspect → run)

Снято 2026-12-19. Метки: **[П]** — проверено по источнику, **[Д]** — допущение, проверяется спайком S7.

## 1. API

- [П] REST, базовый URL `https://api.monid.ai`, заголовок `Authorization: Bearer monid_live_…`, тело JSON. Ключ
  показывается один раз, создаётся в дашборде. https://monid.ai/docs/guide/quickstart-api , https://monid.ai/openapi.json
- [П] Эндпоинты: `POST /v1/discover {query}`, `POST /v1/inspect {provider, endpoint}`,
  `POST /v1/run {provider, endpoint, input:{body, queryParams, pathParams}, maxCost?}`, `GET /v1/runs/{runId}`,
  `POST /v1/runs/{id}/stop`, `GET /v1/wallet/balance`. https://monid.ai/docs/api/overview
- [П] Есть CLI `@monid-ai/cli` и MCP `https://mcp.monid.ai/v1` (OAuth); JS/TS SDK нет. https://monid.ai/SKILL.md ,
  https://monid.ai/docs/llms.txt → клиент пишем на `fetch` (3–5 функций), зависимость не нужна.
- [П] Cookbook Reddit Times зовёт Monid голым `fetch`: `POST /v1/run`, provider `scrapecreators`, пути
  `/reddit/post-comments`, `/reddit/search`, `MONID_API_KEY`, `maxCost: 0.002`, синхронный ответ, кэш на час, свои
  ошибки на 429/402/`MAX_COST_EXCEEDED`.
  https://raw.githubusercontent.com/thesysdev/burn-the-chat-cookbook/main/monid/reddit-times/src/monid.ts

## 2. Ответы

- [П] discover: поиск по тексту; параметры `query`, `limit` (5 по умолчанию), `category`, `tags`, `minScore`,
  `includeUnavailable`; ответ `items[]` с `provider`, `endpoint`, `price`, `score`, `metrics.status`
  (healthy/stable/degraded/outage/unknown), `metrics.runTimeMs{p50,p95}`; `total`. https://monid.ai/openapi.json
- [П] inspect (бесплатный): цена `{type, amount{value, currency:"USD"}, tiers/variants}`, health с перцентилями,
  схема входа (body/query/path), notes. https://monid.ai/docs/cli/inspect.md , https://monid.ai/tools/elevenlabs.md
- [П] Типы цены: `PER_CALL`, `PER_RESULT` (+`flatFee`), `METERED`, `PER_UNIT` (token/character/second/image).
- [П] run: синхронно 200 или асинхронно 202 + `runId`, затем `GET /v1/runs/{id}`; статусы READY, RUNNING, STOPPING,
  COMPLETED, FAILED, BLOCKED, STOPPED, TIMED_OUT. Поля: `runId, status, output, providerResponse.httpStatus, price,
  cost{value,currency}, resultCount, billedUnits`; параметры `output=inline|omit|slice|link`, заголовок
  `Idempotency-Key`, `tag`. https://monid.ai/docs/api-reference/runs/start-an-endpoint-run.md ,
  https://monid.ai/docs/api-reference/runs/get-a-run.md , https://monid.ai/docs/cli/run.md
- [Д] Латентность — из `metrics.runTimeMs` (для Reddit/ScrapeCreators чисел не нашлось).

## 3. Цены и «$0»

- [П] Оплата за вызов или за результат; фактическое списание — `cost` в ответе run. https://monid.ai/docs/guide/pricing
- [П] Примеры: Reddit — litescrape `/reddit/search` $0.00015/вызов, anyapi `reddit.search` $0.00034–0.0012,
  TikHub $0.001 (https://monid.ai/tools/reddit.md); в каталоге Amazon (28), YouTube (71), web search (58: Tavily,
  Exa, Parallel…) (https://monid.ai/tools.md).
- [П] Голос: ElevenLabs TTS $0.04–0.08 за 1K символов, STT $0.22–0.34 за час, `List Voices` бесплатно
  (https://monid.ai/tools/elevenlabs.md); HeyGen TTS $0.004–0.03/1K символов, Fish Audio, StepFun, MiniMax — всего 25
  эндпоинтов Speech & Voice (https://monid.ai/tools/speech.md). Фраза 2–3 с ≈ 40–60 символов ≈ $0.0002–0.005.
- [П] Не тарифицируются: ошибки провайдера (не 2xx), `FAILED`, `STOPPED`, 408 `TIMED_OUT`, 502, 400
  `MAX_COST_EXCEEDED`. https://monid.ai/docs/cli/run.md
- **[Д] «$0 при пустом результате» в доках НЕ подтверждено**; отдельного поля refunded нет, есть `cost`,
  `billedUnits`, `resultCount`; есть `monid dispute`. Patchbay (конкурент за приз Monid) уже пишет про «$0-on-empty
  refunds» — мы показываем фактический `cost` (CONFLICTS R-5).

## 4. Кредиты, лимиты, бюджет

- [П] Главная monid.ai: «$1 free credit, без карты». README хакатона: $10 новым аккаунтам через форму после
  регистрации, один на билдера, до 2027-01-10, сгорают через 30 дней. В API есть погашение промокода
  (`RedeemPromoCodeRequest`). Расхождение — CONFLICTS R-6.
- [П] Rate limit числом не описан (код `RATE_LIMITED`, 429, «pooled rate limits»). https://monid.ai/llms.txt
- [П] Budget controls на workspace (окно времени) и run cap; статус `BLOCKED` — сработал лимит; `balance` и `held`
  (на время run оценка резервируется). Контролы — на workspace, не на ключ.
- Свой spend cap на сессию ([Д], принят в SPEC §5.4): inspect → цена; оценка `amount × limit + flatFee`;
  проверка `spent + estimate ≤ cap`; `maxCost = estimate`; после run учитывать `cost.value`; для async — при
  терминальном статусе; страховка — budget control workspace.

## 5. Что проверить живьём (S7, бюджет ≤ $0.10)

1. Кредиты: $1 или $10, как приходят (промокод?).
2. Ответ inspect для 3–4 типовых инструментов (Reddit, цены/Amazon, погода, места, TTS): цена, p50, схема входа.
3. Синхронный или асинхронный run; стоимость пустого ответа (`cost` при 0 результатов или 404).
4. Работает ли `maxCost` как потолок; rate limit на 6–8 параллельных вызовах.
5. TTS: в каком виде приходит аудио (`output=link`?), формат, длительность ответа.
