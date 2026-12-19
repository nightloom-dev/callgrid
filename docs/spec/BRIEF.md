# BRIEF: CallGrid

> **Изменение 2026-12-19 13:30Z: всё делает одна машина `naezo`.** unwinned в проекте не участвует. Где в ТЗ
> написано `unwinned` — читать `naezo`: модули engine, tiles, launcher, jitsi, задачи U*, спайки S0–S4 и S8, ручная
> работа (docker, VM и домен, ручные проверки UI, запись экрана). `OWNERS` — одна машина, approve контракта соседом
> не нужен. Monid — один аккаунт naezo (dev и prod), spend cap обязателен. Объём ≈ 67 агент-часов на одного лида:
> критический путь — сторона Jitsi (S0–S3) первой, P2 не делаем, P1 — только после P0 своей вехи; не успеваем к
> вехе — режем по запасным планам PHASE0/CONFLICTS, freeze 2026-12-20 16:00Z не двигаем.

> Читается вместо SPEC. Детали — через `INDEX.md` в раздел `SPEC.md`; противоречия и решения по умолчанию —
> `CONFLICTS.md`; приёмка — `ACCEPTANCE.md`; модули, деление, спайки, вехи и работа людей — `PHASE0.md`.

## Что делаем (SPEC §1.1)

Видеозвонок вместо окна чата: человек один в настоящем **Jitsi Meet** пишет в чат звонка запрос, модель отвечает на
**OpenUI Lang**, и каждый компонент входит в звонок отдельным участником — его «камера» показывает график, карточку,
карту. Данные приносят инструменты **Monid**: стучатся в Lobby с ценой из бесплатного `inspect`; `Admit` = реальный
run, `Deny` = $0. `Mute` фильтра пересчитывает соседей через `$state` без LLM и обрывает голос эксперта; `Kick`
карточки — локальный `mergeStatements`; `Kick` инструмента — failover; `Poll` — `$binding`; `Mute` Switchboard —
`$0-only`. Трек **Wildcard** + приз **Best Use of Monid**. Не «помощник на встрече»: людей нет, звонок и есть UI.

## Как выигрываем (SPEC §1.2, §1.4)

Wildcard: Originality, Real demo, Audience reaction. Критерии: **K1** стоковый Jitsi, плитки = участники; **K2**
судья по ссылке в комнате ≤ 15 с; **K3** плитки входят по ходу стрима; **K4** Mute/Poll/Kick → кадр ≤ 150 мс в движке,
≤ 300 мс на экране, 0 LLM; **K5** Kick/патч не переподключают остальных; **K6** два домена (≥ 3 разных вида плиток);
**K7** строки OpenUI Lang видны на Switchboard; **K8** discover→inspect→run, Lobby с ценами, failover, cap, `$0-only`,
встреча ≤ $0.01; **K9** голос 2–3 с, обрыв по Mute; **K10** текст ≥ 24 px на 640×360; **K11** Admit → плитка ≤ 2 с,
паузы > 1 с со статусом; **K12** постоянная Monid-плитка одна.

## Архитектура (SPEC §3)

1. **Brain** (Node 24, naezo): сессия, planner (LLM, JSON), Monid (discover/inspect, стук, run на Admit, извлечение
   в строки способности, failover, ledger, cap), OpenUI runtime (`@openuidev/lang-core`: стрим, `$state`, Query через
   `toolProvider`, `mergeStatements`), аллокатор плиток (ключ = `id ?? statementId ?? componentId`, дифф), TTS/STT
   через Monid. Ключи только здесь.
2. **Body** (unwinned): движок — веб-страница в headless Chromium на сервере: боты lib-jitsi-meet (оператор =
   Switchboard, view-плитки, tool-боты в Lobby), canvas 640×360@15 → `captureStream`, аудио TTS; плитки — свои
   Canvas 2D рендереры; лаунчер (`/`, `POST /api/sessions`, JWT, лимиты, Playwright); docker-jitsi-meet (dev — локально,
   прод — почасовая VM, ставят люди).
3. Стык — WS JSON (SPEC §4.2): Brain→Body `tile.upsert/remove`, `tool.knock/status/bind/leave`, `speak`, `poll.open`;
   Body→Brain `lobby.admitted/denied`, `tile.muted/kicked`, `poll.answered`, `chat.received`, `metrics`.
4. Впущенный инструмент «становится» своей хост-плиткой (FilterToggle, BarChart, MapView…); без хоста уходит с
   бейджем. Данные — Query по способностям (`prices`, `opinions`, `weather`, `places`, `search`), инструменты под
   них — discover на каждый запрос. Mutation не используем (R-7).
5. Режимы: `--replay`, `--fake-llm`, `--fake-monid` (dev/CI, в проде запрещены); `engine.html?mirror=1` — плитки без
   Jitsi; движок в браузере судьи (IFrame API) — запасной.

## Контракт (SPEC §4)

`src/contracts/` — владелец **naezo**: `TileKind`/`TileSpec`/`TileProps` (10 видов + `Tool`), протокол WS, порты
`JitsiAuth`, `EngineHost`, `Sessions`, `TileRenderer`, фикстуры `scenario-a/b.jsonl`, `events.jsonl`. v0 к 2026-12-19
15:00Z, дальше — ADR naezo + approve unwinned.

## Модули и деление (PHASE0 §1–2)

| Машина | Модули | ач |
| --- | --- | --- |
| naezo — «мозг» | root, contract, server, brain, openui, llm, monid | 33 |
| unwinned — «тело» | engine, tiles, launcher, jitsi | 34 |

Стартуют параллельно на фейках: Body — по `--replay`, Brain — с фейком Body и `mirror`.

## Приоритеты (SPEC §1.5)

**P0**: всё K1–K12, чат как ввод, сценарии А и Б, лаунчер с лимитами, голос эксперта. **P1**: голосовой ввод (STT),
🔥/приватный чат → `@ToAssistant`, уточняющие патчи модели, unmute фильтра. **P2**: камера, Share Screen. Не делаем:
правки Jitsi, свой UI поверх звонка, аккаунты, мобильные приложения.

## Только люди (PHASE0 §7)

naezo: ключ Anthropic и Monid (dev) к 14:00Z, живые проверки, видео (сценарий, голос, монтаж), README, форма и пост
(team lead). unwinned: второй Monid (prod), docker для агентов, VM + домен + `deploy/vm/setup.sh` к 2026-12-20 06:00Z,
ручные проверки UI Jitsi, запись экрана. naezo ≈ 9 ч, unwinned ≈ 8 ч.

## Сроки (UTC)

| Точка | Срок |
| --- | --- |
| Спайки S0–S8, go/no-go | 2026-12-19 16:00Z (контракт v0 — 15:00Z) |
| M0 сквозной путь на записях в реальном Jitsi | 2026-12-19 19:00Z |
| M1 живой А-лайт (LLM + Monid + Lobby + Mute/Kick + failover) | 2026-12-20 01:00Z |
| M2 сценарий А полностью, голос, cap, e2e-live | 2026-12-20 09:00Z |
| M3 / freeze: сценарий Б, лаунчер на VM | 2026-12-20 16:00Z |
| Видео | 2026-12-20 16:00–21:00Z |
| Подача | 2026-12-21 04:00Z (жёстко 07:59Z) |

## Главные риски (CONFLICTS)

- Canvas-камеры и 8 ботов в одном headless-движке (S1, S2, S8) → iframes/страницы, 6 плиток, движок в браузере судьи.
- Лобби: обход для view-ботов, Mute/Kick модератора, вид 4 стуков (S3, R-8, R-11) → «Kick = Deny».
- VM, домен и деньги — только люди (R-3); командный VPS не трогаем; запасной — JaaS + Fly/Render.
- Скорость и валидность LLM (S6, R-17) → Sonnet 5.5, малый промпт, старт UI на первом Admit.
- «$0 на пустом» не документирован (R-5) → показываем фактический `cost`; кредиты Monid (R-6) → два аккаунта.
- Слова assistant/copilot запрещены в текстах для людей (R-18).
