# ADR-0007: playwright-core — runtime-зависимость лаунчера (EngineHost)

- Статус: accepted
- Дата: 2026-12-19
- Машина/автор: naezo
- Задача: callgrid-b2d

## Контекст

SPEC §6.5: `EngineHost` держит один тёплый Chromium на процесс (`--autoplay-policy=no-user-gesture-required`)
и на каждую сессию открывает вкладку `engine.html`, затем ждёт `engine.ready` (≤ 6 с). Деплой по SPEC —
Node 24 и Chromium от Playwright. Сейчас в репо есть только `@playwright/test` (dev, ADR-0002), а в проде
dev-зависимостей нет. Все модули проекта, кроме лаунчера, браузером не управляют.

## Варианты

1. `playwright-core` в `dependencies`: API запуска браузера без тест-раннера, без скачивания браузеров при
   установке. Версия та же, что у `@playwright/test`, поэтому бинарник Chromium общий (`npx playwright install
   chromium`). Пакет уже стоит в `node_modules` транзитивно.
2. `@playwright/test` в `dependencies`: тянет в прод тест-раннер, ничего сверх варианта 1 не даёт.
3. Свой запуск Chromium (`child_process` + CDP по WebSocket): нет пакета, зато ~200 строк своего
   протокола (target, page, evaluate, ожидание события). Риск на критическом пути до freeze.

## Решение

Вариант 1. `playwright-core` — runtime-зависимость, её импортирует только `src/modules/launcher`
(EngineHost). Версия совпадает с `@playwright/test`, и в `package.json` её пинит задача U9
(callgrid-kqg.7) в одном коммите с первым импортом. Иначе knip увидит неиспользуемую зависимость.
Браузер ставится отдельной командой `npx playwright install chromium` (деплой, SPEC §6.5). Скачивание при
`npm ci` не включаем.

## Последствия

- Инварианты: новых нет. Импорт `playwright-core` из других модулей — нарушение границ (INV-6, ревью).
- Зависимости: `playwright-core ADR-0007` в `deps.allow`.
- Затронутые модули и контракты: `launcher` (U9). Контракты не меняются. `ENGINE_MODE=manual` остаётся
  для отладки без Chromium.
