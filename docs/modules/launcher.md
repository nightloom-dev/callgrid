# Модуль launcher

- Владелец: naezo (см. OWNERS)
- Пути: src/modules/launcher/, tests/launcher/
- Контракты: `ports.ts` (`JitsiAuth`, `EngineHost`)
- Связанные ADR: ADR-0004 (роли JWT); ADR-0007 (`playwright-core`)

## Назначение

Короткоживущие JWT Jitsi на комнату; лаунчер SPEC §6.5: страница `/`, `POST /api/sessions`, лимиты,
`EngineHost` (headless Chromium). Подключается при `ENGINE_MODE=chromium`, иначе — `manual`.

## Публичный API

- `createJitsiAuth({appId, secret, domain, ttlSec?, now?}).mint(room, role, name)` (`jitsi-auth.ts`, реэкспорт
  из `index.ts`): HS256 на `node:crypto`, `aud/iss = appId`, `sub = domain`, `exp` 15 мин,
  `context.user.moderator` у human/operator/view, у tool его нет. Тест: `tests/launcher/jitsi-auth.test.ts`.

- `createLauncher({sessions, host, auth, jitsiUrl, engineUrl, maxSessions})` (`launcher.ts`): `handle(req,res)` —
  `GET /` и `POST /api/sessions` (лимиты MAX_SESSIONS и IP 3/час → 503/429 с `retryAfter`, ждёт `engine.ready` ≤ 6 с; TTL держит server/sessions, sweep гасит движок ушедшей сессии).
  Подключается в `server` хуком `ServerOpts.handle`; в `main.ts` — при `ENGINE_MODE=chromium`.
- `createPlaywrightHost({max, executablePath, onGone})` (`engine-host.ts`): тёплый Chromium (`warm()` из main при старте; сброс по `disconnected`), context на сессию. `trustProxy` (env `TRUST_PROXY=1`): IP из X-Forwarded-For.

## Зависит от

`node:crypto`, `playwright-core`. Секрет общий с Jitsi (`JWT_APP_SECRET`, см. jitsi.md).

## Заметки для воркера

- `sweep` (раз в 2 с) гасит движок, когда сессии нет в `Sessions`. Свой таймер TTL дублирует
  `server/sessions.ts`: callgrid-0fi.64 (approved, ждёт мержа).
