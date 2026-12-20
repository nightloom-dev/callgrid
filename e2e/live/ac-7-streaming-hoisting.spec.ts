// AC-7 (ACCEPTANCE.md, SPEC §5.7): streaming and hoisting on the --fake-llm recording (probe.jsonl, ~55 ms chunks).
// From the engine WS log: root is the first line with forward references; the first tile arrives before the stream ends; partial tiles
// get completed; tiles join one by one. From engine frames: tiles appear and are redrawn as the stream goes.
import { expect, test } from '@playwright/test';
import { act, ask, frames, stand, streamEnd, ticker, type Wire } from './stand.ts';

const live = stand();
const tile = (m: Wire) => m.t === 'tile.upsert' && m.tile.key !== 'switchboard';
/** Props strings by path: { cons: ['Battery li'] } → [['cons.0', 'Battery li']]. */
const strings = (o: unknown, p = ''): [string, string][] => typeof o === 'string' ? [[p, o]]
  : o && typeof o === 'object' ? Object.entries(o).flatMap(([k, v]) => strings(v, p ? `${p}.${k}` : k)) : [];

test('AC-7: root first with forward references, tiles join as it streams, partials get completed', async ({ browser }) => {
  test.setTimeout(120_000);
  const { engine, robot, wire } = await live.open(browser);
  await ask(robot, ['Litescrape', 'Simple Free Tools']);
  await act(robot, 'admit', 'Litescrape');
  await act(robot, 'admit', 'Simple Free Tools');

  // engine frames while streaming (the session starts it after the first Admit)
  const shots: { at: number; f: Record<string, string> }[] = [];
  for (const until = Date.now() + 30_000; !wire.some(streamEnd) && Date.now() < until;) {
    shots.push({ at: Date.now(), f: await frames(engine) });
    await engine.waitForTimeout(100);
  }
  const end = wire.find(streamEnd);
  expect(end, 'end of stream (ticker = last program line)').toBeTruthy();

  // hoisting: the first stream line is root; the tiles it references are declared later
  const lines = wire.filter((m) => ticker(m)?.length);
  expect(ticker(lines[0]!)![0]).toMatch(/^root = /);
  const root = lines.flatMap((m) => ticker(m)!).find((l) => /^root = .*\]\)$/.test(l))!;
  const refs = /\[(.*)\]/.exec(root)![1]!.split(', ');
  expect(refs.length).toBeGreaterThanOrEqual(3);
  for (const r of refs) {
    const decl = lines.find((m) => ticker(m)!.some((l) => l.startsWith(`${r} = `)));
    expect(decl?.ts, `${r} declared after root`).toBeGreaterThan(lines[0]!.ts);
  }

  // the first tile arrives before the stream ends, and not alone: ≥ 3 keys joined before the end
  const tiles = wire.filter(tile);
  const early = new Set(tiles.filter((m) => m.ts < end!.ts).map((m) => m.tile.key));
  console.log('upserts before stream end:', [...early], '| total tiles:', new Set(tiles.map((m) => m.tile.key)).size);
  expect(tiles[0]!.ts).toBeLessThan(end!.ts);
  expect(early.size).toBeGreaterThanOrEqual(3);

  // partial: a tile arrives partial and later becomes complete; a partial tile string grows (prefix → longer)
  expect(tiles.some((m, i) => m.tile.partial && tiles.slice(i + 1).some((n) => n.tile.key === m.tile.key && !n.tile.partial))).toBe(true);
  const grown = tiles.flatMap((m, i) => !m.tile.partial ? [] : strings(m.tile.props).flatMap(([p, s]) =>
    tiles.slice(i + 1).filter((n) => n.tile.key === m.tile.key).flatMap((n) => strings(n.tile.props))
      .filter(([q, x]) => q === p && x.length > s.length && x.startsWith(s)).map(([, x]) => `${m.tile.key}.${p}: «${s}» → «${x}»`)));
  console.log('grown:', [...new Set(grown)]);
  expect(grown.length, 'partial tile string grows').toBeGreaterThan(0);

  // tiles join one by one: ≥ 3 bot.joined before the stream ends, spread out in time
  const joins = wire.filter((m) => m.t === 'bot.joined' && m.key && m.key !== 'switchboard' && m.at < end!.at).map((m) => m.at);
  console.log('bot.joined before stream end, ms from the first:', joins.map((a) => a - joins[0]!));
  expect(joins.length).toBeGreaterThanOrEqual(3);
  expect(joins.at(-1)! - joins[0]!, 'not in a batch').toBeGreaterThanOrEqual(500);

  // frames: the tile count grows during the stream, and an already joined tile is redrawn before it ends
  const counts = [...new Set(shots.map((s) => Object.keys(s.f).length))];
  const redrawn = Object.keys(shots.at(-1)!.f).filter((k) => k !== 'switchboard' && new Set(shots.map((s) => s.f[k]).filter(Boolean)).size > 1);
  console.log('frames before stream end:', shots.length, '| tile counts per frame:', counts, '| redrawn:', redrawn);
  expect(counts.length, 'tiles appear in the frame one by one').toBeGreaterThanOrEqual(3);
  expect(redrawn.length, 'tile frame changes during the stream').toBeGreaterThan(0);
});
