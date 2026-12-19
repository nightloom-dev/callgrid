# Модуль launcher

- Владелец: naezo (см. OWNERS)
- Пути: src/modules/launcher/, tests/launcher/
- Контракты: `ports.ts` (`JitsiAuth`, `EngineHost`)
- Связанные ADR: ADR-0004 (роли JWT); ADR-0007 (`playwright-core`)

## Назначение

Сейчас: короткоживущие JWT Jitsi на комнату. По SPEC §6.5 (U9, callgrid-kqg.7) добавятся страница `/`,
`POST /api/sessions`, лимиты и очередь, `EngineHost` (headless Chromium или `manual`).

## Публичный API

- `createJitsiAuth({appId, secret, domain, ttlSec?, now?}).mint(room, role, name)` (`jitsi-auth.ts`, реэкспорт
  из `index.ts`): HS256 на `node:crypto`, `aud/iss = appId`, `sub = domain`, `exp` 15 мин,
  `context.user.moderator` у human/operator/view, у tool его нет. Тест: `tests/launcher/jitsi-auth.test.ts`.

- `createLauncher({sessions, host, auth, jitsiUrl, engineUrl, maxSessions, ttlMs})` (`launcher.ts`): `handle(req,res)` —
  `GET /` и `POST /api/sessions` (лимиты MAX_SESSIONS и IP 3/час → 503/429 с `retryAfter`, ждёт `engine.ready` ≤ 6 с, TTL).
  Подключается в `server` хуком `ServerOpts.handle`; в `main.ts` — при `ENGINE_MODE=chromium`.
- `createPlaywrightHost({max, executablePath, onGone})` (`engine-host.ts`): тёплый Chromium (`warm()` из main при старте; сброс по `disconnected`), context на сессию. `trustProxy` (env `TRUST_PROXY=1`): IP из X-Forwarded-For.
  Живой Chromium в тестах не гонялся (не проверено).

## Зависит от

`node:crypto`, `playwright-core`. Секрет общий с Jitsi (`JWT_APP_SECRET`, см. jitsi.md).

## Заметки для воркера

- `jitsi-auth.ts` объявляет свои `JitsiAuth`/`JitsiRole` вместо типа из `src/contracts/ports.ts`:
  callgrid-0fi.45.
- В прод `createJitsiAuth` пока не вызывается: токены для `session.init` выпускает задача callgrid-7ab.36.
