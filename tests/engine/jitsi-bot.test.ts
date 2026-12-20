import type { Voice } from '../../src/modules/engine/audio.ts';
// wrapConference on a fake conference: Kick, remote Mute (only by someone else, audio only), chat.
import { EventEmitter } from 'node:events';
import { expect, it, vi } from 'vitest';
import { wrapConference } from '../../src/modules/engine/jitsi-bot.ts';

const J = { events: { conference: { KICKED: 'k', TRACK_MUTE_CHANGED: 'm', MESSAGE_RECEIVED: 'c', POLL_ANSWER_RECEIVED: 'pa', POLL_RECEIVED: 'pr', ENDPOINT_MESSAGE_RECEIVED: 'em', USER_JOINED: 'uj', USER_LEFT: 'ul', PRIVATE_MESSAGE_RECEIVED: 'pc' } } };
const person = (name: string) => ({ getDisplayName: () => name, getId: () => name });
const track = (type: string, muted: boolean, local = true) => ({ isLocal: () => local, getType: () => type, isMuted: () => muted });
function fake() {
  const conf = Object.assign(new EventEmitter(), {
    myUserId: () => 'me', leave: vi.fn(), sendTextMessage: vi.fn(),
    getParticipantById: (id: string) => (id === 'h1' ? person('Alice') : undefined),
    getParticipants: () => [] as unknown[],
  });
  return { conf, bot: wrapConference(J, conf) };
}

it('Kick and remote Mute: event with an actor; own mute and video are not', () => {
  const { conf, bot } = fake();
  const kicked = vi.fn(); const muted = vi.fn();
  bot.onKicked(kicked); bot.onMuted(muted);
  conf.emit('m', track('audio', true), person('Mod'));
  conf.emit('m', track('audio', false), undefined); // the bot itself
  conf.emit('m', track('video', true), person('Mod'));
  conf.emit('m', track('audio', true, false), person('Mod')); // someone else's track
  conf.emit('k', person('Mod'));
  expect(muted.mock.calls).toEqual([[true, 'Mod']]);
  expect(kicked.mock.calls).toEqual([['Mod']]);
});

it('unmute enables the local audio track; self-unmute is not an event', async () => {
  const { conf, bot } = fake();
  const unmute = vi.fn();
  Object.assign(conf, { getLocalAudioTrack: () => ({ unmute }) });
  const muted = vi.fn(); bot.onMuted(muted);
  await bot.unmute!();
  conf.emit('m', track('audio', false), undefined);
  expect(unmute).toHaveBeenCalledOnce();
  expect(muted).not.toHaveBeenCalled();
});

it('rename changes the conference participant name', () => {
  const { conf, bot } = fake();
  const setDisplayName = vi.fn();
  Object.assign(conf, { setDisplayName });
  bot.rename!('Bars');
  expect(setDisplayName).toHaveBeenCalledWith('Bars');
});

it('chat: public and private, own messages are not echoed; say writes to chat', () => {
  const { conf, bot } = fake();
  const chat = vi.fn();
  bot.onChat!(chat);
  conf.emit('c', 'h1', 'hello'); conf.emit('c', 'me', 'echo'); conf.emit('pc', 'h2', 'off');
  bot.say!('hi');
  expect(chat.mock.calls).toEqual([['hello', 'Alice', false], ['off', 'h2', true]]);
  expect(conf.sendTextMessage).toHaveBeenCalledWith('hi');
});

it('leave closes both the conference and the connection (even if leave failed)', async () => {
  const conn = { disconnect: vi.fn() };
  const conf = Object.assign(new EventEmitter(), { myUserId: () => 'me', leave: vi.fn().mockRejectedValue(new Error('x')) });
  await expect(wrapConference(J, conf, conn).leave()).rejects.toThrow('x');
  expect(conn.disconnect).toHaveBeenCalledTimes(1);
});

it('leave closes the voice (AudioContext) even if the conference leave failed', async () => {
  const voice = { close: vi.fn() } as unknown as Voice;
  const conf = Object.assign(new EventEmitter(), { myUserId: () => 'me', leave: vi.fn().mockRejectedValue(new Error('x')) });
  await expect(wrapConference(J, conf, undefined, voice).leave()).rejects.toThrow('x');
  expect(voice.close).toHaveBeenCalledTimes(1);
});

it('poll, reaction, human join/left', async () => {
  const { conf, bot } = fake();
  const createPoll = vi.fn();
  Object.assign(conf, { getPolls: () => ({ createPoll }) });
  await bot.createPoll!({ pollKey: 'v', question: 'Q?', options: ['Food', 'Museums'] });
  expect(createPoll).toHaveBeenCalledWith('v', 'Q?', [{ name: 'Food' }, { name: 'Museums' }]);
  const answered = vi.fn(); const react = vi.fn(); const part = vi.fn();
  bot.onPollAnswer!(answered); bot.onReaction!(react); bot.onParticipant!(part);
  conf.emit('pr', { pollId: 'v', answers: [{ name: 'Food' }, { name: 'Museums' }] });
  conf.emit('pa', { pollId: 'v', answers: [false, true], senderName: 'Alice' });
  conf.emit('em', person('Alice'), { type: 'reactions', reaction: 'fire' });
  conf.emit('uj', 'h1', { ...person('Alice'), isModerator: () => true });
  conf.emit('ul', 'h1', person('Alice'));
  expect(answered.mock.calls).toEqual([['v', 'Museums', 'Alice']]);
  expect(react.mock.calls).toEqual([['🔥', 'Alice']]);
  expect(part.mock.calls).toEqual([[true, { participantId: 'h1', name: 'Alice', moderator: true }], [false, { participantId: 'h1', name: 'Alice', moderator: false }]]);
});

it('a participant who joined before subscribing arrives as join (human before operator)', () => {
  const { conf, bot } = fake();
  Object.assign(conf, { getParticipants: () => [{ ...person('Bob'), getId: () => 'h2' }] });
  const part = vi.fn();
  bot.onParticipant!(part);
  expect(part.mock.calls).toEqual([[true, { participantId: 'h2', name: 'Bob', moderator: false }]]);
});
