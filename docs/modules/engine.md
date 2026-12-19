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

## Спайки S3–S4, живой раннер, S8

Полные протоколы, замеры и списки «не проверено» — `docs/archive/engine-spikes.md`. Итог: S8 — 0,80 ядра и 906 МБ на сессию, MAX_SESSIONS=4 (ADR-0004); S3–S4 вживую не гонялись (нет docker).

## U3b: оператор и tool-боты (callgrid-7ab.12)

Ядро (`core.ts`): `tool.knock` → `deps.knock` (стук именем из сообщения, напр. «Reddit · $0.0010 · ~1.2s»; камера-ценник на canvas);
резолв = `lobby.admitted` + `bot.joined{toolId}`, отказ = `lobby.denied`. Стук ждёт входа оператора-бота (он включает лобби до первого стука).
Бот → протокол: `onKicked` → `tile.kicked`, `onMuted` → `tile.muted{muted,by}` (по `key` или `toolId`), чат → `chat.received`
(публичный — только от бота оператора, приватный — от плитки-адресата с `toKey`); `chat.send` → `say` оператора; `session.end` выводит и tool-ботов.
`jitsi-bot.ts` — `wrapConference(JitsiMeetJS, conf)`: Kick = `KICKED`, Mute = `TRACK_MUTE_CHANGED` своего аудиотрека с актором ≠ null,
чат = `MESSAGE_RECEIVED`/`PRIVATE_MESSAGE_RECEIVED`. Вход (`probe/jitsi-join.ts`): `setLastN(0)`, `p2p.enabled=false`, тихий аудиотрек
(шум, gain 0,001 = −60 dB) у каждого бота (Mute в меню плитки), оператор — `enableLobby()` после входа, tool — `knockAsTool`
(`MEMBERS_ONLY_ERROR` → `joinLobby(имя)`; `CONFERENCE_JOINED` = Admit, Deny = `CONFERENCE_ACCESS_DENIED` только после стука; повторный `MEMBERS_ONLY`, сбой `joinLobby`, `ACCESS_DENIED` до стука, вход без стука, оператор не вошёл — `lobby.denied` без `by`).
Тесты: `tests/engine/jitsi-bot.test.ts` (фейковая конференция), `engine.test.ts` (ядро в Chromium с фейковым входом: стук, Admit/Deny, Mute, Kick, чат).

Не проверено (живого Jitsi и docker нет): вся связка с настоящей lib-jitsi-meet — имена событий и ошибок (`MEMBERS_ONLY_ERROR` как сигнал «лобби включено»,
какое событие у стучавшегося при Deny), что `TRACK_MUTE_CHANGED` приходит локальному треку с актором при remote mute, `joinLobby`/`enableLobby` у этих JWT,
приватные сообщения ботам-плиткам, настоящее отсутствие эха своих сообщений, `createLocalTracksFromMediaStreams` для аудио, `AudioContext` в headless без жеста.
Приветствие оператора в чат (SPEC §6.2), опросы, `human.joined/left`, `tool.bind/leave` — не в U3b. Хвост 7ab.23: `setLastN(0)` и p2p выкл. сделаны, перенос из `probe/` — нет (его импортирует раннер спайков). 7ab.24 не тронут.
