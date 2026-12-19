import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseBodyToBrain, parseBrainToBody } from '../../src/contracts/protocol.ts';
import type { BrainToBody } from '../../src/contracts/protocol.ts';
import type { TileKind } from '../../src/contracts/tiles.ts';

const lines = (name: string): { at: number; msg: unknown }[] =>
  readFileSync(new URL(`../../src/contracts/fixtures/${name}`, import.meta.url), 'utf8')
    .split('\n').filter(Boolean).map((l) => JSON.parse(l));

function parsedAll<M>(name: string, parse: (raw: unknown) => { ok: true; msg: M } | { ok: false; error: string }): M[] {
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

it('events.jsonl: every line is a valid Body→Brain message', () => {
  expect(parsedAll('events.jsonl', parseBodyToBrain).length).toBeGreaterThan(0);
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
