// Robot moderator for e2e-live (SPEC §6.1, §4.4): lib-jitsi-meet with a moderator JWT, Admit/Deny/Mute/Kick on test command.
// The `robot.html` page sets `window.robot`; the logic has no Jitsi globals (J is passed in) and is tested on a fake.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { loadScript } from './load-script.ts';
import { jitsiConfig } from './jitsi-config.ts';
import { moderator, openConnection } from './jitsi-join.ts';

export interface Robot {
  /** Names knocking in the lobby, not yet admitted or denied. */
  knocking(): string[];
  admit(name: string): Promise<void>;
  deny(name: string): Promise<void>;
  mute(name: string): Promise<void>;
  kick(name: string): Promise<void>;
  /** Answer to the open poll: the option is a text substring (SPEC §6.2, R-10). */
  answer(option: string): Promise<void>;
  /** Message to the room's public chat: this is how a human asks a query (SPEC §3.2). */
  say(text: string): void;
  /** Private message to a participant: "on" to a tile after Mute unmutes it (ADR-0008). */
  whisper(name: string, text: string): void;
  /** Room participants (except robot itself): id and name, to check who joined and who left. */
  members(): { id: string; name: string }[];
  leave(): Promise<void>;
}

/** Lobby name is a substring (a knock arrives as "Reddit · $0.0010 · ~1.2s"); not found is an error, not silence. */
export function makeRobot(J: any, conf: any): Robot {
  const ev = J.events.conference;
  const lobby = new Map<string, string>(); // id → name
  conf.on(ev.LOBBY_USER_JOINED, (id: string, name: string) => lobby.set(id, name));
  conf.on(ev.LOBBY_USER_LEFT, (id: string) => lobby.delete(id));
  const polls: any[] = []; // polls received in the room
  conf.on(ev.POLL_RECEIVED, (poll: any) => polls.push(poll));
  const knocker = (name: string): string => {
    const id = [...lobby].find(([, n]) => n.includes(name))?.[0];
    if (!id) throw new Error(`robot: no "${name}" in the lobby`);
    return id;
  };
  const member = (name: string): string => {
    const p = conf.getParticipants().find((x: any) => (x.getDisplayName?.() ?? '').includes(name));
    if (!p) throw new Error(`robot: no "${name}" in the room`);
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
      if (!poll) throw new Error('robot: no poll');
      const answers: string[] = (poll.answers ?? []).map((a: any) => a.name ?? a);
      const i = answers.findIndex((a) => a.includes(option));
      if (i < 0) throw new Error(`robot: no "${option}" in the poll`);
      await conf.getPolls().answerPoll(poll.pollId, answers.map((_, j) => j === i));
    },
    say: (text) => conf.sendTextMessage(text),
    whisper: (name, text) => conf.sendPrivateTextMessage(member(name), text),
    members: () => conf.getParticipants().map((p: any) => ({ id: p.getId(), name: p.getDisplayName?.() ?? '' })),
    leave: () => conf.leave(),
  };
}

declare const JitsiMeetJS: any;

/** Loads lib-jitsi-meet, joins as moderator (no video or audio) and returns a Robot. */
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
  await moderator(conf); // before the role arrives, robot doesn't see lobby knocks
  return robot;
}

// robot.html: the test calls `await robot.start({...})`, then robot.api.admit('Reddit') etc.
if (typeof document !== 'undefined') {
  const w = window as unknown as { robot: { start(a: Parameters<typeof startRobot>[0]): Promise<void>; api?: Robot } };
  w.robot = { start: async (a) => { w.robot.api = await startRobot(a); } };
}
