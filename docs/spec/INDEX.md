# INDEX: карта SPEC и sources

> Ссылка в карточке: `read: docs/spec/SPEC.md#5.7` (подраздел) или `#5.` (раздел целиком, с точкой). Модули — по
> `OWNERS` (PHASE0 §1): naezo — root, contract, server, brain, openui, llm, monid; unwinned — engine, tiles,
> launcher, jitsi. «все» — читают все модули. Противоречия — `CONFLICTS.md#R-<n>`, сценарии — `ACCEPTANCE.md#AC-<n>`.

## Разделы SPEC

| § | Тема | Модули |
| --- | --- | --- |
| 1.1 | продукт, таблица действий Jitsi | все |
| 1.2 | хакатон, подача, конкуренты | все; root (README) |
| 1.3 | сроки UTC | все |
| 1.4 | критерии K1–K12 | все |
| 1.5 | P0/P1/P2, не делаем | все |
| 1.6 | термины | все |
| 2.1 | Jitsi: где живёт, API lib-jitsi-meet | engine, launcher, jitsi |
| 2.2 | Monid: API, цены, тарификация | monid, brain |
| 2.3 | OpenUI Lang и lang-core | openui, brain |
| 2.4 | LLM, TTS, STT | llm, brain |
| 3.1 | процессы, где движок, режимы | все |
| 3.2 | поток данных сценария А | все |
| 3.3 | ключевые решения | все |
| 3.4 | стек и зависимости | root, лиды |
| 3.5 | раскладка репо | все |
| 4.1 | `TileSpec`, `TileProps` | contract, openui, tiles, engine |
| 4.2 | протокол WS | contract, server, brain, engine |
| 4.3 | порты | contract, server, launcher, tiles, engine |
| 4.4 | фикстуры, фейки, robot | все |
| 5.1 | сессия, состояния, TTL | brain, server |
| 5.2 | planner | llm, brain |
| 5.3 | кандидаты, стук, run, failover, ledger | monid, brain |
| 5.4 | spend cap, лимиты, `$0-only` | monid, brain, launcher |
| 5.5 | библиотека, функции, способности | openui, llm |
| 5.6 | промпт UI-генерации | openui, llm |
| 5.7 | runtime-хост, аллокатор, хост-плитки | openui, brain |
| 5.8 | события Jitsi → программа | brain, engine |
| 5.9 | голос: TTS, STT | brain, monid, engine |
| 6.1 | движок, боты, кадр, mirror, robot | engine |
| 6.2 | оператор / Switchboard | engine |
| 6.3 | плитки: стиль, анимации | tiles |
| 6.4 | аудио | engine |
| 6.5 | лаунчер, JWT, EngineHost | launcher |
| 6.6 | Jitsi dev и прод | jitsi |
| 7. | каталог плиток | tiles, openui |
| 8. | сценарии А и Б по шагам | все |
| 9. | бюджеты задержек | все |
| 10. | ключи, публичный репо | все |
| 11. | тесты | все |
| 12. | спайки (→ PHASE0 §3) | лиды |
| 13. | видео, подача | лиды |
| 14. | вне скоупа | все |
| 15. | риски (→ CONFLICTS) | лиды |

## Research (`docs/spec/research/`)

| Файл | Что там | Модули |
| --- | --- | --- |
| `jitsi.md` | canvas как камера, лобби, mute/kick, опросы, чат, headless, где взять Jitsi | engine, launcher, jitsi |
| `monid.md` | эндпоинты, ответы, цены, «$0», кредиты, план S7 | monid, brain |
| `openui.md` | фичи спеки, API lang-core, библиотека без React, скорость | openui, llm |
| `llm-voice-hosting.md` | модели, STT/TTS, хостинг | llm, brain, launcher, jitsi |
| `competition.md` | конкуренты Wildcard/Monid, позиционирование | лиды, root (README) |

## Sources (`docs/spec/sources/`)

| Файл | Что там | Модули |
| --- | --- | --- |
| `IDEA.md` | идея, таблица действий, сетка 3×3, сценарии, раскадровка видео | лиды, tiles, openui |
| `DOD.md` | критерии готовности и стоп-флаги — основа K1–K12 и AC | лиды |
| `sources/research/README.md` | правила, призы, судьи, партнёры (Monid, Nebius) | лиды |
| `sources/research/openui/language.md` | спека 1.0: §2 модель, §4 стриминг, §5 state, §6 Query/Mutation/@ToAssistant, §7 патчи | openui, brain |
| `sources/research/openui/prompt.md` | LibrarySpec, `generateSystemPrompt`, §6.4 edit mode | openui, llm |
| `sources/research/openui/overview.md` | обзор фич 1.0 | по нужде |
| `sources/research/openui/openui-docs-full.txt` | все доки, 1,1 МБ — только `rg`: `createRendererRuntime`, `toolProvider`, `mergeStatements`, `defineComponent` | openui, llm |

Агентам не нужны: `sources/research/leaderboard.{md,json}`, `sources/research/ideator-vocab.md` (выжимка — `research/competition.md`).

## По модулям

| Модуль | Читать первым |
| --- | --- |
| root | 3.4, 3.5, 1.3, 10., 11. |
| contract | 4., 3.2, 7. |
| server | 4.2, 5.1, 3.1, 10. |
| brain | 5.1, 5.7, 5.8, 3.2, 8.; language.md §5–§7 |
| openui | 5.5–5.7, 4.1, 7.; research/openui.md; language.md §2–§7, prompt.md §2, §6 |
| llm | 5.2, 5.6, 2.4; research/llm-voice-hosting.md |
| monid | 5.3, 5.4, 2.2; research/monid.md |
| engine | 6.1, 6.2, 6.4, 4.2, 5.8; research/jitsi.md |
| tiles | 7., 6.3, 4.1, 1.4 (K10) |
| launcher | 6.5, 5.4, 10., 9.; research/jitsi.md §8–9 |
| jitsi | 6.6, 2.1; research/jitsi.md §8; CONFLICTS R-2, R-3 |
