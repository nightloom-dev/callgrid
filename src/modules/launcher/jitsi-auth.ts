import { createHmac } from 'node:crypto';
import type { JitsiAuth } from '../../contracts/index.ts';

// JitsiAuth port: src/contracts/ports.ts (SPEC §4.3). Moderators: human (enables the lobby), operator and view
// (bypass the lobby). tool is a regular guest: it knocks in the lobby.

export interface JitsiAuthConfig {
  appId: string; // JWT_APP_ID: aud and iss
  secret: string; // JWT_APP_SECRET
  domain: string; // JITSI_DOMAIN: sub
  ttlSec?: number; // 15 min by default
  now?: () => number; // ms; for tests
}

const b64 = (v: object) => Buffer.from(JSON.stringify(v)).toString('base64url');

export function createJitsiAuth(cfg: JitsiAuthConfig): JitsiAuth {
  const { appId, secret, domain, ttlSec = 900, now = Date.now } = cfg;
  return {
    mint(room, role, name) {
      const exp = Math.floor(now() / 1000) + ttlSec;
      const payload = {
        aud: appId,
        iss: appId,
        sub: domain,
        room,
        exp,
        context: { user: { name, moderator: role !== 'tool' } },
      };
      const data = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64(payload)}`;
      return `${data}.${createHmac('sha256', secret).update(data).digest('base64url')}`;
    },
  };
}
