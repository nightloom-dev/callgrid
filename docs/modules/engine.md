# Модуль engine

- Владелец: naezo (см. OWNERS)
- Пути: src/modules/engine/ tests/engine/ src/engine.ts
- Связанные ADR: ADR-0004 (accepted), ADR-0006 (флаг dirty в `core.ts`), ADR-0008 (unmute — приватное «on»)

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

Не проверено: фоновая вкладка в headful / вкладка судьи (R-4 б). Нужен Jitsi (U1): вход через lib-jitsi-meet (`jitsi-join.ts` написан, не запускался),
разные participant id, зритель в Tile View, `createLocalTracksFromMediaStreams` на реальном JitsiLocalTrack,
ограничения simulcast/битрейта на сервере. Выбор схемы (realm / iframe / страница) в ADR-0004 — после живой проверки.

## Спайки S3–S4, живой раннер, S8

Полные протоколы, замеры и списки «не проверено» — `docs/archive/engine-spikes.md`. Итог: S8 — 0,80 ядра и 906 МБ на сессию, MAX_SESSIONS=4 (ADR-0004). S1–S3 прошли вживую на стенде `.jitsi-dev` (e2e-live AC-1, ADR-0004); опрос S4 — нет.

## U3b: оператор и tool-боты (callgrid-7ab.12)

Ядро (`core.ts`): `tool.knock` → `deps.knock` (стук именем из сообщения, напр. «Reddit · $0.0010 · ~1.2s»; камера-ценник на canvas);
резолв = `lobby.admitted` + `bot.joined{toolId}`, отказ = `lobby.denied`. Стук ждёт входа оператора-бота (он включает лобби до первого стука).
Бот → протокол: `onKicked` → `tile.kicked`, `onMuted` → `tile.muted{muted,by}` (по `key` или `toolId`), чат → `chat.received`
(публичный — только от бота оператора, приватный — от плитки-адресата с `toKey`); `chat.send` → `say` оператора; `session.end` выводит и tool-ботов.
`jitsi-bot.ts` — `wrapConference(JitsiMeetJS, conf)`: Kick = `KICKED`, Mute = `TRACK_MUTE_CHANGED` своего аудиотрека с актором ≠ null,
чат = `MESSAGE_RECEIVED`/`PRIVATE_MESSAGE_RECEIVED`. Вход (`jitsi-join.ts`): `setLastN(0)`, `p2p.enabled=false`, `disableSimulcast`, тихий аудиотрек
(шум, gain 0,001 = −60 dB) у каждого бота (Mute в меню плитки), оператор — `enableLobby()` после входа, tool — `knockAsTool`
(`MEMBERS_ONLY_ERROR` → `joinLobby(имя)`; `CONFERENCE_JOINED` = Admit, Deny = `CONFERENCE_ACCESS_DENIED` только после стука; повторный `MEMBERS_ONLY`, сбой `joinLobby`, `ACCESS_DENIED` до стука, вход без стука, оператор не вошёл — `lobby.denied` без `by`).
Тесты: `tests/engine/jitsi-bot.test.ts` (фейковая конференция), `engine.test.ts` (ядро в Chromium с фейковым входом: стук, Admit/Deny, Mute, Kick, чат).

Не проверено (живого Jitsi и docker нет): вся связка с настоящей lib-jitsi-meet — имена событий и ошибок (`MEMBERS_ONLY_ERROR` как сигнал «лобби включено»,
какое событие у стучавшегося при Deny), что `TRACK_MUTE_CHANGED` приходит локальному треку с актором при remote mute, `joinLobby`/`enableLobby` у этих JWT,
приватные сообщения ботам-плиткам, настоящее отсутствие эха своих сообщений, `createLocalTracksFromMediaStreams` для аудио, `AudioContext` в headless без жеста.
Приветствие оператора в чат (SPEC §6.2), опросы, `human.joined/left`, `tool.bind/leave` — не в U3b. Хвост 7ab.23 сделан: `setLastN(0)`, p2p выкл. и `disableSimulcast` — в `jitsi-join.ts`/`jitsi-config.ts` модуля (не в `probe/`).

## U4: пул, tool.bind, переподключение, robot (callgrid-0fi.8)

`pool.ts` — 8 прогретых `JitsiConnection` (view-JWT) при `session.init`, view-бот берёт одно (`conn` в `joinAsCanvasBot`); упавшее/кончившееся — вход как раньше.
`tool.bind`: впущенный tool-бот (`ToolBot` в `core.ts`) без нового входа рисует плитку `key` в **цикле кадра** в свою камеру (до плитки — ценник), `rename` = `setDisplayName` по displayName плитки;
`tool.status` обновляет `state`/`badge` плитки Tool. WS: обрыв → переподключение с паузами 0,25–5 с; события за обрыв буферизуются (≤200); повторный `session.init` ничего не пересоздаёт. `metrics.frameMs` — самый долгий кадр за секунду.
Robot (`robot.ts`, `src/robot.html`): `robot.start({libUrl, room, jwt, name})`, затем `robot.api.admit/deny/mute/kick(имя-подстрока)`, `whisper(имя, текст)`
(«on» плитке — unmute, ADR-0008), `knocking()`. Ответ на опрос — в U10. Бандл `robot.js` собирает `scripts/build.mjs`; `tool.leave` обрабатывает `core.ts`.

## Живой стенд (M1–M2)

`e2e/live/` (AC-1, 2, 7, 8, 9, 10, 11, 13, 14, 15, 17, 20) гоняет движок и robot в Chromium против `.jitsi-dev`:
стук, Admit/Deny, Mute, Kick, нативный опрос (kqg.46) и голос (`speak`) проверены на настоящей lib-jitsi-meet.
На M3 живых fixme нет, кроме заглушек M0 (`ac-0.*`). `tool.bind` вживую не проверялся: на фикстурах run мгновенный,
bind не случается. Списки «не проверено» выше — история M0.
ADR-0008: приватное «on» плитке в `wire` → `bot.unmute?.()` (`jitsi-bot`: unmute своего аудиотрека) и `tile.muted{muted:false}`.
Kick: leave кикнутого бота идёт сразу после кадра с ответом brain (`afterFrame`), запасной срок `KICK_LEAVE_MS` = 2 с
(AC-8); `session.end`/`stop` снимают отложенные leave.
Хост-плитка: `newEntry` заводит view-бота на любую плитку role≠tool; на `tool.bind` view-бот ключа уходит, плитку
рисует tool-бот (участник на ключ один, kqg.55; «транзитных ≤ 1» держит brain). Но `speak`/`speak.stop` ищут бота в
`entries` по ключу (ушедший view-бот), а события tool-бота несут только `toolId`: голос, Mute, Kick и «on» привязанной
плитки теряются — callgrid-hzf.26 (P1).
ADR-0006: движок перерисовывает плитку, пока `draw` не вернёт `false` (tiles — с 0fi.61). Фолбэка `generic.ts` нет:
без рендерера плитка не рисуется (callgrid-kqg.53).
