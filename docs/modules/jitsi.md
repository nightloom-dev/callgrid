# Module jitsi — dev stand and deploy

- Owner: naezo (OWNERS)
- Paths: `deploy/`; the `JitsiAuth` port is `src/contracts/ports.ts`, the implementation is `src/modules/launcher/`
- Related ADRs: ADR-0004 (lobby and polls in the stand config); R-2 in CONFLICTS

## Purpose
Stock docker-jitsi-meet images; we change `.env` (R-2) and add our own Prosody module `callgrid_lobby_bypass` (ADR-0004, `deploy/jitsi/prosody-plugins-custom/*.lua`; copied by `jitsi-dev.sh` and `vm/setup.sh`). S0, AC-0.2.

## Public API
- `npm run jitsi:dev` (= `bash deploy/jitsi-dev.sh`, up by default) (also `down`, `status`). Needs docker and openssl.
- The script downloads release `stable-11509-2` into `.jitsi-dev/` (in .gitignore) and builds `.env`: the release's `env.example` +
  `deploy/jitsi/.env.example` (JWT, guests, lobby, prejoin off, P2P off, XMPP websocket,
  `PUBLIC_URL=http://localhost:8000`) + passwords from `gen-passwords.sh` + a random `JWT_APP_SECRET`.
- Secret for the launcher: `set -a; . .jitsi-dev/.env` (`JWT_APP_ID`, `JWT_APP_SECRET`), `JITSI_DOMAIN=localhost`.
- Join: `http://localhost:8000/<room>?jwt=<mint(room,'human',name)>`; the lobby is in the security menu.
- `createJitsiAuth({appId, secret, domain, ttlSec?, now?}).mint(room, role, name)`: HS256 on `node:crypto`,
  `aud/iss=appId`, `sub=domain`, `room`, `exp` (15 min), `context.user{name, moderator}`. moderator for
  human/operator/view; tool has none (it knocks on the lobby). Test: `tests/launcher/jitsi-auth.test.ts`.

## Depends on
docker, openssl, curl.

## Notes for the worker
Live `up` and JWT join are checked (e2e-live M0/M1). Stock Prosody does not let a moderator with a JWT bypass the lobby:
our own module `deploy/jitsi/prosody-plugins-custom/mod_callgrid_lobby_bypass.lua` (`XMPP_MUC_MODULES=callgrid_lobby_bypass`
in `deploy/jitsi/.env.example`, ADR-0004) is the exception to "we only change `.env`". It is copied by `jitsi-dev.sh`
and `deploy/vm/setup.sh` (smoke checks that the module is loaded; 0fi.66). Details of `createJitsiAuth` are in launcher.md.
`XMPP_CONFIGURATION=smacks_hibernation_time = 10;` (VirtualHost; `GLOBAL_CONFIG` is overridden by `conf.d`): bots of a crashed Chromium leave the room in ≤ ~10 s, not 60 (callgrid-hzf.16).

## Production on a VM (`deploy/vm/`)
`deploy/vm/setup.sh` is idempotent, root, Ubuntu 22.04/24.04: docker, stock docker-jitsi-meet `stable-11509-2`
in `/opt/callgrid/jitsi` (template `deploy/jitsi/.env.example` + production: `PUBLIC_URL=https://<domain>`, Let's Encrypt,
HTTP→HTTPS), the app (`deploy/vm/Dockerfile`: Node 24 + Playwright Chromium, `docker-compose.yml`) with
`/opt/callgrid/app.env` (from `deploy/vm/.env.example`, chmod 600, `JWT_APP_SECRET` shared with Jitsi), then smoke
(TLS, `config.js`, xmpp-websocket, containers, UDP 10000). Commands: `up` (default), `smoke`, `down`.
The launcher is on the same domain, `https://<domain>/callgrid/` (Jitsi web nginx: `deploy/vm/callgrid.nginx.conf`, the app port is not published externally; launcher URLs are relative). `JVB_ADVERTISE_IPS` = public IP. We do not use the team VPS (R-3). Not checked: a live run (no VM yet), only `bash -n`.

### Instructions for a human
1. Create an hourly-billed Ubuntu 24.04 VM, 8 vCPU / 16 GB (Hetzner or DigitalOcean) for 2026-12-20 06:00Z … 2026-12-22 08:00Z.
2. Domain: a subdomain of your own domain or DuckDNS; A record `<domain>` → the VM's public IP (check: `dig +short <domain>`).
3. Cloud firewall: inbound 22/tcp, 80/tcp (certificate issuance), 443/tcp, 10000/udp.
4. On the VM: `git clone <repo> && cd callgrid`, then
   `sudo DOMAIN=<domain> LE_EMAIL=<email> bash deploy/vm/setup.sh`.
5. The script creates `/opt/callgrid/app.env`: put `ANTHROPIC_API_KEY` and `MONID_API_KEY` there (only there, never in the repo),
   run `sudo DOMAIN=… LE_EMAIL=… bash deploy/vm/setup.sh` again. A green smoke means done.
6. When the window ends, delete the VM; `setup.sh down` stops the services.
