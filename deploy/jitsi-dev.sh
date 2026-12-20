#!/usr/bin/env bash
# Локальный стоковый docker-jitsi-meet: deploy/jitsi-dev.sh up|down|status
# Релиз качается в .jitsi-dev/ (в .gitignore); .env = env.example релиза + deploy/jitsi/.env.example + пароли.
set -euo pipefail

JITSI_TAG=stable-11509-2 # синхронно с JITSI_IMAGE_VERSION в deploy/jitsi/.env.example
ROOT=$(cd "$(dirname "$0")/.." && pwd)
DIR=$ROOT/.jitsi-dev
ENVF=$DIR/.env # compose берёт .env из своего каталога

prepare() {
  [ -f "$ENVF" ] && return
  mkdir -p "$DIR/config"
  curl -fsSL "https://github.com/jitsi/docker-jitsi-meet/archive/refs/tags/$JITSI_TAG.tar.gz" |
    tar -xz -C "$DIR" --strip-components=1
  cp "$DIR/env.example" "$ENVF"
  local k v secret
  secret=$(openssl rand -hex 24)
  while IFS='=' read -r k v; do
    case $k in '' | '#'*) continue ;; esac
    [ "$k" = JWT_APP_SECRET ] && v=$secret
    [ "$k" = CONFIG ] && v=$DIR/config
    sed -i "/^#\? *$k=/d" "$ENVF"
    printf '%s=%s\n' "$k" "$v" >>"$ENVF"
  done <"$ROOT/deploy/jitsi/.env.example"
  bash "$DIR/gen-passwords.sh"
}

case ${1:-up} in
  up)
    prepare
    # каталоги томов — от текущего пользователя: созданные демоном (root) prosody (uid 1000) писать не может
    grep -oE '\$\{CONFIG\}[^:]+' "$DIR/docker-compose.yml" | sed "s#\${CONFIG}#$DIR/config#" | xargs mkdir -p
    cp "$ROOT"/deploy/jitsi/prosody-plugins-custom/*.lua "$DIR/config/prosody/prosody-plugins-custom/"
    # настройки web (плитки, водяной знак, websocket по http): файлы перезаписываются целиком — повтор не дублирует строки
    mkdir -p "$DIR/config/web"
    cat "$ROOT/deploy/jitsi/web/custom-config.js" "$ROOT/deploy/jitsi/web/custom-config.dev.js" >"$DIR/config/web/custom-config.js"
    cp "$ROOT/deploy/jitsi/web/custom-interface_config.js" "$DIR/config/web/"
    (cd "$DIR" && docker compose up -d)
    echo "Jitsi: http://localhost:8000/<room>?jwt=<jwt>. Секрет: JWT_APP_SECRET в $ENVF"
    ;;
  down) (cd "$DIR" && docker compose down) ;;
  status) (cd "$DIR" && docker compose ps) ;;
  *) echo "usage: $0 up|down|status" >&2; exit 2 ;;
esac
