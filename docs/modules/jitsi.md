# Модуль jitsi — dev-стенд и деплой

- Владелец: naezo (OWNERS)
- Пути: `deploy/`, `scripts/jitsi-dev.sh`; `JitsiAuth` живёт в `src/modules/launcher/`
- Связанные ADR: нет (R-2 в CONFLICTS)

## Назначение
Стоковые образы docker-jitsi-meet, меняем только `.env` (R-2). S0, AC-0.2.

## Публичный API
- `npm run jitsi:dev` = `scripts/jitsi-dev.sh up` (также `down`, `status`). Нужны docker и openssl.
- Скрипт качает релиз `stable-11509-2` в `.jitsi-dev/` (в .gitignore), собирает `.env`: `env.example` релиза +
  `deploy/jitsi/.env.example` (JWT, гости, лобби, prejoin off, P2P off, XMPP websocket,
  `PUBLIC_URL=http://localhost:8000`) + пароли `gen-passwords.sh` + случайный `JWT_APP_SECRET`.
- Секрет для launcher: `set -a; . .jitsi-dev/.env` (`JWT_APP_ID`, `JWT_APP_SECRET`), `JITSI_DOMAIN=localhost`.
- Вход: `http://localhost:8000/<room>?jwt=<mint(room,'human',name)>`; лобби — в меню безопасности.
- `createJitsiAuth({appId, secret, domain, ttlSec?, now?}).mint(room, role, name)`: HS256 на `node:crypto`,
  `aud/iss=appId`, `sub=domain`, `room`, `exp` (15 мин), `context.user{name, moderator}`. moderator у
  human/operator/view; у tool нет (стучится в лобби). Тест: `tests/launcher/jitsi-auth.test.ts`.

## Зависит от
docker, openssl, curl.

## Заметки для воркера
Не проверено: живой `up` (docker.sock: permission denied) и вход по JWT в реальный Jitsi. Сухой прогон с
подставным `docker` дал корректный `.env`. Тип `JitsiAuth` пока в launcher, в `src/contracts` — после ADR на порты.
