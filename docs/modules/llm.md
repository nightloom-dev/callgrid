# Модуль llm

- Владелец: naezo (см. OWNERS)
- Пути: src/modules/llm/ tests/llm/ fixtures/llm/ src/modules/llm/record.ts
- Контракты: `planner.ts` (`Plan`, `parsePlan`)
- Связанные ADR: ADR-0005 (`@anthropic-ai/sdk`)

## Назначение

Провайдер LLM и все вызовы модели: планировщик, UI-генерация, маппинг args и извлечение строк (SPEC §5.2,
§5.3, §5.6), запись и replay фикстур.

## Публичный API

- `LlmProvider.stream({system, user, model?, schema?, maxTokens?, onUsage?})` возвращает чанки текста (`provider.ts`).
  `anthropicProvider(key)`: `LLM_MODEL_FAST` (по умолчанию Haiku 5.5), кеш системного промпта, `schema` →
  structured output; по концу стрима зовёт `onUsage(input + output)` из `finalMessage().usage` (счётчик токенов
  Switchboard, kqg.56). `replayProvider(jsonl)`/`replayFile` и `recordStream` нужны для фикстур.
- `llmFromEnv(argv, env)` (`fake.ts`): `--fake-llm` → записи `fixtures/llm/` (в проде запрещено), иначе
  `ANTHROPIC_API_KEY`. Сценарий Б (probe[2]) идёт по записи на текущем промпте (`scenario-b-plan-2.jsonl`,
  `scenario-b-ui-2.jsonl`), строки мест — с `kind` из вариантов опроса и координатами Лиссабона (hzf.18).
- `LLM_MODEL_FAST`, `LLM_MODEL_UI` (запасной план R-17) модуль читает из env сам; в `.env.example` их нет.
- `plan(llm, query, tileNames)` (`planner.ts`): один вызов со structured output, при невалидном ответе один
  повтор, результат — `Plan | null`.
- `mapArgs(llm, args, inputSchema)` и `extractRows(llm, cap, output, args?)` (`extract.ts`, A-12): mapArgs работает
  без strict, строки без `evidence` отбрасываются. В lobby подключаются через `main.ts`. `collect` берёт JSON
  от первой `{` до последней `}`: проза вокруг не ломает ответ (hzf.19); не разобрали — mapArgs → `null`,
  extractRows бросает (лобби уходит в failover).
- `warmPlanner(llm)` (`planner.ts`): прогрев соединения и схемы structured output на старте (не с `--fake-llm`).
- `generateUi(llm, UiRequest, maxTokens?)`/`uiPrompt` (`ui.ts`): стрим программы или патча; системный промпт
  приходит строкой от openui через `main.ts`.
- `npm run record -- --probe | --plan [--system <файл>]` (`record.ts`).

## Зависит от

`@anthropic-ai/sdk`, `src/contracts`. Системный промпт UI получает строкой от openui (INV-6).

## Спайк S6 (2026-12-19, AC-0.8)

`npm run record -- --probe` (`src/modules/llm/record.ts`, fetch к Messages API со стримом, ключ из `.env`) гоняет 5 запросов
(2 compare, 2 plan, 1 странный) на каждую модель; ответы — `fixtures/llm/probe.jsonl`. Черновой промпт по §5.6 с
двумя примерами, prompt caching. Валидность: есть `root = Call([...])` первой строкой, ≤ 7 плиток, у compare
`FilterToggle` с `$`-биндингом, нет markdown.

| Модель (мышление) | TTFT p50 | программа p50 / max | валидных |
| --- | --- | --- | --- |
| claude-haiku-5-5 (`disabled`) | 0,49 с | 1,45 / 1,96 с | 4/5 |
| claude-sonnet-5-5 (`between_tools` = мышление выкл.) | 1,50 с | 3,56 / 4,03 с | 5/5 |

Про «мышление выкл.»: на Sonnet 5.5 API отвергает `disabled` (400: «To turn thinking off on this model, send
`thinking: {type: 'between_tools'}`»), так что `between_tools` и есть выключенное мышление; сравнение TTFT честное
(проверено 2026-12-19, callgrid-7ab.14).

Вывод: **Haiku 5.5 проходит** (TTFT ≤ 2 с, программа ≤ 10 с, 4/5). Единственный невалид — «странный» запрос: Haiku
ответил прозой вместо программы; это случай `domain: 'other'` планировщика, UI-генерацию на него не зовём.
Sonnet 5.5 — запасной (тоже в пределах; 5/5 ценой ×3 по TTFT). Сэмпл мал (n=5, один прогон): кеш промпта не
прогревали отдельно, валидность проверяется эвристикой, не парсером lang-core.
