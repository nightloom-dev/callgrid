// Bots join Jitsi with a canvas as the camera. Browser code; no live Jitsi at the time (docs/modules/engine.md "Not verified").
// Loading: <script src="https://<host>/libs/lib-jitsi-meet.min.js">. lib-jitsi-meet types are our own, minimal.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { LobbyDenied } from './core.ts';
import { createVoice } from './audio.ts';
declare const JitsiMeetJS: any;

let inited = false;

interface Cfg { domain: string; muc: string; serviceUrl: string; room: string; jwt?: string; name: string; conn?: Promise<any> }

// Local docker-jitsi-meet stand: domain 'meet.jitsi', muc 'muc.meet.jitsi', serviceUrl 'ws://localhost:8000/xmpp-websocket'.
// meet.jit.si: muc 'conference.meet.jit.si'. lib-jitsi-meet appends the token as ?token= from jwt itself.
/** XMPP connection without joining the conference: from the pool (`c.conn`) or new. The pool warms them on session.init (≤ 1 s per tile join). */
export async function openConnection(c: Pick<Cfg, 'domain' | 'muc' | 'serviceUrl' | 'jwt'>) {
  if (!inited) JitsiMeetJS.init({});
  inited = true;
  const conn = new JitsiMeetJS.JitsiConnection(null, c.jwt, { hosts: { domain: c.domain, muc: c.muc }, serviceUrl: c.serviceUrl });
  await new Promise<void>((ok, fail) => {
    conn.addEventListener(JitsiMeetJS.events.connection.CONNECTION_ESTABLISHED, () => ok());
    conn.addEventListener(JitsiMeetJS.events.connection.CONNECTION_FAILED, fail);
    conn.connect();
  }).catch(async (e) => { await Promise.resolve(conn.disconnect()).catch(() => undefined); throw e; });
  return conn;
}

async function connect(c: Cfg) {
  const conn = await (c.conn ?? openConnection(c));
  const conf = conn.initJitsiConference(c.room, { p2p: { enabled: false }, disableSimulcast: true });
  conf.setLastN(0); // bots receive nobody
  conf.setDisplayName(c.name);
  return { conf, conn };
}

/** Failure at any step after connect: leave and close the connection (otherwise it leaks on every failure), rethrow the error. */
async function cleanup<T>(conf: any, conn: any, run: () => Promise<T>): Promise<T> {
  try { return await run(); } catch (e) {
    await Promise.resolve(conf.leave()).catch(() => undefined);
    await Promise.resolve(conn.disconnect()).catch(() => undefined);
    throw e;
  }
}

async function publish(conf: any, canvas: HTMLCanvasElement) {
  const voice = createVoice();
  // The engine doesn't redraw a static tile (ADR-0006), and a static canvas gives captureStream no frames: a late joiner
  // gets no frame and sees an avatar. Once a second we rewrite a pixel with the same value: a frame without a redraw.
  const g = canvas.getContext('2d');
  const keep = g ? setInterval(() => g.putImageData(g.getImageData(0, 0, 1, 1), 0, 0), 1000) : undefined;
  const close = voice.close;
  voice.close = () => { clearInterval(keep); close(); };
  try {
    const tracks = await JitsiMeetJS.createLocalTracksFromMediaStreams([
      { stream: canvas.captureStream(15), sourceType: 'camera', mediaType: 'video' },
      { stream: voice.stream, sourceType: 'microphone', mediaType: 'audio' },
    ]);
    for (const t of tracks) await conf.addTrack(t);
    return voice;
  } catch (e) {
    voice.close(); // otherwise the AudioContext leaks on every publish failure
    throw e;
  }
}

const joined = (conf: any, onFail: (e: unknown, fail: (x: unknown) => void) => void) => new Promise<void>((ok, fail) => {
  conf.on(JitsiMeetJS.events.conference.CONFERENCE_JOINED, () => ok());
  conf.on(JitsiMeetJS.events.conference.CONFERENCE_FAILED, (e: unknown) => onFail(e, fail));
});

/** Jicofo grants the moderator role only after CONFERENCE_JOINED: before that enableLobby fails ("user is not moderator")
 *  and LOBBY_USER_JOINED never arrives. Wait for USER_ROLE_CHANGED, at most `ms`. */
export const moderator = (conf: any, ms = 5000) => conf.isModerator() ? Promise.resolve() : new Promise<void>((ok, fail) => {
  const ev = JitsiMeetJS.events.conference.USER_ROLE_CHANGED;
  const on = (id: string, role: string) => { if (id === conf.myUserId() && role === 'moderator') { clearTimeout(t); conf.off(ev, on); ok(); } };
  const t = setTimeout(() => { conf.off(ev, on); fail(new Error(`no moderator role within ${ms} ms`)); }, ms);
  conf.on(ev, on);
});

/** view/operator: moderator JWT, bypasses the lobby; `lobby`: the operator enables it before the first knock.
 *  If enabling the lobby fails, the bot leaves and the join fails (engine.ready is not sent, tool bots don't knock). */
export async function joinAsCanvasBot(opts: Cfg & { canvas: HTMLCanvasElement; lobby?: boolean }) {
  const { conf, conn } = await connect(opts);
  return cleanup(conf, conn, async () => {
    const j = joined(conf, (e, fail) => fail(e));
    conf.join();
    await j;
    if (opts.lobby) { await moderator(conf); await conf.enableLobby(); }
    const voice = await publish(conf, opts.canvas);
    return { conf, conn, voice };
  });
}

/** tool: an authenticated non-moderator knocks in the lobby. Resolves on Admit; Deny is `LobbyDenied`, anything else a plain error. */
export async function knockAsTool(opts: Cfg & { canvas: HTMLCanvasElement }) {
  const { conf, conn } = await connect(opts);
  return cleanup(conf, conn, async () => {
    let knocked = false;
    const j = joined(conf, (e, fail) => {
      if (knocked && e === JitsiMeetJS.errors.conference.CONFERENCE_ACCESS_DENIED) return fail(new LobbyDenied('lobby denied'));
      // a second MEMBERS_ONLY after knocking means the lobby won't accept us: a failure, otherwise knocking would loop
      if (e !== JitsiMeetJS.errors.conference.MEMBERS_ONLY_ERROR || knocked) return fail(e);
      knocked = true;
      Promise.resolve().then(() => conf.joinLobby(opts.name)).catch(fail); // knock failure = rejection, otherwise the promise would hang
    });
    conf.join();
    await j;
    if (!knocked) throw new Error('joined without knock'); // lobby disabled: joining without a knock is not Admit
    const voice = await publish(conf, opts.canvas);
    return { conf, conn, voice };
  });
}
