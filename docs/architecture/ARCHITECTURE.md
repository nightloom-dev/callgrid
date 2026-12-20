# Архитектура callgrid

> Фиксируется в M0, проходит апрув на демо M0. Расхождение с кодом разбирает `arch-auditor`.
> Последний аудит: M3, 2026-12-20 10:30Z (lead/naezo-close-m3 f08943f = origin/main 3fdbb23 + e2e лида).

## Стек

Node 24 (type stripping, стираемый TS), esbuild для браузерных бандлов (ADR-0003); `@openuidev/lang-core`,
`zod`, `@anthropic-ai/sdk`, `ws` (ADR-0005). Движок (`dist/engine.html`) — страница в Chromium. В тестах
и e2e его гоняет Playwright (dev-зависимость). Прод: `ENGINE_MODE=chromium` — лаунчер с `EngineHost` на
`playwright-core` (ADR-0007), иначе `manual`: ссылки движка и человека печатаются в консоль (SPEC §6.5).

## Модули

| Модуль | Назначение | Владелец | Док |
| --- | --- | --- | --- |
| contract | типы плиток, протокол WS + валидаторы, планировщик (`Plan`), порты §4.3, фикстуры | naezo | docs/modules/contract.md |
| server | HTTP + статика, WS-хаб, replay, реестр сессий (`Sessions`), первые сообщения движку (`bootstrap`) | naezo | docs/modules/server.md |
| brain | поток сессии §5.1, маппинг событий §5.8, голос эксперта | naezo | docs/modules/brain.md |
| openui | библиотека OpenUI Lang, системный промпт, runtime-хост (программа → `tile.*`, `tool.bind`) | naezo | docs/modules/openui.md |
| llm | провайдер (Anthropic / replay / запись), планировщик, UI-генерация, маппинг args и извлечение строк | naezo | docs/modules/llm.md |
| monid | клиент Monid, лобби инструментов (стук → run → failover), spend cap §5.4, TTS | naezo | docs/modules/monid.md |
| engine | боты Jitsi, оператор, canvas-цикл, аудио (`src/engine.ts`), robot для e2e | naezo | docs/modules/engine.md |
| tiles | canvas-рендереры `TileRendererMap` (все 11 видов) | naezo | docs/modules/tiles.md |
| launcher | JWT Jitsi (`JitsiAuth`), страница `/` и `POST /api/sessions`, `EngineHost` | naezo | docs/modules/launcher.md |
| jitsi | `deploy/`: dev-стенд (модуль Prosody `callgrid_lobby_bypass`) и VM | naezo | docs/modules/jitsi.md |
| root | `src/main.ts` (связывание), `scripts/build.mjs`, конфиги | naezo | этот файл |

Пути — в `OWNERS`. Сервер — `src/main.ts`, браузер — `src/engine.ts` (бандл `dist/engine.js`).

## Границы и контракты

- Контракты в коде — `src/contracts/` (`index.ts` реэкспортирует всё). В `docs/architecture/contracts/` лежит
  только README. Меняются через ADR; воркеру запрещены (`worker_protected`).
- Модуль не импортирует другой модуль: `src/modules/<a>` → `src/modules/<b>` запрещено (INV-6), контракты —
  листья (INV-7). Импорт чужого модуля разрешён только корням связывания: `src/main.ts` и `src/engine.ts`.
- **Порты** (SPEC §4.3, `contracts/ports.ts`): `JitsiAuth`, `EngineHost`, `Sessions`/`SessionHandle`,
  `TileRenderer`/`TileRendererMap`. Только они именованные контракты между процессами и модулями.
- **Структурные стыки** внутри процесса: интерфейс объявляет потребитель. Это `brain/session.ts` `SessionDeps`,
  `brain/voice.ts` `Synth`, `monid/lobby.ts` `LobbyDeps` (mapArgs и extractRows — функциями), `server/server.ts`
  `ServerOpts`, `server/sessions.ts` `SessionsOpts`, `launcher/launcher.ts` `LauncherOpts`, `openui/host.ts`
  `HostOptions`, `engine/core.ts` `EngineDeps`. Поставщик реализует их без импорта, совместимость проверяет
  `tsc` в `main.ts`/`engine.ts`. Переобъявлять типы и списки из `src/contracts` в модуле нельзя. Сейчас это
  нарушено: тип `Out` и список способностей лежат в трёх модулях (callgrid-0fi.21, отложена).

## Потоки данных

Сценарий А (SPEC §5.1), по коду:

0. Старт сессии: `POST /api/sessions` (launcher, `ENGINE_MODE=chromium`) или сессия на старте (`manual`) →
   `server.createSessions().create` → `EngineHost.spawn`. Движок подключается к WS, `ServerOpts.onConnect`
   шлёт `server/bootstrap`: `session.init` (JWT operator/view/tool из `JitsiAuth`), затем `sessions.connect` →
   brain `connected()` шлёт плитку Switchboard. От входа её бота-оператора движок шлёт `engine.ready`.
1. Человек пишет в чат Jitsi. Бот оператора (engine) шлёт `chat.received` по WS. `server` проверяет его
   `parseBodyToBrain` и передаёт в `onEvent` сессии (`Sessions` → `brain.createSession`).
2. brain: `llm.plan` (Haiku, structured output, `parsePlan`) → `Plan`. Лимиты §5.4 — `limitsFromEnv` в
   `brainFor`: каждый вызов LLM проходит `spend.llmCall()`, число запросов — `maxRequests` = `MAX_PROMPTS_PER_SESSION`.
   На каждый `need` вызывается
   `monid.lobby.need`: discover → `pickPlan` → (`$0-only` — только бесплатные) → `tool.knock` + `tool.status`.
   Engine заводит бота-инструмент в лобби.
3. Человек жмёт Admit/Deny в Jitsi. Engine шлёт `lobby.admitted`/`lobby.denied` (без `by` — технический
   сбой входа, ADR-0004). Тогда lobby делает `mapArgs` (llm) → `spend.canSpend`/`hold` → `monid.run`
   (`maxCost`) → `settle` → `extractRows` (llm). При пустом ответе, ошибке или таймауте — failover на
   альтернативу. Строки остаются в лобби сессии, строки Switchboard brain собирает из `tool.knock`/`tool.status`.
4. После первого Admit (или через 8 с) brain стримит программу: `generate` = `llm.generateUi` с промптом
   `openui.buildSystemPrompt`. Чанки уходят в `openui.host`: парсер lang-core → runtime → Query по
   `toolProvider` (строки из шага 3) → `tile.upsert`/`tile.remove` (≤ 7 плиток, ключи стабильны).
   Хосты способностей известны только после конца стрима: brain зовёт `host.bind(toolId, cap)` на
   `lobby.admitted` и после `host.end()`, есть хост → `tool.bind`: tool-бот рисует плитку, view-бот ключа уходит
   (участник ключа один, R-13). Лобби шлёт `tool.leave` по концу run любому инструменту; brain глотает его у
   привязанного с `done` (он остаётся хостом), остальным пропускает. Транзитный (без хоста) ≤ 1: второй впущенный
   без хоста уходит сразу (`tool.leave «no host · running»` от brain), run идёт.
5. Engine рисует плитки на canvas (`tiles`) и выводит каждую ботом в конференцию: view-ботом, хост-плитку после
   `tool.bind` — ботом инструмента (голос, Mute и Kick хост-плитки теряются — callgrid-hzf.26).
   Kick, Mute, опросы и `human.*` идут обратно событиями (§5.8). Unmute плитки — приватное «on», его
   обрабатывает движок (ADR-0008). Голос FilterToggle: `brain/voice` → `monid/tts` → `speak`; в `$0-only`
   (`spend.ttsAllowed()`) или без места под cap (`canSpend`/`hold` на `TTS_EST_USD` в `brainFor`) — субтитр без
   TTS. Факт цены TTS — `spend.settle` и строка ledger `session.ledger` (R-14). Switchboard (владелец — brain):
   тикер из `host.onTicker`, `rows` из `tool.*` и TTS, `mode`/`capUsd`/`spentUsd` из `spend.board()`,
   `llmTokensLastAction` — разность `SessionDeps.llmTokens` (сумма `onUsage` провайдера, обёртка в `brainFor`)
   от начала действия, `status` — по состоянию запроса (planning/knocking/streaming/ready).
6. Конец: TTL и `session.end` от brain завершают сессию в `server/sessions.ts` (`dispose`). Launcher (`sweep`
   раз в 2 с) видит, что сессии нет, и гасит движок через `killGraceMs` = 3 с: боты успевают выйти из MUC.
   Падение Chromium: `EngineHost.onGone` → `sessions.end`. Призраков убирает Prosody за
   `smacks_hibernation_time` = 10 с (`deploy/jitsi/.env.example`).

Dev-режимы `src/main.ts`: `--replay <сценарий>` (Body по фикстуре, без brain), `--fake-llm`,
`--fake-monid[=empty|slow|timeout]` (записи `fixtures/`; в проде запрещены).

**Известные расхождения на f08943f.** Всё из аудита M2 смержено: kqg.42 (ADR-0008), kqg.48, kqg.55, kqg.56,
kqg.57, kqg.58, 0fi.64, 0fi.66. Новые (аудит M3):
- После `tool.bind` голос, Mute, Kick и «on» хост-плитки не доходят. `speak` ищет ушедшего view-бота, события
  tool-бота несут только `toolId` (callgrid-hzf.26, P1). Вживую видно только на живом Monid, на фикстурах bind не случается.
- Idempotency-Key повторялся между сессиями (toolId, `tts-<seq>`): hzf.21 смержена в origin/main 9f4e125, после f08943f.
- Транзитный ≤ 1 считает «хост ещё неизвестен» (стрим не кончился) как «хоста нет»: второй инструмент, впущенный
  до конца стрима, уходит сразу и хостом уже не станет (P2, задачи нет).
- `DEMO_VIDEO_URL`, `LLM_MODEL_FAST`, `LLM_MODEL_UI` модули читают из `process.env` сами, в `.env.example` имён нет (P3).
- Остались с M0–M1: `Out` в трёх модулях, список способностей дублируется (0fi.21, отложена). Экспорты только
  для тестов (`knip --production`: 13 штук, `pickCandidates`, `DEFAULT_LIMITS`, `replayProvider` и др.) — 0fi.65 (отложена).

## Решения

См. `adr/`. Здесь — только итог, без истории.

- ADR-0001: решения — через ADR в `adr/`.
- ADR-0002: тулчейн TS-профиля — tsc, eslint, dependency-cruiser, vitest, Playwright, jscpd, knip, gitleaks;
  единый гейт — `scripts/verify`.
- ADR-0003: раскладка `src/modules/<м>/`, контракты в `src/contracts/`, бандлы esbuild в `dist/` (`engine.js`,
  `robot.js`). Ключей в бандлах нет — тест `tests/server/bundle-keys.test.ts`.
- ADR-0004 (accepted: S1–S3 вживую на локальном стенде, лобби по JWT — модуль Prosody
  `callgrid_lobby_bypass`; опрос S4 вживую не прогнан, его запасной план в силе): realm-схема ботов
  (одна страница движка, у каждого бота своё соединение). JWT-роли: operator и view — модераторы, tool
  стучится в лобби. Технический сбой входа = `lobby.denied` без `by` (brain делает failover). Mute работает
  через тихий аудиотрек −60 dB, опрос — `createPoll` оператора, `MAX_SESSIONS` ≤ 4 (по умолчанию 2).
- ADR-0005: runtime-зависимости brain и сервера — lang-core, zod, Anthropic SDK, ws; `DO_NOT_TRACK=1`.
  lib-jitsi-meet, JWT, Monid и HTTP — без пакетов.
- ADR-0006: `TileRenderer.draw` возвращает `false` для статичного кадра; движок перерисовывает плитку только
  после upsert или пока идёт анимация (флаг dirty). Сделано в engine и tiles.
- ADR-0007: `playwright-core` — runtime-зависимость, импортирует только launcher (EngineHost). Браузер —
  `npx playwright install chromium`.
- ADR-0008: unmute плитки — приватное «on» боту; движок зовёт `bot.unmute?.()` и шлёт
  `tile.muted{muted:false}`, brain возвращает `paid`. Сделано (kqg.42); robot шлёт «on» через `whisper`.
