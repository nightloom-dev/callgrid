# Модуль server

- Владелец: naezo (см. OWNERS)
- Пути: src/modules/server/, tests/server/
- Контракты: `protocol.ts` (WS), `ports.ts` (`Sessions`, `SessionHandle`)
- Связанные ADR: ADR-0003, ADR-0005 (`ws`)

## Назначение

HTTP-статика движка и шрифтов, WS-хаб «одно соединение на сессию», replay фикстур, журнал событий, реестр
сессий (SPEC §4.2, §5.1, §6.5).

## Публичный API

- `startServer(ServerOpts): Promise<Hub>` (`server.ts`). Отдаёт `dist/`, `/assets/`, `GET /api/audio/:id`
  (`opts.audio`); `opts.handle` (лаунчер) забирает `GET /` и `POST /api/sessions`. WS `/ws?session=&token=`
  проверяет `opts.auth`. Без `auth` пускает только в режиме replay. Подключение движка → `opts.onConnect`.
  Вход проверяет `parseBodyToBrain`, пишет `journal` и вызывает `onEvent`. `Hub.send(session, msg)`
  возвращает `false`, если движок не подключён.
- `parseReplay(text)`: строки `{at, msg}`, каждая проверена `parseBrainToBody`.
- `run(argv, brain?)` (`cli.ts`): `PORT`, `JOURNAL_PATH` (по умолчанию `logs/events.jsonl`),
  `--replay <сценарий>` (при `NODE_ENV=production` — ошибка). `brain(hub)` возвращает `auth`/`onEvent`/`onConnect`/`audio`/`handle` и `onStart(hub)`,
  связывание — в `src/main.ts`.
- `createSessions(SessionsOpts)` (`sessions.ts`): порт `Sessions` (`create`/`get`/`end`) плюс `auth`,
  `onEvent` и `connect(id)` для `ServerOpts`. Лимит `max`, TTL `ttlMs` (единственный таймер TTL, 0fi.64),
  `session.end` от brain завершает сессию, `end` вызывает `brain.dispose`. `connect` зовёт `brain.connected?.()`.
- `bootstrap(handle, auth, {domain, jitsiUrl})` (`bootstrap.ts`): первое сообщение движку на `onConnect` —
  `session.init` (JWT operator/view/tool, `libUrl`). Следом `main.ts` зовёт `sessions.connect`, и brain шлёт
  плитку Switchboard (kqg.59). `engine.ready` движок шлёт, когда вошёл её бот-оператор.

## Зависит от

`ws`, `node:http`, `src/contracts`. Brain подключается структурно (`SessionsOpts.makeBrain`).

## Заметки для воркера

