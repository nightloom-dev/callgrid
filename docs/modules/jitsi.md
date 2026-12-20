# Модуль jitsi — dev-стенд и деплой

- Владелец: naezo (OWNERS)
- Пути: `deploy/`; порт `JitsiAuth` — `src/contracts/ports.ts`, реализация — `src/modules/launcher/`
- Связанные ADR: ADR-0004 (лобби и polls в конфиге стенда); R-2 в CONFLICTS

## Назначение
Стоковые образы docker-jitsi-meet, меняем `.env` (R-2) и добавляем свой модуль Prosody `callgrid_lobby_bypass` (ADR-0004, `deploy/jitsi/prosody-plugins-custom/*.lua`; копируют `jitsi-dev.sh` и `vm/setup.sh`). S0, AC-0.2.

## Публичный API
- `npm run jitsi:dev` (= `bash deploy/jitsi-dev.sh`, по умолчанию up) (также `down`, `status`). Нужны docker и openssl.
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
Живой `up` и вход по JWT проверены (e2e-live M0/M1). Стоковый Prosody не пускает модератора по JWT мимо лобби:
свой модуль `deploy/jitsi/prosody-plugins-custom/mod_callgrid_lobby_bypass.lua` (`XMPP_MUC_MODULES=callgrid_lobby_bypass`
в `deploy/jitsi/.env.example`, ADR-0004) — исключение из «меняем только `.env`». Его копируют `jitsi-dev.sh`
и `deploy/vm/setup.sh` (smoke проверяет, что модуль загружен; 0fi.66). Подробности `createJitsiAuth` — в launcher.md.
`XMPP_CONFIGURATION=smacks_hibernation_time = 10;` (VirtualHost; `GLOBAL_CONFIG` перебивается `conf.d`): боты упавшего Chromium уходят из комнаты ≤ ~10 с, а не 60 (callgrid-hzf.16).

## Прод на VM (`deploy/vm/`)
`deploy/vm/setup.sh` — идемпотентный, root, Ubuntu 22.04/24.04: docker, стоковый docker-jitsi-meet `stable-11509-2`
в `/opt/callgrid/jitsi` (шаблон `deploy/jitsi/.env.example` + прод: `PUBLIC_URL=https://<домен>`, Let's Encrypt,
HTTP→HTTPS), приложение (`deploy/vm/Dockerfile`: Node 24 + Chromium Playwright, `docker-compose.yml`) с
`/opt/callgrid/app.env` (из `deploy/vm/.env.example`, chmod 600, `JWT_APP_SECRET` общий с Jitsi), затем smoke
(TLS, `config.js`, xmpp-websocket, контейнеры, UDP 10000). Команды: `up` (по умолчанию), `smoke`, `down`.
Лаунчер — на том же домене, `https://<домен>/callgrid/` (nginx web Jitsi: `deploy/vm/callgrid.nginx.conf`, порт приложения наружу не публикуется; URL лаунчера — относительные). `JVB_ADVERTISE_IPS` = публичный IP. Командный VPS не используем (R-3). Не проверено: живой прогон (VM ещё нет), только `bash -n`.

### Инструкция человеку
1. Создать почасовую VM Ubuntu 24.04, 8 vCPU / 16 ГБ (Hetzner или DigitalOcean) на 2026-12-20 06:00Z … 2026-12-22 08:00Z.
2. Домен: поддомен своего домена или DuckDNS; A-запись `<домен>` → публичный IP VM (проверить: `dig +short <домен>`).
3. Файрвол облака: входящие 22/tcp, 80/tcp (выпуск сертификата), 443/tcp, 10000/udp.
4. На VM: `git clone <репо> && cd callgrid`, затем
   `sudo DOMAIN=<домен> LE_EMAIL=<почта> bash deploy/vm/setup.sh`.
5. Скрипт создаст `/opt/callgrid/app.env`: вписать `ANTHROPIC_API_KEY` и `MONID_API_KEY` (только там, в репо — никогда),
   повторить `sudo DOMAIN=… LE_EMAIL=… bash deploy/vm/setup.sh`. Зелёный smoke — готово.
6. По окончании окна VM удалить; `setup.sh down` остановит сервисы.
