// Вход бота в Jitsi с canvas как камерой. Браузерный код; НЕ прогонялся (нет docker, см. docs/modules/engine.md).
// Подгрузка: <script src="https://<host>/libs/lib-jitsi-meet.min.js"> (R-24). Типы lib-jitsi-meet — свои, минимальные.
/* eslint-disable @typescript-eslint/no-explicit-any */
declare const JitsiMeetJS: any;

let inited = false;

// Стенд U1: domain 'meet.jitsi', muc 'muc.meet.jitsi', serviceUrl 'ws://localhost:8000/xmpp-websocket'.
// meet.jit.si: muc 'conference.meet.jit.si'. Токен lib-jitsi-meet сама дописывает в ?token= из jwt.
export async function joinAsCanvasBot(opts: { domain: string; muc: string; serviceUrl: string; room: string; jwt?: string; name: string; canvas: HTMLCanvasElement }) {
  if (!inited) JitsiMeetJS.init({});
  inited = true;
  const { domain, muc, serviceUrl, room, jwt, name, canvas } = opts;
  const conn = new JitsiMeetJS.JitsiConnection(null, jwt, { hosts: { domain, muc }, serviceUrl });
  await new Promise<void>((ok, fail) => {
    conn.addEventListener(JitsiMeetJS.events.connection.CONNECTION_ESTABLISHED, () => ok());
    conn.addEventListener(JitsiMeetJS.events.connection.CONNECTION_FAILED, fail);
    conn.connect();
  });
  const conf = conn.initJitsiConference(room, {});
  conf.setDisplayName(name);
  const [track] = await JitsiMeetJS.createLocalTracksFromMediaStreams([
    { stream: canvas.captureStream(15), sourceType: 'camera', mediaType: 'video' },
  ]);
  await new Promise<void>((ok, fail) => {
    conf.on(JitsiMeetJS.events.conference.CONFERENCE_JOINED, () => ok());
    conf.on(JitsiMeetJS.events.conference.CONFERENCE_FAILED, fail);
    conf.join();
  });
  await conf.addTrack(track);
  return conf;
}
