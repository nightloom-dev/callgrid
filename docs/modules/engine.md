# Модуль engine

- Владелец: naezo (см. OWNERS)
- Пути: src/modules/engine/ tests/engine/ src/engine.ts
- Связанные ADR: ADR-0004 (proposed)

## Спайки S1–S2

Docker недоступен (`docker ps`: permission denied), поэтому Jitsi не поднимался. Проверено всё, что не требует его.

Запуск: `CHROMIUM_PATH=<chrome-headless-shell> node src/modules/engine/probe/run.ts [ботов] [секунд]`.
Схема: страница `probe/probe.html` — N ботов в одном realm; у каждого canvas 640×360 со счётчиком, перерисовка
`setInterval` 15 Гц, `captureStream(15)` → `RTCPeerConnection` (loopback, VP8) → приёмник в той же странице;
к/с считается по `framesDecoded` (getStats). В headless страница всегда visible и с фокусом (`visibilityState`/`hasFocus` пишутся в итог), троттлинга фоновой вкладки нет — для ботов в headless это и есть ответ.

| Бот(ов) | Время | к/с у приёмника | CPU Chromium | RSS пик |
| --- | --- | --- | --- | --- |
| 1 | 15 с | 15,1 | 0,09 ядра | 518 МБ |
| 8 | 60 с | 15 у всех 8 | 0,49 ядра | 756 МБ |

Вывод: схема «8 ботов в одном realm» укладывается в ≤2 ядер и ≤1,5 ГБ, без замираний в headless (страница там всегда visible и с фокусом; фоновая вкладка в headful — не проверено).
Нагрузка loopback близка к реальной отправке (кодирование то же), но без SFU и сети; приём 8 плиток зрителем не входит.

Не проверено: фоновая вкладка в headful / вкладка судьи (R-4 б). Нужен Jitsi (U1): вход через lib-jitsi-meet (`probe/jitsi-join.ts` написан, не запускался),
разные participant id, зритель в Tile View, `createLocalTracksFromMediaStreams` на реальном JitsiLocalTrack,
ограничения simulcast/битрейта на сервере. Выбор схемы (realm / iframe / страница) в ADR-0004 — после живой проверки.

## Спайки S3–S4 (callgrid-7ab.7)

Статус: **живой прогон не выполнен** — у агента нет доступа к docker (`docker ps`: permission denied), стенда U1 нет.
Написан и проверен только компиляцией (tsc, eslint) прогон `tests/engine/probe/s3s4.ts`; все выводы ниже — из
`research/jitsi.md` (по исходникам lib-jitsi-meet), а не из замеров.

### Как прогнать (человеку/агенту с docker)

```bash
npm run jitsi:dev && set -a && . .jitsi-dev/.env && set +a
JITSI_HOST=localhost:8000 CHROMIUM_PATH=<chrome-headless-shell> node tests/engine/probe/s3s4.ts
```

Скрипт (Playwright headless): человек = веб-UI по JWT модератора; оператор-робот и боты = lib-jitsi-meet с
`/libs/lib-jitsi-meet.min.js` (домен `meet.jitsi`, muc `muc.meet.jitsi`, `ws://…/xmpp-websocket`). Печатает JSON-отчёт
и пишет скриншоты `s3-four-knocks.png`, `s4-poll-human.png` в `.longhaul/tmp/` (`OUT=`). Лежит в `tests/`, не в `src/`,
потому что берёт `JitsiAuth.mint` из launcher (INV-6).

Что замеряет: 4 стука лесенкой по 400 мс именами вида «Reddit · $0.0010 · ~1.2s» (LOBBY_USER_JOINED у оператора);
Admit → `CONFERENCE_JOINED` (мс); Deny → исход у стучавшегося; view-бот (JWT модератора, тихий аудиотрек) входит без
стука; Mute модератором → `TRACK_MUTE_CHANGED` с актором; Kick модератора модератором → `KICKED`; `getPolls()`,
`createPoll` → `POLL_RECEIVED`, `answerPoll` → `POLL_ANSWER_RECEIVED`.

### Не проверено (весь список)

- Работает ли обход лобби по JWT модератора для view-ботов (ключевое для ADR-0004).
- Может ли модератор (оператор или человек в UI) Mute/Kick другого модератора (view-бот).
- Пароль комнаты и `muc_lobby_whitelist` как запасные обходы — не пробовались.
- Имя «Reddit · $0.0010 · ~1.2s» целиком в уведомлениях и панели участников; группировка при 4 стуках; Tile View.
- Admit → `CONFERENCE_JOINED` ≤ 1 с (по Lobby.js бот сам входит по приглашению, действий не нужно); Deny → `CONFERENCE_FAILED`
  с `MEMBERS_ONLY_ERROR`/`CONFERENCE_ACCESS_DENIED` (какой именно — по прогону).
- Mute/Kick со стороны человека в UI (скрипт проверяет только робота); кнопка Mute в меню плитки бота с тихим аудио.
- Есть ли в стоковом docker-jitsi-meet компонент polls; человек видит опрос в панели и отвечает.
- `enableLobby()` у модераторского JWT; точные сигнатуры `createPoll/answerPoll` (по памяти, см. Polls.ts).
- Не проверялось, что JWT роли `tool` (аутентифицирован, не модератор) стучится, а не входит как гость.

### Запасные планы (из PHASE0 §3, R-8, R-10)

- Лобби не управляется → «Kick = Deny»: кандидат входит камерой-ценником, Kick за 6 с — отказ ($0).
- Обход не вышел: пароль комнаты → whitelist → view-боты входят до включения лобби (лобби включается перед
  первым стуком).
- Нет Mute → аудиотрек всегда с шумом −60 dB / TTS. Нет опроса от бота → человек создаёт опрос по подсказке в чате;
  совсем нет — слова в чате (`food`/`museums`/`nightlife`).

## Живой раннер S1–S2 против внешнего Jitsi (meet.jit.si / VM)

Запуск: `CHROMIUM_PATH=<chrome-headless-shell> node src/modules/engine/probe/run.ts --jitsi https://<host> --room <имя> [ботов=8] [секунд=60]`.
Страница отдаётся с origin хоста, `lib-jitsi-meet.min.js` грузится с `https://<host>/libs/`; конфиг: `muc conference.<host>`,
`wss://<host>/xmpp-websocket?room=<имя>` (`localhost` — стенд U1). Отчёт JSON: `perBot` (joined/error, participantId, fps по
`outbound-rtp.framesSent`), `joined`/`failed`, `cpuCores`, `peakRssMb`. Вход бота ждёт `CONFERENCE_JOINED` до 20 с.

Пробный заход 2026-12-19 (1 бот, meet.jit.si, без модератора): `joined:false`, ошибка `connection.passwordRequired` — публичный
meet.jit.si не пускает гостя, пока модератор не залогинен (до комнаты дело не дошло). Больше живых заходов без человека не делали.

Инструкция человеку (S1/S2, ~15 мин):
1. Придумай комнату (например `callgrid-s2-<число>`), открой `https://meet.jit.si/<комната>` в обычном браузере и **войди первым**,
   залогинившись (Google/GitHub): ты модератор, комната создана.
2. Включи Tile View. Сообщи комнату тому, кто запускает раннер; он стартует `run.ts ... --room <комната> 8 60`.
3. Проверь глазами в Tile View: появились 8 разных плиток `bot-0…bot-7`, счётчик на каждой идёт ≥10 к/с (на глаз: число
   меняется плавно) все 60 с, плитки не замирают, когда вкладка раннера не в фокусе. Лобби на комнате должно быть выключено.
4. Результат (плитки, к/с, замирания) — комментарием в задачу; JSON-отчёт раннера приложить.

## Спайк S8: нагрузка headless (AC-0.10)

Запуск: `CHROMIUM_PATH=<chrome-headless-shell> node src/modules/engine/probe/run.ts 8 600 anim` (Linux, chrome-headless-shell 1259). `anim` = плитки как у реального рендера: на каждом из 8 canvas 640×360@15 сетка 3×2 (градиент, тень, текст, 3 бара
с easeInOut-твинами каждые ~2 с, бегущий маркер), дальше тот же loopback
`captureStream(15)` → VP8 → приёмник. «Замёрзшая плитка» = <5 декодированных кадров за окно 5 с (норма 75).

| Бот(ов) | Время | к/с у каждого | Замёрзших окон | CPU Chromium (дерево) | RSS |
| --- | --- | --- | --- | --- | --- |
| 8, anim | 600 с | 15 у всех 8 | 0 из 120 (мин. 75 кадров/окно) | 0,80 ядра в среднем, 0,76–0,85 по 30 с, без дрейфа | 800 МБ на 30 с → 900 МБ с 90 с, пик 906 МБ, дальше плоско |

Вывод: 10 мин без замёрзших плиток, запасной план (10 к/с, 480×270, Xvfb) не нужен. На сессию (8 ботов, один Chromium): **≈0,8 ядра, ≈0,9 ГБ**
(≈0,1 ядра и ≈110 МБ на бота). Утечки нет.

**MAX_SESSIONS для VM 8 vCPU / 16 ГБ: 4** (потолок 5). Расчёт: на VM ещё Jitsi (prosody, jicofo, JVB), Node-сервер и ОС — резерв 3 vCPU и 4 ГБ;
остаётся 5 vCPU / 12 ГБ; CPU — узкое место (ОЗУ хватило бы на 13): 5 × 0,7 (запас 30 % на пики, кодек на ключевых кадрах) / 0,8 ≈ 4,4. При 4 сессиях: ≈3,2 ядра и ≈3,6 ГБ
у Chromium. Если Jitsi на другой VM — 6–7 сессий; пересчёт по живому стенду.

Не проверено: SFU/Jitsi (docker недоступен) — нет отправки по сети, нагрузки JVB/prosody и самой lib-jitsi-meet (её WS/XMPP и сигналинг добавят, но немного);
приём плиток зрителем; несколько Chromium параллельно (замер — один, на VM число сессий масштабируется линейно по предположению); Xvfb/headful;
реальная перерисовка по событиям движка (здесь анимация идёт непрерывно — худший случай). Первый прогон оборвался из-за остановки процесса инструментом; цифры из второго, чистого.
