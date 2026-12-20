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

- `createSession(SessionDeps)` (`session.ts`) возвращает `{ onEvent(e: BodyToBrain), dispose() }`.
  `SessionDeps`: `emit`, `plan`, `generate` (стрим программы/патча), `makeLobby` (`need`/`admit`/
  `deny(toolId, failed?)`/`kick`), `makeHost` (runtime openui), `voice?`, `admitWaitMs?` (8 с),
  `setZeroOnly?` (Mute Switchboard), `board?` (`mode`/`capUsd`/`spentUsd` для Switchboard), `humanGoneMs?`
  (60 с), `maxRequests?` (8), `onEnd?`. `makeHost` даёт и `bind` (→ `tool.bind`; нет хоста — ничего,
  `tool.leave` шлёт лобби по done, и привязанному тоже: callgrid-kqg.55).
  События: `chat.received` (без `toKey`), `lobby.admitted`/`lobby.denied`, `human.joined`/`human.left`,
  `tile.muted`, `tile.kicked` (инструмент — lobby, Switchboard — реплика и перезаход оператора движком,
  иначе — host), `poll.answered`.
- `createVoice({synth, paid, onCost?})` (`voice.ts`): `speak(key, text)` → `speak` с `audioUrl`
  `/api/audio/:id` или `subtitle`; `audio(id)` для `ServerOpts.audio`. `Synth` реализует `monid/tts.ts`.

## Зависит от

`src/contracts`. Реализации зависимостей (llm, monid, openui) подставляет `src/main.ts` (`brainFor`).

## Заметки для воркера

- TTL и конец сессии ведёт `server/sessions.ts`; `onEnd` в проде не передаётся (callgrid-0fi.64).
- Плитку оператора Switchboard (строки из `tool.*` лобби, ticker, `status` по состоянию запроса) шлёт brain:
  начальную — на `connected()` (сразу после session.init; от неё движок шлёт engine.ready), повторно на `engine.ready`. `session.init` — server/bootstrap. `llmTokensLastAction` — `SessionDeps.llmTokens`
  (разность от начала запроса, Mute/Kick/Poll → 0); строки TTS в ней нет (kqg.57).
- Лимиты §5.4 подключены в `brainFor` (`limitsFromEnv`, `llmCall`, `ttsAllowed`; `maxRequests` =
  `MAX_PROMPTS_PER_SESSION`). Хосты способностей известны только после конца стрима — bind поздний (kqg.55).
- `toolProvider` в `session.ts` держит третью копию списка способностей, `Out` — своя: callgrid-0fi.21.
- `voice` — один на сессию (`brainFor`), клипы адресуются `randomUUID` и живут до конца процесса. `paid` всегда
  `true` (`$0-only` решает обёртка `ttsAllowed` в main.ts), `stop()` не зовётся — kqg.58.
