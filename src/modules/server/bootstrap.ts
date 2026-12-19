// Первые сообщения движку на подключении (SPEC §4.2, §6.5): session.init с тремя JWT, затем плитка оператора.
import type { BrainToBody, JitsiAuth, SessionHandle } from '../../contracts/index.ts';

export interface BootstrapCfg {
  domain: string;   // JITSI_DOMAIN
  jitsiUrl: string; // JITSI_URL; libUrl = <JITSI_URL>/libs/lib-jitsi-meet.min.js
  capUsd: number;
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
    {
      // ponytail: начальные props; живые — N9 callgrid-kqg.2
      t: 'tile.upsert', ts: now,
      tile: { key: 'switchboard', kind: 'MonidSwitchboard', partial: false, order: 0, displayName: 'Monid Switchboard', role: 'operator',
        props: { mode: 'paid', capUsd: cfg.capUsd, spentUsd: 0, rows: [], ticker: [], llmTokensLastAction: 0, status: 'ready' } },
    },
  ];
}
