# Модуль server

- Владелец: naezo (см. OWNERS)
- Пути: src/modules/server/, tests/server/
- Контракты: `protocol.ts` (WS), `ports.ts` (`Sessions`, `SessionHandle`)
- Связанные ADR: ADR-0003, ADR-0005 (`ws`)

## Назначение

HTTP-статика движка и шрифтов, WS-хаб «одно соединение на сессию», replay фикстур, журнал событий, реестр
сессий (SPEC §4.2, §5.1, §6.5).

## Публичный API

- `startServer(ServerOpts): Promise<Hub>` (`server.ts`). Отдаёт `dist/` (`/` = `engine.html`), `/assets/`,
  `GET /api/audio/:id` (`opts.audio`). WS `/ws?session=&token=` проверяет `opts.auth`. Без `auth` пускает
  только в режиме replay. Вход проверяет `parseBodyToBrain`, пишет `journal` и вызывает `onEvent`.
  `Hub.send(session, msg)` возвращает `false`, если движок не подключён.
- `parseReplay(text)`: строки `{at, msg}`, каждая проверена `parseBrainToBody`.
- `run(argv, brain?)` (`cli.ts`): `PORT`, `JOURNAL_PATH` (по умолчанию `logs/events.jsonl`),
  `--replay <сценарий>`. `brain(hub)` возвращает `auth`/`onEvent`/`audio`, связывание — в `src/main.ts`.
- `createSessions(SessionsOpts)` (`sessions.ts`): порт `Sessions` (`create`/`get`/`end`) плюс `auth` и
  `onEvent` для `ServerOpts`. Лимит `max`, TTL `ttlMs`, `session.end` от brain завершает сессию,
  `end` вызывает `brain.dispose`.

## Зависит от

`ws`, `node:http`, `src/contracts`. Brain подключается структурно (`SessionsOpts.makeBrain`).

## Заметки для воркера

- На 4ddf921 `createSessions` в прод не подключён: `main.ts` держит свой `Map` с `auth: () => true`, а
  `session.init` никто не шлёт. Задача callgrid-7ab.36. `session.init` надо слать на подключение
  движка: `engine.ready` движок шлёт уже после входа оператора, то есть после `session.init`.
- Нет теста «в бандлах нет ключей» из ADR-0003: callgrid-0fi.46.
