# Модуль launcher

- Владелец: naezo (см. OWNERS)
- Пути: src/modules/launcher/, tests/launcher/
- Контракты: `ports.ts` (`JitsiAuth`, `EngineHost`)
- Связанные ADR: ADR-0004 (роли JWT); ADR-0006 (`playwright-core`) — ещё не написан, его заводит U9

## Назначение

Сейчас: короткоживущие JWT Jitsi на комнату. По SPEC §6.5 (U9, callgrid-kqg.7) добавятся страница `/`,
`POST /api/sessions`, лимиты и очередь, `EngineHost` (headless Chromium или `manual`).

## Публичный API

- `createJitsiAuth({appId, secret, domain, ttlSec?, now?}).mint(room, role, name)` (`jitsi-auth.ts`, реэкспорт
  из `index.ts`): HS256 на `node:crypto`, `aud/iss = appId`, `sub = domain`, `exp` 15 мин,
  `context.user.moderator` у human/operator/view, у tool его нет. Тест: `tests/launcher/jitsi-auth.test.ts`.

## Зависит от

`node:crypto`. Секрет общий с Jitsi (`JWT_APP_SECRET`, см. jitsi.md).

## Заметки для воркера

- `jitsi-auth.ts` объявляет свои `JitsiAuth`/`JitsiRole` вместо типа из `src/contracts/ports.ts`:
  callgrid-0fi.45.
- В прод `createJitsiAuth` пока не вызывается: токены для `session.init` выпускает задача callgrid-7ab.36.
