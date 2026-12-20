// AC-10 (ACCEPTANCE.md), P0: two domains in one session on --fake-llm/--fake-monid recordings: scenario A (QUERY, probe[0]),
// then B ("Plan 3 days in Lisbon", scenario-b-*-2 (current prompt; probe is the old one)). Old tiles leave with a farewell (tile.remove farewell), new ones join,
// kind sets (TileSpec.kind) differ by ≥ 3 kinds; a Poll answer rebuilds MapView and Itinerary. The manual part is not here.
import { expect, test } from '@playwright/test';
import { act, ask, knocking, members, stand, streamEnd, type Wire } from './stand.ts';

const live = stand();
const QUERY_B = 'Plan 3 days in Lisbon'; // fixtures/llm/probe.jsonl → plan-2 / scenario-b
const upserts = (wire: Wire[]) => wire.filter((m) => m.t === 'tile.upsert' && m.tile.key !== 'switchboard');
const kinds = (wire: Wire[]) => new Set(upserts(wire).map((m) => m.tile.kind as string));

test('AC-10: A → B in one room: old tiles leave with a farewell, kinds differ by ≥ 3, Poll rebuilds the map and itinerary', async ({ browser }) => {
  test.setTimeout(240_000);
  const { robot, wire } = await live.open(browser);

  // scenario A up to the tiles
  await ask(robot, ['Litescrape', 'Simple Free Tools']);
  await act(robot, 'admit', 'Litescrape');
  await act(robot, 'admit', 'Simple Free Tools');
  await expect.poll(() => wire.some(streamEnd), { timeout: 30_000, message: 'stream A did not finish' }).toBe(true);
  await expect.poll(async () => (await members(robot)).some((m) => m.name.includes('AirPods')), { timeout: 30_000 }).toBe(true);
  await robot.waitForTimeout(1_000); // last upserts with data
  const kindsA = kinds(wire);
  const keysA = new Set(upserts(wire).map((m) => m.tile.key as string));
  console.log('A: kinds', [...kindsA], '| tiles', [...keysA]);
  expect(keysA.size).toBeGreaterThanOrEqual(3);

  // scenario B in the same room: knocks per plan needs, Admit the cheapest per capability
  const from = wire.length;
  await act(robot, 'say', QUERY_B);
  await expect.poll(() => wire.slice(from).filter((m) => m.t === 'tool.knock').length, { timeout: 30_000, message: 'B: no knocks' }).toBeGreaterThan(0);
  await expect.poll(async () => {
    const k = await knocking(robot);
    return wire.slice(from).filter((m) => m.t === 'tool.knock').every((m) => k.includes(m.displayName));
  }, { timeout: 30_000 }).toBe(true);
  const cheapest = new Map<string, Wire>();
  for (const m of wire.slice(from).filter((x) => x.t === 'tool.knock'))
    if (m.priceUsd < (cheapest.get(m.capability)?.priceUsd ?? Infinity)) cheapest.set(m.capability, m);
  console.log('B: Admit', [...cheapest.values()].map((m) => m.displayName));
  for (const m of cheapest.values()) await act(robot, 'admit', m.displayName);
  await expect.poll(() => wire.slice(from).some(streamEnd), { timeout: 60_000, message: 'stream B did not finish' }).toBe(true);
  await expect.poll(async () => (await members(robot)).filter((m) => !/Monid|🛒|💬|📍|⛅/u.test(m.name)).length, { timeout: 30_000 }).toBeGreaterThanOrEqual(5);
  await robot.waitForTimeout(1_000);
  const b = wire.slice(from);

  // old tiles left with a farewell: tile.remove reason=program + farewell, bot left; new ones joined
  const removed = b.filter((m) => m.t === 'tile.remove');
  console.log('B: tile.remove', removed.map((m) => [m.key, m.reason, m.farewell]));
  expect(removed.map((m) => m.key as string).sort(), 'all A tiles left').toEqual([...keysA].sort());
  for (const m of removed) {
    expect(m.reason).toBe('program');
    expect(m.farewell, `farewell of tile ${m.key}`).toBeTruthy();
    expect(b.some((x) => x.t === 'bot.left' && x.key === m.key), `bot ${m.key} left`).toBe(true);
  }
  const keysB = new Set(upserts(b).map((m) => m.tile.key as string));
  console.log('B: tiles', [...keysB]);
  for (const k of keysB) expect(b.some((m) => m.t === 'bot.joined' && m.key === k), `tile ${k} joined`).toBe(true);
  expect(removed.every((m) => m.ts <= upserts(b)[0]!.ts), 'A left before the first B tiles').toBe(true);
  const names = (await members(robot)).map((m) => m.name);
  expect(names.filter((n) => /AirPods|Sony|Bose/.test(n)), 'no A cards in the room').toEqual([]);

  // kind sets differ by ≥ 3 kinds
  const kindsB = kinds(b);
  const diff = [...kindsA].filter((k) => !kindsB.has(k)).concat([...kindsB].filter((k) => !kindsA.has(k)));
  console.log('kinds A:', [...kindsA], '| B:', [...kindsB], '| differ:', diff);
  expect(diff.length).toBeGreaterThanOrEqual(3);
  expect(kindsB).toContain('MapView');
  expect(kindsB).toContain('Itinerary');

  // Poll rebuilds the map and itinerary
  await expect.poll(() => b.some((m) => m.t === 'poll.open'), { timeout: 10_000, message: 'poll not opened' }).toBe(true);
  const last = (key: string) => upserts(wire).filter((m) => m.tile.key === key).at(-1)!.tile.props;
  const pinsOf = () => JSON.stringify((last('map') as { pins?: unknown[] }).pins ?? []);
  const before = pinsOf();
  expect(JSON.parse(before).length, 'map pins are not empty before the answer').toBeGreaterThan(0);
  const at = wire.length;
  // the Jitsi poll (bot createPoll) may not reach robot on the stand; then answer via chat text (core.ts fallback, SPEC §6.2)
  await act(robot, 'answer', 'museums').catch(() => act(robot, 'say', 'museums'));
  await expect.poll(() => wire.slice(at).some((m) => m.t === 'tile.upsert' && m.tile.key === 'map'), { timeout: 15_000, message: 'map not rebuilt' }).toBe(true);
  await robot.waitForTimeout(1_000);
  console.log('pins before:', before, '| after:', pinsOf());
  expect((last('map') as { title: string }).title, 'map rebuilt for the poll answer').toBe('Lisbon museums');
  expect(JSON.parse(pinsOf()).length, 'pins are not empty after the answer').toBeGreaterThan(0);
  expect(pinsOf(), 'pins changed').not.toBe(before);
});
