// Сценарий Б (SPEC §8.2): записи живой LLM (fixtures/llm/scenario-b-*, 3 прогона) → planner → UI → runtime-хост.
// Перерождение: newProgram() прощается со старыми плитками; Poll → $vibe перестраивает карту локально.
import { readFileSync } from 'node:fs';
import type { BrainToBody } from '../../src/contracts/index.ts';
import { parsePlan } from '../../src/contracts/index.ts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createHost } from '../../src/modules/openui/host.ts';
import { library } from '../../src/modules/openui/library.ts';
import { plan } from '../../src/modules/llm/planner.ts';
import { replayFile } from '../../src/modules/llm/provider.ts';

const chunks = (f: string) => readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => (JSON.parse(l) as { chunk: string }).chunk);
const OLD = 'root = Call([sony, bose])\nsony = ComparisonCard("sony", "Sony XM5", 300, 8, ["ANC"], ["Case"])\nbose = ComparisonCard("bose", "Bose QC", 429, 8, ["Comfort"], ["Battery"])\n';
const places = ['food', 'museums', 'nightlife', 'viewpoints', 'sights'].flatMap((kind, k) =>
  [0, 1].map((i) => ({ name: `${kind}-${i}`, kind, lat: 38.7 + k / 100, lng: -9.1 + i / 100, rating: 4 + i / 2, price: 10 })));
const toolProvider = {
  places: async () => ({ rows: places }),
  weather: async () => ({ rows: [0, 1, 2].map((d) => ({ day: `D${d}`, tMax: 20 + d, tMin: 12, summary: 'sun' })) }),
  prices: async () => ({ rows: [{ item: 'Flight', price: 200 }, { item: 'Hotel', price: 450 }] }),
  opinions: async () => ({ rows: [{ item: 'Lisbon', sentiment: 8, topComplaint: 'hills' }] }),
};

let out: BrainToBody[];
const upserts = () => out.filter((m): m is Extract<BrainToBody, { t: 'tile.upsert' }> => m.t === 'tile.upsert');

beforeEach(() => { vi.useFakeTimers(); out = []; });
afterEach(() => { vi.useRealTimers(); });

describe.each([1, 2, 3])('сценарий Б, живая запись %i', (n) => {
  it('planner: new/plan с weather и places', async () => {
    const p = await plan(replayFile(`fixtures/llm/scenario-b-plan-${n}.jsonl`), 'Lisbon');
    expect(p).toMatchObject({ mode: 'new', domain: 'plan' });
    const caps = p!.needs.map((x) => x.capability);
    expect(caps).toEqual(expect.arrayContaining(['weather', 'places']));
    expect(parsePlan(p).ok).toBe(true);
  });

  it('UI: старые плитки уходят, входят MapView/Donut/LineChart/Itinerary, Poll, ≤ 7 плиток, Poll перестраивает карту', async () => {
    const h = createHost({ library, toolProvider: () => toolProvider, emit: (m) => out.push(m) });
    for (const c of OLD.match(/.{1,30}/gs)!) h.push(c);
    h.end();
    vi.advanceTimersByTime(200);
    expect(upserts().map((u) => u.tile.key)).toEqual(expect.arrayContaining(['sony', 'bose']));
    out.length = 0;

    h.newProgram();
    for (const c of chunks(`fixtures/llm/scenario-b-ui-${n}.jsonl`)) h.push(c);
    h.end();
    await vi.waitFor(() => expect(upserts().some((u) => u.tile.key === 'map' && !u.tile.partial && (u.tile.props as { pins?: unknown[] }).pins?.length)).toBe(true));
    vi.advanceTimersByTime(200);

    const removed = out.filter((m) => m.t === 'tile.remove');
    expect(removed.map((m) => (m as { key: string }).key).sort()).toEqual(['bose', 'sony']);
    const last = new Map(upserts().map((u) => [u.tile.key, u.tile]));
    expect([...last.values()].map((t) => t.kind)).toEqual(expect.arrayContaining(['MapView', 'Donut', 'LineChart', 'Itinerary']));
    expect(last.size).toBeLessThanOrEqual(7);
    const [po] = out.filter((m) => m.t === 'poll.open') as Extract<BrainToBody, { t: 'poll.open' }>[];
    expect(po?.options).toEqual(expect.arrayContaining(['food', 'museums', 'nightlife']));

    out.length = 0;
    h.answerPoll(po!.pollKey, 'nightlife');
    expect(h.llmTokensLastAction).toBe(0);
    const map = upserts().find((u) => u.tile.key === 'map')!.tile;
    expect(JSON.stringify(map.props)).toContain('nightlife-');
    expect(JSON.stringify(map.props)).not.toContain('food-');
    h.dispose();
  });
});
