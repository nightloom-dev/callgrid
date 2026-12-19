// Вход бота в Jitsi с canvas как камерой. Браузерный код; НЕ прогонялся (нет docker, см. docs/modules/engine.md).
// Подгрузка: <script src="https://<host>/libs/lib-jitsi-meet.min.js"> (R-24). Типы lib-jitsi-meet — свои, минимальные.
/* eslint-disable @typescript-eslint/no-explicit-any */
declare const JitsiMeetJS: any;

export async function joinAsCanvasBot(opts: { host: string; room: string; jwt?: string; name: string; canvas: HTMLCanvasElement }) {
  JitsiMeetJS.init({});
  const { host, room, jwt, name, canvas } = opts;
  const conn = new JitsiMeetJS.JitsiConnection(null, jwt, {
    hosts: { domain: host, muc: `muc.${host}` },
    serviceUrl: `wss://${host}/xmpp-websocket${jwt ? `?token=${jwt}` : ''}`,
  });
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
  await new Promise<void>((ok) => {
    conf.on(JitsiMeetJS.events.conference.CONFERENCE_JOINED, () => ok());
    conf.join();
  });
  await conf.addTrack(track);
  return conf;
}
