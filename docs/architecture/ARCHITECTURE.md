# Архитектура callgrid

> Фиксируется в M0, проходит апрув на демо M0. Расхождение с кодом разбирает `arch-auditor`.
> Последний аудит: M0, 2026-12-19 16:10Z (origin/main 4ddf921).

## Стек

Node 24 (type stripping, стираемый TS), esbuild для браузерных бандлов (ADR-0003); `@openuidev/lang-core`,
`zod`, `@anthropic-ai/sdk`, `ws` (ADR-0005). Движок (`dist/engine.html`) — страница в Chromium. В тестах
и e2e его гоняет Playwright (dev-зависимость). Прод-лаунчер на `playwright-core` (`EngineHost`) — задача
U9 callgrid-kqg.7 (ADR-0007). До неё движок открывают вручную (`ENGINE_MODE=manual`, SPEC §6.5).

## Модули

| Модуль | Назначение | Владелец | Док |
| --- | --- | --- | --- |
| contract | типы плиток, протокол WS + валидаторы, планировщик (`Plan`), порты §4.3, фикстуры | naezo | docs/modules/contract.md |
| server | HTTP + статика, WS-хаб, replay, реестр сессий (`Sessions`) | naezo | docs/modules/server.md |
| brain | поток сессии §5.1, маппинг событий §5.8, голос эксперта | naezo | docs/modules/brain.md |
| openui | библиотека OpenUI Lang, системный промпт, runtime-хост (программа → `tile.*`) | naezo | docs/modules/openui.md |
| llm | провайдер (Anthropic / replay / запись), планировщик, UI-генерация, маппинг args и извлечение строк | naezo | docs/modules/llm.md |
| monid | клиент Monid, лобби инструментов (стук → run → failover → ledger), TTS | naezo | docs/modules/monid.md |
| engine | боты Jitsi, оператор, canvas-цикл, аудио (`src/engine.ts`) | naezo | docs/modules/engine.md |
| tiles | canvas-рендереры `TileRendererMap` | naezo | docs/modules/tiles.md |
| launcher | JWT Jitsi (`JitsiAuth`); дальше — страница `/`, `EngineHost`, лимиты (U9) | naezo | docs/modules/launcher.md |
| jitsi | `deploy/`: dev-стенд и VM | naezo | docs/modules/jitsi.md |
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
  `monid/lobby.ts` `LobbyDeps` (mapArgs и extractRows — функциями), `server/server.ts` `ServerOpts`,
  `server/sessions.ts` `SessionsOpts`, `openui/host.ts` `HostOptions`, `engine/core.ts` `EngineDeps`.
  Поставщик реализует их без импорта, совместимость проверяет `tsc` в `main.ts`/`engine.ts`. Переобъявлять
  типы из `src/contracts` в модуле нельзя (см. callgrid-0fi.21, 0fi.45).

## Потоки данных

Сценарий А (SPEC §5.1), по коду:

1. Человек пишет в чат Jitsi. Бот оператора (engine) шлёт `chat.received` по WS. `server` проверяет его
   `parseBodyToBrain` и передаёт в `onEvent` сессии (`main.ts` → `brain.createSession`).
2. brain: `llm.plan` (Haiku, structured output, `parsePlan`) → `Plan`. На каждый `need` вызывается
   `monid.lobby.need`: discover → `pickPlan` → `tool.knock` + `tool.status`. Engine заводит бота-инструмент
   в лобби.
3. Человек жмёт Admit/Deny в Jitsi. Engine шлёт `lobby.admitted`/`lobby.denied` (без `by` — технический
   сбой входа, ADR-0004). Тогда lobby делает `mapArgs` (llm) → `monid.run` (`maxCost`, cap
   `SESSION_CAP_USD`) → `extractRows` (llm). При пустом ответе или ошибке — failover на альтернативу. Строки
   и `ledger` остаются в сессии.
4. После первого Admit (или через 8 с) brain стримит программу: `generate` = `llm.stream` с промптом
   `openui.buildSystemPrompt`. Чанки уходят в `openui.host`: парсер lang-core → runtime → Query по
   `toolProvider` (строки из шага 3) → `tile.upsert`/`tile.remove` (≤ 7 плиток, ключи стабильны).
5. Engine рисует плитки на canvas (`tiles`) и выводит каждую ботом в конференцию. Kick, Mute, опросы и
   `human.*` идут обратно событиями (§5.8). Голос FilterToggle — `brain/voice` → `monid/tts` → `speak`.

Dev-режимы `src/main.ts`: `--replay <сценарий>` (Body по фикстуре, без brain), `--fake-llm --fake-monid`
(brain на записях `fixtures/`).

**Не связано на 4ddf921** (поэтому сквозной путь M0 вживую не работает):
- `session.init` (JWT из `JitsiAuth`) и плитку оператора Switchboard никто не шлёт, а без них движок не
  впускает ботов. `createSessions` и `createJitsiAuth` из прода не вызываются. Brain поднимается только
  с `--fake-*`. Задача callgrid-7ab.36.
- `generate` собран инлайн в `main.ts`, `llm/ui.ts` работает только в тестах (callgrid-0fi.44).
- Прод-вход движка берёт `joinAsCanvasBot` из `engine/probe/` (callgrid-7ab.23).

## Решения

См. `adr/`. Здесь — только итог, без истории.

- ADR-0001: решения — через ADR в `adr/`.
- ADR-0002: тулчейн TS-профиля — tsc, eslint, dependency-cruiser, vitest, Playwright, jscpd, knip, gitleaks;
  единый гейт — `scripts/verify`.
- ADR-0003: раскладка `src/modules/<м>/`, контракты в `src/contracts/`, бандлы esbuild в `dist/`. Ключей в
  бандлах быть не должно, тест — callgrid-0fi.46.
- ADR-0004 (accepted: S1–S3 вживую, лобби по JWT — модуль Prosody `callgrid_lobby_bypass`): realm-схема ботов (одна страница движка, у каждого бота своё
  соединение). JWT-роли: operator и view — модераторы, tool стучится в лобби. Технический сбой входа =
  `lobby.denied` без `by` (brain делает failover). Mute работает через тихий аудиотрек −60 dB, опрос —
  `createPoll` оператора, `MAX_SESSIONS=4`. Если S3 не подтвердится к 2026-12-20 06:00Z, запасной вариант —
  «Kick = Deny».
- ADR-0005: runtime-зависимости brain и сервера — lang-core, zod, Anthropic SDK, ws; `DO_NOT_TRACK=1`.
  lib-jitsi-meet, JWT, Monid и HTTP — без пакетов.
- ADR-0006: `TileRenderer.draw` возвращает `false` для статичного кадра; движок перерисовывает плитку только
  после upsert или пока идёт анимация (флаг dirty).
- ADR-0007: `playwright-core` — runtime-зависимость, импортирует только launcher (EngineHost). Браузер —
  `npx playwright install chromium`.
