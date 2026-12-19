import { createHmac } from 'node:crypto';

export type JitsiRole = 'human' | 'operator' | 'view' | 'tool';

// Порт JitsiAuth (SPEC §4.3). Модератор: человек (включает лобби), оператор и view-бот (обходят лобби).
// tool — обычный гость: стучится в лобби.
export interface JitsiAuth {
  mint(room: string, role: JitsiRole, name: string): string;
}

export interface JitsiAuthConfig {
  appId: string; // JWT_APP_ID: aud и iss
  secret: string; // JWT_APP_SECRET
  domain: string; // JITSI_DOMAIN: sub
  ttlSec?: number; // по умолчанию 15 мин
  now?: () => number; // мс; для тестов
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
