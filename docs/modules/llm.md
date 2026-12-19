# Модуль llm

- Владелец: naezo (см. OWNERS)
- Пути: src/modules/llm/ tests/llm/ fixtures/llm/ src/modules/llm/record.ts
- Контракты: нет
- Связанные ADR: нет

## Назначение

Планировщик и UI-генерация (SPEC §5.2, §5.6).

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
