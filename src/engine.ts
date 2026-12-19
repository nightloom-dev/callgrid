// Браузерный вход движка: `engine.html?session=<id>&token=<engineToken>[&mirror=1]` (SPEC §6.1).
import { tileRenderers, loadFonts, startExit, forget } from './modules/tiles/index.ts';
import { startEngine } from './modules/engine/core.ts';
import type { Bot } from './modules/engine/core.ts';
import { joinAsCanvasBot } from './modules/engine/probe/jitsi-join.ts';
import { jitsiConfig } from './modules/engine/probe/jitsi-config.ts';

/* eslint-disable @typescript-eslint/no-explicit-any */
declare const JitsiMeetJS: any;

const q = new URLSearchParams(location.search);
const mirror = q.get('mirror') === '1';
// mirror=1 открывают руками без параметров (AC-0.1): сервер в --replay/--fake принимает любые непустые session/token
const sessionId = q.get('session') ?? (mirror ? 'local' : '');
const token = q.get('token') ?? (mirror ? 'local' : '');

const container = document.body.appendChild(document.createElement('main'));
// mirror — сетка на странице; иначе canvases живут вне экрана (captureStream не требует показа).
container.style.cssText = mirror
  ? 'display:grid;grid-template-columns:repeat(auto-fill,320px);gap:8px;background:#000'
  : 'position:fixed;left:-9999px';

// шрифты не обязательны для работы: без них — sans-serif
await loadFonts().catch(() => undefined);

const loadScript = (src: string) => new Promise<void>((ok, fail) => {
  const s = Object.assign(document.createElement('script'), { src, onload: () => ok(), onerror: () => fail(new Error(`load ${src}`)) });
  document.head.append(s);
});

startEngine({
  url: `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws?session=${encodeURIComponent(sessionId)}&token=${encodeURIComponent(token)}`,
  sessionId,
  container,
  renderers: tileRenderers,
  exit: { start: startExit, forget },
  ...(mirror ? {} : {
    prepare: (init) => loadScript(init.jitsi.libUrl),
    join: async ({ init, spec, canvas }): Promise<Bot> => {
      const cfg = jitsiConfig(new URL(init.jitsi.libUrl).origin, init.jitsi.room);
      const jwt = spec.role === 'operator' ? init.tokens.operator : init.tokens.view;
      const conf = await joinAsCanvasBot({ ...cfg, room: init.jitsi.room, jwt, name: spec.displayName, canvas });
      return {
        participantId: conf.myUserId(),
        leave: () => conf.leave(),
        onKicked: (cb) => conf.on(JitsiMeetJS.events.conference.KICKED, (actor: any) => cb(actor?.getDisplayName?.() ?? actor?.getId?.() ?? '')),
      };
    },
  }),
});
