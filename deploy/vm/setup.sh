#!/usr/bin/env bash
# Production on a fresh Ubuntu 22.04/24.04 VM (run by a human, as root). Idempotent: a rerun breaks nothing.
#   sudo DOMAIN=cg.example.com LE_EMAIL=me@example.com bash deploy/vm/setup.sh [up|smoke|down]
# What it does: docker, stock docker-jitsi-meet (JWT, guests, lobby, Let's Encrypt), the app (Node 24 + Chromium), smoke test.
# Needs: a DNS A record DOMAIN -> this VM's IP, open 80/tcp (certificate issuance), 443/tcp, 10000/udp.
set -euo pipefail

JITSI_TAG=stable-11509-2 # keep in sync with deploy/jitsi/.env.example and deploy/jitsi-dev.sh
REPO=$(cd "$(dirname "$0")/../.." && pwd)
BASE=${BASE:-/opt/callgrid}
JDIR=$BASE/jitsi
APPENV=$BASE/app.env

log() { printf '[setup] %s\n' "$*"; }
die() { printf '[setup] ERROR: %s\n' "$*" >&2; exit 1; }

# Replace/add KEY=VAL in a file (values without newlines).
setkv() { # file key val
  sed -i "/^#\? *$2=/d" "$1"
  printf '%s=%s\n' "$2" "$3" >>"$1"
}
getkv() { sed -n "s/^$2=//p" "$1" | tail -1; }

check() {
  [ "$(id -u)" = 0 ] || die "root required (sudo)"
  [ -n "${DOMAIN:-}" ] || die "set DOMAIN=<domain>"
  [ -n "${LE_EMAIL:-}" ] || die "set LE_EMAIL=<email for Let's Encrypt>"
  [[ $DOMAIN =~ ^[A-Za-z0-9.-]+$ ]] || die "DOMAIN looks invalid: $DOMAIN"
  local ip dns
  ip=$(curl -fsS4 https://api.ipify.org || true)
  dns=$(getent ahostsv4 "$DOMAIN" | awk 'NR==1{print $1}' || true)
  [ -n "$dns" ] || die "$DOMAIN has no A record: create one pointing to the VM public IP and wait for DNS"
  [ -n "$ip" ] || die "could not get the VM public IP (api.ipify.org unreachable)"
  [ "$ip" = "$dns" ] || die "$DOMAIN -> $dns, but this VM's IP is $ip: fix DNS"
  PUBLIC_IP=$ip
}

install_docker() {
  command -v docker >/dev/null && docker compose version >/dev/null 2>&1 && return
  log "installing docker"
  curl -fsSL https://get.docker.com | sh
}

prepare_jitsi() {
  mkdir -p "$JDIR/config"
  if [ ! -f "$JDIR/env.example" ]; then
    log "downloading docker-jitsi-meet $JITSI_TAG"
    curl -fsSL "https://github.com/jitsi/docker-jitsi-meet/archive/refs/tags/$JITSI_TAG.tar.gz" |
      tar -xz -C "$JDIR" --strip-components=1
  fi
  local envf=$JDIR/.env k v fresh=0
  if [ ! -f "$envf" ]; then
    cp "$JDIR/env.example" "$envf"
    fresh=1
  fi
  # apply the shared template, then production values; a rerun does not overwrite the secret and passwords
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
  rm -f "$JDIR/.env.bak" # gen-passwords leaves a copy with secrets
  setkv "$envf" LETSENCRYPT_ACME_SERVER letsencrypt # the release defaults to ZeroSSL
  setkv "$envf" JVB_ADVERTISE_IPS "$PUBLIC_IP"
  # tiles send few frames (static ones 1 fps): based on its bandwidth estimate JVB turns video off "to save bandwidth"
  setkv "$envf" JVB_CC_TRUST_BWE false
  # launcher on the same domain: the web nginx proxies /callgrid/ to the app container (R-3, kqg.10)
  mkdir -p "$JDIR/config/web/nginx-custom"
  local ng=$JDIR/config/web/nginx-custom/callgrid.conf
  cmp -s "$REPO/deploy/vm/callgrid.nginx.conf" "$ng" || { [ -f "$ng" ] && WEB_RESTART=1; cp "$REPO/deploy/vm/callgrid.nginx.conf" "$ng"; } # first release: web is not up with this file yet, no restart needed
  # tiles without clipping, no watermark; whole-file overwrite, so a rerun does not duplicate lines.
  # web appends them to config.js only at start: a new or changed file means a web restart (redundant but harmless on the first release)
  for f in custom-config.js custom-interface_config.js; do
    cmp -s "$REPO/deploy/jitsi/web/$f" "$JDIR/config/web/$f" || { WEB_RESTART=1; cp "$REPO/deploy/jitsi/web/$f" "$JDIR/config/web/$f"; }
  done
  # our own Prosody module (ADR-0004): without it a JWT moderator hangs in the lobby
  mkdir -p "$JDIR/config/prosody/prosody-plugins-custom"
  cp "$REPO"/deploy/jitsi/prosody-plugins-custom/*.lua "$JDIR/config/prosody/prosody-plugins-custom/"
  chmod 600 "$envf"
  # create volume dirs up front, owned by uid 1000: web and prosody cannot write to dirs created by the daemon (root) ("/storage is not writable")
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
    [ -n "$(getkv "$APPENV" $k)" ] || log "WARNING: fill in $k in $APPENV and run: $0 up"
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
  # TLS is valid (curl without -k) and Jitsi serves the page
  curl -fsS -o /dev/null --max-time 20 "$url/" && ok "TLS+web $url" || bad "TLS+web $url"
  # config.js: auth+guests enabled (anonymousdomain) and the correct PUBLIC_URL (wss://<domain>/)
  local cfg
  cfg=$(curl -fsS --max-time 20 "$url/config.js" || true)
  [[ $cfg == *anonymousdomain* && $cfg == *"wss://$DOMAIN/"* ]] && ok "config.js" || bad "config.js"
  # launcher: 200 with the proxy marker (callgrid.nginx.conf sets it only on app responses, not on the Jitsi page)
  local hdr
  hdr=$(curl -s -o /dev/null -D - --max-time 20 "$url/callgrid/" || true)
  grep -qi '^x-callgrid-app: 1' <<<"$hdr" && ok "launcher /callgrid/" || bad "launcher /callgrid/"
  # XMPP websocket (needed by the client and the robot)
  [ "$(curl -s -o /dev/null -w '%{http_code}' --max-time 20 -H 'Connection: Upgrade' -H 'Upgrade: websocket' \
    "$url/xmpp-websocket")" != 404 ] && ok "xmpp-websocket" || bad "xmpp-websocket"
  # our Prosody module is in place and logged no errors (ADR-0004)
  [ -f "$JDIR/config/prosody/prosody-plugins-custom/mod_callgrid_lobby_bypass.lua" ] || bad "prosody: mod_callgrid_lobby_bypass.lua missing"
  if (cd "$JDIR" && docker compose logs prosody 2>&1) | grep -qiE 'callgrid_lobby_bypass.*(not found|error)|(not found|error).*callgrid_lobby_bypass'; then
    bad "prosody: callgrid_lobby_bypass not loaded"
  else ok "prosody module callgrid_lobby_bypass"; fi
  # Jitsi containers and the app are running
  [ -z "$(cd "$JDIR" && docker compose ps --status exited --status restarting -q)" ] && ok "jitsi containers" || bad "jitsi containers"
  [ -n "$(cd "$REPO/deploy/vm" && APP_ENV=$APPENV docker compose ps --status running -q)" ] && ok "app container" || bad "app container"
  # JVB: UDP 10000 cannot be checked from outside; whether it listens can
  ss -lun | grep -q ':10000 ' && ok "udp 10000 is listening" || bad "udp 10000 is not listening"
  [ "$fail" = 0 ] && log "smoke: all green. Open $url/test?jwt=<mint> (see docs/modules/jitsi.md)" || die "smoke is red"
}

case ${1:-up} in
  up)
    check
    install_docker
    prepare_jitsi
    prepare_app
    firewall
    (cd "$JDIR" && docker compose up -d)
    # the nginx config is copied into web when the container starts
    if [ "${WEB_RESTART:-0}" = 1 ]; then (cd "$JDIR" && docker compose restart web); fi
    (cd "$REPO/deploy/vm" && APP_ENV=$APPENV docker compose up -d --build)
    log "waiting for the certificate and services to start"
    for _ in $(seq 30); do curl -fsS -o /dev/null --max-time 5 "https://$DOMAIN/callgrid/" && break; sleep 10; done
    smoke
    ;;
  smoke) [ -n "${DOMAIN:-}" ] || die "set DOMAIN"; smoke ;;
  down)
    (cd "$REPO/deploy/vm" && APP_ENV=$APPENV docker compose down)
    (cd "$JDIR" && docker compose down)
    ;;
  *) echo "usage: DOMAIN=.. LE_EMAIL=.. $0 up|smoke|down" >&2; exit 2 ;;
esac
