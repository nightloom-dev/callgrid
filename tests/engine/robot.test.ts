// Robot moderator and connection pool on a fake conference (no live Jitsi).
import { EventEmitter } from 'node:events';
import { expect, it, vi } from 'vitest';
import { makeRobot } from '../../src/modules/engine/robot.ts';
import { createPool } from '../../src/modules/engine/pool.ts';

const J = { events: { conference: { LOBBY_USER_JOINED: 'lj', LOBBY_USER_LEFT: 'll', POLL_RECEIVED: 'pr' } } };
const person = (id: string, name: string) => ({ getId: () => id, getDisplayName: () => name });
const answerPoll = vi.fn();
function fake() {
  const conf = Object.assign(new EventEmitter(), {
    lobbyApproveAccess: vi.fn(), lobbyDenyAccess: vi.fn(), muteParticipant: vi.fn(), kickParticipant: vi.fn(), leave: vi.fn(), sendTextMessage: vi.fn(), getPolls: () => ({ answerPoll }),
    getParticipants: () => [person('p1', 'Bose · view'), person('p2', 'Switchboard')],
  });
  return { conf, robot: makeRobot(J, conf) };
}

it('Admit/Deny by knock name substring; an admitted one leaves the list', async () => {
  const { conf, robot } = fake();
  conf.emit('lj', 'k1', 'Reddit · $0.0010 · ~1.2s'); conf.emit('lj', 'k2', 'Price Scout · $0.0012');
  expect(robot.knocking()).toHaveLength(2);
  await robot.admit('Price');
  await robot.deny('Reddit');
  conf.emit('ll', 'k2');
  expect(conf.lobbyApproveAccess).toHaveBeenCalledWith('k2');
  expect(conf.lobbyDenyAccess).toHaveBeenCalledWith('k1');
  expect(robot.knocking()).toEqual(['Reddit · $0.0010 · ~1.2s']);
  await expect(robot.admit('Nobody')).rejects.toThrow('in the lobby');
});

it('Mute (audio) and Kick by participant name', async () => {
  const { conf, robot } = fake();
  await robot.mute('Bose');
  await robot.kick('Switch');
  expect(conf.muteParticipant).toHaveBeenCalledWith('p1', 'audio');
  expect(conf.kickParticipant).toHaveBeenCalledWith('p2', 'robot');
  await expect(robot.kick('Nobody')).rejects.toThrow('in the room');
});

it('say sends to the public chat, members gives participant ids and names', () => {
  const { conf, robot } = fake();
  robot.say('Compare Sony and Bose');
  expect(conf.sendTextMessage).toHaveBeenCalledWith('Compare Sony and Bose');
  expect(robot.members()).toEqual([{ id: 'p1', name: 'Bose · view' }, { id: 'p2', name: 'Switchboard' }]);
});

it('pool: opens size times in advance, hands out one at a time, skips failed ones, extra gives undefined', async () => {
  let n = 0;
  const open = vi.fn(async () => { if (++n === 2) throw new Error('down'); return n; });
  const pool = createPool(open, 3);
  expect(open).toHaveBeenCalledTimes(3);
  expect([await pool.take(), await pool.take(), await pool.take(), await pool.take()]).toEqual([1, 3, undefined, undefined]);
});

it('pool: one that died while idle is skipped and closed, closeAll closes the untouched ones', async () => {
  const closed: number[] = [];
  let n = 0;
  const pool = createPool(async () => ++n, 3, (c) => { closed.push(c); }, (c) => c !== 1);
  expect(await pool.take()).toBe(2);
  expect(closed).toEqual([1]);
  await pool.closeAll();
  expect(closed).toEqual([1, 3]);
  expect(await pool.take()).toBeUndefined();
});

it('answer: answers the latest poll with the chosen option', async () => {
  const { conf, robot } = fake();
  await expect(robot.answer('food')).rejects.toThrow('no poll');
  conf.emit('pr', { pollId: 'p1', answers: [{ name: 'food' }, { name: 'museums' }] });
  await robot.answer('mus');
  expect(answerPoll).toHaveBeenCalledWith('p1', [false, true]);
  await expect(robot.answer('zzz')).rejects.toThrow('in the poll');
});

it('answer: poll.answers shaped as in jitsi-meet ({name, voters}) and as a bare string list', async () => {
  const { conf, robot } = fake();
  conf.emit('pr', { pollId: 'p2', answers: [{ name: 'food', voters: [] }, { name: 'museums', voters: ['a'] }] });
  await robot.answer('food');
  expect(answerPoll).toHaveBeenLastCalledWith('p2', [true, false]);
  conf.emit('pr', { pollId: 'p3', answers: ['food', 'museums'] });
  await robot.answer('mus');
  expect(answerPoll).toHaveBeenLastCalledWith('p3', [false, true]);
});
