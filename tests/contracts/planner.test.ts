import { expect, it } from 'vitest';
import { parsePlan } from '../../src/contracts/planner.ts';
import type { Plan } from '../../src/contracts/planner.ts';

const plan = {
  mode: 'new', domain: 'compare', title: 'Headphones', items: ['sony-xm5', 'airpods-max'],
  needs: [
    { capability: 'prices', args: { items: ['sony-xm5', 'airpods-max'] }, discover: 'amazon product price search', why: 'live prices' },
    { capability: 'opinions', args: { items: ['sony-xm5'], source: 'reddit' }, discover: 'reddit search posts comments', why: 'complaints' },
    { capability: 'weather', args: { city: 'Lisbon', days: 3 }, discover: 'weather forecast city', why: 'trip' },
    { capability: 'places', args: { city: 'Lisbon', kinds: ['food'] }, discover: 'google maps places search', why: 'ideas' },
  ],
} satisfies Plan;

it('accepts plans per SPEC §5.2/§5.5 and ignores unknown fields', () => {
  expect(parsePlan(plan)).toEqual({ ok: true, msg: plan });
  expect(parsePlan({ mode: 'patch', domain: 'other', title: '', needs: [], extra: 1 }).ok).toBe(true);
  expect(parsePlan({ ...plan, needs: [{ capability: 'search', args: { q: 'lisbon' }, discover: 'web search', why: 'x' }] }).ok).toBe(true);
});

const need = plan.needs[0];
it.each([
  ['not an object', '{"mode":"new"}', 'plan: not an object'],
  ['bad mode', { ...plan, mode: 'edit' }, 'plan: bad mode'],
  ['bad domain', { ...plan, domain: 'shop' }, 'plan: bad domain'],
  ['missing title', { ...plan, title: undefined }, 'plan: bad title'],
  ['more than 4 needs', { ...plan, needs: [...plan.needs, need] }, 'plan: bad needs'],
  ['unknown capability', { ...plan, needs: [{ ...need, capability: 'flights' }] }, 'plan: bad needs'],
  ['args of another capability', { ...plan, needs: [{ ...need, args: { q: 'x' } }] }, 'plan: bad needs'],
  ['opinions source outside enum', { ...plan, needs: [{ ...plan.needs[1], args: { items: [], source: 'tiktok' } }] }, 'plan: bad needs'],
  ['weather days as string', { ...plan, needs: [{ ...plan.needs[2], args: { city: 'Lisbon', days: '3' } }] }, 'plan: bad needs'],
  ['missing discover', { ...plan, needs: [{ ...need, discover: undefined }] }, 'plan: bad needs'],
  ['items not strings', { ...plan, items: [1] }, 'plan: bad items'],
] as const)('rejects %s', (_name, raw, error) => {
  expect(parsePlan(raw)).toEqual({ ok: false, error });
});
