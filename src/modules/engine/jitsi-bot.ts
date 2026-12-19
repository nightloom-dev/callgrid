// Конференция lib-jitsi-meet → Bot ядра: Kick, remote Mute, чат. Без глобалов: J (JitsiMeetJS) приходит снаружи.
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Bot } from './core.ts';
import type { Voice } from './audio.ts';

const EMOJI: Record<string, string> = { fire: '🔥', clap: '👏', like: '👍', heart: '❤️', laugh: '😂', surprised: '😲' };

export function wrapConference(J: any, conf: any, conn?: any, voice?: Voice): Bot {
  const ev = J.events.conference;
  const name = (p: any): string => p?.getDisplayName?.() || p?.getId?.() || '';
  return {
    participantId: conf.myUserId(),
    ...(voice ? { voice } : {}),
    // leave без disconnect оставляет XMPP-соединение висеть (0fi.37/0fi.41)
    leave: async () => { try { await conf.leave(); } finally { voice?.close(); await conn?.disconnect(); } },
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
    rename: (n) => conf.setDisplayName(n),
    // ponytail: форма createPoll/POLL_ANSWER_RECEIVED — по SPEC §6.2, вживую не проверена (S4); отказ → запасной план в ядре
    createPoll: async (p) => { await conf.getPolls().createPoll({ pollId: p.pollKey, question: p.question, answers: p.options.map((name) => ({ name })) }); },
    onPollAnswer: (cb) => conf.on(ev.POLL_ANSWER_RECEIVED, (pollId: string, answers: { name: string; checked?: boolean }[], voter: any) => {
      const a = answers.find((x) => x.checked !== false);
      if (a) cb(pollId, a.name, name(voter));
    }),
    onReaction: (cb) => conf.on(ev.ENDPOINT_MESSAGE_RECEIVED, (p: any, data: any) => {
      if (data?.type === 'reactions' && typeof data.reaction === 'string') cb(EMOJI[data.reaction] ?? data.reaction, name(p));
    }),
    onParticipant: (cb) => {
      const f = (joined: boolean) => (id: string, u: any) => cb(joined, { participantId: id, name: name(u), moderator: !!u?.isModerator?.() });
      conf.on(ev.USER_JOINED, f(true));
      conf.on(ev.USER_LEFT, f(false));
      for (const p of conf.getParticipants()) f(true)(p.getId(), p); // вошедшие до подписки (человек раньше оператора)
    },
  };
}
