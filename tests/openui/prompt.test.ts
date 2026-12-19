// N5: промпт с нашими компонентами; оба примера парсятся без ошибок, ≤7 плиток, FilterToggle с биндингом.
import { createStreamingParser, type ElementNode } from '@openuidev/lang-core';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { specJson } from '../../src/modules/openui/gen-spec.ts';
import { library } from '../../src/modules/openui/library.ts';
import { buildSystemPrompt, COMPARE_EXAMPLE, PLAN_EXAMPLE, RULES, CAPABILITIES } from '../../src/modules/openui/prompt.ts';

const isEl = (t: unknown): t is ElementNode => !!t && typeof t === 'object' && 'typeName' in t;

describe('N5 prompt', () => {
  it('generateSystemPrompt: компоненты, функции, способности, правила, примеры', () => {
    const p = buildSystemPrompt();
    for (const s of ['FilterToggle(label: string, on: $binding<boolean>', 'Poll(question: string', '@Rank', '@Without', RULES[0]!, 'root = Call([bars'])
      expect(p).toContain(s);
    for (const c of CAPABILITIES) expect(p).toContain(`- ${c}(`);
    expect(p).not.toContain('MonidSwitchboard');
  });

  it.each([['compare', COMPARE_EXAMPLE], ['plan', PLAN_EXAMPLE]])('пример %s парсится без ошибок', (_n, text) => {
    const p = createStreamingParser(library.toJSONSchema(), 'Call');
    p.push(text, true);
    const r = p.getResult();
    expect(r.meta.errors).toEqual([]);
    expect(r.meta.unresolved).toEqual([]);
    const els = (r.root!.props.tiles as unknown[]).filter(isEl);
    const tiles = els.filter((t) => t.typeName !== 'Poll');
    expect(tiles.length).toBeLessThanOrEqual(7);
    expect(els.length).toBe((r.root!.props.tiles as unknown[]).length);
    expect(tiles.some((t) => t.typeName === 'FilterToggle')).toBe(true);
  });

  it('spec/openui-library.json актуален (npm run spec:openui)', () => {
    expect(readFileSync('spec/openui-library.json', 'utf8')).toBe(specJson());
  });
});
