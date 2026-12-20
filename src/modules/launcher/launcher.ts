// Launcher (SPEC §6.5): GET / and POST /api/sessions → limits → Sessions.create → EngineHost.spawn → wait for engine.ready → {url}.
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { EngineHost, JitsiAuth, Sessions } from '../../contracts/index.ts';
import { PAGE } from './page.ts';

export interface LauncherOpts {
  sessions: Sessions;
  host: EngineHost;
  auth: JitsiAuth;
  jitsiUrl: string;   // https://<jitsi>
  engineUrl: () => string; // base URL Chromium opens engine.html from (http://localhost:<port>)
  maxSessions: number;
  ipPerHour?: number; // 3
  readyMs?: number;   // 6000
  retryAfterS?: number;
  killGraceMs?: number; // 3000: pause between session.end and killing the engine so bots can leave the MUC (otherwise Prosody keeps a ghost for ~60 s)
  trustProxy?: boolean; // TRUST_PROXY=1: client IP from X-Forwarded-For (behind nginx)
}

export function createLauncher(o: LauncherOpts) {
  const { ipPerHour = 3, readyMs = 6000, retryAfterS = 10, killGraceMs = 3000 } = o;
  const killing = new Set<ReturnType<typeof setTimeout>>();
  const active = new Set<string>(); // server/sessions.ts owns the TTL; this tracks engine slots
  const hits = new Map<string, number[]>();

  const clientIp = (req: IncomingMessage): string => {
    const xff = o.trustProxy ? req.headers['x-forwarded-for'] : undefined;
    const first = (Array.isArray(xff) ? xff[0] : xff)?.split(',')[0]?.trim();
    return first || req.socket.remoteAddress || '?';
  };

  const stop = (id: string, reason: string, graceMs = 0): void => {
    active.delete(id);
    o.sessions.end(id, reason);
    if (!graceMs) return void o.host.kill(id);
    const t = setTimeout(() => { killing.delete(t); void o.host.kill(id); }, graceMs);
    t.unref();
    killing.add(t);
  };
  // The session ended on its own (session.end, engine crash): remove the engine, free the slot.
  const sweep = (): void => { for (const id of active) if (!o.sessions.get(id)) stop(id, 'gone', killGraceMs); };
  const sweeper = setInterval(sweep, 2000);
  sweeper.unref();

  const json = (res: ServerResponse, code: number, body: object): void => {
    res.writeHead(code, { 'content-type': 'application/json' }).end(JSON.stringify(body));
  };

  async function create(ip: string, res: ServerResponse): Promise<void> {
    sweep();
    const now = Date.now();
    const recent = (hits.get(ip) ?? []).filter((t) => now - t < 3600_000);
    if (recent.length >= ipPerHour) {
      const wait = Math.ceil((recent[0]! + 3600_000 - now) / 1000);
      return json(res, 429, { error: 'ip limit', retryAfter: wait });
    }
    if (active.size >= o.maxSessions || o.host.capacity() <= 0) return json(res, 503, { error: 'busy', retryAfter: retryAfterS });
    hits.set(ip, [...recent, now]);
    const h = o.sessions.create({ ip });
    active.add(h.id);
    try {
      await o.host.spawn(h.id, `${o.engineUrl()}/engine.html?session=${h.id}&token=${h.engineToken}`);
      let t: ReturnType<typeof setTimeout>;
      await Promise.race([h.ready, new Promise<never>((_, rej) => { t = setTimeout(() => rej(new Error('engine.ready timeout')), readyMs); })])
        .finally(() => clearTimeout(t));
    } catch (e) {
      stop(h.id, 'spawn failed');
      const mine = hits.get(ip) ?? []; // a failed start doesn't use up the IP limit; parallel attempts are left alone
      const i = mine.indexOf(now);
      if (i >= 0) mine.splice(i, 1);
      console.error(`launcher: ${h.id}:`, e);
      return json(res, 502, { error: 'engine failed' });
    }
    const jwt = o.auth.mint(h.room, 'human', 'You');
    json(res, 200, { url: `${o.jitsiUrl.replace(/\/$/, '')}/${h.room}?jwt=${jwt}#config.prejoinConfig.enabled=false` });
  }

  return {
    /** Hook for server: true means the request was handled. */
    handle(req: IncomingMessage, res: ServerResponse): boolean {
      const path = (req.url ?? '/').split('?')[0];
      if (req.method === 'GET' && path === '/') { res.writeHead(200, { 'content-type': 'text/html' }).end(PAGE); return true; }
      if (req.method === 'POST' && path === '/api/sessions') {
        create(clientIp(req), res).catch((e) => { console.error('launcher:', e); if (!res.headersSent) json(res, 500, { error: 'internal' }); });
        return true;
      }
      return false;
    },
    dispose(): void { clearInterval(sweeper); for (const t of killing) clearTimeout(t); },
  };
}
