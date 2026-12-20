# ADR-0004: Схема ботов Jitsi — realm, лобби, Mute/Kick, опрос

- Статус: accepted (S1–S3 вживую на локальном стенде 2026-12-19 18:33Z, e2e-live AC-1; S4 — запасной план в силе)
- Дата: 2026-12-19
- Машина/автор: naezo
- Задача: callgrid-7ab (M0, спайки S1–S4, S8; PHASE0 §3, CONFLICTS R-8, R-10)

## Контекст

Плитка — участник Jitsi с canvas-камерой. Нужны: N ботов от одного движка, вход инструментов через лобби
с ценой в имени, Mute/Kick человеком, опрос. Loopback (engine.md): 8 ботов за 60 с — 15 к/с у всех, 0,49 ядра, 756 МБ.
Живой стенд — docker-jitsi-meet stable-11509-2 (`npm run jitsi:dev`).

## Варианты

1. **Realm**: одна страница движка в headless Chromium; на бота своё `JitsiConnection` и `JitsiConference`, canvas
   640×360 → `captureStream(15)` → `createLocalTracksFromMediaStreams`.
2. iframe на бота (отдельный realm lib-jitsi-meet). Стоит дороже по памяти, зато изолирует глобальное состояние библиотеки.
3. Страница Playwright на бота; если не хватит ресурсов — 10 к/с, 480×270, ≤ 6 плиток.

## Решение

- **Схема ботов — 1 (realm).** Если живой Jitsi покажет конфликт глобального состояния lib-jitsi-meet
  (один participant id на всех, падение второго join), берём 2, при нехватке ресурсов — 3. Остальной код это не задевает:
  меняется только способ, которым `src/modules/engine` поднимает бота.
- **Роли по JWT** (`JitsiAuth.mint`, контракт не меняется): оператор и view-боты — `operator`/`view` (модератор, входят без лобби);
  инструменты — `tool` (аутентифицированы, не модераторы, стучатся). Имя стука — «Reddit · $0.0010 · ~1.2s».
- **Лобби**: оператор включает его до первого стука. Admit → бот входит сам по приглашению. Deny и таймаут — исход $0.
  Технический сбой входа (CONNECTION_FAILED, CONFERENCE_FAILED, сбой joinLobby, повторный MEMBERS_ONLY) — `lobby.denied`
  без `by`: brain считает инструмент `failed` и стучит альтернативу (§5.3). Настоящий Deny всегда с `by`.
  Обходы для view-ботов идут по порядку R-8: JWT модератора (если человек может Mute/Kick модератора) → пароль комнаты →
  whitelist → view-боты входят до включения лобби.
- **Запасной вариант «Kick = Deny»** — если лобби не управляется: кандидат входит камерой-ценником, Kick за 6 с —
  отказ ($0), иначе впущен.
- **Mute**: у каждого бота тихий аудиотрек (шум −60 dB), чтобы в меню плитки был Mute; реакция на `TRACK_MUTE_CHANGED`.
  Включение обратно — приватное сообщение «on» (R-9); его обрабатывает движок (ADR-0008).
- **Опрос** (R-10): оператор вызывает `getPolls().createPoll`. Если не вышло — человек создаёт опрос по подсказке в чате, совсем нет —
  слова в чате (`food`/`museums`/`nightlife`).
- **Ресурсы** (S8, callgrid-7ab.8: 8 анимированных ботов, 600 с, loopback): 0 замёрзших плиток, 0,80 ядра и 906 МБ на сессию.
  `MAX_SESSIONS=4` на VM 8 vCPU / 16 ГБ рядом с Jitsi (упор в CPU). SFU и приём зрителем не замерялись.

**Проверено вживую** (e2e/live/ac-1-end-to-end.spec.ts, 3/3): оператор и 6 view-ботов в одном realm, стук с ценой,
Admit двух инструментов, Mute FilterToggle и Kick карточки-модератора человеком-модератором. Что выяснилось:
- роль moderator Jicofo выдаёт после CONFERENCE_JOINED: `enableLobby` — только после USER_ROLE_CHANGED (`moderator()`
  в jitsi-join.ts), иначе «user is not moderator»;
- стоковый Prosody не пускает модератора по JWT мимо лобби (нет `mod_token_lobby_bypass`). Свой модуль `callgrid_lobby_bypass` (deploy/jitsi/prosody-plugins-custom,
  `XMPP_MUC_MODULES`): owner и роль moderator в `muc-occupant-pre-join`, приоритет −3. Без роли вход висит. R-8 — вариант 1.
Опрос (S4) вживую не прогнан; на нём — запасной план выше.

## Последствия

- Инварианты: новых нет; правило без `check:` в INVARIANTS.md не попадает.
- Зависимости: нет. lib-jitsi-meet грузится с Jitsi-хоста (`/libs/lib-jitsi-meet.min.js`), не из npm.
- Модули: engine (realm, роли, лобби, тихий аудиотрек, опрос), launcher (роли JWT уже есть в `ports.ts`),
  jitsi (лобби, polls и модуль Prosody в стенде; на VM — тот же deploy/jitsi). Контракты не меняются.
