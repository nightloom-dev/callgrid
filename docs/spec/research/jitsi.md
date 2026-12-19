# Исследование: Jitsi Meet — «компоненты = живые участники»

Снято 2026-12-19 по исходникам `jitsi/lib-jitsi-meet` (master), `jitsi/jitsi-meet` (master), handbook и докам JaaS.
Метки: **[П]** — проверено по источнику (ссылка рядом), **[Д]** — допущение или память, проверяется спайком (PHASE0 §3).

## 1. Бот публикует canvas как камеру

- [П] `JitsiMeetJS.createLocalTracksFromMediaStreams(tracksInfo): JitsiLocalTrack[]`, синхронный. Элемент:
  `{ mediaType, sourceType, stream, track, videoType? }`; из `stream` берётся ровно один трек нужного `mediaType`
  (0 или >1 — `JitsiTrackError`). Видео: `canvas.captureStream(15)`, аудио:
  `AudioContext.createMediaStreamDestination().stream`. Дальше `conference.addTrack(t)`.
  https://raw.githubusercontent.com/jitsi/lib-jitsi-meet/master/JitsiMeetJS.ts
- [Д] Рабочие `sourceType`/`videoType` (`camera`) — спайк S1.
- [П] Ничего не принимать: `conference.setLastN(0)` и `setReceiverConstraints({ lastN: 0 })`.
  https://raw.githubusercontent.com/jitsi/lib-jitsi-meet/master/JitsiConference.ts
- [Д] Аудио чужих всё равно приходит — не создавать `<audio>` для remote-треков.

## 2. Несколько участников из одного процесса

- [П] Запрета нет, но есть модульные синглтоны: `JitsiMeetJS.init` → `Settings.init`, `Statistics.init`,
  `RTC.init`; глобальные `mediaDevices`, `window.connectionTimes`. Подтверждения «8 `JitsiConnection` в одном
  JS-контексте работают» не найдено. (там же, `JitsiMeetJS.ts`)
- [Д] Риск: общий `Settings` (localStorage, id) у всех ботов. Запасные схемы: same-origin iframe на бота (свой
  realm и глобалы lib-jitsi-meet), затем страница Playwright на бота. Решает спайк S2.

## 3. Lobby (зал ожидания)

- [П] Стучащийся: `conference.join()` падает с `conference.connectionError.membersOnly` (`MEMBERS_ONLY_ERROR`),
  затем `conference.joinLobby(displayName, email): Promise<void>`.
  https://raw.githubusercontent.com/jitsi/lib-jitsi-meet/master/JitsiConferenceErrors.ts
- [П] `Lobby.js`: `displayName` уходит в presence как `nick` — строка «Reddit · $0.0010 · ~1.2s» передаётся.
  Как её покажет UI модератора — [Д], S3. https://raw.githubusercontent.com/jitsi/lib-jitsi-meet/master/modules/xmpp/Lobby.js
- [П] Admit: модератор шлёт invite; стучащийся получает `INVITE_MESSAGE_RECEIVED` и сам входит
  `mainRoom.join(invitePassword)`. Отдельного «admitted» нет — успех = `CONFERENCE_JOINED`.
- [П/Д] Deny: стучащегося выкидывают из lobby-комнаты (`MUC_DENIED_ACCESS`), в ошибках конференции —
  `CONFERENCE_ACCESS_DENIED` (`conference.connectionError.accessDenied`). Соответствие двух имён — [Д].
- [П] Модератор-бот: `conference.enableLobby()` (только модератор), `lobbyApproveAccess(id | id[])`,
  `lobbyDenyAccess(id)`; события `LOBBY_USER_JOINED/LEFT/UPDATED`.
  https://raw.githubusercontent.com/jitsi/lib-jitsi-meet/master/JitsiConferenceEvents.ts
- [П] Нюанс `Lobby.js`: approve/deny падают, пока модератор не вошёл в lobby-комнату (она подключается сама,
  когда пользователь модератор и включён members-only).
- [Д] Как UI модератора показывает 4 одновременных стука (группировка уведомлений, панель участников) — S3.
- [Д] Обход лобби для ботов-плиток: модератор по JWT входит без стука (JaaS FAQ:
  https://developer.8x8.com/jaas/docs/faq); пароль комнаты; `muc_lobby_whitelist` (self-hosted) — S3.

## 4. Remote mute, kick, ask to unmute

- [П] `TRACK_MUTE_CHANGED(track, participantThatMutedUs | null)` — у замьюченного бота есть актор.
- [П] `conference.muteParticipant(id, mediaType='audio')` — технически и видео. Есть ли у модератора в UI «Stop
  video» на чужой плитке — [Д].
- [П] AV moderation: `AV_MODERATION_APPROVED/REJECTED(mediaType)` для локального пользователя. Отдельного события
  «ask to unmute» без AV moderation не найдено — [Д].
- [Д] Кнопка Mute в меню плитки есть только при наличии у участника аудиотрека → каждому боту тихий аудиотрек.
- [П] Kick: `KICKED(actorParticipant, reason)`, `PARTICIPANT_KICKED(initiator, kicked)`.
- [Д] Может ли модератор кикнуть/замьютить другого модератора в текущем UI — не найдено, S3 (важно, если боты-плитки
  входят модераторами ради обхода лобби).

## 5. Опросы (Polls)

- [П] Не JSON в чате. `modules/xmpp/Polls.ts`: `createPoll(pollId, question, answers, options)`,
  `answerPoll(pollId, answers)`, `closePoll(pollId)` — JSON `{type:'polls', command:'new-poll'|'answer-poll'|...}`
  приватным сообщением на `pollsComponentAddress` (Prosody-компонент).
  https://raw.githubusercontent.com/jitsi/lib-jitsi-meet/master/modules/xmpp/Polls.ts
- [П] События `POLL_RECEIVED`, `POLL_ANSWER_RECEIVED`, `POLL_CLOSED`; поля `pollId, answers, senderId, question,
  history, closed, singleAnswer`; доступ `conference.getPolls()`. `isSupported()` = есть адрес компонента.
  https://raw.githubusercontent.com/jitsi/jitsi-meet/master/react/features/polls/middleware.ts
- [Д] Есть ли компонент polls в docker-jitsi-meet/JaaS по умолчанию — S4.

## 6. Чат и реакции

- [П] `sendTextMessage` помечен deprecated → `sendMessage`; приём `MESSAGE_RECEIVED`.
- [П] Эмодзи-реакции (🔥 и т. п.) — endpoint message `{name: ENDPOINT_REACTION_NAME, reactions, timestamp}`,
  приём `ENDPOINT_MESSAGE_RECEIVED`; значение константы не найдено — [Д].
  https://raw.githubusercontent.com/jitsi/jitsi-meet/master/react/features/reactions/middleware.ts
- [П] Отдельно XMPP-реакции на сообщения чата (`urn:xmpp:reactions:0`, `REACTION_RECEIVED`) — другое.
  https://raw.githubusercontent.com/jitsi/lib-jitsi-meet/master/modules/xmpp/ChatRoom.ts

## 7. IFrame API (запасной режим: движок в браузере судьи)

- [П] События `knockingParticipant`, `participantKickedOut`, `participantMuted {participantId,isMuted,mediaType}`,
  `incomingMessage`, `participantJoined`; команды `answerKnockingParticipant(id, approved)`, `toggleLobby(bool)`,
  `kickParticipant`, `muteEveryone`, `sendChatMessage`.
  https://jitsi.github.io/handbook/docs/dev-guide/dev-guide-iframe-events ,
  https://jitsi.github.io/handbook/docs/dev-guide/dev-guide-iframe-commands
- Боты свои события получают из своей сессии lib-jitsi-meet; IFrame API нужен только странице, которая встраивает UI.

## 8. Где взять Jitsi

| Вариант | Факты | Вывод |
| --- | --- | --- |
| meet.jit.si | [П] с 24.08.2023 создать комнату можно только после входа (Google/GitHub/Facebook), первый вошедший — модератор: https://jitsi.org/blog/authentication-on-meet-jit-si/ . [Д] лимит 5 мин на встраивание — только сторонние упоминания. Политика к ботам со стороннего origin не описана. | только спайк S1, если нет докера |
| JaaS (8x8.vc) | [П] Developer: 25 MAU бесплатно, Basic $99/300 MAU, перерасход $0.99/MAU; MAU — по id в localStorage устройства (каждый браузерный контекст бота — отдельный MAU); JWT `context.user.moderator`; lib-jitsi-meet поддерживается (https://github.com/jitsi/ljm-jaas-example); лобби есть (`WAIT_FOR_APPROVAL` по умолчанию), про опросы в FAQ ничего. https://developer.8x8.com/jaas/docs/faq , https://developer.8x8.com/jaas/docs/api-keys-jwt , https://cpaas.8x8.com/en/pricing/jitsi-as-a-service-pricing/ | запасной: 25 MAU ≈ пара сессий |
| self-hosted docker-jitsi-meet | [П] 443/TCP + 10000/UDP, `PUBLIC_URL`, `ENABLE_LETSENCRYPT=1`; JWT: `ENABLE_AUTH=1`, `AUTH_TYPE=jwt`, `JWT_APP_ID`, `JWT_APP_SECRET`; `ENABLE_GUESTS=1`; `ENABLE_LOBBY=1`. https://jitsi.github.io/handbook/docs/devops-guide/devops-guide-docker . Железо: 4 ядра/8 ГБ рекомендовано, 2 ГБ для тестов; 360p ≈ 500 кбит/с. https://jitsi.github.io/handbook/docs/devops-guide/devops-guide-requirements . JVB: 1056 потоков при 20% CPU на 4 ядрах: https://jitsi.org/jitsi-videobridge-performance-evaluation | **по умолчанию** (dev — локальный docker, прод — почасовая VM) |

- [Д] Подъём docker-jitsi-meet на чистой VM с доменом — 1–2 ч. Один и тот же образ локально (http://localhost:8000,
  localhost считается безопасным контекстом) и на VM.
- lib-jitsi-meet берём с самого сервера: `https://<host>/libs/lib-jitsi-meet.min.js` (версия совпадает с
  сервером; так делают официальные примеры ljm-getting-started и ljm-jaas-example) — npm-зависимость не нужна.

## 9. Headless Chromium

- [Д] `canvas.captureStream` + WebRTC работают в новом headless; флаги `--use-fake-ui-for-media-stream`,
  `--autoplay-policy=no-user-gesture-required` — S1/S8.
- [П] В фоновой вкладке rAF останавливается, поток `captureStream` перестаёт обновляться:
  https://groups.google.com/a/chromium.org/g/chromium-dev/c/fOrNAVutSJw , https://codereview.chromium.org/1686823003 .
  Обход: цикл кадра на `setInterval`/таймере воркера, флаги `--disable-background-timer-throttling`,
  `--disable-renderer-backgrounding`, `--disable-backgrounding-occluded-windows` ([Д]). Headless-страница считается
  видимой ([Д]).
- [П] Element Capture `restrictTo` (Chrome 132+, desktop, только захват своей вкладки), Region Capture `cropTo`:
  https://developer.chrome.com/docs/web-platform/element-capture . Требует `getDisplayMedia` — для ботов не нужен,
  `canvas.captureStream` проще и надёжнее. Поэтому плитки рисуем на Canvas 2D, а не DOM.

## 10. Решение (переносится в SPEC §2.1, §3.3)

- Jitsi: по умолчанию self-hosted docker-jitsi-meet (stock-образы, меняем только `.env`/конфиг) с JWT; dev —
  локальный docker; запасной — JaaS. meet.jit.si — только ручной спайк S1.
- Боты: «движок» — веб-страница (lib-jitsi-meet + canvas). По умолчанию крутится в headless Chromium на сервере
  рядом с оркестратором; запасной — в браузере судьи (страница-лаунчер встраивает Jitsi через IFrame API).
- Спайки: S1 canvas-камера, S2 восемь ботов, S3 лобби и обход, S4 mute/kick/poll, S8 нагрузка headless.

## Пробелы

Не подтверждено: 8 соединений в одном realm, «ask to unmute» без AV moderation, значение `ENDPOINT_REACTION_NAME`,
обход лобби паролем/whitelist, кик модератора модератором, лимит 5 мин на meet.jit.si, нужна ли карта в JaaS,
компонент polls в docker по умолчанию, автоматический Tile View.
