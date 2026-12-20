// joinAsCanvasBot/knockAsTool on a fake conference: join failure paths (ADR-0004) close the connection.
import { EventEmitter } from 'node:events';
import { beforeEach, expect, it, vi } from 'vitest';
import { LobbyDenied } from '../../src/modules/engine/core.ts';
import { joinAsCanvasBot, knockAsTool } from '../../src/modules/engine/jitsi-join.ts';

const ev = { connection: { CONNECTION_ESTABLISHED: 'ce', CONNECTION_FAILED: 'cf' }, conference: { CONFERENCE_JOINED: 'j', CONFERENCE_FAILED: 'f', USER_ROLE_CHANGED: 'role' } };
const errors = { conference: { MEMBERS_ONLY_ERROR: 'members', CONFERENCE_ACCESS_DENIED: 'denied' } };
const cfg = { domain: 'd', muc: 'm', serviceUrl: 's', room: 'r', name: 'n', canvas: { captureStream: () => ({}), getContext: () => null } as unknown as HTMLCanvasElement };

type Fn = ReturnType<typeof vi.fn>;
let conn: EventEmitter & { addEventListener: EventEmitter['on']; disconnect: Fn; initJitsiConference: Fn };
let conf: EventEmitter & { setLastN: Fn; join: Fn; leave: Fn; joinLobby: Fn; enableLobby: Fn; isModerator: Fn };
let connectFails = false;
beforeEach(() => {
  connectFails = false;
  conf = Object.assign(new EventEmitter(), {
    setLastN: vi.fn(), setDisplayName: vi.fn(), join: vi.fn(), leave: vi.fn(), joinLobby: vi.fn(), enableLobby: vi.fn(), addTrack: vi.fn(),
    isModerator: vi.fn(() => true), myUserId: () => 'me',
  }) as unknown as typeof conf;
  conn = Object.assign(new EventEmitter(), {
    connect() { queueMicrotask(() => conn.emit(connectFails ? 'cf' : 'ce', new Error('conn'))); },
    disconnect: vi.fn(), initJitsiConference: vi.fn(() => conf),
  }) as unknown as typeof conn;
  conn.addEventListener = conn.on.bind(conn);
  vi.stubGlobal('JitsiMeetJS', {
    events: ev, errors, init: vi.fn(), JitsiConnection: function () { return conn; },
    createLocalTracksFromMediaStreams: async () => [],
  });
  vi.stubGlobal('AudioContext', class { sampleRate = 8; createBuffer() { return { getChannelData: () => new Float32Array(8) }; } createBufferSource() { return { connect: () => ({ connect: () => undefined }), start() {} }; } createGain() { return { gain: {}, connect: () => ({}) }; } createMediaStreamDestination() { return { stream: {} }; } });
});
const when = (cond: () => boolean) => vi.waitFor(() => expect(cond()).toBe(true));

it('human Deny is LobbyDenied, connection closed', async () => {
  const p = knockAsTool(cfg);
  const r = expect(p).rejects.toBeInstanceOf(LobbyDenied);
  await when(() => conf.join.mock.calls.length > 0);
  conf.emit('f', 'members'); await when(() => conf.joinLobby.mock.calls.length > 0);
  conf.emit('f', 'denied');
  await r;
  expect(conn.disconnect).toHaveBeenCalled();
});

it('a second MEMBERS_ONLY after knocking and a joinLobby failure are plain errors (not Deny), connection closed', async () => {
  const p = knockAsTool(cfg);
  const r = expect(p).rejects.not.toBeInstanceOf(LobbyDenied);
  await when(() => conf.join.mock.calls.length > 0);
  conf.emit('f', 'members'); await when(() => conf.joinLobby.mock.calls.length === 1);
  conf.emit('f', 'members'); // again: we don't knock a second time
  await r;
  expect(conf.joinLobby).toHaveBeenCalledTimes(1);
  expect(conn.disconnect).toHaveBeenCalled();

  const p2 = knockAsTool(cfg);
  conf.joinLobby.mockRejectedValue(new Error('knock'));
  const r2 = expect(p2).rejects.toThrow('knock');
  await when(() => conf.join.mock.calls.length > 1);
  conf.emit('f', 'members');
  await r2;
  expect(conn.disconnect).toHaveBeenCalledTimes(2);
});

it('CONNECTION_FAILED: connection closed', async () => {
  connectFails = true;
  await expect(knockAsTool(cfg)).rejects.toThrow('conn');
  expect(conn.disconnect).toHaveBeenCalled();
});

it('operator enableLobby failed: bot leaves, join rejected (engine.ready will not be sent)', async () => {
  conf.enableLobby.mockRejectedValue(new Error('lobby'));
  const p = joinAsCanvasBot({ ...cfg, lobby: true });
  const r = expect(p).rejects.toThrow('lobby');
  await when(() => conf.join.mock.calls.length > 0);
  conf.emit('j');
  await r;
  expect(conf.leave).toHaveBeenCalled();
  expect(conn.disconnect).toHaveBeenCalled();
});

it('moderator role arrives after joining: enableLobby only after USER_ROLE_CHANGED for our own id', async () => {
  conf.isModerator.mockReturnValue(false);
  // publish comes next: the fake AudioContext has no analyser, the join outcome is not under test
  const p = joinAsCanvasBot({ ...cfg, lobby: true }).catch(() => undefined);
  await when(() => conf.join.mock.calls.length > 0);
  conf.emit('j');
  await new Promise((r) => setTimeout(r, 0));
  conf.emit('role', 'other', 'moderator');
  await new Promise((r) => setTimeout(r, 0));
  expect(conf.enableLobby).not.toHaveBeenCalled();
  conf.emit('role', 'me', 'moderator');
  await when(() => conf.enableLobby.mock.calls.length > 0);
  expect(conf.listenerCount('role')).toBe(0); // role listener removed
  await p;
});

it('ACCESS_DENIED before knocking is a failure, not a human Deny', async () => {
  const p = knockAsTool(cfg);
  const r = expect(p).rejects.not.toBeInstanceOf(LobbyDenied);
  await when(() => conf.join.mock.calls.length > 0);
  conf.emit('f', 'denied');
  await r;
  expect(conn.disconnect).toHaveBeenCalled();
});

it('joining without a knock (lobby disabled) is a failure, not Admit; bot leaves', async () => {
  const p = knockAsTool(cfg);
  const r = expect(p).rejects.toThrow('joined without knock');
  await when(() => conf.join.mock.calls.length > 0);
  conf.emit('j');
  await r;
  expect(conf.leave).toHaveBeenCalled();
  expect(conn.disconnect).toHaveBeenCalled();
});

it('track publish failure closes the voice AudioContext', async () => {
  const close = vi.fn(async () => undefined);
  const Base = globalThis.AudioContext as unknown as new () => object;
  vi.stubGlobal('AudioContext', class extends Base {
    close = close;
    createAnalyser() { return { fftSize: 0, connect: () => undefined }; }
    createBufferSource() { return { connect: () => ({ connect: () => undefined }), start() {}, stop() {} }; }
  });
  vi.stubGlobal('JitsiMeetJS', { events: ev, errors, init: vi.fn(), JitsiConnection: function () { return conn; }, createLocalTracksFromMediaStreams: async () => { throw new Error('tracks'); } });
  const p = joinAsCanvasBot(cfg);
  const r = expect(p).rejects.toThrow('tracks');
  await when(() => conf.join.mock.calls.length > 0);
  conf.emit('j');
  await r;
  expect(close).toHaveBeenCalled();
  expect(conn.disconnect).toHaveBeenCalled();
});

it('bot per SPEC §6.1: no P2P or simulcast, setLastN(0)', async () => {
  void joinAsCanvasBot(cfg).catch(() => undefined);
  await when(() => conf.join.mock.calls.length > 0);
  expect(conn.initJitsiConference).toHaveBeenCalledWith('r', expect.objectContaining({ p2p: { enabled: false }, disableSimulcast: true }));
  expect(conf.setLastN).toHaveBeenCalledWith(0);
});
