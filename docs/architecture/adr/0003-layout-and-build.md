# ADR-0003: Раскладка репо и сборка

- Статус: accepted
- Дата: 2026-12-19
- Машина/автор: naezo
- Задача: callgrid-7ab.1

## Контекст

Нужны одна раскладка кода для двух машин и воспроизводимая сборка. Сервер — Node 24, движок и лаунчер —
браузерный код (SPEC §3.4–3.5, AC-0.1).

## Решение

- Раскладка — SPEC §3.5: `src/contracts/`, `src/modules/<m>/`, входы `src/main.ts` (сервер) и
  `src/engine.ts` (браузер) вне модулей; `tests/<m>/`, `e2e/`, `fixtures/`, `spec/`, `assets/`, `deploy/`.
- Сервер и скрипты запускаются напрямую (Node 24 type stripping): только стираемый синтаксис — без `enum`,
  `namespace`, parameter properties. Контроль: `erasableSyntaxOnly`, `verbatimModuleSyntax`.
- Относительные импорты пишутся с расширением `.ts` (`allowImportingTsExtensions`,
  `rewriteRelativeImportExtensions`); `module`/`moduleResolution` — NodeNext, `lib` — ES2024 + DOM
  (движок — браузер).
- Браузерные бандлы — `esbuild` (`scripts/build.mjs`): `dist/engine.js` (ESM, browser); `launcher.js`,
  `robot.js` добавляют свои задачи.
- npm-скрипты: `build` = `tsc --noEmit && node scripts/build.mjs`; `dev` = `node --env-file-if-exists=.env
  src/main.ts`; `record` (запись фикстур LLM/Monid); `jitsi:dev`; `e2e:live` (Playwright по `e2e/live`, нужен
  `JITSI_URL`; шаг `e2e-live` в verify); `lint`, `arch`, `test`, `e2e` — как в ADR-0002.
- `.env` читает `node --env-file`, без dotenv.

## Последствия

- Инварианты: бандлы не содержат ключей (SPEC §10) — проверка тестом на `dist/`, добавит задача сервера.
- Зависимости: `esbuild` (dev) — в deps.allow.
- Затронутые модули: все; `tsconfig.json`, `scripts/build.mjs`, `package.json` — модуль `root`.
