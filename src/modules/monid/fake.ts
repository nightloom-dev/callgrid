// --fake-monid (SPEC §4.4): ответы из fixtures/monid, без сети. В проде запрещён (R-19).
import { readdirSync, readFileSync } from 'node:fs';
import { createMonid, estimatePrice } from './client.ts';
import type { DiscoverItem, Inspect, Monid, RunOutcome, RunResult } from './client.ts';

const DIR = new URL('../../../fixtures/monid/', import.meta.url);
const load = (prefix: string) =>
  readdirSync(DIR).filter((n) => n.startsWith(prefix)).sort()
    .map((n) => ({ name: n, j: JSON.parse(readFileSync(new URL(n, DIR), 'utf8')) }));

export function createFakeMonid(): Monid {
  const words = (s: string) => s.toLowerCase().match(/[a-z]+/g) ?? [];
  return {
    async discover(query, limit = 8) {
      const q = new Set(words(query));
      const score = (n: string) => words(n.replace(/^discover-/, '')).filter((w) => q.has(w)).length;
      const best = load('discover-').sort((a, b) => score(b.name) - score(a.name))[0];
      return (best?.j.results as DiscoverItem[]).slice(0, limit);
    },
    async inspect(provider, endpoint) {
      const hit = load('inspect-').find((f) => f.j.provider === provider && f.j.endpoint === endpoint);
      if (hit) return hit.j as Inspect;
      const item = load('discover-').flatMap((f) => f.j.results as DiscoverItem[])
        .find((i) => i.provider === provider && i.endpoint === endpoint);
      if (!item) throw new Error(`fake-monid: no fixture for ${provider}${endpoint}`);
      return item as Inspect;
    },
    async run({ provider, endpoint, maxCost }) {
      // несколько записей на эндпоинт: сначала с данными (счастливый путь), пустые — запасные
      const hit = load('run-').filter((f) => f.j.provider === provider && f.j.endpoint === endpoint)
        .sort((a, b) => Number(!a.j.resultCount) - Number(!b.j.resultCount))[0];
      if (!hit) throw new Error(`fake-monid: no run fixture for ${provider}${endpoint}`);
      const r = hit.j as RunResult;
      const price = estimatePrice((hit.j as Inspect).price);
      if (price > maxCost) return { state: 'failed', costUsd: 0, ms: 0, error: 'MAX_COST_EXCEEDED' } satisfies RunOutcome;
      const empty = r.output == null || r.resultCount === 0;
      return { state: empty ? 'empty' : 'ok', costUsd: r.cost?.value ?? 0, ms: 0, output: r.output };
    },
    async balance() {
      const j = load('wallet-')[0]!.j;
      return { balance: j.balance.value, held: j.held.value };
    },
  };
}

/** `--fake-monid` → фейк; в проде запрещён. */
export function monidFromEnv(argv: string[], env: Record<string, string | undefined>): Monid {
  if (argv.includes('--fake-monid')) {
    if (env.NODE_ENV === 'production') throw new Error('--fake-monid запрещён в проде');
    return createFakeMonid();
  }
  if (!env.MONID_API_KEY) throw new Error('MONID_API_KEY не задан');
  return createMonid({ apiKey: env.MONID_API_KEY });
}
