// CallGrid OpenUI library (SPEC §5.5) without React: createLibrary from lang-core, component = null (the host draws).
import { createLibrary, defineComponent, defineFunction } from '@openuidev/lang-core';
import { reactive } from '@openuidev/lang-core/runtime';
import { z } from 'zod';

const c = (name: string, description: string, props: z.ZodObject) =>
  defineComponent({ name, description, props, component: null });

const S = z.string(); // reactive() marks ITS OWN argument in place: a shared S cannot be used for it
const Arr = z.array(z.any());
const Nums = z.array(z.number());
const Strs = z.array(S);

type Row = { item: string; price?: number; sentiment?: number; mentions?: number; topComplaint?: string };

const rank = defineFunction({
  name: 'Rank',
  description: 'Merge prices with enabled opinion sets, drop excluded, sort by score desc then price asc',
  params: z.object({ prices: Arr, opinionSets: z.array(Arr), excluded: Strs }),
  fn: ({ prices, opinionSets, excluded }) => {
    const ops = (opinionSets as Row[][]).flat();
    // one row per product: minimum price (Litescrape returns several listings of the same product)
    const byItem = new Map<string, Row>();
    for (const p of prices as Row[]) {
      const cur = byItem.get(p.item);
      if (!cur || (p.price !== undefined && (cur.price === undefined || p.price < cur.price))) byItem.set(p.item, p);
    }
    return [...byItem.values()]
      .filter((p) => !excluded.includes(p.item))
      .map((p) => {
        const mine = ops.filter((o) => o.item === p.item);
        const score = mine.length ? mine.reduce((s, o) => s + (o.sentiment ?? 0), 0) / mine.length : 5;
        return {
          item: p.item,
          price: p.price,
          score,
          topComplaint: mine[0]?.topComplaint,
          mentions: mine.reduce((s, o) => s + (o.mentions ?? 0), 0),
        };
      })
      .sort((a, b) => b.score - a.score || (a.price ?? 0) - (b.price ?? 0));
  },
});

const without = defineFunction({
  name: 'Without',
  description: 'Rows whose field value is not in values',
  params: z.object({ rows: Arr, field: S, values: Arr }),
  fn: ({ rows, field, values }) => rows.filter((r) => !values.includes(r[field])),
});

export const library = createLibrary({
  root: 'Call',
  components: [
    c('Call', 'Root: one tile per array element', z.object({ tiles: Arr })),
    c('BarChart', 'Bar chart', z.object({ title: S, labels: Strs, values: Nums, unit: S.optional(), highlight: S.optional() })),
    c('LineChart', 'Line chart', z.object({ title: S, labels: Strs, values: Nums, unit: S.optional(), delta: S.optional() })),
    c('Donut', 'Donut', z.object({ title: S, labels: Strs, values: Nums, center: S.optional() })),
    c('Radar', 'Radar', z.object({ title: S, axes: Strs, series: Arr })),
    c(
      'ComparisonCard',
      'Card for one entity',
      z.object({
        id: S, name: S, price: z.number().optional(), score: z.number().optional(),
        pros: Strs, cons: Strs, image: S.optional(), badge: S.optional(), action: S.optional(),
      }),
    ),
    c('MapView', 'Map', z.object({ title: S, pins: Arr, route: z.boolean().optional() })),
    c('Itinerary', 'Itinerary', z.object({ title: S, steps: Arr })),
    c('FilterToggle', 'Switch bound to a state variable', z.object({ label: S, on: reactive(z.boolean()), source: S.optional(), speech: S.optional() })),
    c('VerdictBanner', 'Verdict', z.object({ headline: S, value: S, caption: S.optional(), action: S.optional() })),
    c('Poll', 'Native poll', z.object({ question: S, options: Strs, value: reactive(z.string()) })),
  ],
  functions: [rank, without],
});
