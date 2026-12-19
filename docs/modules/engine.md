# Модуль engine

- Владелец: naezo (см. OWNERS)
- Пути: src/modules/engine/ tests/engine/ src/engine.ts
- Связанные ADR: ADR-0004 (схема ботов — не написан)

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
