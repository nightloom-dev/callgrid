// Клиент Monid на fetch (SPEC §2.2, §5.3): discover → inspect → run, баланс. Итоги S7 — docs/modules/monid.md.
import type { Capability } from '../../contracts/index.ts';

export type Price = {
  type: 'PER_CALL' | 'PER_RESULT' | 'PER_UNIT' | 'METERED' | 'TIERED';
  amount: { value: number; currency: string };
  flatFee?: { value: number } | number;
  default?: Price; // TIERED
};
type Metrics = { status?: string; runTimeMs?: { p50?: number | null; p95?: number | null } | null };
export type DiscoverItem = {
  provider: string; providerName?: string; endpoint: string; price: Price; score: number; metrics?: Metrics;
};
export type Inspect = DiscoverItem & { method?: string; input?: { body?: object; queryParams?: object } };
type RunInput = { body?: object; queryParams?: object; pathParams?: object };
export type RunResult = {
  runId?: string; status: string; output?: unknown; cost?: { value: number }; resultCount?: number;
  providerResponse?: { httpStatus?: number };
};
export type RunOutcome = {
  state: 'ok' | 'empty' | 'failed' | 'timeout' | 'stopped'; costUsd: number; ms: number; output?: unknown; error?: string;
};
export interface Monid {
  discover(query: string, limit?: number): Promise<DiscoverItem[]>;
  inspect(provider: string, endpoint: string): Promise<Inspect>;
  run(a: { provider: string; endpoint: string; input: RunInput; maxCost: number; idempotencyKey: string; signal?: AbortSignal }): Promise<RunOutcome>;
  balance(): Promise<{ balance: number; held: number }>;
}

const RUN_TIMEOUT_MS = 8000; // SPEC §5.3
const POLL_MS = 500;
const TERMINAL = new Set(['COMPLETED', 'FAILED', 'BLOCKED', 'STOPPED', 'TIMED_OUT']);

const money = (v: { value: number } | number | undefined): number => (typeof v === 'number' ? v : (v?.value ?? 0));

/** Цена для ценника и maxCost (SPEC §5.3). PER_UNIT/METERED — amount × units (оценка длины, по умолчанию 1). */
export function estimatePrice(p: Price, limit = 10, units = 1): number {
  if (p.type === 'TIERED' && p.default) return estimatePrice(p.default, limit, units);
  const a = p.amount.value;
  if (p.type === 'PER_RESULT') return a * limit + money(p.flatFee);
  if (p.type === 'PER_UNIT' || p.type === 'METERED') return a * units;
  return a;
}

/** Первичный — самый дешёвый среди лучших 4 по score (R-30); альтернативы — остальные; премиум ≥10× дороже и выше по score. */
export function pickPlan(items: DiscoverItem[], perRunMaxUsd: number): { list: DiscoverItem[]; premium?: DiscoverItem } {
  const ok = items
    .filter((i) => i.metrics?.status !== 'outage' && estimatePrice(i.price) <= perRunMaxUsd * 10)
    .sort((a, b) => b.score - a.score);
  const pool = ok.slice(0, 4);
  if (!pool.length) return { list: [] };
  const primary = pool.reduce((m, c) => (estimatePrice(c.price) < estimatePrice(m.price) ? c : m));
  const out = [primary, ...pool.filter((c) => c !== primary)];
  const premium = estimatePrice(primary.price) > 0 && ok.find((c) => c.score > primary.score && estimatePrice(c.price) >= 10 * estimatePrice(primary.price));
  if (premium && !out.includes(premium)) out.push(premium);
  const list = out.slice(0, 5);
  return { list, premium: premium && list.includes(premium) ? premium : undefined };
}
export const pickCandidates = (items: DiscoverItem[], perRunMaxUsd: number) => pickPlan(items, perRunMaxUsd).list;

const EMOJI: Record<Capability, string> = { prices: '🛒', opinions: '💬', weather: '⛅', places: '📍', search: '🔎' };

/** Данные стука: «🛒 Litescrape · $0.0002 · ~10.6s». Нет p50 — без «~…s». */
export function knockData(cap: Capability, c: DiscoverItem) {
  const priceUsd = estimatePrice(c.price);
  const p50Ms = c.metrics?.runTimeMs?.p50 ?? undefined;
  const tail = p50Ms == null ? '' : ` · ~${(p50Ms / 1000).toFixed(1)}s`;
  return { capability: cap, priceUsd, p50Ms, displayName: `${EMOJI[cap]} ${c.providerName ?? c.provider} · $${priceUsd.toFixed(4)}${tail}` };
}

export function createMonid(o: { apiKey: string; baseUrl?: string; fetch?: typeof fetch; runTimeoutMs?: number }): Monid {
  const f = o.fetch ?? fetch;
  const base = o.baseUrl ?? 'https://api.monid.ai';
  const timeout = o.runTimeoutMs ?? RUN_TIMEOUT_MS;
  const call = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}, signal?: AbortSignal) => {
    const r = await f(base + path, {
      method, signal,
      headers: { Authorization: `Bearer ${o.apiKey}`, 'Content-Type': 'application/json', ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const j = (await r.json().catch(() => ({}))) as Record<string, unknown>;
    return { status: r.status, j };
  };
  const ok = async (...a: Parameters<typeof call>) => {
    const r = await call(...a);
    if (r.status >= 400) throw new Error(`monid ${r.status} ${String(r.j.errorCode ?? r.j.message ?? '')}`);
    return r;
  };
  return {
    async discover(query, limit = 8) {
      return ((await ok('POST', '/v1/discover', { query, limit })).j.results ?? []) as DiscoverItem[];
    },
    async inspect(provider, endpoint) {
      return (await ok('POST', '/v1/inspect', { provider, endpoint })).j as unknown as Inspect;
    },
    async balance() {
      const j = (await ok('GET', '/v1/wallet/balance')).j as { balance: { value: number }; held: { value: number } };
      return { balance: j.balance.value, held: j.held.value };
    },
    async run({ provider, endpoint, input, maxCost, idempotencyKey, signal }) {
      const t0 = Date.now();
      const ac = new AbortController();
      const timer = setTimeout(() => ac.abort(), timeout);
      if (signal?.aborted) ac.abort();
      else signal?.addEventListener('abort', () => ac.abort(), { once: true }); // Kick
      let runId: string | undefined;
      const done = (res: RunResult): RunOutcome => {
        const costUsd = res.cost?.value ?? 0;
        const ms = Date.now() - t0;
        if (res.status !== 'COMPLETED') return { state: 'failed', costUsd, ms, error: res.status };
        const empty = res.output == null || res.resultCount === 0;
        return { state: empty ? 'empty' : 'ok', costUsd, ms, output: res.output };
      };
      try {
        let r = await call('POST', '/v1/run', { provider, endpoint, input, maxCost, output: 'inline' },
          { 'Idempotency-Key': idempotencyKey }, ac.signal);
        // 202 → опрос раз в 500 мс до терминального статуса
        while (r.status === 202 || (r.status < 400 && !TERMINAL.has(String(r.j.status)))) {
          runId = String(r.j.runId);
          await new Promise((res, rej) => {
            const t = setTimeout(res, POLL_MS);
            ac.signal.addEventListener('abort', () => { clearTimeout(t); rej(new Error('aborted')); }, { once: true });
          });
          r = await call('GET', `/v1/runs/${runId}`, undefined, {}, ac.signal);
        }
        if (r.status >= 400) return { state: 'failed', costUsd: 0, ms: Date.now() - t0, error: String(r.j.errorCode ?? r.status) };
        return done(r.j as unknown as RunResult);
      } catch (e) {
        if (!ac.signal.aborted) return { state: 'failed', costUsd: 0, ms: Date.now() - t0, error: String(e) };
        if (runId) await call('POST', `/v1/runs/${runId}/stop`).catch(() => {}); // STOPPED не тарифицируется
        return { state: signal?.aborted ? 'stopped' : 'timeout', costUsd: 0, ms: Date.now() - t0 };
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

/** discover → кандидаты → inspect каждого параллельно → данные стука с ценой/p50 из inspect (SPEC §5.3). */
export async function knockCandidates(m: Monid, cap: Capability, query: string, perRunMaxUsd: number) {
  const picked = pickCandidates(await m.discover(query, 8), perRunMaxUsd);
  return Promise.all(picked.map(async (c) => {
    const ins = await m.inspect(c.provider, c.endpoint);
    return { candidate: c, inspect: ins, ...knockData(cap, ins) };
  }));
}
