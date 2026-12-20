# Модуль brain

- Владелец: naezo (см. OWNERS)
- Пути: src/modules/brain/, tests/brain/
- Контракты: `protocol.ts`, `planner.ts`
- Связанные ADR: ADR-0004 (`lobby.denied` без `by` = технический сбой)

## Назначение

Сессия разговора: поток запроса §5.1 (planner → стуки → UI → live), очередь из одного запроса, маппинг
событий движка §5.8, голос эксперта (§5.6, FilterToggle). Здесь не вызывают LLM и Monid напрямую: всё
приходит зависимостями.

## Публичный API

- `createSession(SessionDeps)` (`session.ts`) возвращает `{ state, end, ledger(label, costUsd), connected(),
  onEvent(e: BodyToBrain), dispose() }`. `ledger` — строка TTS на Switchboard (R-14, kqg.57), `connected` —
  начальная плитка Switchboard (kqg.59).
  `SessionDeps`: `emit`, `plan`, `generate` (стрим программы/патча), `makeLobby` (`need`/`admit`/
  `deny(toolId, failed?)`/`kick`), `makeHost` (runtime openui), `voice?`, `admitWaitMs?` (8 с),
  `setZeroOnly?` (Mute Switchboard), `board?` (`mode`/`capUsd`/`spentUsd` для Switchboard), `llmTokens?`
  (сумма токенов сессии), `humanGoneMs?` (60 с), `maxRequests?` (8). `makeHost` даёт и `bind` (→ `tool.bind`).
  `tool.leave` лобби у привязанного с `done` brain глотает (хост остаётся), транзитный без хоста ≤ 1: второй
  уходит сразу с `no host · running` (kqg.55, kqg.64).
  События: `chat.received` (без `toKey`), `lobby.admitted`/`lobby.denied`, `human.joined`/`human.left`,
  `tile.muted`, `tile.kicked` (инструмент — lobby, Switchboard — реплика и перезаход оператора движком,
  иначе — host), `poll.answered`.
- `createVoice({synth, onCost?})` (`voice.ts`): `speak(key, text)` → `speak` с `audioUrl`
  `/api/audio/:id` или `subtitle`; `audio(id)` для `ServerOpts.audio`. `Synth` реализует `monid/tts.ts`.

## Зависит от

`src/contracts`. Реализации зависимостей (llm, monid, openui) подставляет `src/main.ts` (`brainFor`).

## Заметки для воркера

- TTL и конец сессии ведёт `server/sessions.ts` (0fi.64); `onEnd` убран.
- Привязанный инструмент шлёт события с `toolId` без `key`: Mute/Kick хост-плитки и голос после bind теряются
  (callgrid-hzf.26).
- Плитку оператора Switchboard (строки из `tool.*` лобби, ticker, `status` по состоянию запроса) шлёт brain:
  начальную — на `connected()` (сразу после session.init; от неё движок шлёт engine.ready), повторно на `engine.ready`. `session.init` — server/bootstrap. `llmTokensLastAction` — `SessionDeps.llmTokens`
  (разность от начала запроса, Mute/Kick/Poll → 0). Строка TTS в ledger — `session.ledger` из `onCost` (kqg.57).
- Лимиты §5.4 подключены в `brainFor` (`limitsFromEnv`, `llmCall`, `ttsAllowed`; `maxRequests` =
  `MAX_PROMPTS_PER_SESSION`). Хосты способностей известны только после конца стрима — bind поздний (kqg.55).
- `toolProvider` в `session.ts` держит третью копию списка способностей, `Out` — своя: callgrid-0fi.21.
- `voice` — один на сессию (`brainFor`), клипы адресуются `randomUUID` и живут до конца процесса. `$0-only` и
  место под cap решает обёртка в main.ts (`ttsAllowed`, `canSpend`/`hold` на `TTS_EST_USD`); `paid`/`stop` убраны (kqg.58).
