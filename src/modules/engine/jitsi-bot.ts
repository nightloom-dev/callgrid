// Конференция lib-jitsi-meet → Bot ядра: Kick, remote Mute, чат. Без глобалов: J (JitsiMeetJS) приходит снаружи.
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Bot } from './core.ts';

export function wrapConference(J: any, conf: any): Bot {
  const ev = J.events.conference;
  const name = (p: any): string => p?.getDisplayName?.() || p?.getId?.() || '';
  return {
    participantId: conf.myUserId(),
    leave: () => conf.leave(),
    onKicked: (cb) => conf.on(ev.KICKED, (actor: any) => cb(name(actor))),
    // Mute чужой рукой: у трека есть актор. Своё включение/выключение (актора нет) — не событие.
    onMuted: (cb) => conf.on(ev.TRACK_MUTE_CHANGED, (track: any, actor: any) => {
      if (actor && track.isLocal() && track.getType() === 'audio') cb(track.isMuted(), name(actor));
    }),
    onChat: (cb) => {
      const from = (id: string) => name(conf.getParticipantById(id)) || id;
      conf.on(ev.MESSAGE_RECEIVED, (id: string, text: string) => { if (id !== conf.myUserId()) cb(text, from(id), false); });
      conf.on(ev.PRIVATE_MESSAGE_RECEIVED, (id: string, text: string) => cb(text, from(id), true));
    },
    say: (text) => conf.sendTextMessage(text),
  };
}
