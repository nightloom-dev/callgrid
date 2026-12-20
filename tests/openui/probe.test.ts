// AC-0.7 / PHASE0 S5: lang-core with our own library, no React.
import { createStreamingParser, generateSystemPrompt, mergeStatements, type ElementNode, type ToolSpec } from '@openuidev/lang-core';
import { createRendererRuntime } from '@openuidev/lang-core/runtime';
import { describe, expect, it } from 'vitest';
import { library } from '../../src/modules/openui/library.ts';

const PROGRAM = `root = Call([bars, sony, airpods, bose, reddit_toggle, verdict])
$kicked = []
$reddit = true
items = ["Sony XM5", "AirPods Max", "Bose QC Ultra"]
prices = Query("prices", {items: items}, {rows: []})
reddit = Query("opinions", {items: items, source: "reddit"}, {rows: []})
board = @Rank(prices.rows, [$reddit ? reddit.rows : []], $kicked)
bars = BarChart("Value score", board.item, board.score, "/10", @First(board).item)
sony = ComparisonCard("sony", "Sony XM5", @First(@Filter(board, "item", "==", "Sony XM5")).price, 8, ["ANC"], ["Price"])
airpods = ComparisonCard("airpods", "AirPods Max", 549, 7, ["Case"], ["Weight"])
bose = ComparisonCard("bose", "Bose QC Ultra", 429, 8, ["Comfort"], ["Battery"])
reddit_toggle = FilterToggle("Reddit complaints", $reddit, "reddit", @First(reddit.rows).topComplaint)
verdict = VerdictBanner(@First(board).item + " wins", "$" + @Round(@Max(board.price) - @Min(board.price)), "saved vs priciest")
`;

const tools: ToolSpec[] = ['prices', 'opinions'].map((name) => ({
  name,
  description: name,
  inputSchema: { type: 'object', properties: { items: { type: 'array', items: { type: 'string' } } } },
  outputSchema: { type: 'object', properties: { rows: { type: 'array' } } },
}));

const tilesOf = (root: ElementNode | null) => (root?.props.tiles as unknown[]).filter((t): t is ElementNode => !!t && typeof t === 'object' && 'typeName' in t);
const key = (t: ElementNode) => (t.props.id as string | undefined) ?? t.statementId ?? t.componentId;

describe('S5 lang-core', () => {
  it('library without React: schema and generateSystemPrompt', () => {
    const schema = library.toJSONSchema();
    expect(Object.keys(schema.$defs ?? {})).toEqual(expect.arrayContaining(['BarChart', 'FilterToggle']));
    const prompt = generateSystemPrompt({
      library: library.toSpec(),
      promptOptions: { tools, toolCalls: true, bindings: true, additionalRules: ['RULE-X'], examples: [PROGRAM] },
    });
    expect(prompt).toContain('BarChart(title: string, labels: string[], values: number[]');
    expect(prompt).toContain('on: $binding<boolean>');
    expect(prompt).toContain('value: $binding<string>');
    expect(prompt).not.toContain('title: $binding');
    expect(prompt).toContain('@Rank');
    expect(prompt).toContain('Query("prices"');
    expect(prompt).toContain('RULE-X');
  });

  it('streaming 20 chars at a time: first tile before 50 % of the text, stable keys', () => {
    const p = createStreamingParser(library.toJSONSchema(), 'Call');
    let firstAt = -1;
    const firstKey = new Map<string, string>(); // statementId → the key the tile appeared with
    for (let i = 0; i < PROGRAM.length; i += 20) {
      p.push(PROGRAM.slice(i, i + 20));
      const root = p.getResult().root;
      for (const t of root ? tilesOf(root) : []) {
        if (firstAt < 0) firstAt = i + 20;
        if (t.statementId) {
          const k = key(t) ?? '';
          expect(firstKey.get(t.statementId) ?? k).toBe(k);
          firstKey.set(t.statementId, k);
        }
      }
    }
    expect(firstAt).toBeGreaterThan(0);
    expect(firstAt / PROGRAM.length).toBeLessThanOrEqual(0.5);
    const final = tilesOf(p.getResult().root);
    expect(final.map(key)).toEqual(['bars', 'sony', 'airpods', 'bose', 'reddit_toggle', 'verdict']);
    expect(p.getResult().meta.errors).toEqual([]);
  });

  it('mergeStatements(p, "sony = null") removes only sony', () => {
    const merged = mergeStatements(PROGRAM, 'sony = null');
    expect(merged).not.toMatch(/^sony =/m);
    const p = createStreamingParser(library.toJSONSchema(), 'Call');
    p.push(merged, true);
    expect(tilesOf(p.getResult().root).map(key)).toEqual(['bars', 'airpods', 'bose', 'reddit_toggle', 'verdict']);
  });

  it('runtime: a Query with a deferred promise updates props via subscribe; @Rank; store.set changes the bars', async () => {
    let resolvePrices!: (v: unknown) => void;
    const toolProvider = {
      prices: () => new Promise((r) => (resolvePrices = r)),
      opinions: async () => ({
        rows: [
          { item: 'Sony XM5', sentiment: 9, mentions: 40, topComplaint: 'case' },
          { item: 'AirPods Max', sentiment: 4, mentions: 30, topComplaint: 'weight' },
          { item: 'Bose QC Ultra', sentiment: 7, mentions: 20, topComplaint: 'battery' },
        ],
      }),
    };
    const rt = createRendererRuntime({ library, toolProvider: () => toolProvider });
    let notified = 0;
    rt.subscribe(() => notified++);
    const bars = () => tilesOf(rt.render(PROGRAM, false).tree.root).find((t) => t.statementId === 'bars')!;

    rt.mount();
    rt.render(PROGRAM, false);
    rt.commit();
    expect(bars().props.labels).toEqual([]); // defaults before the response

    await new Promise((r) => setImmediate(r)); // notifications from mount/commit and opinions have already gone out
    const n0 = notified;
    resolvePrices({
      rows: [
        { item: 'Sony XM5', price: 300 },
        { item: 'AirPods Max', price: 549 },
        { item: 'Bose QC Ultra', price: 429 },
      ],
    });
    await expect.poll(() => notified).toBeGreaterThan(n0);
    await expect.poll(() => (bars().props.labels as string[]).length).toBe(3);
    // @Rank: score = sentiment (reddit on), sony first
    expect(bars().props.labels).toEqual(['Sony XM5', 'Bose QC Ultra', 'AirPods Max']);
    expect(bars().props.values).toEqual([9, 7, 4]);

    // $reddit = false → the set is off → score 5 for all, ordered by price
    const view = rt.render(PROGRAM, false).view;
    view.store.set('$reddit', false);
    await expect.poll(() => bars().props.values).toEqual([5, 5, 5]);
    expect(bars().props.labels).toEqual(['Sony XM5', 'Bose QC Ultra', 'AirPods Max']);
    rt.unmount();
  });

  it('@Rank excludes $kicked, @Without filters', () => {
    const run = (text: string) => {
      const rt = createRendererRuntime({ library });
      return rt.render(text, false).tree.root;
    };
    const root = run(`root = Call([b])
rows = [{item: "a", price: 2}, {item: "b", price: 1}, {item: "c", price: 3}]
r = @Rank(rows, [], ["c"])
w = @Without(rows, "item", ["a"])
b = BarChart("t", r.item, w.price)`);
    const b = tilesOf(root)[0]!;
    expect(b.props.labels).toEqual(['b', 'a']); // equal score → by price; c excluded
    expect(b.props.values).toEqual([1, 3]);
  });

  it('@Rank: listings of one product are merged, minimum price', () => {
    const rt = createRendererRuntime({ library });
    const root = rt.render(
      `root = Call([b])
rows = [{item: "a", price: 9}, {item: "a", price: 4}, {item: "b", price: 7}, {item: "a", price: 6}]
r = @Rank(rows, [], [])
b = BarChart("t", r.item, r.price)`,
      false,
    ).tree.root;
    const b = tilesOf(root)[0]!;
    expect(b.props.labels).toEqual(['a', 'b']);
    expect(b.props.values).toEqual([4, 7]);
  });
});
