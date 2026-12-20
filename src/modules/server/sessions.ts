// Реестр сессий и порт Sessions (SPEC §4.3, §5.1): id/room/engineToken, лимит, TTL, конец по `session.end`.
// brain приходит структурно (INV-6); связывает main.ts.
import { randomBytes } from 'node:crypto';
import type { BodyToBrain, BrainToBody, SessionHandle, Sessions } from '../../contracts/index.ts';

export interface SessionsOpts {
  /** Новая сессия brain; `emit` — Brain→Body этой сессии. */
  makeBrain(emit: (m: BrainToBody) => void): { onEvent(e: BodyToBrain): Promise<void>; connected?(): void; dispose?(): void };
  /** Отправка в сокет движка (Hub.send). */
  send(id: string, m: BrainToBody): boolean;
  max: number;          // MAX_SESSIONS
  ttlMs: number;        // SESSION_TTL_S
}

export function createSessions(o: SessionsOpts) {
  const live = new Map<string, { handle: SessionHandle; token: string; brain: ReturnType<SessionsOpts['makeBrain']>; timer: ReturnType<typeof setTimeout>; ready(): void }>();

  const end = (id: string, reason: string): void => {
    const s = live.get(id);
    if (!s) return;
    o.send(id, { t: 'session.end', ts: Date.now(), reason });
    clearTimeout(s.timer);
    s.brain.dispose?.();
    live.delete(id);
  };

  const port: Sessions = {
    create() {
      if (live.size >= o.max) throw new Error('session limit reached');
      const id = randomBytes(6).toString('hex');
      const token = randomBytes(16).toString('hex');
      let ready!: () => void;
      const handle: SessionHandle = { id, room: `cg-${randomBytes(3).toString('hex')}`, engineToken: token, ready: new Promise<void>((r) => { ready = r; }) };
      const brain = o.makeBrain((m) => {
        if (m.t === 'session.end') end(id, m.reason); else o.send(id, m);
      });
      live.set(id, { handle, token, brain, ready, timer: setTimeout(() => end(id, 'ttl'), o.ttlMs) });
      return handle;
    },
    get: (id) => live.get(id)?.handle,
    end,
  };

  return {
    ...port,
    /** Для ServerOpts.auth. */
    auth: (id: string, token: string) => live.get(id)?.token === token,
    /** После session.init на подключении движка: brain шлёт начальную плитку. */
    connect(id: string): void { live.get(id)?.brain.connected?.(); },
    /** Для ServerOpts.onEvent. */
    onEvent(id: string, e: BodyToBrain): void {
      const s = live.get(id);
      if (!s) return;
      if (e.t === 'engine.ready') s.ready();
      s.brain.onEvent(e).catch((err) => console.error(`session ${id}: brain.onEvent`, err));
    },
  };
}
