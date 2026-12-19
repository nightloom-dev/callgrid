// Браузерная часть спайков S3–S4: хелпер на странице Jitsi (same-origin, lib-jitsi-meet с самого сервера).
// Функция сериализуется в page.evaluate — внешних ссылок внутри нет.
/* eslint-disable @typescript-eslint/no-explicit-any */
export interface BotOpts {
  name: string; // ключ бота в отчёте
  room: string;
  jwt: string;
  displayName: string;
  host: string; // localhost:8000
  silentAudio?: boolean; // тихий аудиотрек (S4: у бота должна быть кнопка Mute)
}
export interface LogRow { t: number; ev: string; a: unknown }

export function installBotHelper(): void {
  const w = window as any;
  const J = w.JitsiMeetJS;
  J.init({});
  J.setLogLevel('error');
  const E = J.events.conference;
  const ERR = J.errors.conference;
  w.bots = {} as Record<string, any>;
  w.logs = {} as Record<string, LogRow[]>;
  const ser = (x: any): unknown => {
    if (x == null || typeof x !== 'object') return x;
    if (typeof x.getId === 'function' && typeof x.getDisplayName === 'function') return { id: x.getId(), name: x.getDisplayName() };
    if (typeof x.getType === 'function') return { track: x.getType(), muted: x.isMuted?.(), owner: x.getParticipantId?.() };
    try { return JSON.parse(JSON.stringify(x)); } catch { return String(x); }
  };
  const EVENTS = ['CONFERENCE_JOINED', 'CONFERENCE_FAILED', 'CONFERENCE_ERROR', 'KICKED', 'PARTICIPANT_KICKED', 'TRACK_MUTE_CHANGED',
    'LOBBY_USER_JOINED', 'LOBBY_USER_LEFT', 'LOBBY_USER_UPDATED', 'MEMBERS_ONLY_CHANGED', 'INVITE_MESSAGE_RECEIVED',
    'USER_JOINED', 'USER_LEFT', 'POLL_RECEIVED', 'POLL_ANSWER_RECEIVED', 'POLL_CLOSED', 'MESSAGE_RECEIVED'];

  w.startBot = (o: BotOpts) =>
    new Promise<{ id: string; state: string }>((resolve) => {
      const log: LogRow[] = (w.logs[o.name] = []);
      const push = (ev: string, a?: unknown) => log.push({ t: performance.now(), ev, a });
      const conn = new J.JitsiConnection(null, o.jwt, {
        hosts: { domain: 'meet.jitsi', muc: 'muc.meet.jitsi' },
        serviceUrl: `ws://${o.host}/xmpp-websocket?room=${o.room}`,
        disableFocus: false,
      });
      const bot: any = (w.bots[o.name] = { conn });
      const finish = (state: string) => resolve({ id: bot.conf?.myUserId?.(), state });
      conn.addEventListener(J.events.connection.CONNECTION_FAILED, (...a: any[]) => { push('CONNECTION_FAILED', ser(a)); finish('connection-failed'); });
      conn.addEventListener(J.events.connection.CONNECTION_ESTABLISHED, async () => {
        const conf = (bot.conf = conn.initJitsiConference(o.room, { p2p: { enabled: false } }));
        for (const n of EVENTS) if (E[n]) conf.on(E[n], (...a: any[]) => push(n, a.map(ser)));
        conf.setDisplayName(o.displayName);
        if (o.silentAudio) {
          const ac = new AudioContext();
          const osc = ac.createOscillator();
          const gain = ac.createGain();
          gain.gain.value = 0.0003; // ~ -70 dB: не нулевой сигнал, но тишина
          const dest = ac.createMediaStreamDestination();
          osc.connect(gain).connect(dest);
          osc.start();
          const [track] = J.createLocalTracksFromMediaStreams([{ mediaType: 'audio', sourceType: 'microphone', stream: dest.stream, track: dest.stream.getAudioTracks()[0] }]);
          await conf.addTrack(track);
        }
        conf.on(E.CONFERENCE_JOINED, () => finish('joined'));
        conf.on(E.CONFERENCE_ERROR, (e: string) => {
          if (e === ERR.MEMBERS_ONLY) { push('KNOCK', o.displayName); conf.joinLobby(o.displayName).then(() => finish('knocking'), (err: unknown) => { push('joinLobby-error', String(err)); finish('lobby-error'); }); }
          else if (e === ERR.CONFERENCE_ACCESS_DENIED) { finish('denied'); }
        });
        conf.on(E.CONFERENCE_FAILED, (e: string) => {
          if (e === ERR.MEMBERS_ONLY || e === ERR.CONFERENCE_ACCESS_DENIED) return; // обработано в CONFERENCE_ERROR/ниже
        });
        conf.on(E.INVITE_MESSAGE_RECEIVED, () => { push('admit-join'); conf.join(); });
        conf.join();
      });
      conn.connect();
    });
  w.act = async (name: string, fn: string, ...args: any[]) => {
    const conf = w.bots[name].conf;
    return ser(await conf[fn](...args));
  };
}
