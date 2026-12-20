// First messages to the engine on connect (SPEC §4.2, §6.5): session.init with three JWTs; brain sends the operator tile right after (`connected`), before engine.ready.
import type { BrainToBody, JitsiAuth, SessionHandle } from '../../contracts/index.ts';

export interface BootstrapCfg {
  domain: string;   // JITSI_DOMAIN
  jitsiUrl: string; // JITSI_URL; libUrl = <JITSI_URL>/libs/lib-jitsi-meet.min.js
}

export function bootstrap(h: SessionHandle, auth: JitsiAuth, cfg: BootstrapCfg, now = Date.now()): BrainToBody[] {
  const mint = (role: 'operator' | 'view' | 'tool', name: string) => auth.mint(h.room, role, name);
  return [
    {
      t: 'session.init', ts: now,
      jitsi: { domain: cfg.domain, room: h.room, libUrl: `${cfg.jitsiUrl.replace(/\/$/, '')}/libs/lib-jitsi-meet.min.js` },
      tokens: { operator: mint('operator', 'Monid Switchboard'), view: mint('view', 'View'), tool: mint('tool', 'Tool') },
      limits: { fps: 15, width: 640, height: 360 },
    },
  ];
}
