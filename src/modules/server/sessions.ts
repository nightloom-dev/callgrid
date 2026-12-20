// Session registry and the Sessions port (SPEC §4.3, §5.1): id/room/engineToken, limit, TTL, end on `session.end`.
// brain comes in structurally (INV-6); main.ts wires it.
import { randomBytes } from 'node:crypto';
import type { BodyToBrain, BrainToBody, SessionHandle, Sessions } from '../../contracts/index.ts';

export interface SessionsOpts {
  /** A new brain session; `emit` is this session's Brain→Body. */
  makeBrain(emit: (m: BrainToBody) => void): { onEvent(e: BodyToBrain): Promise<void>; connected?(): void; dispose?(): void };
  /** Send to the engine socket (Hub.send). */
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
    /** For ServerOpts.auth. */
    auth: (id: string, token: string) => live.get(id)?.token === token,
    /** After session.init on engine connect: brain sends the initial tile. */
    connect(id: string): void { live.get(id)?.brain.connected?.(); },
    /** For ServerOpts.onEvent. */
    onEvent(id: string, e: BodyToBrain): void {
      const s = live.get(id);
      if (!s) return;
      if (e.t === 'engine.ready') s.ready();
      s.brain.onEvent(e).catch((err) => console.error(`session ${id}: brain.onEvent`, err));
    },
  };
}
