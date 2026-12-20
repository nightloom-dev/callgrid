// Engine browser entry: `engine.html?session=<id>&token=<engineToken>[&mirror=1]` (SPEC §6.1).
import { tileRenderers, loadFonts, startExit, forget } from './modules/tiles/index.ts';
import { startEngine } from './modules/engine/core.ts';
import type { Bot } from './modules/engine/core.ts';
import { loadScript } from './modules/engine/load-script.ts';
import { createPool } from './modules/engine/pool.ts';
import { joinAsCanvasBot, knockAsTool, openConnection } from './modules/engine/jitsi-join.ts';
import { wrapConference } from './modules/engine/jitsi-bot.ts';
import { jitsiConfig } from './modules/engine/jitsi-config.ts';

/* eslint-disable @typescript-eslint/no-explicit-any */
declare const JitsiMeetJS: any;

const q = new URLSearchParams(location.search);
const mirror = q.get('mirror') === '1';
// mirror=1 is opened by hand without params (AC-0.1): the server in --replay/--fake accepts any non-empty session/token
const sessionId = q.get('session') ?? (mirror ? 'local' : '');
const token = q.get('token') ?? (mirror ? 'local' : '');

const container = document.body.appendChild(document.createElement('main'));
// mirror: grid on the page; otherwise canvases live off-screen (captureStream does not need them shown).
container.style.cssText = mirror
  ? 'display:grid;grid-template-columns:repeat(auto-fill,320px);gap:8px;background:#000'
  : 'position:fixed;left:-9999px';

// fonts are optional: without them, sans-serif
await loadFonts().catch(() => undefined);

const POOL_SIZE = 8; // view bots (SPEC §6.1)
const dead = new WeakSet<object>(); // pool connections that died while idle
let pool: ReturnType<typeof createPool> | undefined;

startEngine({
  url: `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws?session=${encodeURIComponent(sessionId)}&token=${encodeURIComponent(token)}`,
  sessionId,
  container,
  renderers: tileRenderers,
  exit: { start: startExit, forget },
  ...(mirror ? {} : {
    prepare: async (init) => {
      await loadScript(init.jitsi.libUrl);
      const cfg = jitsiConfig(new URL(init.jitsi.libUrl).origin, init.jitsi.room);
      const J = JitsiMeetJS;
      pool = createPool(async () => {
        const c = await openConnection({ ...cfg, jwt: init.tokens.view });
        const drop = (): void => { dead.add(c); };
        c.addEventListener(J.events.connection.CONNECTION_FAILED, drop);
        c.addEventListener(J.events.connection.CONNECTION_DISCONNECTED, drop);
        return c;
      }, POOL_SIZE, (c: any) => c.disconnect(), (c) => !dead.has(c));
    },
    release: () => { void pool?.closeAll(); },
    join: async ({ init, spec, canvas }): Promise<Bot> => {
      const cfg = jitsiConfig(new URL(init.jitsi.libUrl).origin, init.jitsi.room);
      const operator = spec.role === 'operator';
      const jwt = operator ? init.tokens.operator : init.tokens.view;
      const pooled = operator ? undefined : await pool?.take();
      const args = { ...cfg, room: init.jitsi.room, jwt, name: spec.displayName, canvas, lobby: operator };
      // failure on a pooled connection: one retry with a fresh one (joinAsCanvasBot already closed the failed one)
      const { conf, conn, voice } = pooled
        ? await joinAsCanvasBot({ ...args, conn: Promise.resolve(pooled) }).catch(() => joinAsCanvasBot(args))
        : await joinAsCanvasBot(args);
      return wrapConference(JitsiMeetJS, conf, conn, voice);
    },
    knock: async ({ init, knock, canvas }): Promise<Bot> => {
      const cfg = jitsiConfig(new URL(init.jitsi.libUrl).origin, init.jitsi.room);
      const { conf, conn, voice } = await knockAsTool({ ...cfg, room: init.jitsi.room, jwt: init.tokens.tool, name: knock.displayName, canvas });
      return wrapConference(JitsiMeetJS, conf, conn, voice);
    },
  }),
});
