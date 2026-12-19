# SPEC: CallGrid (Kick to Cancel)

> Техническое ТЗ. Меняет только человек; агенты фиксируют дыры в `ASSUMPTIONS.md`. Источники — `sources/IDEA.md`,
> `sources/DOD.md`, `sources/research/`; заметки исследования — `research/*.md` (ссылки и пометки «проверено/допущение»).
> Решения по противоречиям помечены `⚠ R-<n>` (`CONFLICTS.md`). Приёмка — `ACCEPTANCE.md`, вехи и деление —
> `PHASE0.md`, владельцы путей — `OWNERS`.

## 1. Продукт и рамки

### 1.1 Что делаем

Видеозвонок вместо окна чата. Человек один заходит в настоящую комнату **Jitsi Meet** (Tile View) и пишет в чат
звонка (P1 — говорит) запрос. Модель отвечает на **OpenUI Lang**; каждый компонент ответа подключается к звонку
отдельным участником-плиткой: его «вебкамера» — нарисованный график, карточка, карта. Данные приносят инструменты
**Monid**: они стучатся в Зал ожидания (Lobby) с ценником из бесплатного `inspect`, человек жмёт `Admit`/`Deny`.
Управление — только штатными кнопками Jitsi:

| Действие в Jitsi | Что происходит |
| --- | --- |
| Lobby `Admit` / `Deny` стучащегося инструмента | `Admit` — реальный `run` Monid, инструмент входит плиткой с данными; `Deny` — `$0.00`, run не было |
| `Mute` на плитке `FilterToggle` | `$state` фильтра → false: эксперт замолкает на полуслове, соседние графики пересчитываются без LLM |
| `Mute` на `MonidSwitchboard` | режим `$0-only`: платные инструменты больше не стучатся, TTS выключен |
| `Kick` на карточке/графике | локальный патч `mergeStatements` (`stmt = null`) + `$kicked`: плитка уходит, остальные не переподключаются |
| `Kick` на плитке-инструменте | run останавливается, бейдж фактической стоимости, в Lobby стучится альтернатива (failover) |
| Нативный `Poll` | ответ пишет `$state` (`$vibe`) — карта и маршрут перестраиваются без LLM |
| Чат звонка | новый запрос (новый домен — «перерождение» звонка) или уточнение (патч модели) |
| Реакция 🔥 / приватное сообщение плитке (P1) | `@ToAssistant` этой плитки → патч |
| Ссылка второму человеку | он стучится в Lobby, модератор впускает и может дать ему права модератора (штатно) |

Не «помощник на встрече»: людей на встрече нет, звонок и есть интерфейс (DOD §1, `research/competition.md`).

### 1.2 Хакатон

- Burn The Chat (OpenUI Buildathon), трек **Wildcard** («Playing with Fire», Apple Vision Pro M5) + **Best Use of
  Monid** ($1,500, суммируется). Критерии Wildcard по 1–5: Originality, Real demo (на настоящей штуке, без
  мокапов), Audience reaction («why would you even do that?»). Монид-приз — за показанный в демо Monid
  (`sources/research/README.md` §3, §5.3, §6).
- Подача (люди, PHASE0 §7): build на burnthechat.com (название, одна строка, трек Wildcard, repo, видео ~1 мин на
  YouTube/Loom, флажки Best Use of Monid и Leaderboard), публичный пост в X (`@openuidev`) или LinkedIn (`OpenUI`) со
  ссылкой на build; team lead подаёт, тиммейт указан в описании и посте; проверить статус accepted.
- Конкуренция (2026-12-19): Wildcard 41 проект и быстро растёт; Monid упоминают 29 из 301; Patchbay уже обещает
  «$0-on-empty refunds, auto-failover»; Flock — «компонент = окно ОС»; PyroCam/Cue/Snowball — помощники на встрече.
  Отличаемся: звонок вместо чата, модерация как контролы, Lobby как ценник до списания ⚠ R-23.

### 1.3 Сроки (UTC)

| Точка | Время | Суть |
| --- | --- | --- |
| Старт агентов | 2026-12-19 ~13:00Z | репо создан, `longhaul init` профиль ts |
| Спайки go/no-go | 2026-12-19 16:00Z | S1–S8 (PHASE0 §3), контракт v0 заморожен к 15:00Z |
| **M0** | 2026-12-19 19:00Z | минимальный сквозной путь на реплее в реальном Jitsi |
| **M1** | 2026-12-20 01:00Z | живой сценарий А-лайт: LLM + Monid + Lobby + Mute/Kick + failover |
| **M2** | 2026-12-20 09:00Z | сценарий А полностью, финальные плитки А, голос, cap, e2e-live |
| **M3 / freeze** | 2026-12-20 16:00Z | сценарий Б, Poll, публичный лаунчер на VM, полировка |
| Видео | 2026-12-20 16:00–21:00Z | съёмка и монтаж людьми (запасное окно 2026-12-21 04:00–06:00Z) |
| Багфиксы | до 2026-12-21 02:00Z | только исправления, полный e2e на `main` |
| Подача | 2026-12-21 04:00Z | форма + пост; accepted проверен к 06:00Z |
| **Жёсткий дедлайн** | 2026-12-21 07:59Z | Dec 20, 11:59 PM PT |
| Судейство | до 2026-12-22 07:59Z | ссылка для судей и VM живы, ключи с бюджетом |

Около 43 часов от постановки, включая сон людей. Агенты работают ночью; людям — только ручные задачи PHASE0 §7.

### 1.4 Измеримые критерии (из DOD)

- **K1 Настоящий Jitsi.** Плитки — участники комнаты стокового Jitsi Meet (официальные образы docker-jitsi-meet, меняем
  только `.env`/конфиг); человек управляет только штатным UI. Нет своей страницы «под звонок».
- **K2 Судья сам.** От клика по публичной ссылке до себя в комнате ≤ 15 с без установки; Admit/Mute/Kick работают.
- **K3 Стриминг и hoisting.** Первая плитка входит до конца стрима OpenUI Lang; заголовки и значения дорисовываются
  по чанкам; плитки не появляются все разом после паузы.
- **K4 Реактивность.** Mute/Poll/Kick → соседние плитки пересчитаны локально: в движке событие → новый кадр canvas
  ≤ 150 мс; на экране человека ≤ 300 мс (при сервере рядом с JVB); 0 вызовов LLM, метка `0 LLM tokens`.
- **K5 Честный merge.** Kick или патч не переподключают неизменённые плитки (тот же participant id).
- **K6 Два домена.** Сценарии А и Б в одной комнате; наборы видов плиток различаются минимум на 3 вида.
- **K7 Видимый OpenUI Lang.** На Switchboard во время стрима видны живые строки программы.
- **K8 Monid.** discover по произвольному запросу (не захардкоженный список); в Lobby цены из `inspect`; Deny — $0 и
  нет run; Admit — run; failover; spend cap на сессию и глобальный; `$0-only`; на Switchboard — провайдеры,
  латентность, итог; итог встречи ≤ $0.01 (цель DOD $0.003–0.006).
- **K9 Голос.** Реплика эксперта 2–3 с; Mute обрывает её ≤ 300 мс.
- **K10 Читаемость.** Плитка 640×360: текст ≥ 24 px, главные числа ≥ 72 px, контраст ≥ 7:1; читается в 3×3 на 720p.
- **K11 Без мёртвых пауз.** Admit → плитка в сетке ≤ 2 с; statement дописан → плитка вошла ≤ 2 с; любая пауза > 1 с
  объяснена статусом на Switchboard или плитке.
- **K12 Monid не вытесняет UI.** Постоянная Monid-плитка одна (Switchboard), транзитных — не больше одной одновременно.

### 1.5 Приоритеты и что не делаем

- **P0** (без них не снимаем видео): всё из K1–K12; чат как ввод; сценарии А и Б; публичный лаунчер с лимитами.
- **P1**: голосовой ввод (STT); 🔥 и приватный чат → `@ToAssistant`; уточняющие патчи моделью; авто-решение в
  Lobby по таймауту; тёмная подложка карты; unmute фильтра.
- **P2**: распознавание предмета с камеры, Share Screen; авто-failover по p95.
- **Не делаем**: модификацию кода Jitsi; свой UI поверх звонка; мобильные приложения; запись звонка; хранение
  истории между сессиями; аккаунты; React в рантайме; несколько LLM-провайдеров одновременно.

### 1.6 Термины

- **Brain** — серверная часть: сессии, LLM, OpenUI runtime, Monid, cap (машина `naezo`).
- **Body** — всё, что становится пикселями и звуком в звонке: страница-движок с ботами, плитки, Jitsi, лаунчер
  (машина `unwinned`).
- **Движок (engine)** — веб-страница: боты lib-jitsi-meet + canvas-плитки + аудио. Секретов не содержит.
- **Плитка (tile)** — участник-бот, показывающий один компонент. **Ключ плитки** — стабильный идентификатор (§5.7).
- **Оператор** — служебный бот-модератор, он же плитка `MonidSwitchboard`: лобби, опросы, чат.
- **Способность (capability)** — наш тип данных (`prices`, `opinions`, `weather`, `places`, `search`); под неё на
  каждый запрос discover находит инструменты Monid. **Кандидат** — найденный инструмент со ценой из inspect.
- **Хост-плитка** — плитка программы, которую «становится» впущенный инструмент (§5.7).

## 2. Внешние системы (выжимка `research/`)

### 2.1 Jitsi Meet

- По умолчанию self-hosted **docker-jitsi-meet** с JWT (`ENABLE_AUTH=1`, `AUTH_TYPE=jwt`, `ENABLE_GUESTS=1`,
  `ENABLE_LOBBY=1`, prejoin выключен): dev — локальный docker, прод — почасовая VM ⚠ R-2, R-3. Запасной — JaaS
  (25 MAU, каждый бот — MAU) ⚠ R-26. meet.jit.si — только ручной спайк S1 (модератор обязан войти через Google/GitHub).
- lib-jitsi-meet грузится с сервера Jitsi: `https://<host>/libs/lib-jitsi-meet.min.js`; свои минимальные `.d.ts`
  ⚠ R-24.
- Используемый API: `createLocalTracksFromMediaStreams`, `addTrack`, `setLastN(0)`/`setReceiverConstraints`,
  `joinLobby`, ошибки `membersOnly`/`accessDenied`, `INVITE_MESSAGE_RECEIVED`→`join`, `CONFERENCE_JOINED`,
  `enableLobby`, `LOBBY_USER_JOINED/LEFT`, `TRACK_MUTE_CHANGED(track, actor)`, `KICKED(actor)`,
  `getPolls().createPoll/answerPoll`, `POLL_ANSWER_RECEIVED`, `sendMessage`/`MESSAGE_RECEIVED`,
  `ENDPOINT_MESSAGE_RECEIVED` (реакции), `setDisplayName`. Непроверенное — спайки S1–S4 (`research/jitsi.md`).

### 2.2 Monid

- REST `https://api.monid.ai`, `Authorization: Bearer`; `POST /v1/discover`, `/v1/inspect` (бесплатны), `/v1/run`
  (`maxCost`, sync 200 или async 202 + `GET /v1/runs/{id}`, `POST /v1/runs/{id}/stop`), `GET /v1/wallet/balance`.
  Клиент на `fetch`, SDK нет.
- Цена из inspect: `PER_CALL`/`PER_RESULT`(+`flatFee`)/`PER_UNIT`/`METERED`; факт — `cost.value` в ответе run. Не
  тарифицируются не-2xx, `FAILED`, `STOPPED`, `TIMED_OUT`, `MAX_COST_EXCEEDED`. «$0 на пустом» не подтверждено ⚠ R-5.
- Кредиты: $10 по форме хакатона или $1 с главной ⚠ R-6; budget controls на workspace — страховка.

### 2.3 OpenUI Lang 1.0 и `@openuidev/lang-core`

Используем: стриминговый парсер, runtime без фреймворка (`createRendererRuntime`, store, `subscribe`), `$state` и
биндинги, `Query` с `toolProvider`, встроенные и 2 кастомные функции, `@ToAssistant`, `mergeStatements`,
`generateSystemPrompt` с `ToolSpec`. Не используем `Mutation` ⚠ R-7. Детали и ключи элементов —
`research/openui.md`.

### 2.4 LLM, TTS, STT

- Anthropic `@anthropic-ai/sdk` (ключ у команды); модели — конфиг: `LLM_MODEL_FAST` и `LLM_MODEL_UI`, по умолчанию
  `claude-haiku-5-5` с выключенным мышлением; `claude-sonnet-5-5` (`thinking: between_tools`) для UI, если Haiku не
  проходит S6 ⚠ R-17. Планировщик и извлечение — structured outputs (`output_config.format`), без префилла.
- TTS — инструмент Monid (самый дешёвый «text to speech» из discover) → байты аудио → аудиотрек бота. STT (P1) —
  инструмент Monid «speech to text» по фразам ⚠ R-15. Зрение — P2.

## 3. Архитектура

### 3.1 Процессы и развёртывание

```
   браузер человека (судьи)                         VM (прод) / машина разработчика (dev)
 ┌──────────────────────────┐   HTTPS        ┌──────────────────────────────────────────────────────┐
 │ лаунчер  ── клик ───────────────────────► │ server (Node 24): HTTP + WS                           │
 │ Jitsi Meet UI (сток)     │◄── redirect ── │   ├─ brain: сессия, planner, LLM, OpenUI runtime,     │
 │   Tile View 3×3          │                │   │         Monid, cap, ledger            [naezo]     │
 └──────────┬───────────────┘                │   ├─ launcher: /, /api/sessions, JWT, лимиты,         │
            │ WebRTC/XMPP                    │   │            запуск движка (Playwright) [unwinned]  │
            ▼                                │   └─ WS /ws?session=…  ◄────────────┐                 │
 ┌──────────────────────────┐   WebRTC/XMPP  │ headless Chromium: engine.html     │ протокол §4.2   │
 │ docker-jitsi-meet        │◄───────────────│   ├─ боты lib-jitsi-meet (оператор, плитки, инструм.) │
 │ web, prosody, jicofo, jvb│                │   ├─ canvas-плитки 640×360 → captureStream            │
 │ [unwinned, deploy/]      │                │   └─ аудио: тихие треки, TTS     [unwinned]           │
 └──────────────────────────┘                └──────────────────────────────────────────────────────┘
                                                  ↕ fetch: api.anthropic.com, api.monid.ai (только server)
```

- Один Node-процесс `src/main.ts` собирает модули через порты контракта (§4.3). Движок — отдельная веб-страница,
  общается с сервером только по WS `/ws` (JSON) и `GET /api/audio/<id>`.
- **Где крутится движок** ⚠ R-4: по умолчанию — headless Chromium на той же машине, что сервер (одна страница на
  сессию, все боты внутри неё или в её iframe по итогам S2). Запасной — в браузере судьи: страница-лаунчер
  встраивает Jitsi через IFrame API во весь экран и сама является движком (секретов в ней всё равно нет).
  Режим dev/presenter — движок в видимом окне Chrome разработчика (`ENGINE_MODE=manual`).
- Режим `mirror` движка (`engine.html?mirror=1`) — плитки рисуются сеткой на самой странице, Jitsi не нужен: CI,
  отладка, скриншоты.

### 3.2 Поток данных (сценарий А, цели по времени)

```
t0  чат: «Сравни Sony XM5, AirPods Max и Bose QC Ultra…»  (оператор ловит MESSAGE_RECEIVED → prompt)
t+1 planner (LLM, JSON): mode=new, domain=compare, needs=[prices, opinions:reddit, opinions:youtube, …]
t+2 discover ×N параллельно → кандидаты; inspect каждого → цена, p50, схема входа
t+3 tool.knock ×4: боты стучатся «Reddit · $0.0010 · ~1.2s» (лесенкой по 400 мс); Switchboard: «4 tools waiting»
    человек: Deny $0.08 → ledger $0.00 denied; Admit ×3 → бот входит плиткой Tool «⏳ fetching»;
    brain: run (maxCost) стартует на Admit, параллельно LLM маппит args → вход инструмента
t+5 по первому Admit (или когда решены все стуки, или через 8 с) стартует UI-генерация (LLM stream)
    чанки → парсер → runtime → аллокатор → tile.upsert: плитки входят по мере statement'ов; Switchboard — бегущие строки
    Tool-плитка впущенного инструмента «становится» своей хост-плиткой (tool.bind)
t+12 конец стрима → Query бегут → toolProvider отдаёт результаты run (уже готовые) → извлечение в строки способности
    → графики анимируются к данным; FilterToggle получает speech → TTS → голос 2–3 с
live: Mute/Kick/Poll → событие Body → brain: store/патч → render → diff → tile.upsert/remove (без LLM)
```

### 3.3 Ключевые решения

1. **Плитки рисуются на Canvas 2D**, не DOM: `canvas.captureStream` — единственный надёжный путь в headless без
   `getDisplayMedia` (`research/jitsi.md` §9). Свои рендереры 10 видов, без chart-библиотек.
2. **Runtime OpenUI живёт в brain** (Node), движок «тупой»: получает готовые props плиток. Ключи не уходят в
   браузер; реактивность ≤ 300 мс достигается тем, что сервер и движок на одной машине.
3. **Данные — через `Query` по способностям**, не через `Mutation`: run стартует на Admit, `toolProvider` отдаёт
   результат, когда runtime запускает Query после стрима ⚠ R-7. Способности фиксированы (наши схемы), инструменты
   находит discover на каждый запрос ⚠ R-29.
4. **Впущенный инструмент становится плиткой** (хост-плитка): нет отдельных «плиток-логов» Monid ⚠ R-13.
5. **Kick карточки — локальный патч** `mergeStatements(program, "<stmt> = null")` + `$kicked`; уточнение — патч модели
   в edit mode; новый домен — новая программа. Дифф по ключам плиток.
6. **Один процесс сервера + одна страница-движок на сессию**; Jitsi — сток, конфиг через `.env`.
7. **Ключи только на сервере**; движок и лаунчер секретов не получают; JWT Jitsi короткоживущие и на одну комнату.

### 3.4 Стек и зависимости

Node 24 (TypeScript запускается напрямую, type stripping; только стираемый синтаксис — без `enum` и `namespace`),
браузерные бандлы — esbuild. Профиль ts даёт: typescript, @types/node, eslint, @eslint/js, typescript-eslint,
dependency-cruiser, vitest, @playwright/test, jscpd, knip (ADR-0002).

| Пакет | Зачем | Где | ADR |
| --- | --- | --- | --- |
| `@openuidev/lang-core` | парсер, runtime, `mergeStatements`, `generateSystemPrompt` | brain (prod) | 0005 naezo |
| `zod` | peer lang-core; схемы компонентов | brain (prod) | 0005 |
| `@anthropic-ai/sdk` | LLM: стрим, structured outputs | brain (prod) | 0005 |
| `ws`, `@types/ws` | WS-сервер (в Node есть только клиент) | server (prod/dev) | 0005 |
| `esbuild` | бандлы `engine.js`, `launcher.js`, `robot.js` | build (dev) | 0003 naezo |
| `playwright-core` | headless Chromium для движка на сервере | launcher (prod) | 0006 unwinned |
| `@openuidev/react-lang`, `react` | только если S5 скажет «нет framework-free createLibrary»: скрипт генерации спеки | dev | 0007 naezo, по S5 |

Не зависимости: lib-jitsi-meet (с сервера Jitsi), Monid (fetch), JWT (`node:crypto` HS256/RS256), `.env`
(`node --env-file`), HTTP (`node:http`), шрифт (Inter, OFL, файл в `assets/fonts/`).

### 3.5 Раскладка репо

```
src/contracts/            типы плиток, протокол WS, порты, фикстуры        [contract, naezo]
src/main.ts               сборка сервера из модулей через порты            [root, naezo]
src/modules/server/       HTTP, WS-хаб, реестр сессий, статика, --replay   [server, naezo]
src/modules/brain/        сессия, planner, поток запроса, маппинг событий  [brain, naezo]
src/modules/openui/       библиотека, промпт, runtime-хост, аллокатор      [openui, naezo]
src/modules/llm/          провайдер, планировщик/UI/извлечение, запись     [llm, naezo]
src/modules/monid/        клиент, кандидаты, run, failover, cap, ledger    [monid, naezo]
src/engine.ts             браузерный вход движка (engine + tiles)          [engine, unwinned]
src/modules/engine/       боты, оператор, аудио, протокол, mirror, robot   [engine, unwinned]
src/modules/tiles/        canvas-рендереры, токены, анимации               [tiles, unwinned]
src/modules/launcher/     лаунчер, JWT, лимиты, запуск движка              [launcher, unwinned]
deploy/                   docker-jitsi-meet (.env.example), VM-скрипт      [jitsi, unwinned]
assets/                   шрифты, иконки                                   [tiles, unwinned]
fixtures/llm/, fixtures/monid/   записанные ответы для тестов               [llm, monid, naezo]
spec/                     сгенерированная LibrarySpec                      [openui, naezo]
tests/<модуль>/, e2e/     unit и e2e (e2e — общие, пишут лиды)
```

`src/modules/<m>/` импортирует другой модуль только через `src/contracts/` (depcruise). Браузерные входы
(`src/engine.ts`) и серверный (`src/main.ts`) лежат вне `src/modules/` и связывают модули.

## 4. Контракты

### 4.1 `src/contracts/tiles.ts`

```ts
type TileKind = 'BarChart' | 'LineChart' | 'Donut' | 'Radar' | 'ComparisonCard' | 'MapView' | 'Itinerary'
  | 'FilterToggle' | 'VerdictBanner' | 'MonidSwitchboard' | 'Tool';          // 10 видов из IDEA + служебная Tool
interface TileSpec<K extends TileKind = TileKind> {
  key: string;            // стабильный ключ (§5.7); для инструмента до привязки — `tool:<toolId>`
  kind: K;
  props: TileProps[K];    // уже вычисленные значения; во время стрима — частичные (partial: true)
  partial: boolean;
  displayName: string;    // имя участника в Jitsi (≤ 40 символов)
  role: 'operator' | 'view' | 'tool';
  order: number;          // порядок входа (= порядок в root)
}
interface TileProps {     // все строки — уже на языке показа; числа — сырые, форматирует Body
  BarChart: { title: string; labels: string[]; values: number[]; unit?: string; highlight?: string };
  LineChart: { title: string; labels: string[]; values: number[]; unit?: string; delta?: string };
  Donut: { title: string; labels: string[]; values: number[]; center?: string };
  Radar: { title: string; axes: string[]; series: { name: string; values: number[] }[] };
  ComparisonCard: { id: string; name: string; price?: number; currency?: string; score?: number;
    pros: string[]; cons: string[]; image?: string; badge?: string };
  MapView: { title: string; pins: { name: string; lat: number; lng: number; tag?: string }[]; route?: boolean };
  Itinerary: { title: string; steps: { time: string; title: string; detail?: string }[] };
  FilterToggle: { label: string; on: boolean; source?: string; speech?: string; speaking?: boolean };
  VerdictBanner: { headline: string; value: string; caption?: string };
  MonidSwitchboard: { mode: 'paid' | '$0-only'; capUsd: number; spentUsd: number;
    rows: { tool: string; capability: string; state: ToolState; priceUsd: number; costUsd?: number; ms?: number }[];
    ticker: string[];       // последние ≤ 3 строки программы OpenUI Lang
    llmTokensLastAction: number;  // 0 после локального пересчёта → «0 LLM tokens»
    status: string };       // «4 tools waiting in the lobby», «streaming UI…», «ready»
  Tool: { name: string; capability: string; priceUsd: number; p50Ms?: number; state: ToolState; badge?: string };
}
type ToolState = 'knocking' | 'denied' | 'running' | 'done' | 'empty' | 'failed' | 'stopped' | 'blocked';
```

Изменение типов — ADR naezo и approve лида unwinned (PHASE0 §4). Новое поле — сначала здесь, потом рендерер.

### 4.2 Протокол WS (`src/contracts/protocol.ts`)

Одно соединение движок ↔ сервер на сессию: `wss://<host>/ws?session=<id>&token=<engineToken>`. JSON, поле `t`.

**Brain → Body**

| `t` | Поля | Смысл |
| --- | --- | --- |
| `session.init` | `jitsi {domain, room, libUrl}`, `tokens {operator, view, tool}` (JWT), `limits {fps, width, height}` | движок подключает оператора и пул |
| `tile.upsert` | `TileSpec` | создать плитку (бот входит) или обновить props; идемпотентно, ≤ 10/с на плитку |
| `tile.remove` | `key`, `reason: 'program'\|'kicked'\|'session'`, `farewell?` | плитка показывает «👋» ≤ 600 мс и выходит |
| `tool.knock` | `toolId`, `capability`, `displayName`, `priceUsd`, `p50Ms` | бот-инструмент стучится в Lobby |
| `tool.status` | `toolId`, `state`, `costUsd?`, `rows?`, `ms?`, `badge?` | визуальное состояние Tool-плитки |
| `tool.bind` | `toolId`, `key` | впущенный бот инструмента теперь рисует плитку `key` (имя участника меняется) |
| `tool.leave` | `toolId`, `badge` | бот показывает бейдж («$0.00 · empty») ≤ 2 с и выходит |
| `speak` | `key`, `audioUrl`, `text`, `durationMs` | проиграть реплику в аудиотрек плитки |
| `speak.stop` | `key` | оборвать реплику |
| `poll.open` / `poll.close` | `pollKey`, `question`, `options[]` | оператор создаёт/закрывает нативный опрос |
| `chat.send` | `text` | оператор пишет в чат (подсказки, «cap reached») |
| `session.end` | `reason` | все боты выходят, страница закрывается |

**Body → Brain**

| `t` | Поля | Смысл |
| --- | --- | --- |
| `engine.ready` | `sessionId` | оператор в комнате, лобби включено |
| `human.joined` / `human.left` | `participantId`, `name`, `moderator` | живой человек в комнате |
| `bot.joined` / `bot.left` | `key` или `toolId`, `participantId` | для метрик и проверки «без переподключения» |
| `lobby.admitted` / `lobby.denied` | `toolId`, `by?` | исход стука (у бота: `CONFERENCE_JOINED` / `accessDenied`) |
| `tile.muted` | `key` или `toolId`, `muted`, `by` | remote mute/unmute плитки (`TRACK_MUTE_CHANGED` с актором) |
| `tile.kicked` | `key` или `toolId`, `by` | `KICKED` |
| `poll.answered` | `pollKey`, `option`, `by` | `POLL_ANSWER_RECEIVED` |
| `chat.received` | `text`, `from`, `toKey?` | публичное или приватное (плитке) сообщение |
| `reaction` | `emoji`, `from` | реакции (P1) |
| `utterance` | `audioId` (WAV загружен `POST /api/sessions/:id/utterance`) | фраза человека (P1) |
| `metrics` | `fps`, `cpu?`, `frameMs?`, `lastEventToFrameMs?` | замеры K4/K11 |

Таймстемпы `ts` (мс, `Date.now()`) есть во всех сообщениях — по ним считаются бюджеты §9.

### 4.3 Порты (`src/contracts/ports.ts`) — связывание в `src/main.ts`

- `JitsiAuth { mint(room, role: 'human'|'operator'|'view'|'tool', name): string }` — launcher (unwinned).
- `EngineHost { spawn(sessionId, engineUrl): Promise<void>; kill(sessionId): Promise<void>; capacity(): number }` —
  launcher: Playwright или `manual` (печатает URL).
- `Sessions { create(meta): SessionHandle; get(id); end(id, reason) }` — server/brain (naezo); launcher зовёт
  `create` на `POST /api/sessions`.
- `TileRenderer { draw(ctx, spec, now): void }` и `TileRendererMap` — tiles (unwinned) → engine.
- `Clock`/`Ids` не заводим (YAGNI).

### 4.4 Фикстуры и фейки

- `src/contracts/fixtures/scenario-a.jsonl`, `scenario-b.jsonl` — временные ряды Brain→Body (`{at, msg}`), пишет
  naezo руками в M0, затем перезаписывает из настоящего brain. По ним Body работает без brain: `npm run dev --
  --replay scenario-a`.
- `src/contracts/fixtures/events.jsonl` — типовые события Body→Brain для тестов brain.
- `fixtures/llm/*.jsonl` — `{t, chunk}` записи стримов; `fixtures/monid/*.json` — ответы discover/inspect/run
  (включая пустой и ошибочный). Режимы `--fake-llm`, `--fake-monid` для CI и разработки; в проде запрещены ⚠ R-19.
- Фейк Body для тестов brain — в `tests/brain/` (пишет журнал upsert/remove, подаёт события).
- Robot-модератор (`robot.html`, lib-jitsi-meet) для e2e-live — в модуле engine: Admit/Deny/Mute/Kick/ответ на
  опрос программно.

## 5. Brain (naezo)

### 5.1 Сессия

Состояния: `idle → planning → knocking → generating → live → (planning …) → ended`. Сессия = одна комната Jitsi,
одна программа OpenUI, один ledger, один cap. Завершение: TTL 10 мин (`SESSION_TTL_S`), человек ушёл > 60 с,
исчерпан лимит запросов (8), `session.end` от launcher. Очередь запросов: новый промпт во время `generating`
ставится в очередь (не больше одного), Switchboard показывает «queued».

### 5.2 Planner

Один вызов `LLM_MODEL_FAST` со structured output:

```ts
{ mode: 'new' | 'patch'; domain: 'compare' | 'plan' | 'other'; title: string;
  needs: { capability: Capability; args: object; discover: string; why: string }[];  // ≤ 4
  items?: string[] }   // сущности запроса (товары, места) — канонические id для карточек и args
```

Вход: текст запроса, имена плиток текущей программы, список способностей с описаниями. `discover` — фраза для
поиска в каталоге Monid, пишет модель («reddit search posts comments»). Ошибка/невалидный JSON → один повтор, затем
`chat.send` «не понял, переформулируйте».

### 5.3 Monid: кандидаты, стук, run, failover

- **Кандидаты** на need: `discover(query, limit 8)` → отбросить `metrics.status=outage` и цену > `PER_RUN_MAX_USD`
  ×10 → отсортировать по `score`. Первичный — лучший; альтернативы — следующие 3 (для failover). **Премиальный**:
  если есть кандидат дороже первичного ≥ 10× и выше по score — он тоже стучится (повод для Deny). Всего стуков ≤ 5.
- `inspect` каждого стучащегося (параллельно): цена, p50, схема входа. Цена для ценника: PER_CALL — `amount`;
  PER_RESULT — `amount × limit + flatFee` (limit = 10); PER_UNIT — по оценке длины.
- **Стук**: `tool.knock` с `displayName` = `«<Капабилити-эмодзи> <Короткое имя> · $<цена 4 знака> · ~<p50>s»`.
- **Admit** (`lobby.admitted`): проверка cap (§5.4) → если нельзя: `tool.status blocked`, `tool.leave «blocked by cap
  $0.00»`. Иначе: LLM маппит `need.args` → вход по схеме inspect (structured output) → `run` с `maxCost` = оценка
  ×1.2, `Idempotency-Key` = toolId, `output=inline`. Async → опрос каждые 500 мс. Таймаут `RUN_TIMEOUT_MS` = 8000 →
  `stop` → failover.
- **Извлечение**: `output` (обрезка до 12 КБ) → LLM_MODEL_FAST, structured output по схеме способности (§5.5); строки
  без `evidence` отбрасываются ⚠ R-28. 0 строк → `empty`.
- **Deny** (`lobby.denied`): ledger `$0.00 · denied`, run не было; способность помечена denied (альтернативы не
  стучатся — человек сказал «нет»); UI-генерации её не предлагаем.
- **Failover** (empty / failed / timed out / Kick инструмента): `tool.leave` с бейджем фактической `cost`
  («$0.00 · empty», «$0.0010 · kicked»), следующая альтернатива стучится в Lobby; хост-плитка ждёт снаружи. Нет
  альтернатив → зависимые плитки показывают «no source».
- **Ledger**: `{toolId, provider, endpoint, capability, state, priceUsd, costUsd, ms, rows}` → Switchboard. Итог —
  сумма `costUsd` (только Monid; LLM считаем отдельно в логах).

### 5.4 Spend cap и лимиты

| Параметр (env) | По умолчанию | Смысл |
| --- | --- | --- |
| `SESSION_CAP_USD` | 0.03 | жёсткий потолок Monid на сессию; учитываются `spent + held` |
| `GLOBAL_DAILY_CAP_USD` | 3.00 | на все сессии за сутки UTC; при исчерпании — все сессии в `$0-only` |
| `PER_RUN_MAX_USD` | 0.01 (видео: 0.10) | дороже — Admit приводит к «blocked by cap» |
| `MAX_PROMPTS_PER_SESSION` | 8 | дальше — чат-подсказка «session limit» |
| `MAX_LLM_CALLS_PER_SESSION` | 40 | все вызовы LLM сессии |
| `GLOBAL_DAILY_LLM_CALLS` | 2000 | общий предохранитель |
| budget control Monid workspace | ставит человек, ~$5/сутки | страховка вне кода |

- `$0-only` (Mute на Switchboard или глобальный cap): стучатся только кандидаты с ценой 0; TTS выключен (реплика —
  субтитром); новые run платных уже впущенных инструментов не стартуют. Unmute Switchboard (если cap позволяет) —
  обратно `paid`.
- Перед каждым run: `spent + held + estimate ≤ cap`; после — учёт `cost.value`. Сумма и потолок видны на
  Switchboard всегда.

### 5.5 Библиотека OpenUI (`src/modules/openui/library`, LibrarySpec в `spec/`)

Компоненты (порядок аргументов = порядок ключей, совпадает с `TileProps`):

| Компонент | Сигнатура | Плитка |
| --- | --- | --- |
| `Call` (root) | `Call(tiles: Component[])` | — (раскладка) |
| `BarChart` | `(title, labels, values, unit?, highlight?)` | BarChart |
| `LineChart` | `(title, labels, values, unit?, delta?)` | LineChart (цены, погода °C) |
| `Donut` | `(title, labels, values, center?)` | Donut (бюджет; gauge = одно значение + остаток) |
| `Radar` | `(title, axes, series)` | Radar |
| `ComparisonCard` | `(id, name, price?, score?, pros, cons, image?, badge?, action?)` | ComparisonCard |
| `MapView` | `(title, pins, route?)` | MapView |
| `Itinerary` | `(title, steps)` | Itinerary |
| `FilterToggle` | `(label, on: $binding<boolean>, source?, speech?)` | FilterToggle |
| `VerdictBanner` | `(headline, value, caption?, action?)` | VerdictBanner |
| `Poll` | `(question, options, value: $binding<string>)` | не плитка — нативный опрос Jitsi |

`MonidSwitchboard` и `Tool` в библиотеку не входят — их props собирает brain из ledger и программы.

Кастомные функции (чистые, синхронные):

- `@Rank(prices, opinionSets, excluded) → rows` — сливает `prices.rows` и включённые наборы `opinions.rows` по
  `item`; `score` = среднее `sentiment` включённых наборов (нет данных → 5); убирает `item ∈ excluded`; сортирует
  по `score` убыв., затем `price` возр.; строка `{item, price, score, topComplaint, mentions}`.
- `@Without(rows, field, values) → rows` — строки, у которых `field ∉ values`.

Способности — `ToolSpec` для промпта (имя Query = имя способности):

| Способность | Вход | Выход `rows[]` | Пример discover |
| --- | --- | --- | --- |
| `prices` | `{items: string[]}` | `{item, price, currency, store, evidence}` | «amazon product price search» |
| `opinions` | `{items: string[], source: 'reddit'\|'youtube'\|'web'}` | `{item, sentiment 0–10, mentions, topComplaint, evidence}` | «reddit search posts comments» |
| `weather` | `{city, days}` | `{day, tMax, tMin, summary, evidence}` | «weather forecast city» |
| `places` | `{city, kinds: string[]}` | `{name, kind, lat, lng, rating, price, evidence}` | «google maps places search» |
| `search` | `{q}` | `{title, snippet, url}` | «web search» |

### 5.6 Промпт UI-генерации

`generateSystemPrompt({library, promptOptions: {tools: capabilities, toolCalls: true, bindings: true,
editMode: <patch>, additionalRules, examples}})`, кэшируется (prompt caching). Правила (`additionalRules`):

1. Первая строка — `root = Call([...])` со всеми плитками по именам (hoisting); не больше 7 плиток.
2. Каждая плитка — отдельный именованный statement; по одной `ComparisonCard` на сущность, `id` = канонический id из
   planner.
3. Данные — только через `Query` объявленных способностей с переданными args; числа цен и оценок не выдумывать.
4. На каждый `opinions`-Query — `FilterToggle` с `$`-переменной, и эта переменная гейтит набор в `@Rank`.
5. Для сравнения: `$kicked = []`, `board = @Rank(...)`, графики и вердикт — от `board`.
6. Для плана (места/дни): `Poll` из 3 вариантов с `$vibe`, `@Filter(places.rows, "kind", "==", $vibe)`.
7. `speech` у FilterToggle — короткая фраза ≤ 60 символов из данных (`@First(reddit.rows).topComplaint`).
8. Без прозы, только программа.

Примеры (`examples`): по одной программе на домен compare и plan (≈ 25 строк каждая), проверены парсером в тестах.
Вход пользователя: запрос, `items`, список впущенных/ожидающих способностей с args. Edit mode: текущая программа +
запрос → патч.

Фрагмент примера compare:

```
root = Call([bars, sony, airpods, bose, reddit_toggle, verdict])
$kicked = []
$reddit = true
items = ["Sony XM5", "AirPods Max", "Bose QC Ultra"]
prices = Query("prices", {items: items}, {rows: []})
reddit = Query("opinions", {items: items, source: "reddit"}, {rows: []})
board = @Rank(prices.rows, [$reddit ? reddit.rows : []], $kicked)
bars = BarChart("Value score", board.item, board.score, "/10", @First(board).item)
sony = ComparisonCard("Sony XM5", "Sony XM5", @First(@Filter(board, "item", "==", "Sony XM5")).price, …)
reddit_toggle = FilterToggle("Reddit complaints", $reddit, "reddit", @First(reddit.rows).topComplaint)
verdict = VerdictBanner(@First(board).item + " wins", "$" + @Round(@Max(board.price) - @Min(board.price)), "saved vs priciest")
```

### 5.7 Runtime-хост и аллокатор плиток

- **Цикл**: `createRendererRuntime({library, toolProvider, callbacks})`; на каждый чанк — `render(text, true)`,
  в конце — `render(text, false)`; `subscribe` → перерисовка при изменении store/Query. После каждого render —
  аллокатор.
- **Плитки** = элементы массива `root`-`Call` (после вычисления). **Ключ** = `props.id ?? statementId ??
  componentId` (componentId сдвигается при выпадении соседа — только как последний вариант). `Poll` из массива →
  `poll.open` (один на программу).
- **Дифф** по ключам: новый ключ → `tile.upsert` (бот входит); пропавший → `tile.remove`; изменившиеся props
  (глубокое сравнение) → `tile.upsert`. Неизменённые — ничего (K5). Частичные props во время стрима — `partial: true`,
  троттлинг 100 мс на плитку.
- **Лимит**: > 7 плиток — лишние не входят, предупреждение в лог (и в ASSUMPTIONS при частых случаях).
- **Хост-плитка** способности: для каждого Query выбрать первую по порядку плитку, чьи props зависят от него
  (транзитивно через statement'ы), с приоритетом видов: `opinions` → FilterToggle, затем Radar; `prices` → BarChart,
  LineChart; `weather` → LineChart; `places` → MapView, Itinerary. ComparisonCard и VerdictBanner хостами не бывают.
  Хост-плитка не входит напрямую: её «вносит» впущенный инструмент (`tool.bind`), до Admit она снаружи. Если
  хоста нет — инструмент после `done` уходит (`tool.leave «✓ 12 rows»`) — транзитная плитка, ≤ 1 одновременно на
  экране; остальные такие уходят сразу после Admit с тем же бейджем ⚠ R-13.
- **Host patches** (без LLM): Kick плитки программы → `mergeStatements(program, "<statementId> = null")`; если это
  ComparisonCard — ещё `store.set("$kicked", [...$kicked, id])`. Новая программа сохраняется, Switchboard показывает
  строку патча в тикере.
- **Биндинги**: Mute/unmute FilterToggle → `store.set(<$var из prop on>, !muted)`; ответ опроса → `store.set(<$var
  из Poll.value>, option)`. После локального изменения `llmTokensLastAction = 0`.
- **Патч модели** (edit mode): во время стрима рендерим `program + "\n" + patchSoFar` (последнее определение
  побеждает, language.md §2.4), по концу — `mergeStatements(program, patch)`.
- **Новый домен**: новая программа целиком; старые плитки уходят с `farewell`, Query новой программы — заново.
- **toolProvider**: `{prices: args => capabilityResult('prices', args), …}` — ждёт впущенный инструмент способности
  (run уже идёт или готов); denied/нет кандидатов → бросает `Error('denied')` (Query остаётся на defaults).
- **Тикер**: последние 3 непустые строки текста программы во время стрима; после — строка последнего патча/события.

### 5.8 События Jitsi → программа

| Событие | Цель | Действие brain |
| --- | --- | --- |
| `lobby.admitted` | инструмент | §5.3 run; `tile.upsert` Tool «⏳»; позже `tool.bind` к хост-плитке |
| `lobby.denied` | инструмент | ledger denied, способность denied |
| `tile.muted` | FilterToggle | биндинг → false; `speak.stop` |
| `tile.muted` | Switchboard | `$0-only` вкл/выкл |
| `tile.muted` | прочие | нет действия (Jitsi сам показывает иконку) |
| `tile.kicked` | ComparisonCard / плитка программы без хоста | host patch `= null` (+`$kicked`) |
| `tile.kicked` | хост-плитка / Tool | `stop` run, ledger факт, failover (§5.3); statement не удаляем — плитка вернётся с альтернативой |
| `tile.kicked` | Switchboard | оператор перезаходит через 2 с, в чат: «the accountant always comes back» |
| `poll.answered` | Poll | биндинг → вариант (последний ответ побеждает) |
| `chat.received` публичное | — | запрос → planner (`new` или `patch`) |
| `chat.received` приватное `toKey` | плитка | P1: если у плитки `action` — `triggerAction` → `@ToAssistant`; иначе «on»/«off» для FilterToggle ⚠ R-9 |
| `reaction` 🔥 | — | P1: `action` VerdictBanner (`@ToAssistant`) → патч |
| `utterance` | — | P1: STT → как `chat.received` |
| `human.left` > 60 с | — | `session.end` |

### 5.9 Голос

- **TTS**: при первом FilterToggle в сессии — `discover("text to speech")` → самый дешёвый `PER_UNIT`/`PER_CALL` с
  `status != outage` → `inspect`. Реплика: `speech` ≤ 60 символов → run → аудио (inline/ссылка) → кэш в памяти
  сервера → `speak {audioUrl: /api/audio/<id>, durationMs}`. Длительность > 3,5 с — режем на сервере не будем: текст
  укорачиваем до 50 символов и повторяем один раз. TTS — без стука в Lobby, в ledger отдельной строкой ⚠ R-14; в
  `$0-only` — без голоса, субтитр.
- **STT (P1)**: оператор принимает аудио человека (аудио не отключаем), простая VAD по энергии, фраза 1–10 с →
  WAV → `POST /api/sessions/:id/utterance` → инструмент Monid «speech to text» (кандидат выбирается раз на сессию) →
  текст → как чат. Фразы < 3 слов игнорируются.

## 6. Body (unwinned)

### 6.1 Движок (`engine.html` + `src/engine.ts`)

- Подключается по WS, получает `session.init`, грузит lib-jitsi-meet с сервера Jitsi, `JitsiMeetJS.init` один раз.
- **Боты** (схема по S2: один realm / iframe на бота / страница на бота): каждый — `JitsiConnection` +
  `JitsiConference`, `setLastN(0)`, без P2P; видео — `canvas.captureStream(15)` 640×360 без simulcast; аудио — тихий
  трек (осциллятор с gain 0) или TTS; `setDisplayName`.
- **Роли**: оператор — JWT модератора, входит первым, `enableLobby()`; view — обход лобби (способ — S3: JWT
  модератора, пароль комнаты или whitelist) ⚠ R-8; tool — гостевой JWT, стучится `joinLobby(displayName)`.
- **Пул**: при `session.init` поднять `JitsiConnection` для 8 view-ботов заранее (без входа в конференцию), чтобы
  вход плитки занимал ≤ 1 с.
- **События** → протокол §4.2 (`TRACK_MUTE_CHANGED` с актором ≠ null → `tile.muted`; `KICKED` → `tile.kicked`;
  стучащийся: `CONFERENCE_JOINED` → `lobby.admitted`, `accessDenied` → `lobby.denied`).
- **Цикл кадра**: `setInterval` 1000/15 мс (не rAF — фон); каждая плитка рисуется, если изменились props или идёт
  анимация. Замер `lastEventToFrameMs` → `metrics`.
- **mirror**: `?mirror=1` — canvases сеткой на странице, Jitsi не трогаем (CI, отладка).
- **Robot-модератор** (`robot.html`): lib-jitsi-meet-модератор для e2e-live — Admit/Deny/Mute/Kick/ответ на опрос по
  команде из теста.

### 6.2 Оператор (он же Switchboard)

`enableLobby`; при необходимости пароль комнаты (S3); приветствие в чат: «Type what you want to compare or plan.
Admit or deny tools in the lobby. Mute a filter, kick a card.»; ловит `MESSAGE_RECEIVED` (публичный и приватный),
реакции, `poll.open` → `getPolls().createPoll`, `POLL_ANSWER_RECEIVED` → `poll.answered`; `human.joined/left` по
`USER_JOINED/LEFT` (не боты — по отсутствию нашего префикса в JWT-контексте/имени). Фолбэк опроса — S4 ⚠ R-10.

### 6.3 Плитки (`src/modules/tiles`)

- Canvas 640×360 (S8 может поднять до 960×540), безопасная зона 24 px, тёмный фон `#0B0F1A`, акценты: лидер
  `#22E39B`, аутсайдер `#FF5370`, нейтральный `#8BA4FF`, текст `#F5F7FF`. Шрифт Inter (OFL) из `assets/fonts/`,
  загрузка через `FontFace` до первого кадра. Минимум текста 24 px, главные числа ≥ 72 px, ≤ 12 слов на плитке.
- Анимации: твины 250–400 мс (ease-out) для чисел, высот, порядка баров (перестановка с плавным сдвигом), колец,
  тумблеров; вход плитки — «рамка рисуется + заголовок печатается» 500 мс; выход — «👋» 600 мс; `partial` —
  скелетон с пульсом.
- Общий каркас: заголовок сверху, тело, нижняя строка (источник/статус). Каталог — §7.

### 6.4 Аудио

`speak` → `fetch(audioUrl)` → `decodeAudioData` → `AudioBufferSourceNode` → `MediaStreamDestination` (тот же трек
бота, что тихий) → волна на FilterToggle из `AnalyserNode`. Remote mute → lib-jitsi-meet глушит трек, движок
дополнительно `source.stop()` (обрыв «на полуслове»). `speak.stop` — то же.

### 6.5 Лаунчер (`src/modules/launcher`)

- `GET /` — одна страница: заголовок, одна строка, кнопка «Start my call», 3 строки «что делать», ссылка на видео.
  Без слов meeting/assistant/copilot (AC-3).
- `POST /api/sessions` → лимиты (одновременных `MAX_SESSIONS`=2, с IP 3/час) → `Sessions.create` → комната
  `cg-<6 символов>` → `EngineHost.spawn` → ждать `engine.ready` (≤ 6 с) → `{url}`: `https://<jitsi>/<room>?jwt=<human>
  #config.prejoinConfig.enabled=false`. Занято — страница «все комнаты заняты, повтор через N с» с автоповтором.
- `JitsiAuth.mint` — HS256 (`node:crypto`), `aud/iss = JWT_APP_ID`, `sub = JITSI_DOMAIN`, `room`, `exp` 15 мин,
  `context.user {name, moderator}`; для JaaS — RS256 с ключом JaaS (тот же интерфейс).
- `EngineHost` (Playwright): один тёплый Chromium на процесс (`--autoplay-policy=no-user-gesture-required`,
  `--disable-background-timer-throttling`, `--disable-renderer-backgrounding`,
  `--disable-backgrounding-occluded-windows`, `--use-fake-ui-for-media-stream`), на сессию — новый context + страница
  `engine.html?session=…&token=…`; kill по `session.end`/TTL. Режим `manual` — печатает URL.

### 6.6 Jitsi: dev и прод (`deploy/`)

- `deploy/jitsi/`: `.env.example` для docker-jitsi-meet (стоковые образы, тег закреплён), `ENABLE_AUTH=1`,
  `AUTH_TYPE=jwt`, `JWT_APP_ID=callgrid`, `ENABLE_GUESTS=1`, `ENABLE_LOBBY=1`, prejoin off, P2P off, `PUBLIC_URL`;
  `scripts/jitsi-dev.sh` поднимает локально (http://localhost:8000).
- `deploy/vm/setup.sh` (идемпотентный, запускает человек на новой VM): docker, compose Jitsi + контейнер приложения
  (Node 24 + Chromium Playwright), Let's Encrypt, `.env` из шаблона, smoke-проверка. Командный VPS не используем ⚠ R-3.
- Tile View: если не включается сам при ≥ 3 участниках — конфиг/подсказка человеку (S3) ⚠ R-11.

## 7. Каталог плиток

| # | Вид | Что видно | Данные | Mute | Kick | Домен |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | `BarChart` | ≤ 6 светящихся баров, значения на барах, лидер подсвечен, плавная пересортировка | `board`/`prices` | — | удалить statement | А |
| 2 | `LineChart` | линия с градиентом, точка-последнее, бейдж дельты; погода — °C по дням | `prices`/`weather` | — | удалить | Б (А опц.) |
| 3 | `Donut` | кольцо сегментов, большое число в центре; gauge 0–100 | литералы/`board` | — | удалить | Б |
| 4 | `Radar` | 3–6 осей, ≤ 3 серии, морфинг | `opinions` | — | удалить | А |
| 5 | `ComparisonCard` | имя, цена крупно, кольцо оценки, 2 плюса/2 минуса чипами, бейдж TOP/OUT, фото (если есть) | `board` | — | `$kicked` + удалить | А |
| 6 | `MapView` | тёмная стилизованная карта (P1 — тайлы CARTO dark), горящие пины, маршрут | `places` | — | удалить | Б |
| 7 | `Itinerary` | ≤ 5 шагов вертикальным таймлайном | `places`/литералы | — | удалить | Б |
| 8 | `FilterToggle` | огромный тумблер ON/OFF, источник, живая волна голоса, субтитр | `opinions` | `$var` = false, голос обрывается | failover источника | А |
| 9 | `VerdictBanner` | гигантское число («$251»), заголовок-победитель, подпись | `board` | — | удалить | А, Б |
| 10 | `MonidSwitchboard` | строки инструментов (имя, цена, мс, состояние), итог `$0.0049`, полоска cap, режим PAID/$0-ONLY, «0 LLM tokens», тикер OpenUI Lang | ledger, программа | `$0-only` | перезаход | всегда |
| — | `Tool` | имя инструмента, цена, p50, спиннер/бейдж состояния | ledger | — | failover | служебная |

## 8. Сценарии

### 8.1 Сценарий А — покупка (видео 0:00–0:35)

1. Человек в комнате один (оператор-Switchboard уже на плитке: «Type what you want…»). Пишет в чат: «Compare Sony
   XM5, AirPods Max and Bose QC Ultra: live prices and top Reddit/YouTube complaints».
2. ≤ 3 с: в Lobby 4–5 стуков с ценами из inspect (например prices, opinions:reddit, opinions:youtube и премиальный
   отзывный инструмент). Switchboard: «4 tools waiting · $0.0000».
3. Deny на дорогом → бейдж `$0.00 · denied` в ledger. Admit на трёх → каждый входит плиткой Tool «⏳», run стартует.
4. Стрим UI: плитки входят по одной по мере statement'ов: BarChart (скелетон, заголовок печатается), три
   ComparisonCard, Radar или вторая FilterToggle, VerdictBanner; Tool-плитки «становятся» BarChart и FilterToggle
   (`tool.bind`). Тикер Switchboard бежит строками программы.
5. Конец стрима → данные: бары растут, кольца заполняются, вердикт «Sony XM5 wins · $251». FilterToggle: Reddit
   вслух 2–3 с: «The headband cracks after a year!».
6. Mute на FilterToggle Reddit → голос обрывается, тумблер гаснет, бары и вердикт пересчитываются (≤ 300 мс, «0 LLM
   tokens»).
7. Kick карточки AirPods Max → плитка уходит, бары масштабируются, вердикт обновляется; остальные не мигают.
8. Failover: Kick медленного/пустого инструмента (или он сам вернул пусто) → бейдж фактической стоимости, уходит;
   в Lobby стучится альтернатива → Admit → плитка возвращается с данными.

### 8.2 Сценарий Б — перерождение (видео 0:35–0:52)

1. Чат: «Enough headphones — plan 3 days in Lisbon under $1,200 with live weather and ideas».
2. planner: `mode=new`, `domain=plan`, needs: weather, places. Стуки → Admit.
3. Старые плитки прощаются и выходят; входят MapView (пины Лиссабона), Donut (бюджет), LineChart (погода по дням),
   Itinerary; оператор публикует нативный Poll «Food / Museums / Nightlife».
4. Ответ Nightlife → `$vibe` → пины и маршрут перестраиваются локально.
5. Финал (0:52–1:00): крупно Switchboard: «6 live tools · 1 denied · 1 failover · Monid total $0.00xx · 0 chat
   bubbles» и ссылка для судей.

## 9. Бюджеты задержек

| Отрезок | Бюджет | Как держим | Где мерим |
| --- | --- | --- | --- |
| Клик в лаунчере → человек в комнате | ≤ 15 с | тёплый Chromium, оператор входит параллельно редиректу, prejoin off | e2e-live AC-5, вручную |
| Запрос → первые стуки в Lobby | ≤ 3 с | planner на Haiku, discover/inspect параллельно | лог `ts` |
| Admit → плитка видна | ≤ 2 с | бот уже соединён (стучался), трек готов заранее | e2e-live AC-20 |
| Первый Admit → первый чанк UI | ≤ 3 с | UI-генерация стартует на первом Admit, кэш промпта | лог |
| Statement дописан → плитка в сетке | ≤ 2 с | пул соединений view-ботов | e2e-live |
| Mute/Kick/Poll → кадр canvas | ≤ 150 мс | runtime в brain рядом, дифф только изменённого, кадр по событию | `metrics.lastEventToFrameMs` |
| Mute/Kick/Poll → экран человека | ≤ 300 мс | плюс JVB/кодек ~150 мс | вручную на VM ⚠ R-21 |
| Реплика эксперта | 2–3 с | ≤ 60 символов, обрезка | unit (длительность аудио) |
| Mute → голос оборван | ≤ 300 мс | `source.stop()` на событие | e2e-live |
| Run инструмента | ≤ 8 с, иначе failover | `RUN_TIMEOUT_MS` | ledger |

Любая пауза > 1 с сопровождается статусом (Switchboard `status`, Tool-плитка, скелетоны) — K11.

## 10. Ключи и публичный репо

- Репо публичное. Секреты только в `.env` (в `.gitignore`): `ANTHROPIC_API_KEY`, `MONID_API_KEY`,
  `JWT_APP_SECRET` (или ключ JaaS), `ENGINE_TOKEN_SECRET`. `.env.example` — только имена. В CI секретов нет
  (`--fake-llm`, `--fake-monid`).
- Ключи читает только сервер; движок, лаунчер, робот и бандлы их не получают (тест сканирует `dist/` на `sk-ant-`,
  `monid_live_`, значения из `.env`). Логи редактируют заголовки `Authorization`.
- JWT Jitsi: на одну комнату, `exp` 15 мин; токен движка на WS — HMAC от id сессии, живёт до конца сессии.
- `gitleaks` в CI (профиль), `DO_NOT_TRACK=1` (телеметрия lang-core) в CI и `.env.example`.
- Записанные фикстуры Monid чистятся от лишнего (только нужные поля), без ключей и заголовков.
- В проде флаги `--replay`, `--fake-*` запрещены (сервер падает при старте, если `NODE_ENV=production`) ⚠ R-19.

## 11. Тесты

- **unit (vitest)**: brain — аллокатор, дифф, хост-плитки, host patches, биндинги, cap, failover на фикстурах,
  planner/извлечение на записях; openui — примеры промпта валидны парсером, `@Rank/@Without`; tiles — минимальные
  размеры текста, твины, хэши кадров по фикстурам; launcher — JWT, лимиты; engine — маппинг событий lib-jitsi-meet
  (на фейковом объекте конференции).
- **e2e (CI, Playwright)**: сервер `--replay`/`--fake-*` + движок `mirror` — плитки появляются по фикстуре, события
  из теста меняют кадры, задержка событие→кадр. Файлы `e2e/ac-<n>.spec.ts`.
- **e2e-live** (локально, шаг verify с `needs_env = "JITSI_URL"`): реальный Jitsi (локальный docker или VM),
  движок headless, robot-модератор; проверяет Lobby, Mute, Kick, Poll, «без переподключения».
- **Ручные** — люди по ACCEPTANCE (UI-клики в настоящем Jitsi, читаемость в 720p, телефон, видео).

## 12. Спайки

S0–S8 с критериями «работает / не работает» и запасными планами — PHASE0 §3. Итоги — ADR и
`docs/architecture/contracts/{jitsi,lang-core,llm,monid}.md`.

## 13. Видео и подача

Раскадровка — `sources/IDEA.md` §7 (60 с): хук 0:00–0:04 (видно адресную строку и интерфейс Jitsi), Lobby 0:04–0:11,
взрыв плиток 0:11–0:22, Mute/Kick/failover 0:22–0:35, сценарий Б 0:35–0:52, Switchboard 0:52–1:00. Записывается с
видимым окном Jitsi на домене VM; движок на сервере. Длительность 55–65 с, без интро, крупные зумы кликов. Подача —
PHASE0 §7.

## 14. Вне скоупа

Распознавание предмета с камеры и Share Screen (P2, только после freeze-кандидата); изменения кода Jitsi; свои
панели поверх звонка; аккаунты и история; мобильные клиенты; запись звонков; второй LLM-провайдер (только если
Anthropic недоступен ⚠ R-17); локализация интерфейса плиток (английский — для судей).

## 15. Риски

Сводка и решения по умолчанию — `CONFLICTS.md` (R-1…R-30). Топ: S1/S2 (боты-плитки в headless), S3 (лобби и обход),
VM и деньги (R-3), скорость LLM (R-17), «$0 на пустом» (R-5).
