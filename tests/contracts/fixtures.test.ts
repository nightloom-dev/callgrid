import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseBodyToBrain, parseBrainToBody } from '../../src/contracts/protocol.ts';
import type { BodyToBrain, BrainToBody, Parsed } from '../../src/contracts/protocol.ts';
import type { TileKind } from '../../src/contracts/tiles.ts';

const lines = (name: string): { at: number; msg: unknown }[] =>
  readFileSync(new URL(`../../src/contracts/fixtures/${name}`, import.meta.url), 'utf8')
    .split('\n').filter(Boolean).map((l) => JSON.parse(l));

function parsedAll<M>(name: string, parse: (raw: unknown) => Parsed<M>): M[] {
  const rows = lines(name);
  expect(rows.length).toBeGreaterThan(0);
  let prev = 0;
  return rows.map(({ at, msg }, i) => {
    expect(at, `${name}:${i + 1} at`).toBeGreaterThanOrEqual(prev);
    prev = at;
    const r = parse(msg);
    if (!r.ok) throw new Error(`${name}:${i + 1}: ${r.error}`);
    return r.msg;
  });
}

describe.each(['scenario-a.jsonl', 'scenario-b.jsonl'])('%s', (name) => {
  it('every line is a valid Brain→Body message, keys stay consistent', () => {
    const kindOf = new Map<string, TileKind>();
    const live = new Set<string>();
    const knocked = new Set<string>();
    for (const m of parsedAll<BrainToBody>(name, parseBrainToBody)) {
      if (m.t === 'tile.upsert') {
        expect(kindOf.get(m.tile.key) ?? m.tile.kind, `key ${m.tile.key} changed kind`).toBe(m.tile.kind);
        kindOf.set(m.tile.key, m.tile.kind);
        live.add(m.tile.key);
      } else if (m.t === 'tile.remove') {
        expect(live.delete(m.key), `remove of absent ${m.key}`).toBe(true);
      } else if (m.t === 'tool.knock') {
        knocked.add(m.toolId);
      } else if (m.t === 'tool.status' || m.t === 'tool.bind' || m.t === 'tool.leave') {
        expect(knocked.has(m.toolId), `${m.t} of unknown ${m.toolId}`).toBe(true);
        if (m.t !== 'tool.status') live.delete(`tool:${m.toolId}`);
      }
    }
    expect(live.size).toBeGreaterThan(0);
  });
});

it('events.jsonl: every line is a valid Body→Brain message, admitted tools join, bots leave only after joining', () => {
  const admitted = new Set<string>();
  const inRoom = new Set<string>();
  for (const m of parsedAll('events.jsonl', parseBodyToBrain)) {
    if (m.t === 'lobby.admitted') admitted.add(m.toolId);
    else if (m.t === 'bot.joined') {
      inRoom.add(m.participantId);
      if (m.toolId) admitted.delete(m.toolId);
    } else if (m.t === 'bot.left') expect(inRoom.delete(m.participantId), `bot.left of absent ${m.participantId}`).toBe(true);
  }
  expect([...admitted], 'admitted without bot.joined').toEqual([]);
});

it('fixtures cover every message type: scenarios — Brain→Body, events.jsonl — Body→Brain', () => {
  const brain: Record<BrainToBody['t'], 1> = { 'session.init': 1, 'tile.upsert': 1, 'tile.remove': 1, 'tool.knock': 1,
    'tool.status': 1, 'tool.bind': 1, 'tool.leave': 1, speak: 1, 'speak.stop': 1, 'poll.open': 1, 'poll.close': 1,
    'chat.send': 1, 'session.end': 1 };
  const body: Record<BodyToBrain['t'], 1> = { 'engine.ready': 1, 'human.joined': 1, 'human.left': 1, 'bot.joined': 1,
    'bot.left': 1, 'lobby.admitted': 1, 'lobby.denied': 1, 'tile.muted': 1, 'tile.kicked': 1, 'poll.answered': 1,
    'chat.received': 1, reaction: 1, utterance: 1, metrics: 1 };
  const seen = <M extends { t: string }>(names: string[], parse: (raw: unknown) => Parsed<M>) =>
    [...new Set(names.flatMap((n) => parsedAll(n, parse).map((m) => m.t)))].sort();
  expect(seen(['scenario-a.jsonl', 'scenario-b.jsonl'], parseBrainToBody)).toEqual(Object.keys(brain).sort());
  expect(seen(['events.jsonl'], parseBodyToBrain)).toEqual(Object.keys(body).sort());
});

const tile = { key: 'bars', kind: 'BarChart', partial: false, displayName: 'Value score', role: 'tool', order: 1,
  props: { title: 'Value score', labels: ['A'], values: [1] } };

it('accepts JSON text and ignores unknown fields', () => {
  expect(parseBrainToBody(JSON.stringify({ t: 'tile.upsert', ts: 1, tile, extra: 1 })).ok).toBe(true);
  expect(parseBodyToBrain('{"t":"tile.kicked","ts":1,"toolId":"x","by":"h"}').ok).toBe(true);
});

it.each([
  ['not JSON', parseBrainToBody, '{"t":'],
  ['not an object', parseBrainToBody, [1]],
  ['null', parseBodyToBrain, null],
  ['missing t', parseBrainToBody, { ts: 1, key: 'x' }],
  ['unknown t', parseBrainToBody, { t: 'tile.explode', ts: 1 }],
  ['prototype t', parseBrainToBody, { t: 'toString', ts: 1 }],
  ['other direction', parseBrainToBody, { t: 'engine.ready', ts: 1, sessionId: 's' }],
  ['missing ts', parseBrainToBody, { t: 'chat.send', text: 'hi' }],
  ['NaN-like ts', parseBodyToBrain, { t: 'utterance', ts: '1', audioId: 'a' }],
  ['missing field', parseBrainToBody, { t: 'tool.bind', ts: 1, toolId: 't' }],
  ['wrong enum', parseBrainToBody, { t: 'tile.remove', ts: 1, key: 'k', reason: 'bored' }],
  ['bad tool state', parseBrainToBody, { t: 'tool.status', ts: 1, toolId: 't', state: 'sleeping' }],
  ['unknown kind', parseBrainToBody, { t: 'tile.upsert', ts: 1, tile: { ...tile, kind: 'PieChart' } }],
  ['props of wrong kind', parseBrainToBody, { t: 'tile.upsert', ts: 1, tile: { ...tile, kind: 'Donut', props: { label: 'x', on: true } } }],
  ['props missing field', parseBrainToBody, { t: 'tile.upsert', ts: 1, tile: { ...tile, props: { title: 'x', labels: [] } } }],
  ['props bad nested', parseBrainToBody, { t: 'tile.upsert', ts: 1, tile: { ...tile, props: { ...tile.props, values: ['1'] } } }],
  ['displayName > 40', parseBrainToBody, { t: 'tile.upsert', ts: 1, tile: { ...tile, displayName: 'x'.repeat(41) } }],
  ['bad role', parseBrainToBody, { t: 'tile.upsert', ts: 1, tile: { ...tile, role: 'human' } }],
  ['no key nor toolId', parseBodyToBrain, { t: 'tile.muted', ts: 1, muted: true, by: 'h' }],
  ['optional of wrong type', parseBodyToBrain, { t: 'chat.received', ts: 1, text: 'x', from: 'h', toKey: 5 }],
] as const)('rejects %s', (_name, parse, raw) => {
  const r = parse(raw);
  expect(r.ok).toBe(false);
  if (!r.ok) expect(r.error).toBeTruthy();
});
