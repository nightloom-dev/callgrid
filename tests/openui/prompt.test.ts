// OpenUI prompt with our components; both examples parse without errors, ≤7 tiles, FilterToggle with a binding.
import { createStreamingParser, isReactiveAssign, type ElementNode } from '@openuidev/lang-core';
import { createRendererRuntime } from '@openuidev/lang-core/runtime';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { specJson } from '../../src/modules/openui/gen-spec.ts';
import { library } from '../../src/modules/openui/library.ts';
import { buildSystemPrompt, COMPARE_EXAMPLE, PLAN_EXAMPLE, RULES, CAPABILITIES } from '../../src/modules/openui/prompt.ts';

const isEl = (t: unknown): t is ElementNode => !!t && typeof t === 'object' && 'typeName' in t;

describe('OpenUI prompt', () => {
  it('generateSystemPrompt: components, functions, capabilities, rules, examples', () => {
    const p = buildSystemPrompt();
    for (const s of ['FilterToggle(label: string, on: $binding<boolean>', 'Poll(question: string', '@Rank', '@Without', RULES[0]!, 'root = Call([bars'])
      expect(p).toContain(s);
    for (const c of CAPABILITIES) expect(p).toContain(`- ${c}(`);
    expect(p).not.toContain('MonidSwitchboard');
  });

  it.each([['compare', COMPARE_EXAMPLE], ['plan', PLAN_EXAMPLE]])('example %s parses without errors', (_n, text) => {
    const p = createStreamingParser(library.toJSONSchema(), 'Call');
    p.push(text, true);
    const r = p.getResult();
    expect(r.meta.errors).toEqual([]);
    expect(r.meta.unresolved).toEqual([]);
    const els = (r.root!.props.tiles as unknown[]).filter(isEl);
    const tiles = els.filter((t) => t.typeName !== 'Poll');
    expect(tiles.length).toBeLessThanOrEqual(7);
    expect(els.length).toBe((r.root!.props.tiles as unknown[]).length);
    const ft = tiles.find((t) => t.typeName === 'FilterToggle');
    expect(ft).toBeDefined();
    expect(ft!.props.on).toMatchObject({ k: 'StateRef' });
  });

  it('FilterToggle.on is bound to $state: the prop writes to $r, store.set is visible in store', () => {
    const rt = createRendererRuntime({ library });
    const text = '$r = true\nroot = Call([t])\nt = FilterToggle("Reddit", $r, "reddit")';
    rt.mount();
    rt.render(text, false);
    rt.commit();
    const { tree, view } = rt.render(text, false);
    const on = (tree.root!.props.tiles as ElementNode[])[0]!.props.on;
    expect(isReactiveAssign(on) && on.target).toBe('$r');
    expect(view.store.get('$r')).toBe(true);
    view.store.set('$r', false);
    expect(rt.render(text, false).view.store.get('$r')).toBe(false);
  });

  it('PLAN_EXAMPLE: Itinerary steps on places without rating are different places', async () => {
    const rt = createRendererRuntime({
      library,
      toolProvider: () => ({
        places: async () => ({ rows: ['A', 'B', 'C'].map((name) => ({ name, kind: 'food', rating: 0, lat: 0, lng: 0 })) }),
        weather: async () => ({ rows: [] }),
      }),
    });
    const steps = () => {
      const days = (rt.render(PLAN_EXAMPLE, false).tree.root!.props.tiles as ElementNode[]).find((t) => t.statementId === 'days')!;
      return days.props.steps as { title: string }[];
    };
    rt.mount();
    rt.render(PLAN_EXAMPLE, false);
    rt.commit();
    await expect.poll(() => steps().length).toBeGreaterThan(0);
    await expect.poll(() => steps()[0]!.title).toBe('A');
    expect(steps()[1]!.title).toBe('C');
    rt.unmount();
  });

  it('spec/openui-library.json is up to date (npm run spec:openui)', () => {
    expect(readFileSync('spec/openui-library.json', 'utf8')).toBe(specJson());
  });
});
