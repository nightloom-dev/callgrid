# Module server

- Owner: naezo (see OWNERS)
- Paths: src/modules/server/, tests/server/
- Contracts: `protocol.ts` (WS), `ports.ts` (`Sessions`, `SessionHandle`)
- Related ADRs: ADR-0003, ADR-0005 (`ws`)

## Purpose

HTTP static files for the engine and fonts, a WS hub with "one connection per session", fixture replay, an event journal, a session
registry (SPEC §4.2, §5.1, §6.5).

## Public API

- `startServer(ServerOpts): Promise<Hub>` (`server.ts`). Serves `dist/`, `/assets/`, `GET /api/audio/:id`
  (`opts.audio`); `opts.handle` (launcher) takes `GET /` and `POST /api/sessions`. WS `/ws?session=&token=`
  is checked by `opts.auth`. Without `auth` it lets clients in only in replay mode. Engine connection → `opts.onConnect`.
  Input is checked by `parseBodyToBrain`, written to `journal`, and `onEvent` is called. `Hub.send(session, msg)`
  returns `false` if the engine is not connected.
- `parseReplay(text)`: lines `{at, msg}`, each checked by `parseBrainToBody`.
- `run(argv, brain?)` (`cli.ts`): `PORT`, `JOURNAL_PATH` (default `logs/events.jsonl`),
  `--replay <scenario>` (an error with `NODE_ENV=production`). `brain(hub)` returns `auth`/`onEvent`/`onConnect`/`audio`/`handle` and `onStart(hub)`,
  the wiring is in `src/main.ts`.
- `createSessions(SessionsOpts)` (`sessions.ts`): the `Sessions` port (`create`/`get`/`end`) plus `auth`,
  `onEvent` and `connect(id)` for `ServerOpts`. Limit `max`, TTL `ttlMs` (the only TTL timer, 0fi.64),
  `session.end` from brain ends the session, `end` calls `brain.dispose`. `connect` calls `brain.connected?.()`.
- `bootstrap(handle, auth, {domain, jitsiUrl})` (`bootstrap.ts`): the first message to the engine on `onConnect` is
  `session.init` (operator/view/tool JWTs, `libUrl`). Then `main.ts` calls `sessions.connect`, and brain sends
  the Switchboard tile (kqg.59). The engine sends `engine.ready` when its operator bot has joined.

## Depends on

`ws`, `node:http`, `src/contracts`. Brain is wired structurally (`SessionsOpts.makeBrain`).

## Notes for the worker

