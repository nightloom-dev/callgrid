# Модуль monid

- Владелец: naezo (см. OWNERS)
- Пути: src/modules/monid/ tests/monid/ fixtures/monid/
- Контракты: `planner.ts` (`Capability`, `CapabilityArgs`), `protocol.ts` (`tool.*`)
- Связанные ADR: ADR-0004 (`lobby.denied` без `by` → failover)

## Назначение

Клиент Monid на `fetch` (discover, inspect, run sync/async, баланс). Жизненный цикл инструмента в лобби
(SPEC §5.3): стук → Admit → run → строки → failover, Deny, Kick. Spend cap (§5.4). TTS (§5.9).

## Публичный API

- `createMonid({apiKey, baseUrl?, fetch?, runTimeoutMs?}): Monid` (`client.ts`): `discover`, `inspect`,
  `run` (`maxCost`, `idempotencyKey`, `signal`; 202 → опрос `GET /v1/runs/{id}`), `balance`. Заголовок
  `Idempotency-Key` — ключ как есть, если он печатный ASCII ≤ 64, иначе sha256 hex (`headerKey`, hzf.20).
  Помощники: `estimatePrice`, `pickPlan` (первичный, альтернативы, премиум), `knockData` (имя стука).
- `createLobby(LobbyDeps)` (`lobby.ts`) возвращает `need(cap, args, query) → Row[] | null`, `admit`,
  `deny(toolId, failed?)`, `kick`. `LobbyDeps`: `monid`, `mapArgs`/`extractRows`
  (из llm через `main.ts`), `emit` (`tool.knock`/`tool.status`/`tool.leave`), `canSpend`, `perRunMaxUsd`,
  `zeroOnly?` (`$0-only`: стучатся только бесплатные), `hold?`/`settle?` (spend), `progressMs?`.
  `tool.leave` по done лобби шлёт любому инструменту; у привязанного к хост-плитке его глотает brain (kqg.64).
  Состояние инструмента — `ToolState` из contracts; `ledger`/`totalUsd` лобби и `spend.prompt` убраны (kqg.58).
- `createSpend(limits, createDaily())` (`spend.ts`, §5.4): `canSpend`/`hold`/`settle`, `setMuted` (`$0-only`),
  `board()`, `llmCall()`, `ttsAllowed()`, `limitsFromEnv` — в проде; лимит запросов считает brain.
- `createSynth(monid)` (`tts.ts`): `Synth` для `brain/voice.ts`.
- `monidFromEnv(argv, env)` (`fake.ts`): `--fake-monid[=empty|slow|timeout]` → `fixtures/monid/` (в проде запрещено; сценарий AC-14 действует на первый run: `empty` — пустой ответ → failover, `slow` — «работающий» run ждёт Kick, `timeout` — таймаут 12 с; `download_link` TTS — data: mp3 из `fixtures/monid/tts-hello.mp3`), иначе `MONID_API_KEY`.

## Зависит от

`fetch`, `src/contracts`. LLM-функции приходят зависимостями (INV-6).

## Спайк S7 (2026-12-19 13:2xZ, AC-0.9)

Потрачено $0.00564 по балансу ($1.00 → $0.99436; ранняя оценка по прайсам ≈ $0.0075 завышена, верим балансу) из лимита $0.10; кредит $1, не $10 — R-6. Ответы — `fixtures/monid/`
(run-ответы сокращены до 3 постов, без авторов).

**Ответ API отличается от research:** discover возвращает `results[]` (не `items`), `count`, без `total`; цена бывает
`TIERED` (с `default` и `tiers`). `metrics.runTimeMs` часто `null` у новых провайдеров. Баланс: `{balance:{value}, held:{value}}`.
Вход run: `input.queryParams` (GET) или `input.body` (POST).

**Discover, 5 фраз, limit 5 — по 5 кандидатов на каждую (≥3 есть):**

| Фраза | Лучшие кандидаты (цена, p50) |
| --- | --- |
| product prices comparison | litescrape `/google/shopping` $0.00015, p50 10.6 с; serpapi `/google/shopping` $0.015; dataforseo `/amazon/products` $0.0033, 30 с |
| reddit opinions discussions | scrapecreators `/reddit/search` $0.00188, p50 7.7 с; sft `/free/reddit/comments` $0 (лимит 50/ч, 200/д на workspace); litescrape `/reddit/post` $0.00015 |
| weather forecast | crawl4ai `/open-meteo/forecast` $0.00095, p50 2.6 с; accuweather $0.05 |
| places nearby restaurants | litescrape `/apple-maps/places` $0.00015 (только по id — не поиск); everyinfra `/tripadvisor/restaurants` $0.0014/результат; parallel `/place-search` TIERED $0.001 |
| web search | exa `/search` TIERED $0.004, p50 2.5 с; search1api `/search` TIERED $0.001, 3.8 с; surf $0.006, 3.7 с |

Для places нужен поиск по тексту: litescrape требует id, берём parallel `/place-search` или tripadvisor (не inspect-ены).

**Inspect** (бесплатный): цена, `metrics`, JSON-схема входа (`input.body`/`queryParams`), `notes`, `method`, `offer` (лимиты free-tier).

**Живые run:**

| Run | HTTP | Время | cost |
| --- | --- | --- | --- |
| scrapecreators reddit/search, данные | 200 | 3.2 с | $0.00188 |
| crawl4ai open-meteo (Lisbon, 3 дня) | 200 | 3.6 с | $0.00095 |
| reddit/search с `after` за концом | 200 | 17 с (разброс!) | $0.00188 |
| sft free reddit comments, несуществующий пост | 200 (провайдер 404) | 3.7 с | $0 |

- **Reddit-run ≤ 8 с с данными:** 3.2 с и 5.7 с — да; но был выброс 17 с (p95 18 с) → таймаут клиента 12 с + прогресс.
- **Пустой ответ (R-5):** scrapecreators с `comments: []` (нереальная фраза, filter=comments) — **тарифицируется** полностью
  ($0.00188, `resultCount:1`), несмотря на note про «empty page free». Бесплатно только провайдерское 404 (cost 0,
  `resultCount:0`, статус COMPLETED, `output:null`, `providerResponse.httpStatus:404`). Вывод: «refunded» не показываем;
  `$0.00 · empty` честно только при `cost.value == 0`.
- **sync/async:** все run синхронные 200 (`status:COMPLETED`, до 17 с); 202 не встретился → клиент всё равно обязан
  поддержать 202 + `GET /v1/runs/{id}` (GET проверен, 200). Async вживую не воспроизведён.
- **`maxCost`:** работает до старта: 400 `MAX_COST_EXCEEDED` за 0.46 с, «estimated cost ~$0.00188 is above maxCost
  $0.0001», ничего не списано. Потолок проверяется по цене из inspect, а не по факту → `maxCost = цена из inspect`.
- **Баланс:** `GET /v1/wallet/balance` → `{balance:{value:1}, held:{value:0}}`; после 6 платных run −$0.00564 при первой
  проверке (`0.99436`) — списание сразу.
- **Не проверено:** rate limit на 6–8 параллельных; TTS (формат аудио); `POST /runs/{id}/stop`; async-ветка.
