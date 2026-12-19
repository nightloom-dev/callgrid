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
  (60 с), `maxRequests?` (8), `onEnd?`. `makeHost` даёт и `bind` (→ `tool.bind`, нет хоста → `tool.leave`).
  События: `chat.received` (без `toKey`), `lobby.admitted`/`lobby.denied`, `human.joined`/`human.left`,
  `tile.muted`, `tile.kicked` (инструмент — lobby, Switchboard — реплика и перезаход оператора движком,
  иначе — host), `poll.answered`.
- `createVoice({synth, paid, onCost?})` (`voice.ts`): `speak(key, text)` → `speak` с `audioUrl`
  `/api/audio/:id` или `subtitle`; `audio(id)` для `ServerOpts.audio`. `Synth` реализует `monid/tts.ts`.

## Зависит от

`src/contracts`. Реализации зависимостей (llm, monid, openui) подставляет `src/main.ts` (`brainFor`).

## Заметки для воркера

- TTL и конец сессии ведёт `server/sessions.ts`; `onEnd` в проде не передаётся (callgrid-0fi.64).
- Плитку оператора Switchboard (строки из `tool.*` лобби, ticker) шлёт brain: начальную — на `engine.ready`. `session.init` — server/bootstrap. `status`/`llmTokensLastAction` — константы (kqg.41).
- `maxRequests` — константа, не `MAX_PROMPTS_PER_SESSION` из spend (callgrid-0fi.63).
- `toolProvider` в `session.ts` держит третью копию списка способностей, `Out` — своя: callgrid-0fi.21.
- Один `voice` на процесс (`brainFor`, `paid: true`), клипы адресуются `randomUUID`.
