import type { Voice } from '../../src/modules/engine/audio.ts';
// wrapConference на фейковой конференции: Kick, remote Mute (только чужой рукой, только аудио), чат.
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

it('Kick и remote Mute: событие с актором; свой mute и видео — нет', () => {
  const { conf, bot } = fake();
  const kicked = vi.fn(); const muted = vi.fn();
  bot.onKicked(kicked); bot.onMuted(muted);
  conf.emit('m', track('audio', true), person('Mod'));
  conf.emit('m', track('audio', false), undefined); // сам бот
  conf.emit('m', track('video', true), person('Mod'));
  conf.emit('m', track('audio', true, false), person('Mod')); // чужой трек
  conf.emit('k', person('Mod'));
  expect(muted.mock.calls).toEqual([[true, 'Mod']]);
  expect(kicked.mock.calls).toEqual([['Mod']]);
});

it('unmute включает локальный аудиотрек; самовключение не событие', async () => {
  const { conf, bot } = fake();
  const unmute = vi.fn();
  Object.assign(conf, { getLocalAudioTrack: () => ({ unmute }) });
  const muted = vi.fn(); bot.onMuted(muted);
  await bot.unmute!();
  conf.emit('m', track('audio', false), undefined);
  expect(unmute).toHaveBeenCalledOnce();
  expect(muted).not.toHaveBeenCalled();
});

it('rename меняет имя участника конференции', () => {
  const { conf, bot } = fake();
  const setDisplayName = vi.fn();
  Object.assign(conf, { setDisplayName });
  bot.rename!('Bars');
  expect(setDisplayName).toHaveBeenCalledWith('Bars');
});

it('чат: публичный и приватный, свои сообщения не эхо; say пишет в чат', () => {
  const { conf, bot } = fake();
  const chat = vi.fn();
  bot.onChat!(chat);
  conf.emit('c', 'h1', 'hello'); conf.emit('c', 'me', 'echo'); conf.emit('pc', 'h2', 'off');
  bot.say!('hi');
  expect(chat.mock.calls).toEqual([['hello', 'Alice', false], ['off', 'h2', true]]);
  expect(conf.sendTextMessage).toHaveBeenCalledWith('hi');
});

it('leave закрывает и конференцию, и соединение (даже если leave упал)', async () => {
  const conn = { disconnect: vi.fn() };
  const conf = Object.assign(new EventEmitter(), { myUserId: () => 'me', leave: vi.fn().mockRejectedValue(new Error('x')) });
  await expect(wrapConference(J, conf, conn).leave()).rejects.toThrow('x');
  expect(conn.disconnect).toHaveBeenCalledTimes(1);
});

it('leave закрывает голос (AudioContext), даже если leave конференции упал', async () => {
  const voice = { close: vi.fn() } as unknown as Voice;
  const conf = Object.assign(new EventEmitter(), { myUserId: () => 'me', leave: vi.fn().mockRejectedValue(new Error('x')) });
  await expect(wrapConference(J, conf, undefined, voice).leave()).rejects.toThrow('x');
  expect(voice.close).toHaveBeenCalledTimes(1);
});

it('опрос, реакция, join/left человека', async () => {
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

it('участник, вошедший до подписки, приходит как join (человек раньше оператора)', () => {
  const { conf, bot } = fake();
  Object.assign(conf, { getParticipants: () => [{ ...person('Bob'), getId: () => 'h2' }] });
  const part = vi.fn();
  bot.onParticipant!(part);
  expect(part.mock.calls).toEqual([[true, { participantId: 'h2', name: 'Bob', moderator: false }]]);
});
