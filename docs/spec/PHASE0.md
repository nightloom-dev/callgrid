# Фаза 0 и план до дедлайна: CallGrid

> **Изменение 2026-12-19 13:30Z: всё делает одна машина `naezo`.** unwinned в проекте не участвует. Где в ТЗ
> написано `unwinned` — читать `naezo`: модули engine, tiles, launcher, jitsi, задачи U*, спайки S0–S4 и S8, ручная
> работа (docker, VM и домен, ручные проверки UI, запись экрана). `OWNERS` — одна машина, approve контракта соседом
> не нужен. Monid — один аккаунт naezo (dev и prod), spend cap обязателен. Объём ≈ 67 агент-часов на одного лида:
> критический путь — сторона Jitsi (S0–S3) первой, P2 не делаем, P1 — только после P0 своей вехи; не успеваем к
> вехе — режем по запасным планам PHASE0/CONFLICTS, freeze 2026-12-20 16:00Z не двигаем.

Задание лидам `naezo` и `unwinned` от людей. ТЗ: `SPEC.md` (читать `BRIEF.md`, дальше разделы по `INDEX.md`),
приёмка — `ACCEPTANCE.md`, противоречия и решения по умолчанию — `CONFLICTS.md`. Режим хакатона: `gates = false`,
`verify = "ci"`. **Ничего не ждать: нужен человек или сосед — задача в `blocked` с сообщением, работа дальше против
фейка.** Время везде UTC. Сейчас 2026-12-19 ~12:10Z, жёсткий дедлайн 2026-12-21 07:59Z.

## 1. Модули и OWNERS

```
root      naezo     tsconfig.json eslint.config.js vitest.config.ts playwright.config.ts .longhaul/verify.toml .github/ src/main.ts scripts/build.mjs README.md
contract  naezo     src/contracts/
server    naezo     src/modules/server/ tests/server/
brain     naezo     src/modules/brain/ tests/brain/
openui    naezo     src/modules/openui/ tests/openui/ spec/
llm       naezo     src/modules/llm/ tests/llm/ fixtures/llm/ scripts/record.ts
monid     naezo     src/modules/monid/ tests/monid/ fixtures/monid/
engine    unwinned  src/modules/engine/ tests/engine/ src/engine.ts
tiles     unwinned  src/modules/tiles/ tests/tiles/ assets/
launcher  unwinned  src/modules/launcher/ tests/launcher/
jitsi     unwinned  deploy/ scripts/jitsi-dev.sh
```

Пути не вкладываются; `scripts/` содержит файлы Longhaul, поэтому наши скрипты — пофайлово. Общие (не в OWNERS):
`package.json`, `package-lock.json` (зависимость добавляет лид своей машины вместе с ADR и строкой
`docs/architecture/deps.allow`; npm-скрипты `dev`, `build`, `record`, `jitsi:dev`, `e2e:live` заводит naezo в N1),
`e2e/` (каждый лид пишет спеки своих AC, §6), `docs/`, `.env.example`, `.gitignore`.

ADR: naezo — нечётные с 0003 (0003 раскладка и сборка, 0005 зависимости brain, 0007 генерация LibrarySpec — только
если S5 потребует `react-lang`); unwinned — чётные с 0004 (0004 Jitsi и схема ботов по S0–S4, 0006 `playwright-core`
и лаунчер, 0008 запасной режим движка в браузере — если понадобится).

## 2. Деление работы 50/50

Разрез: **naezo — «мозг»** (решает: текст, данные, деньги): сервер, сессии, LLM, OpenUI runtime и аллокатор, Monid,
cap. **unwinned — «тело»** (показывает и связывает): Jitsi, боты, canvas-плитки, звук, лаунчер, VM. Стык узкий:
`TileSpec` + протокол WS + 3 порта (SPEC §4). Почему так, а не «OpenUI против Jitsi» буквально: runtime OpenUI
остаётся на сервере (реактивность ≤ 300 мс и ключи), а рендереры плиток зависят только от `TileProps` и уходят
«телу» — это ~8 ач, которые и выравнивают половины. Оба стартуют на фейках (§5).

Оценка — агент-часы (ач): сессии воркеров с ревью, без работы лида.

| # | Кусок | Модуль | Веха | ач |
| --- | --- | --- | --- | --- |
| N1 | Скелет: раскладка SPEC §3.5, `scripts/build.mjs` (esbuild), npm-скрипты, `verify.toml` (`gates=false`, build = `tsc` + esbuild, шаг `e2e-live` с `needs_env="JITSI_URL"`), CI env `DO_NOT_TRACK=1`, `.env.example`, ADR-0003 | root | M0 | 2 |
| N2 | Контракт v0 (SPEC §4.1–4.3), фикстуры `scenario-a/b.jsonl`, `events.jsonl`; server: HTTP + WS-хаб, статика, `--replay`; ADR-0005 | contract, server | M0 | 2,5 |
| N3 | Спайки S5, S6, S7; заметки `docs/architecture/contracts/{lang-core,llm,monid}.md`; записи `fixtures/monid/`, `fixtures/llm/probe.jsonl` | openui, llm, monid | M0 | 3 |
| N4 | Runtime-хост ядро (SPEC §5.7): стрим-цикл, аллокатор, ключи, дифф, биндинг Mute, host patch Kick, тикер; минимальный поток сессии на `--fake-llm --fake-monid` (1 стук → Admit → стрим) | openui, brain | M0 | 3,5 |
| N5 | Библиотека §5.5 (компоненты, `@Rank`, `@Without`, ToolSpec способностей), промпт §5.6 + 2 примера, `spec/` | openui | M1 | 3 |
| N6 | LLM: провайдер (стрим, structured outputs), planner §5.2, UI new/edit, маппинг args, извлечение; `scripts/record.ts` | llm | M1 | 3 |
| N7 | Monid §5.3: клиент, кандидаты, стуки, run на Admit, извлечение в строки, failover, ledger | monid | M1 | 4 |
| N8 | Поток сессии §5.1, §5.8: состояния, planner → стуки → UI → live, маппинг событий, очередь, TTL; реестр сессий, порт `Sessions` | brain, server | M1 | 3,5 |
| N9 | Runtime продвинутое: хост-плитки и `tool.bind`, Poll-биндинг, стрим патча, новый домен, props Switchboard | openui | M2 | 2 |
| N10 | Cap и лимиты §5.4, `$0-only` | monid, brain | M2 | 1,5 |
| N11 | Голос §5.9: TTS (кандидат, кэш, `/api/audio`); STT (P1) | brain, monid | M2 | 2 |
| N12 | Доводка сценария А (M2) и Б (M3) с живой LLM, перезапись фикстур; 🔥 → `@ToAssistant` (P1) | openui, llm | M2–M3 | 3 |
| U1 | Jitsi dev-стенд S0: `deploy/jitsi/.env.example`, `scripts/jitsi-dev.sh`, `JitsiAuth.mint` (HS256); ADR-0004 (черновик) | jitsi, launcher | M0 | 2 |
| U2 | Спайки S1–S4, S8: пробная страница, `docs/architecture/contracts/jitsi.md`, выбор схемы ботов и обхода лобби | engine | M0 | 3,5 |
| U3 | Движок ядро §6.1: WS, оператор (лобби, чат), view-боты, tool-боты (стук и исходы), события mute/kick, тихий аудио, generic-рендерер плиток, `mirror` | engine | M0 | 4 |
| U4 | Движок полностью: пул соединений, `tool.bind`, переподключение, `metrics`, robot-модератор | engine | M1 | 2,5 |
| U5 | Оператор: опросы, приватный чат, реакции, human join/left §6.2 | engine | M1 | 1,5 |
| U6 | Каркас плиток §6.3: токены, шрифт, твины, вход/выход, скелетоны, подгонка текста; Tool и Switchboard | tiles | M1 | 3 |
| U7 | Плитки А: BarChart, ComparisonCard, FilterToggle (+волна), VerdictBanner, Radar | tiles | M1–M2 | 4,5 |
| U8 | Аудио §6.4: TTS в трек, обрыв, волна; захват фраз (P1) | engine | M2 | 2 |
| U9 | Лаунчер §6.5: страница, `/api/sessions`, лимиты, очередь, `EngineHost` (Playwright); ADR-0006 | launcher | M2 | 3 |
| U10 | e2e-live на robot-модераторе: Lobby, Mute, Kick, Poll, «без переподключения», задержки | engine | M2 | 2 |
| U11 | Плитки Б: LineChart, Donut, MapView (стилизованная, P1 — тайлы), Itinerary | tiles | M2–M3 | 3,5 |
| U12 | Прод: `deploy/vm/setup.sh`, compose Jitsi + приложение с Chromium, TLS, smoke; сопровождение H5 | jitsi | M3 | 2,5 |

| Половина | M0 | M1 | M2 | M3 | Итого |
| --- | --- | --- | --- | --- | --- |
| naezo: root, contract, server, brain, openui, llm, monid | 11 | 13,5 | 7 | 1,5 | **33** |
| unwinned: engine, tiles, launcher, jitsi | 9,5 | 9,5 | 10,5 | 4,5 | **34** |

Ёмкость: окно M0–M3 ≈ 27 ч, лид + до 3 воркеров; 33–34 ач ≈ 1,3 воркера в среднем. Узкое место — M1 у naezo
(13,5 ач за 6 ч): при отставании режем в M2 edit mode (N6), премиального кандидата и альтернативы (N7). У unwinned
пик в M2 (лаунчер + e2e-live + плитки).

## 3. Спайки (первые 2–3 часа, go/no-go 2026-12-19 16:00Z)

| Спайк | Кто, когда | Работает, если | Не работает → запасной план (смысл DOD сохраняем) |
| --- | --- | --- | --- |
| **S0** Jitsi dev | unwinned, 13:00–14:00 | `scripts/jitsi-dev.sh` поднимает docker-jitsi-meet локально; человек входит по JWT модератора, лобби включается | нет докера (H4) → S1 на meet.jit.si (человек логинится модератором); S3/S4 — на VM, как только она есть, или JaaS dev |
| **S1** canvas = камера | unwinned, 13:30–15:00 | бот из headless Chromium публикует canvas 640×360@15 со счётчиком; человек в Tile View видит ≥ 10 к/с 60 с подряд, страница движка не в фокусе | headful Chromium под Xvfb на сервере; для видео — движок в видимом окне; для судей — движок в браузере судьи (IFrame API) |
| **S2** 8 ботов из одного движка | unwinned, 14:00–15:30 | 8 ботов в одном realm: 8 плиток, разные participant id, все живые; Chromium ≤ 2 ядер, ≤ 1,5 ГБ | iframe на бота → страница Playwright на бота → 10 к/с, 480×270, ≤ 6 плиток |
| **S3** Lobby | unwinned, 14:00–15:30 | оператор включает лобби; инструмент стучится именем «Reddit · $0.0010 · ~1.2s», имя видно целиком; Admit → `CONFERENCE_JOINED` ≤ 1 с; Deny → `accessDenied`; view-бот обходит лобби (JWT модератора, при этом человек может его Mute и Kick; иначе пароль комнаты; иначе whitelist); видно, как UI показывает 4 стука | лобби не управляется → «Kick = Deny»: кандидат входит камерой-ценником, Kick за 6 с — отказ ($0), иначе впущен; записать в ADR-0004 |
| **S4** Mute, Kick, Poll | unwinned, 15:00–16:00 | у бота с тихим аудио в меню есть Mute; Mute → `TRACK_MUTE_CHANGED` с актором; Kick → `KICKED`; оператор создаёт опрос, человек видит его в панели и отвечает → `POLL_ANSWER_RECEIVED` | нет Mute → аудиотрек всегда с TTS/шумом −60 dB; бот не создаёт опрос → человек создаёт сам по подсказке в чате, оператор слушает ответы; совсем нет → слова в чате (`food`/`museums`/`nightlife`) |
| **S5** lang-core | naezo, 13:30–15:30 | LibrarySpec наших компонентов без React (или `react-lang` в dev-скрипте), `generateSystemPrompt` работает; стрим примера compare по 20 символов: первая плитка до 50 % текста, ключи стабильны; `mergeStatements(p, "sony = null")` убирает только sony; Query с промисом `toolProvider` обновляет props через `subscribe`; `@Rank` работает; `store.set('$reddit', false)` меняет бары | LibrarySpec руками + тест парсером; Query неудобен → данные кладём в store (`$prices`), промпт читает `$`-переменные (отклонение в ASSUMPTIONS) |
| **S6** LLM | naezo, 14:00–15:00 (ключ H1) | Haiku 5.5, мышление выключено, наш промпт: 5 запросов (2 compare, 2 plan, 1 странный) — TTFT p50 ≤ 2 с, программа ≤ 10 с, валидна (нет ошибок, есть root, ≤ 7 плиток, FilterToggle с биндингом) ≥ 4/5 | Sonnet 5.5 (`between_tools`); сжать промпт; UI-генерацию стартовать во время стуков |
| **S7** Monid | naezo, 14:00–15:30 (ключ H2, трата ≤ $0.10) | discover даёт ≥ 3 кандидата на каждую из 5 фраз; inspect — цена и схема; дешёвый Reddit-run ≤ 8 с с данными; записаны стоимость пустого ответа, sync/async, работа `maxCost`, баланс | слабый поиск → planner даёт 2 формулировки; долгие run → таймаут 12 с и прогресс; нет кредитов → `--fake-monid` до H2/H3 (живой M1 блокирован, сообщение `to:human`) |
| **S8** нагрузка headless | unwinned, 15:00–16:00 | движок с 8 анимированными плитками и 8 отправками WebRTC 10 мин в headless на Linux: ни одной замёрзшей плитки; CPU и память на сессию записаны → `MAX_SESSIONS` и размер VM | 10 к/с, 480×270; headful под Xvfb; движок в браузере судьи |

В 16:00Z каждый лид шлёт `to:human` с итогами своих спайков: «работает / запасной план / что нужно от людей».
ADR-0004 (unwinned) и заметки contracts фиксируют выбор.

## 4. Контракт

- `src/contracts/` (типы плиток, протокол, порты, фикстуры) — владелец **naezo**. v0 — к 2026-12-19 15:00Z, затем
  заморозка; изменение экспортов — ADR naezo и approve лида unwinned (`approve <sha>` в PR или треде bd). unwinned
  просит правку задачей на naezo и сообщением. Путь закрыт воркерам профилем — правит только лид.
- Новое поле плитки — сначала `TileProps`, потом рендерер (unwinned) и библиотека (naezo).
- Только машинами владельца меняются: `spec/` (naezo, генерацией), `fixtures/llm|monid` (naezo, записью),
  `deploy/` (unwinned). Вторая сторона только читает.

## 5. Параллельный старт и фейки

- **Body без brain**: `npm run dev -- --replay scenario-a` — сервер проигрывает фикстуру Brain→Body в движок
  (N2, первые 2–3 ч). До неё — свой генератор `tile.upsert` в пробной странице U2.
- **Brain без Body**: фейк Body в `tests/brain/` (журнал upsert/remove, подача событий из `events.jsonl`); для
  глаз — `engine.html?mirror=1`, как только U3 готов.
- **Без ключей**: `--fake-llm` (`fixtures/llm/`), `--fake-monid` (`fixtures/monid/`); первые записи — из S6/S7.
- **Без VM**: локальный docker-jitsi-meet (S0); e2e-live гоняется локально (`JITSI_URL`).
- **Без финальных плиток**: generic-рендерер (вид, заголовок, 2–3 ключевых числа крупно) до U6/U7/U11.

## 6. Вехи и первые шаги

| Веха | Срок | Вертикальный срез | Приёмка |
| --- | --- | --- | --- |
| Спайки | 2026-12-19 16:00Z | S0–S8 решены, контракт v0 заморожен (15:00Z) | AC-0.1…AC-0.10 |
| **M0** | 2026-12-19 19:00Z | **минимальный сквозной путь на записях**: `--fake-llm --fake-monid` + локальный Jitsi: запрос в чат → 1 стук с записанной ценой → Admit → записанный стрим → ≥ 3 плитки входят по мере statement'ов (generic) → Mute FilterToggle пересчитывает бары → Kick карточки убирает только её | AC-1, AC-2 (частично) |
| **M1** | 2026-12-20 01:00Z | **живой А-лайт**: настоящие planner, discover/inspect/run, 3–4 стука, Deny/Admit, стрим, failover на пустом, ledger на Switchboard, плитки А в каркасе | AC-7, AC-9, AC-12, AC-13, AC-14 |
| **M2** | 2026-12-20 09:00Z | **сценарий А полностью**: финальные плитки А, хост-плитки, голос и обрыв, cap и `$0-only`, лаунчер локально, e2e-live зелёный, бюджеты задержек | AC-8, AC-11, AC-15…AC-21 |
| **M3 / freeze** | 2026-12-20 16:00Z | **сценарий Б и публичная ссылка**: плитки Б, Poll, перерождение, лаунчер на VM с лимитами, судья ≤ 15 с, README | AC-2, AC-3, AC-5, AC-6, AC-10, AC-22…AC-24 |
| Видео | 2026-12-20 16:00–21:00Z | съёмка по SPEC §13 (люди) | AC-25 |
| Подача | 2026-12-21 04:00Z (жёстко 07:59Z) | форма, пост, accepted | AC-26 |

`gates = false`: демо вехи — сообщением `to:human` с инструкцией запуска; задачи следующей вехи ждут только свои
зависимости, не закрытия вехи у соседа. После freeze — только багфиксы до 2026-12-21 02:00Z, полный e2e на `main`,
затем `to:human` «готово к подаче». P1 — только после своих P0 вехи; P2 — только если M3 закрыт до 14:00Z.

e2e пишет лид машины, чей модуль сценарий проверяет: naezo — AC-0.1, AC-0.7…AC-0.9, AC-1 (общий: сторона brain),
AC-3, AC-6…AC-16, AC-21, AC-24, AC-27, AC-28; unwinned — AC-0.2…AC-0.6, AC-0.10, AC-1 (сторона Jitsi), AC-2, AC-5,
AC-17…AC-20, AC-23. Только ручные: AC-4, AC-22, AC-25, AC-26.

**naezo, первые шаги:**
1. ADR-0003, `OWNERS` из §1, N1 — `scripts/verify` зелёный (AC-0.1).
2. N2: контракт v0 → PR, `to:unwinned` на approve к 15:00Z; фикстуры и `--replay`.
3. N3 (воркеры): S5, затем S6 и S7, как появятся ключи (H1, H2).
4. N4 против фейков; `plan-milestone`: эпики M0–M3 (сначала `bd list -t epic`), задачи N5–N8 от N2.

**unwinned, первые шаги:**
1. Сразу `to:human` (`human:unwinned`): H4 (docker), решение по VM и домену (H5, к 2026-12-20 06:00Z).
2. U1 → S0; параллельно U2: S1, затем S2/S3/S4/S8.
3. Approve контракта v0; U3 против `--replay`.
4. 16:00Z: ADR-0004 и `jitsi.md`, `to:human` с go/no-go и выбранной схемой ботов.

## 7. Только люди

| # | Кто | Что | Срок (UTC) | ч |
| --- | --- | --- | --- | --- |
| H1 | naezo | ключ Anthropic (тот же, что в openui-rive) в `.env` обеих машин | 2026-12-19 13:30Z | 0,25 |
| H2 | naezo | Monid: аккаунт, кредиты хакатона (форма/промокод, CONFLICTS R-6), budget control workspace ~$5/сутки, dev-ключ в `.env` обеих машин | 2026-12-19 14:00Z | 0,5 |
| H3 | unwinned | Monid: второй аккаунт со своими кредитами, prod-ключ для VM (судьи) | 2026-12-20 06:00Z | 0,25 |
| H4 | unwinned | доступ агентам к docker (группа docker) или запуск `scripts/jitsi-dev.sh` руками | 2026-12-19 13:30Z | 0,25 |
| H5 | unwinned | почасовая VM 8 vCPU/16 ГБ (Hetzner/DO), DNS (поддомен или DuckDNS), запуск `deploy/vm/setup.sh`, prod `.env` | 2026-12-20 06:00Z | 1,5 |
| H6 | оба | решения по CONFLICTS (R-1…R-6 — до 14:00Z), подтверждение `OWNERS` | 2026-12-19 14:00Z | 0,5 |
| H7 | unwinned | ручные проверки в настоящем UI Jitsi: M0 (клики Admit/Deny/Mute/Kick), M2 (читаемость 720p, задержки на глаз), M3 (телефон, второй человек, ссылка с чистой машины) | по вехам | 1,5 |
| H8 | naezo | живые проверки с ключами: сценарии А/Б, правдоподобие цен, cap, `$0-only`; тест 5 секунд на свежем зрителе | M1–M3 | 1,5 |
| H9 | naezo | сценарий видео, закадровый голос, второй человек с телефона; финальный монтаж и загрузка | 2026-12-20 16:00–23:00Z | 3 |
| H10 | unwinned | запись экрана (окно Jitsi на домене VM, 1080p), дубли, черновой монтаж 55–65 с с зумами | 2026-12-20 16:00–21:00Z (запас 2026-12-21 04:00–06:00Z) | 3 |
| H11 | naezo (team lead) | README-питч без assistant/copilot, репо публичное, форма burnthechat.com (Wildcard + Best Use of Monid + Leaderboard), пост X/LinkedIn с `@openuidev`/`OpenUI` и отметкой unwinned, accepted | 2026-12-21 04:00–06:00Z | 1,5 |
| H12 | naezo | следить за cap и балансом Monid во время судейства; удалить ключи после 2026-12-22 08:00Z | до 2026-12-22 08:00Z | 0,5 |
| H13 | unwinned | VM жива до 2026-12-22 08:00Z, потом удалить | до 2026-12-22 08:00Z | 0,25 |
| H14 | оба | демо вех, ответы `to:human` | M0–M3 | 1 + 1 |

Итого: naezo ≈ 9 ч, unwinned ≈ 8 ч. Если люди решат, что видео целиком снимает один человек, меняется только
эта таблица.

## 8. Нужно от людей до 2026-12-19 16:00Z

1. Ключ Anthropic и Monid dev-ключ в `.env` обеих машин (H1, H2) — без них S6/S7 и живой M1.
2. Docker для агентов (H4).
3. Решения по CONFLICTS R-1…R-6: роли и team lead, где Jitsi, VM и деньги, где движок, «$0» в формулировках, кредиты
   Monid. Без ответа действуют решения по умолчанию.
4. VM и домен — к 2026-12-20 06:00Z (H5); если VM не будет к 2026-12-20 12:00Z — запасной путь R-3.
