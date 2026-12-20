// N4a: runtime host core against the test library (tests/openui/library.ts), no LLM and no Body.
import type { BrainToBody } from '../../src/contracts/index.ts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseBrainToBody } from '../../src/contracts/protocol.ts';
import { createHost } from '../../src/modules/openui/host.ts';
import { library } from '../../src/modules/openui/library.ts';

const PROGRAM = `root = Call([bars, sony, airpods, bose, reddit_toggle, poll])
$kicked = []
$reddit = true
$pick = ""
items = ["Sony XM5", "AirPods Max", "Bose QC Ultra"]
prices = Query("prices", {items: items}, {rows: []})
reddit = Query("opinions", {items: items, source: "reddit"}, {rows: []})
board = @Rank(prices.rows, [$reddit ? reddit.rows : []], $kicked)
bars = BarChart("Value score", board.item, board.score, "/10")
sony = ComparisonCard("Sony XM5", "Sony XM5", 300, 8, ["ANC"], ["Price"])
airpods = ComparisonCard("airpods", "AirPods Max", 549, 7, ["Case"], ["Weight"])
bose = ComparisonCard("bose", "Bose QC Ultra", 429, 8, ["Comfort"], ["Battery"])
reddit_toggle = FilterToggle("Reddit complaints", $reddit, "reddit")
poll = Poll("Which?", ["Sony", "Bose"], $pick)
`;

const toolProvider = {
  prices: async () => ({ rows: [{ item: 'Sony XM5', price: 300 }, { item: 'AirPods Max', price: 549 }, { item: 'Bose QC Ultra', price: 429 }] }),
  opinions: async () => ({ rows: [{ item: 'Sony XM5', sentiment: 9 }, { item: 'AirPods Max', sentiment: 4 }, { item: 'Bose QC Ultra', sentiment: 7 }] }),
};

let out: BrainToBody[];
const mk = () => createHost({ library, toolProvider: () => toolProvider, emit: (m) => out.push(m) });
const types = (t: string) => out.filter((m) => m.t === t);
const upserts = () => types('tile.upsert') as Extract<BrainToBody, { t: 'tile.upsert' }>[];
const keysOf = (t: 'tile.upsert' | 'tile.remove') => out.filter((m) => m.t === t).map((m) => (m.t === 'tile.upsert' ? m.tile.key : (m as { key: string }).key));
const stream = (h: ReturnType<typeof mk>, text: string, n = 20) => {
  for (let i = 0; i < text.length; i += n) h.push(text.slice(i, i + n));
  h.end();
};

beforeEach(() => { vi.useFakeTimers(); out = []; });
afterEach(() => { vi.useRealTimers(); });

describe('runtime host', () => {
  it('streaming in chunks: upsert per statement, stable keys, final partial=false, a single poll.open', async () => {
    const h = mk();
    let firstAt = -1;
    for (let i = 0; i < PROGRAM.length; i += 20) {
      h.push(PROGRAM.slice(i, i + 20));
      if (firstAt < 0 && upserts().length) firstAt = i + 20;
      vi.advanceTimersByTime(120);
    }
    h.end();
    await vi.runAllTimersAsync(); // bars waits for Query data: until then — skeleton (partial)
    expect(firstAt / PROGRAM.length).toBeLessThanOrEqual(0.7);
    expect(upserts().some((u) => u.tile.partial)).toBe(true);
    const last = new Map(upserts().map((u) => [u.tile.key, u.tile]));
    expect([...last.keys()]).toEqual(['bars', 'Sony XM5', 'airpods', 'bose', 'reddit_toggle']);
    expect([...last.values()].every((t) => !t.partial)).toBe(true);
    expect([...last.values()].map((t) => t.order)).toEqual([1, 2, 3, 4, 5]);
    expect(types('poll.open')).toHaveLength(1);
    expect(types('tile.remove')).toHaveLength(0);
    h.dispose();
  });

  it('final upserts pass the contract: omitted arguments (null in OpenUI Lang) are not sent as null', async () => {
    const h = mk();
    stream(h, PROGRAM);
    await vi.runAllTimersAsync();
    const done = upserts().filter((u) => !u.tile.partial);
    expect(done.map((u) => u.tile.key)).toContain('reddit_toggle'); // speech omitted
    for (const u of done) expect(parseBrainToBody(JSON.stringify(u)), JSON.stringify(u.tile.props)).toMatchObject({ ok: true });
    h.dispose();
  });

  it('partial before Query data passes the contract: missing required props are empty', async () => {
    const h = mk();
    stream(h, 'root = Call([b])\nq = Query("prices", {}, {rows: []})\nb = BarChart(q.rows[0].t, ["a"], [1])\n');
    const first = upserts()[0]!;
    expect(first.tile).toMatchObject({ partial: true, props: { title: '' }, displayName: 'BarChart' }); // an empty title is not a participant name
    for (const u of upserts()) expect(parseBrainToBody(JSON.stringify(u)), JSON.stringify(u.tile.props)).toMatchObject({ ok: true });
    await vi.runAllTimersAsync();
    h.dispose();
  });

  it('list rows with a null field are skipped: Itinerary without places data passes the contract', async () => {
    const h = mk();
    stream(h, 'root = Call([d])\nq = Query("prices", {}, {rows: []})\nd = Itinerary("Plan", [{time: "10:00", title: @First(q.rows).name}, {time: "14:00", title: "Museum"}])\n');
    await vi.runAllTimersAsync();
    for (const u of upserts()) expect(parseBrainToBody(JSON.stringify(u)), JSON.stringify(u.tile.props)).toMatchObject({ ok: true });
    expect(upserts().at(-1)!.tile).toMatchObject({ partial: false, props: { steps: [{ time: '14:00', title: 'Museum' }] } });
    h.dispose();
  });

  it('null in an optional row field: the row stays without the field; a dropped row — warn', async () => {
    const warn = vi.fn();
    const h = createHost({ library, emit: (m) => out.push(m), warn });
    stream(h, 'root = Call([d])\nq = Query("prices", {}, {rows: []})\nd = Itinerary("Plan", [{time: "10:00", title: "Walk", detail: @First(q.rows).x}, {time: "14:00", title: @First(q.rows).name}])\n');
    await vi.runAllTimersAsync();
    expect(upserts().at(-1)!.tile).toMatchObject({ partial: false, props: { steps: [{ time: '10:00', title: 'Walk' }] } });
    expect(JSON.stringify(upserts().at(-1)!.tile.props)).not.toContain('detail');
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('d.steps: skipped 1'));
    h.dispose();
  });

  it('all rows dropped: the tile stays partial, warn', async () => {
    const warn = vi.fn();
    const h = createHost({ library, emit: (m) => out.push(m), warn });
    stream(h, 'root = Call([d])\nq = Query("prices", {}, {rows: []})\nd = Itinerary("Plan", [{time: "10:00", title: @First(q.rows).name}])\n');
    await vi.runAllTimersAsync();
    expect(upserts().at(-1)!.tile).toMatchObject({ partial: true, props: { steps: [] } });
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('skipped 1'));
    h.dispose();
  });

  it('throttling: partial updates of one tile ≤ 1 per 100 ms', () => {
    const h = mk();
    h.push('root = Call([a])\n');
    for (let i = 0; i < 10; i++) h.push(i === 0 ? 'a = BarChart("t", ["x"], [1' : ',2');
    expect(upserts().filter((u) => u.tile.key === 'a').length).toBeLessThanOrEqual(1);
    vi.advanceTimersByTime(100);
    expect(upserts().filter((u) => u.tile.key === 'a').length).toBeLessThanOrEqual(2);
    h.dispose();
  });

  it('reverting props within the throttle window cancels the deferred flush', () => {
    const h = createHost({ library, toolProvider: () => ({ prices: () => new Promise(() => {}) }), emit: (m) => out.push(m) });
    stream(h, 'root = Call([f])\n$on = true\nq = Query("prices", {}, {rows: []})\nf = FilterToggle("x", $on, q.rows)\n');
    vi.advanceTimersByTime(200);
    h.mute('f', true); // on=false: sent immediately (> 100 ms elapsed)
    const n = upserts().length;
    h.mute('f', false); // within 100 ms → deferred
    h.mute('f', true); // reverted to what was sent → flush cancelled
    vi.advanceTimersByTime(300);
    expect(upserts().length).toBe(n);
    h.dispose();
  });

  it('Mute FilterToggle → store.set, neighbour props recomputed without the LLM, unchanged tiles stay silent', async () => {
    const h = mk();
    stream(h, PROGRAM);
    await vi.waitFor(() => expect(upserts().at(-1)!.tile.props).toHaveProperty('values', [9, 7, 4]));
    out.length = 0;
    h.mute('reddit_toggle', true);
    const keys = keysOf('tile.upsert');
    expect(keys.sort()).toEqual(['bars', 'reddit_toggle']);
    const bars = upserts().find((u) => u.tile.key === 'bars')!.tile;
    expect(bars.props).toMatchObject({ values: [5, 5, 5] });
    expect(upserts().find((u) => u.tile.key === 'reddit_toggle')!.tile.props).toMatchObject({ on: false });
    h.dispose();
  });

  it('poll answer → store.set $var from Poll.value, the dependent tile is recomputed', async () => {
    const h = mk();
    stream(h, PROGRAM.replace('poll])', 'poll, f])') + 'f = FilterToggle("picked", $pick == "Sony", "x")\n');
    const [po] = types('poll.open') as Extract<BrainToBody, { t: 'poll.open' }>[];
    expect(po).toMatchObject({ pollKey: 'poll', question: 'Which?', options: ['Sony', 'Bose'] });
    await vi.waitFor(() => expect(upserts().at(-1)!.tile).toMatchObject({ key: 'bars', partial: false, props: { values: [9, 7, 4] } }));
    expect(upserts().findLast((u) => u.tile.key === 'f')!.tile).toMatchObject({ props: { on: false } });
    out.length = 0;
    h.answerPoll('poll', 'Sony');
    expect(upserts()).toHaveLength(1);
    expect(upserts()[0]!.tile).toMatchObject({ key: 'f', props: { on: true } });
    h.dispose();
  });

  it('card kick: patch = null, only a tile.remove for it, $kicked, no repeated upsert/remove for the rest', async () => {
    const h = mk();
    stream(h, PROGRAM);
    await vi.waitFor(() => expect(upserts().at(-1)!.tile.props).toHaveProperty('values', [9, 7, 4]));
    out.length = 0;
    h.kick('Sony XM5');
    expect(types('tile.remove')).toEqual([expect.objectContaining({ key: 'Sony XM5', reason: 'kicked' })]);
    expect(h.program).not.toMatch(/^sony =/m);
    expect(h.ticker).toEqual(['sony = null']);
    // $kicked recomputed the bars: sony left the ranking; the airpods/bose cards are untouched
    await vi.waitFor(() => expect(upserts().find((u) => u.tile.key === 'bars')!.tile.props).toMatchObject({ labels: ['Bose QC Ultra', 'AirPods Max'] }));
    expect(upserts().map((u) => u.tile.key)).toEqual(['bars']);
    expect(types('tile.remove')).toHaveLength(1);
    h.dispose();
  });

  it('model patch: new tiles enter, changed ones update, the rest stay silent', async () => {
    const h = mk();
    stream(h, PROGRAM);
    await vi.waitFor(() => expect(upserts().at(-1)!.tile).toMatchObject({ partial: false, props: { values: [9, 7, 4] } }));
    out.length = 0;
    h.beginPatch();
    h.push('root = Call([bars, sony, airpods, bose, reddit_toggle, poll, extra])\nextra = ComparisonCard("extra", "Sennheiser", 350, 8, ["Sound"], ["Fit"])\nsony = ComparisonCard("Sony XM5", "Sony XM5", 280, 8, ["ANC"], ["Price"])\n');
    h.end();
    vi.advanceTimersByTime(200);
    expect([...new Set(keysOf('tile.upsert'))].sort()).toEqual(['Sony XM5', 'extra']);
    expect(types('tile.remove')).toHaveLength(0);
    h.dispose();
  });

  it('ticker during the stream: last 3 non-empty lines', () => {
    const h = mk();
    h.push('root = Call([a])\n\n$x = 1\n$y = 2\n$z = 3\n');
    expect(h.ticker).toEqual(['$x = 1', '$y = 2', '$z = 3']);
    h.dispose();
  });

  it('> 7 tiles: extra ones do not enter, warning', () => {
    const warn = vi.fn();
    const h = createHost({ library, emit: (m) => out.push(m), warn });
    const names = Array.from({ length: 9 }, (_, i) => `d${i}`);
    stream(h, `root = Call([${names.join(', ')}])\n` + names.map((n) => `${n} = Donut("t", ["a"], [1])`).join('\n'));
    expect(new Set(keysOf('tile.upsert')).size).toBe(7);
    expect(warn).toHaveBeenCalled();
    h.dispose();
  });

  it('new domain: old tiles leave with a farewell, new ones enter', () => {
    const h = mk();
    stream(h, 'root = Call([a])\na = Donut("t", ["a"], [1])');
    out.length = 0;
    h.newProgram();
    stream(h, 'root = Call([b])\nb = Donut("t", ["a"], [1])');
    expect(types('tile.remove')).toEqual([expect.objectContaining({ key: 'a', reason: 'program', farewell: '👋' })]);
    expect(keysOf('tile.upsert')).toContain('b');
    h.dispose();
  });
});

describe('host tiles and tool.bind', () => {
  it('host by kind priority: opinions → FilterToggle, prices → BarChart; ComparisonCard is not a host', async () => {
    const h = mk();
    stream(h, PROGRAM.replace('$reddit, "reddit")', '$reddit, reddit.rows)'));
    expect(h.bind('t1', 'prices')).toBe('bars');
    expect(h.bind('t2', 'opinions')).toBe('reddit_toggle');
    expect(types('tool.bind')).toEqual([expect.objectContaining({ toolId: 't1', key: 'bars' }), expect.objectContaining({ toolId: 't2', key: 'reddit_toggle' })]);
    h.dispose();
  });

  it('no host (weather without a LineChart) or host taken — undefined, no bind is sent', () => {
    const h = mk();
    stream(h, PROGRAM);
    expect(h.bind('t1', 'weather')).toBeUndefined();
    expect(h.bind('t2', 'prices')).toBe('bars');
    expect(h.bind('t3', 'prices')).toBeUndefined();
    expect(types('tool.bind')).toHaveLength(1);
    h.dispose();
  });

  it('transitively via a statement, first in order; newProgram resets the bindings', () => {
    const h = mk();
    stream(h, 'root = Call([a, b])\nq = Query("weather", {}, {rows: []})\nv = @Without(q.rows, "x", [])\na = Donut("t", ["a"], [1])\nb = LineChart("t", v.item, [1])\nc = LineChart("t", v.item, [1])');
    expect(h.bind('t1', 'weather')).toBe('b');
    h.newProgram();
    expect(h.bind('t2', 'weather')).toBeUndefined();
    h.dispose();
  });
});
