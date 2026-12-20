// Robot-модератор для e2e-live (SPEC §6.1, §4.4): lib-jitsi-meet с JWT модератора, Admit/Deny/Mute/Kick по команде теста.
// Страница `robot.html` кладёт `window.robot`; логика без глобалов Jitsi (J приходит снаружи) — проверяется на фейке.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { loadScript } from './load-script.ts';
import { jitsiConfig } from './jitsi-config.ts';
import { moderator, openConnection } from './jitsi-join.ts';

export interface Robot {
  /** Имена стучащихся в лобби, ещё не впущенные и не отклонённые. */
  knocking(): string[];
  admit(name: string): Promise<void>;
  deny(name: string): Promise<void>;
  mute(name: string): Promise<void>;
  kick(name: string): Promise<void>;
  /** Ответ на открытый опрос: вариант — подстрока текста (SPEC §6.2, R-10). */
  answer(option: string): Promise<void>;
  /** Сообщение в общий чат комнаты — так человек задаёт запрос (SPEC §3.2). */
  say(text: string): void;
  /** Приватное сообщение участнику: «on» плитке после Mute — unmute (ADR-0008). */
  whisper(name: string, text: string): void;
  /** Участники комнаты (кроме самого robot): id и имя — для проверки, кто вошёл и кто ушёл. */
  members(): { id: string; name: string }[];
  leave(): Promise<void>;
}

/** Имя в лобби — подстрока (стук приходит как «Reddit · $0.0010 · ~1.2s»); не нашли — ошибка, а не молчание. */
export function makeRobot(J: any, conf: any): Robot {
  const ev = J.events.conference;
  const lobby = new Map<string, string>(); // id → имя
  conf.on(ev.LOBBY_USER_JOINED, (id: string, name: string) => lobby.set(id, name));
  conf.on(ev.LOBBY_USER_LEFT, (id: string) => lobby.delete(id));
  const polls: any[] = []; // опросы, пришедшие в комнату
  conf.on(ev.POLL_RECEIVED, (poll: any) => polls.push(poll));
  const knocker = (name: string): string => {
    const id = [...lobby].find(([, n]) => n.includes(name))?.[0];
    if (!id) throw new Error(`robot: в лобби нет «${name}»`);
    return id;
  };
  const member = (name: string): string => {
    const p = conf.getParticipants().find((x: any) => (x.getDisplayName?.() ?? '').includes(name));
    if (!p) throw new Error(`robot: в комнате нет «${name}»`);
    return p.getId();
  };
  return {
    knocking: () => [...lobby.values()],
    admit: async (name) => { await conf.lobbyApproveAccess(knocker(name)); },
    deny: async (name) => { await conf.lobbyDenyAccess(knocker(name)); },
    mute: async (name) => { await conf.muteParticipant(member(name), 'audio'); },
    kick: async (name) => { await conf.kickParticipant(member(name), 'robot'); },
    answer: async (option) => {
      const poll = polls.at(-1);
      if (!poll) throw new Error('robot: опроса нет');
      const answers: string[] = (poll.answers ?? []).map((a: any) => a.name ?? a);
      const i = answers.findIndex((a) => a.includes(option));
      if (i < 0) throw new Error(`robot: в опросе нет «${option}»`);
      await conf.getPolls().answerPoll(poll.pollId, answers.map((_, j) => j === i));
    },
    say: (text) => conf.sendTextMessage(text),
    whisper: (name, text) => conf.sendPrivateTextMessage(member(name), text),
    members: () => conf.getParticipants().map((p: any) => ({ id: p.getId(), name: p.getDisplayName?.() ?? '' })),
    leave: () => conf.leave(),
  };
}

declare const JitsiMeetJS: any;

/** Загружает lib-jitsi-meet, входит модератором (без видео и аудио) и отдаёт Robot. */
async function startRobot(a: { libUrl: string; room: string; jwt: string; name: string }): Promise<Robot> {
  await loadScript(a.libUrl);
  const cfg = jitsiConfig(new URL(a.libUrl).origin, a.room);
  const conf = (await openConnection({ ...cfg, jwt: a.jwt })).initJitsiConference(a.room, { p2p: { enabled: false } });
  conf.setDisplayName(a.name);
  const robot = makeRobot(JitsiMeetJS, conf);
  await new Promise<void>((ok, fail) => {
    conf.on(JitsiMeetJS.events.conference.CONFERENCE_JOINED, () => ok());
    conf.on(JitsiMeetJS.events.conference.CONFERENCE_FAILED, fail);
    conf.join();
  });
  await moderator(conf); // до роли стуки в лобби robot не видит
  return robot;
}

// robot.html: тест зовёт `await robot.start({...})`, затем robot.api.admit('Reddit') и т.д.
if (typeof document !== 'undefined') {
  const w = window as unknown as { robot: { start(a: Parameters<typeof startRobot>[0]): Promise<void>; api?: Robot } };
  w.robot = { start: async (a) => { w.robot.api = await startRobot(a); } };
}
