// Вход ботов в Jitsi с canvas как камерой. Браузерный код; живого Jitsi не было (docs/modules/engine.md «Не проверено»).
// Подгрузка: <script src="https://<host>/libs/lib-jitsi-meet.min.js"> (R-24). Типы lib-jitsi-meet — свои, минимальные.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { LobbyDenied } from '../core.ts';
declare const JitsiMeetJS: any;

let inited = false;

interface Cfg { domain: string; muc: string; serviceUrl: string; room: string; jwt?: string; name: string; conn?: Promise<any> }

// Стенд U1: domain 'meet.jitsi', muc 'muc.meet.jitsi', serviceUrl 'ws://localhost:8000/xmpp-websocket'.
// meet.jit.si: muc 'conference.meet.jit.si'. Токен lib-jitsi-meet сама дописывает в ?token= из jwt.
/** Соединение XMPP без входа в конференцию: из пула (`c.conn`) или новое. Пул греет их при session.init (≤ 1 с на вход плитки). */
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
  const conf = conn.initJitsiConference(c.room, { p2p: { enabled: false } });
  conf.setLastN(0); // боты никого не принимают (SPEC §6.1)
  conf.setDisplayName(c.name);
  return { conf, conn };
}

/** Сбой на любом шаге после connect: выйти и закрыть соединение (иначе утечка на каждый отказ), ошибку отдать дальше. */
async function cleanup<T>(conf: any, conn: any, run: () => Promise<T>): Promise<T> {
  try { return await run(); } catch (e) {
    await Promise.resolve(conf.leave()).catch(() => undefined);
    await Promise.resolve(conn.disconnect()).catch(() => undefined);
    throw e;
  }
}

/** Тихий аудиотрек: белый шум −60 dB (gain 0,001), чтобы в меню плитки был Mute (ADR-0004). */
export function silentAudioStream(): MediaStream {
  const ac = new AudioContext();
  const buf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const src = ac.createBufferSource();
  const gain = ac.createGain();
  const dest = ac.createMediaStreamDestination();
  src.buffer = buf; src.loop = true; gain.gain.value = 0.001;
  src.connect(gain).connect(dest);
  src.start();
  return dest.stream;
}

async function publish(conf: any, canvas: HTMLCanvasElement) {
  const tracks = await JitsiMeetJS.createLocalTracksFromMediaStreams([
    { stream: canvas.captureStream(15), sourceType: 'camera', mediaType: 'video' },
    { stream: silentAudioStream(), sourceType: 'microphone', mediaType: 'audio' },
  ]);
  for (const t of tracks) await conf.addTrack(t);
}

const joined = (conf: any, onFail: (e: unknown, fail: (x: unknown) => void) => void) => new Promise<void>((ok, fail) => {
  conf.on(JitsiMeetJS.events.conference.CONFERENCE_JOINED, () => ok());
  conf.on(JitsiMeetJS.events.conference.CONFERENCE_FAILED, (e: unknown) => onFail(e, fail));
});

/** view/operator: JWT модератора, входит мимо лобби; `lobby` — оператор включает его до первого стука.
 *  Если лобби включить не вышло — бот уходит и вход падает (engine.ready не уходит, tool-боты не стучатся). */
export async function joinAsCanvasBot(opts: Cfg & { canvas: HTMLCanvasElement; lobby?: boolean }) {
  const { conf, conn } = await connect(opts);
  return cleanup(conf, conn, async () => {
    const j = joined(conf, (e, fail) => fail(e));
    conf.join();
    await j;
    if (opts.lobby) await conf.enableLobby();
    await publish(conf, opts.canvas);
    return { conf, conn };
  });
}

/** tool: аутентифицированный не-модератор стучится в лобби. Резолвится при Admit; Deny — `LobbyDenied`, прочее — обычная ошибка. */
export async function knockAsTool(opts: Cfg & { canvas: HTMLCanvasElement }) {
  const { conf, conn } = await connect(opts);
  return cleanup(conf, conn, async () => {
    let knocked = false;
    const j = joined(conf, (e, fail) => {
      if (knocked && e === JitsiMeetJS.errors.conference.CONFERENCE_ACCESS_DENIED) return fail(new LobbyDenied('lobby denied'));
      // второй MEMBERS_ONLY после стука — лобби не принимает, это сбой, иначе стук зациклится
      if (e !== JitsiMeetJS.errors.conference.MEMBERS_ONLY_ERROR || knocked) return fail(e);
      knocked = true;
      Promise.resolve().then(() => conf.joinLobby(opts.name)).catch(fail); // сбой стука = отказ, иначе промис повиснет
    });
    conf.join();
    await j;
    if (!knocked) throw new Error('joined without knock'); // лобби выключено: вход без стука — не Admit
    await publish(conf, opts.canvas);
    return { conf, conn };
  });
}
