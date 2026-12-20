# Модуль contract

- Владелец: naezo (см. OWNERS)
- Пути: src/contracts/ (тесты — tests/contracts/)
- Контракты: весь модуль; `docs/architecture/contracts/README.md` — порядок изменения
- Связанные ADR: ADR-0003 (раскладка), ADR-0004 (роли JWT в `JitsiAuth`)

## Назначение

Типы и проверки на стыках модулей и процессов (SPEC §4). Здесь нет логики, кроме валидаторов. Код
воркеру менять нельзя (`worker_protected`), любое изменение идёт через ADR.

## Публичный API

Всё импортируется из `src/contracts/index.ts`; `import type` прямо из файла контракта (engine, tiles) тоже допустим.

- `tiles.ts`: `TileKind` (10 видов + служебная `Tool`), `ToolState`, `TileSpec<K>`, `TileProps` (SPEC §4.1, §7).
- `protocol.ts`: `BrainToBody`, `BodyToBrain` (дискриминатор `t`, обязательный `ts`), `Parsed<T>`,
  `parseBrainToBody`, `parseBodyToBrain`. Сообщения проверяют сервер (вход WS, replay) и движок.
- `planner.ts`: `Capability`, `CapabilityArgs`, `Plan`, `parsePlan` (SPEC §5.2).
- `ports.ts` (SPEC §4.3): `JitsiAuth`, `EngineHost`, `SessionMeta`, `SessionHandle`, `Sessions`,
  `TileRenderer`, `TileRendererMap`.
- `check.ts`: мини-валидаторы (`obj`, `str`, `num`, `oneOf`, `list`, …), на них построены `parse*`.
- `fixtures/`: `scenario-a.jsonl`, `scenario-b.jsonl` (Brain → Body для replay), `events.jsonl` (Body → Brain).
  Проверка — `tests/contracts/fixtures.test.ts`.

## Зависит от

Ни от чего: контракты — листья (INV-7).

## Заметки для воркера

- Остальные стыки внутри процесса структурные, их объявляет потребитель (ARCHITECTURE.md, «Границы»).
  Повторять здесь объявленные типы или рантайм-списки (способности, `Out`) в модулях нельзя: callgrid-0fi.21.
- Комментарий в `tiles.ts` про approve «unwinned» устарел: с коммита 29a0a4f все модули на naezo.
