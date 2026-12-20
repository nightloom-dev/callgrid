// lib-jitsi-meet conference → core Bot: Kick, remote Mute, chat. No globals: J (JitsiMeetJS) is passed in.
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
    // leave without disconnect leaves the XMPP connection hanging (0fi.37/0fi.41)
    leave: async () => { try { await conf.leave(); } finally { voice?.close(); await conn?.disconnect(); } },
    onKicked: (cb) => conf.on(ev.KICKED, (actor: any) => cb(name(actor))),
    // Mute by someone else: the track has an actor. Our own mute/unmute (no actor) is not an event.
    onMuted: (cb) => conf.on(ev.TRACK_MUTE_CHANGED, (track: any, actor: any) => {
      if (actor && track.isLocal() && track.getType() === 'audio') cb(track.isMuted(), name(actor));
    }),
    unmute: async () => { await conf.getLocalAudioTrack()?.unmute(); },
    onChat: (cb) => {
      const from = (id: string) => name(conf.getParticipantById(id)) || id;
      conf.on(ev.MESSAGE_RECEIVED, (id: string, text: string) => { if (id !== conf.myUserId()) cb(text, from(id), false); });
      conf.on(ev.PRIVATE_MESSAGE_RECEIVED, (id: string, text: string) => cb(text, from(id), true));
    },
    say: (text) => conf.sendTextMessage(text),
    rename: (n) => conf.setDisplayName(n),
    // Verified live (kqg.46): createPoll(id, question, [{name}]); POLL_RECEIVED(poll) also reaches the author;
    // POLL_ANSWER_RECEIVED({pollId, answers: boolean[] in option order, senderName}).
    createPoll: async (p) => { conf.getPolls().createPoll(p.pollKey, p.question, p.options.map((name) => ({ name }))); },
    onPollAnswer: (cb) => {
      const options = new Map<string, string[]>();
      conf.on(ev.POLL_RECEIVED, (poll: { pollId: string; answers: { name: string }[] }) => options.set(poll.pollId, poll.answers.map((a) => a.name)));
      conf.on(ev.POLL_ANSWER_RECEIVED, (a: { pollId: string; answers: boolean[]; senderName?: string }) => {
        const i = a.answers.indexOf(true);
        const option = options.get(a.pollId)?.[i];
        if (option) cb(a.pollId, option, a.senderName ?? '');
      });
    },
    onReaction: (cb) => conf.on(ev.ENDPOINT_MESSAGE_RECEIVED, (p: any, data: any) => {
      if (data?.type === 'reactions' && typeof data.reaction === 'string') cb(EMOJI[data.reaction] ?? data.reaction, name(p));
    }),
    onParticipant: (cb) => {
      const f = (joined: boolean) => (id: string, u: any) => cb(joined, { participantId: id, name: name(u), moderator: !!u?.isModerator?.() });
      conf.on(ev.USER_JOINED, f(true));
      conf.on(ev.USER_LEFT, f(false));
      for (const p of conf.getParticipants()) f(true)(p.getId(), p); // joined before we subscribed (human before operator)
    },
  };
}
