# Module launcher

- Owner: naezo (see OWNERS)
- Paths: src/modules/launcher/, tests/launcher/
- Contracts: `ports.ts` (`JitsiAuth`, `EngineHost`)
- Related ADRs: ADR-0004 (JWT roles); ADR-0007 (`playwright-core`)

## Purpose

Short-lived Jitsi JWTs per room; the SPEC §6.5 launcher: page `/`, `POST /api/sessions`, limits,
`EngineHost` (headless Chromium). Wired in with `ENGINE_MODE=chromium`, otherwise `manual`.

## Public API

- `createJitsiAuth({appId, secret, domain, ttlSec?, now?}).mint(room, role, name)` (`jitsi-auth.ts`, re-exported
  from `index.ts`): HS256 on `node:crypto`, `aud/iss = appId`, `sub = domain`, `exp` 15 min,
  `context.user.moderator` for human/operator/view, tool does not have it. Test: `tests/launcher/jitsi-auth.test.ts`.

- `createLauncher({sessions, host, auth, jitsiUrl, engineUrl, maxSessions, killGraceMs?, trustProxy?})` (`launcher.ts`): `handle(req,res)` for
  `GET /` and `POST /api/sessions` (limits MAX_SESSIONS and 3 per IP per hour → 503/429 with `retryAfter`, waits for `engine.ready` ≤ 6 s; TTL is kept by server/sessions, sweep shuts down the engine of a gone session
  after `killGraceMs` = 3 s, so bots have time to leave the MUC, hzf.15). `dispose()` removes the sweep and pending kills.
  Wired into `server` via the `ServerOpts.handle` hook; in `main.ts`, with `ENGINE_MODE=chromium`.
  Page `/` (`page.ts`) takes the video link from `DEMO_VIDEO_URL` (if unset, `#`; the name is not in `.env.example`).
- AC-24 (`tests/launcher/secrets.test.ts`): keys from env do not get into the `/` and `/api/*` responses or into `dist/`,
  `.env.example` has only names, a JWT lives ≤ 15 min.
- `createPlaywrightHost({max, executablePath, onGone})` (`engine-host.ts`): a warm Chromium (`warm()` from main at startup; reset on `disconnected`), a context per session; a page `crash`/`close` not caused by `kill` → `onGone`. The launcher's `trustProxy` (env `TRUST_PROXY=1`): IP from X-Forwarded-For.

## Depends on

`node:crypto`, `playwright-core`. The secret is shared with Jitsi (`JWT_APP_SECRET`, see jitsi.md).

## Notes for the worker

- `sweep` (every 2 s) shuts down the engine when the session is not in `Sessions`; there is no own TTL timer (0fi.64). The slot
  (`active`) is freed at once, Chromium lives for another `killGraceMs`: `host.capacity()` protects against overcommit.
- Chromium crash: `onGone` → `sessions.end` in `main.ts`. Ghost bots in the room are held by Prosody; this is
  `smacks_hibernation_time` = 10 s in `deploy/jitsi/.env.example` (hzf.16, jitsi.md).
