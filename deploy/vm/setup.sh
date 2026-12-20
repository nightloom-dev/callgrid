#!/usr/bin/env bash
# Прод на новой Ubuntu 22.04/24.04 VM (запускает человек, от root). Идемпотентен: повторный запуск ничего не ломает.
#   sudo DOMAIN=cg.example.com LE_EMAIL=me@example.com bash deploy/vm/setup.sh [up|smoke|down]
# Что делает: docker, стоковый docker-jitsi-meet (JWT, гости, лобби, Let's Encrypt), приложение (Node 24 + Chromium), smoke.
# Нужны: DNS A-запись DOMAIN -> IP этой VM, открытые 80/tcp (выпуск сертификата), 443/tcp, 10000/udp.
set -euo pipefail

JITSI_TAG=stable-11509-2 # синхронно с deploy/jitsi/.env.example и deploy/jitsi-dev.sh
REPO=$(cd "$(dirname "$0")/../.." && pwd)
BASE=${BASE:-/opt/callgrid}
JDIR=$BASE/jitsi
APPENV=$BASE/app.env

log() { printf '[setup] %s\n' "$*"; }
die() { printf '[setup] ОШИБКА: %s\n' "$*" >&2; exit 1; }

# Заменить/добавить KEY=VAL в файле (значения без перевода строки).
setkv() { # file key val
  sed -i "/^#\? *$2=/d" "$1"
  printf '%s=%s\n' "$2" "$3" >>"$1"
}
getkv() { sed -n "s/^$2=//p" "$1" | tail -1; }

check() {
  [ "$(id -u)" = 0 ] || die "нужен root (sudo)"
  [ -n "${DOMAIN:-}" ] || die "задайте DOMAIN=<домен>"
  [ -n "${LE_EMAIL:-}" ] || die "задайте LE_EMAIL=<почта для Let's Encrypt>"
  [[ $DOMAIN =~ ^[A-Za-z0-9.-]+$ ]] || die "DOMAIN выглядит неверно: $DOMAIN"
  local ip dns
  ip=$(curl -fsS4 https://api.ipify.org || true)
  dns=$(getent ahostsv4 "$DOMAIN" | awk 'NR==1{print $1}' || true)
  [ -n "$dns" ] || die "у $DOMAIN нет A-записи: создайте её на публичный IP VM и подождите DNS"
  [ -n "$ip" ] || die "не удалось узнать публичный IP VM (api.ipify.org недоступен)"
  [ "$ip" = "$dns" ] || die "$DOMAIN -> $dns, а IP этой VM $ip: поправьте DNS"
  PUBLIC_IP=$ip
}

install_docker() {
  command -v docker >/dev/null && docker compose version >/dev/null 2>&1 && return
  log "ставлю docker"
  curl -fsSL https://get.docker.com | sh
}

prepare_jitsi() {
  mkdir -p "$JDIR/config"
  if [ ! -f "$JDIR/env.example" ]; then
    log "качаю docker-jitsi-meet $JITSI_TAG"
    curl -fsSL "https://github.com/jitsi/docker-jitsi-meet/archive/refs/tags/$JITSI_TAG.tar.gz" |
      tar -xz -C "$JDIR" --strip-components=1
  fi
  local envf=$JDIR/.env k v fresh=0
  if [ ! -f "$envf" ]; then
    cp "$JDIR/env.example" "$envf"
    fresh=1
  fi
  # накладываем общий шаблон, потом прод-значения; секрет и пароли не перетираем при повторном запуске
  local secret
  secret=$(getkv "$envf" JWT_APP_SECRET)
  while IFS='=' read -r k v; do
    case $k in '' | '#'*) continue ;; esac
    setkv "$envf" "$k" "$v"
  done <"$REPO/deploy/jitsi/.env.example"
  if [ -z "$secret" ] || [ "$secret" = change-me ]; then secret=$(openssl rand -hex 24); fi
  setkv "$envf" JWT_APP_SECRET "$secret"
  setkv "$envf" CONFIG "$JDIR/config"
  setkv "$envf" PUBLIC_URL "https://$DOMAIN"
  setkv "$envf" DISABLE_HTTPS 0
  setkv "$envf" ENABLE_HTTP_REDIRECT 1
  setkv "$envf" HTTP_PORT 80
  setkv "$envf" HTTPS_PORT 443
  setkv "$envf" ENABLE_LETSENCRYPT 1
  setkv "$envf" LETSENCRYPT_DOMAIN "$DOMAIN"
  setkv "$envf" LETSENCRYPT_EMAIL "$LE_EMAIL"
  if [ "$fresh" = 1 ]; then bash "$JDIR/gen-passwords.sh"; fi
  rm -f "$JDIR/.env.bak" # gen-passwords оставляет копию с секретами
  setkv "$envf" LETSENCRYPT_ACME_SERVER letsencrypt # по умолчанию в релизе ZeroSSL
  setkv "$envf" JVB_ADVERTISE_IPS "$PUBLIC_IP"
  # плитки шлют мало кадров (статика — 1 кадр/с): по оценке полосы JVB гасит видео «to save bandwidth»
  setkv "$envf" JVB_CC_TRUST_BWE false
  # лаунчер на том же домене: nginx web проксирует /callgrid/ на контейнер приложения (R-3, kqg.10)
  mkdir -p "$JDIR/config/web/nginx-custom"
  local ng=$JDIR/config/web/nginx-custom/callgrid.conf
  cmp -s "$REPO/deploy/vm/callgrid.nginx.conf" "$ng" || { [ -f "$ng" ] && WEB_RESTART=1; cp "$REPO/deploy/vm/callgrid.nginx.conf" "$ng"; } # первый выпуск: web ещё не поднят с этим файлом, рестарт не нужен
  # плитки без обрезки, без водяного знака; перезапись целиком — повтор не дублирует строки.
  # web дописывает их в config.js только при старте: новый или изменённый файл — рестарт web (на первом выпуске лишний, безвреден)
  for f in custom-config.js custom-interface_config.js; do
    cmp -s "$REPO/deploy/jitsi/web/$f" "$JDIR/config/web/$f" || { WEB_RESTART=1; cp "$REPO/deploy/jitsi/web/$f" "$JDIR/config/web/$f"; }
  done
  # свой модуль Prosody (ADR-0004): без него модератор по JWT висит в лобби
  mkdir -p "$JDIR/config/prosody/prosody-plugins-custom"
  cp "$REPO"/deploy/jitsi/prosody-plugins-custom/*.lua "$JDIR/config/prosody/prosody-plugins-custom/"
  chmod 600 "$envf"
  # каталоги томов заранее и владельцем uid 1000: созданные демоном (root) web и prosody писать не могут ("/storage is not writable")
  grep -oE '\$\{CONFIG\}[^:]+' "$JDIR/docker-compose.yml" | sed "s#\${CONFIG}#$JDIR/config#" | xargs mkdir -p
  chown -R 1000:1000 "$JDIR/config"
}

prepare_app() {
  if [ ! -f "$APPENV" ]; then
    cp "$REPO/deploy/vm/.env.example" "$APPENV"
    setkv "$APPENV" ENGINE_TOKEN_SECRET "$(openssl rand -hex 24)"
  fi
  setkv "$APPENV" JITSI_DOMAIN "$DOMAIN"
  setkv "$APPENV" JITSI_URL "https://$DOMAIN"
  setkv "$APPENV" PUBLIC_URL "https://$DOMAIN/callgrid"
  setkv "$APPENV" JWT_APP_ID "$(getkv "$JDIR/.env" JWT_APP_ID)"
  setkv "$APPENV" JWT_APP_SECRET "$(getkv "$JDIR/.env" JWT_APP_SECRET)"
  chmod 600 "$APPENV"
  for k in ANTHROPIC_API_KEY MONID_API_KEY; do
    [ -n "$(getkv "$APPENV" $k)" ] || log "ВНИМАНИЕ: заполните $k в $APPENV и выполните: $0 up"
  done
}

firewall() {
  command -v ufw >/dev/null && ufw status | grep -q 'Status: active' || return 0
  ufw allow 80/tcp && ufw allow 443/tcp && ufw allow 10000/udp
}

smoke() {
  local fail=0 url=https://$DOMAIN
  ok() { log "OK   $1"; }
  bad() { log "FAIL $1"; fail=1; }
  # TLS валиден (curl без -k) и Jitsi отдаёт страницу
  curl -fsS -o /dev/null --max-time 20 "$url/" && ok "TLS+web $url" || bad "TLS+web $url"
  # config.js: включены auth+гости (anonymousdomain) и верный PUBLIC_URL (wss://<домен>/)
  local cfg
  cfg=$(curl -fsS --max-time 20 "$url/config.js" || true)
  [[ $cfg == *anonymousdomain* && $cfg == *"wss://$DOMAIN/"* ]] && ok "config.js" || bad "config.js"
  # лаунчер: 200 с маркером прокси (его ставит callgrid.nginx.conf только на ответ приложения, не на страницу Jitsi)
  local hdr
  hdr=$(curl -s -o /dev/null -D - --max-time 20 "$url/callgrid/" || true)
  grep -qi '^x-callgrid-app: 1' <<<"$hdr" && ok "launcher /callgrid/" || bad "launcher /callgrid/"
  # XMPP websocket (нужен клиенту и роботу)
  [ "$(curl -s -o /dev/null -w '%{http_code}' --max-time 20 -H 'Connection: Upgrade' -H 'Upgrade: websocket' \
    "$url/xmpp-websocket")" != 404 ] && ok "xmpp-websocket" || bad "xmpp-websocket"
  # свой модуль Prosody на месте и не ругнулся в логе (ADR-0004)
  [ -f "$JDIR/config/prosody/prosody-plugins-custom/mod_callgrid_lobby_bypass.lua" ] || bad "prosody: нет mod_callgrid_lobby_bypass.lua"
  if (cd "$JDIR" && docker compose logs prosody 2>&1) | grep -qiE 'callgrid_lobby_bypass.*(not found|error)|(not found|error).*callgrid_lobby_bypass'; then
    bad "prosody: callgrid_lobby_bypass не загружен"
  else ok "prosody module callgrid_lobby_bypass"; fi
  # контейнеры Jitsi и приложение запущены
  [ -z "$(cd "$JDIR" && docker compose ps --status exited --status restarting -q)" ] && ok "jitsi containers" || bad "jitsi containers"
  [ -n "$(cd "$REPO/deploy/vm" && APP_ENV=$APPENV docker compose ps --status running -q)" ] && ok "app container" || bad "app container"
  # JVB: UDP 10000 проверить снаружи нельзя; слушает ли он — можно
  ss -lun | grep -q ':10000 ' && ok "udp 10000 слушается" || bad "udp 10000 не слушается"
  [ "$fail" = 0 ] && log "smoke: всё зелёное. Откройте $url/test?jwt=<mint> (см. docs/modules/jitsi.md)" || die "smoke красный"
}

case ${1:-up} in
  up)
    check
    install_docker
    prepare_jitsi
    prepare_app
    firewall
    (cd "$JDIR" && docker compose up -d)
    # конфиг nginx копируется в web при старте контейнера
    if [ "${WEB_RESTART:-0}" = 1 ]; then (cd "$JDIR" && docker compose restart web); fi
    (cd "$REPO/deploy/vm" && APP_ENV=$APPENV docker compose up -d --build)
    log "жду выпуск сертификата и старт сервисов"
    for _ in $(seq 30); do curl -fsS -o /dev/null --max-time 5 "https://$DOMAIN/callgrid/" && break; sleep 10; done
    smoke
    ;;
  smoke) [ -n "${DOMAIN:-}" ] || die "задайте DOMAIN"; smoke ;;
  down)
    (cd "$REPO/deploy/vm" && APP_ENV=$APPENV docker compose down)
    (cd "$JDIR" && docker compose down)
    ;;
  *) echo "usage: DOMAIN=.. LE_EMAIL=.. $0 up|smoke|down" >&2; exit 2 ;;
esac
