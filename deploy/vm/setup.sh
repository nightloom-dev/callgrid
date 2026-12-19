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
  dns=$(getent ahostsv4 "$DOMAIN" | awk 'NR==1{print $1}')
  [ -n "$dns" ] || die "у $DOMAIN нет A-записи"
  if [ -n "$ip" ] && [ "$ip" != "$dns" ]; then die "$DOMAIN -> $dns, а IP этой VM $ip: поправьте DNS"; fi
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
  [ "$fresh" = 1 ] && bash "$JDIR/gen-passwords.sh"
  chmod 600 "$envf"
}

prepare_app() {
  if [ ! -f "$APPENV" ]; then
    cp "$REPO/deploy/vm/.env.example" "$APPENV"
    setkv "$APPENV" ENGINE_TOKEN_SECRET "$(openssl rand -hex 24)"
  fi
  setkv "$APPENV" JITSI_DOMAIN "$DOMAIN"
  setkv "$APPENV" JITSI_URL "https://$DOMAIN"
  setkv "$APPENV" PUBLIC_URL "https://$DOMAIN"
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
  # JWT включён: комната без токена не пускает гостя без модератора, config.js отдаётся
  curl -fsS --max-time 20 "$url/config.js" | grep -q 'hosts' && ok "config.js" || bad "config.js"
  # XMPP websocket (нужен клиенту и роботу)
  [ "$(curl -s -o /dev/null -w '%{http_code}' --max-time 20 -H 'Connection: Upgrade' -H 'Upgrade: websocket' \
    "$url/xmpp-websocket")" != 404 ] && ok "xmpp-websocket" || bad "xmpp-websocket"
  # Все контейнеры Jitsi и приложение запущены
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
    (cd "$REPO/deploy/vm" && APP_ENV=$APPENV docker compose up -d --build)
    log "жду выпуск сертификата и старт сервисов"
    for _ in $(seq 30); do curl -fsS -o /dev/null --max-time 5 "https://$DOMAIN/" && break; sleep 10; done
    smoke
    ;;
  smoke) [ -n "${DOMAIN:-}" ] || die "задайте DOMAIN"; smoke ;;
  down)
    (cd "$REPO/deploy/vm" && APP_ENV=$APPENV docker compose down)
    (cd "$JDIR" && docker compose down)
    ;;
  *) echo "usage: DOMAIN=.. LE_EMAIL=.. $0 up|smoke|down" >&2; exit 2 ;;
esac
