# Архитектура callgrid

> Фиксируется в M0, проходит апрув на демо M0. Расхождение с кодом разбирает `arch-auditor`.

## Стек

Node 24 (type stripping, стираемый TS), esbuild для браузерных бандлов (ADR-0003); `@openuidev/lang-core`,
`zod`, `@anthropic-ai/sdk`, `ws` (ADR-0005). Playwright-Chromium гоняет движок на сервере.

## Модули

| Модуль | Назначение | Владелец | Док |
| --- | --- | --- | --- |
| contracts | типы плиток, протокол WS, порты | naezo | docs/modules/contracts.md |
| server | HTTP, WS-хаб, реестр сессий | naezo | docs/modules/server.md |
| brain | сессия, planner, события | naezo | docs/modules/brain.md |
| openui | библиотека, промпт, runtime-хост | naezo | docs/modules/openui.md |
| llm | провайдер, запись фикстур | naezo | docs/modules/llm.md |
| monid | клиент, failover, cap | naezo | docs/modules/monid.md |
| engine | боты, оператор, аудио (`src/engine.ts`) | naezo | docs/modules/engine.md |
| tiles | canvas-рендереры | naezo | docs/modules/tiles.md |
| launcher | лаунчер, JWT, лимиты | naezo | docs/modules/launcher.md |
| jitsi | deploy/, dev-стенд | naezo | docs/modules/jitsi.md |

## Границы и контракты

Модули общаются только через `docs/architecture/contracts/` (в коде — каталог контрактов профиля).

## Потоки данных

## Решения

См. `adr/`. Здесь — только итог, без истории.
