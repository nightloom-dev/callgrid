// Жизненный цикл инструмента (SPEC §5.3): стук → Admit → run → извлечение строк → failover; Deny; Kick; ledger.
import type { BrainToBody, Capability, CapabilityArgs } from '../../contracts/index.ts';
import { estimatePrice, knockData, pickCandidates } from './client.ts';
import type { DiscoverItem, Inspect, Monid } from './client.ts';

type Out = BrainToBody extends infer M ? (M extends { t: infer T } ? Omit<M, 'ts'> & { t: T } : never) : never;
export type LedgerRow = {
  toolId: string; provider: string; endpoint: string; capability: Capability;
  state: 'denied' | 'blocked' | 'done' | 'empty' | 'failed' | 'stopped'; priceUsd: number; costUsd: number; ms: number; rows: number;
};
export type Row = Record<string, unknown>;
/** Structured output: schema → разобранный JSON. LLM_MODEL_FAST подставляет вызывающий (monid не импортирует llm). */
export type Llm = (system: string, user: string, schema: object) => Promise<unknown>;
export interface LobbyDeps {
  monid: Monid; llm: Llm; emit(m: Out): void;
  /** spend cap §5.4: можно ли тратить estimate сейчас */
  canSpend(estimateUsd: number): boolean;
  perRunMaxUsd: number;
  progressMs?: number;
}

const str = { type: 'string' }, num = { type: 'number' };
const rowSchema = (props: Record<string, object>, evidence = true) => ({
  type: 'object', additionalProperties: false, required: Object.keys(props).concat(evidence ? ['evidence'] : []),
  properties: evidence ? { ...props, evidence: str } : props,
});
const ROWS: Record<Capability, object> = {
  prices: rowSchema({ item: str, price: num, currency: str, store: str }),
  opinions: rowSchema({ item: str, sentiment: num, mentions: num, topComplaint: str }),
  weather: rowSchema({ day: str, tMax: num, tMin: num, summary: str }),
  places: rowSchema({ name: str, kind: str, lat: num, lng: num, rating: num, price: str }),
  search: rowSchema({ title: str, snippet: str, url: str }, false),
};

export const badge = (cost: number, why: string) => `${cost === 0 ? '$0.00' : `$${cost.toFixed(4)}`} · ${why}`;

type Knocked = { toolId: string; c: DiscoverItem; ins: Inspect; priceUsd: number; p50Ms: number };
type Active = { k: Knocked; ac?: AbortController; settle(v: Row[] | null): void };

export function createLobby(d: LobbyDeps) {
  const ledger: LedgerRow[] = [];
  const tools = new Map<string, Active & { need: Need }>();
  let n = 0;
  type Need = { cap: Capability; args: CapabilityArgs[Capability]; queue: DiscoverItem[]; denied: boolean; live: number };

  const leave = (a: Active & { need: Need }, state: LedgerRow['state'], cost: number, ms: number, rows: number, why: string) => {
    ledger.push({ toolId: a.k.toolId, provider: a.k.c.provider, endpoint: a.k.c.endpoint, capability: a.need.cap, state, priceUsd: a.k.priceUsd, costUsd: cost, ms, rows });
    d.emit({ t: 'tool.status', toolId: a.k.toolId, state, costUsd: cost, rows, ms, badge: badge(cost, why) });
    d.emit({ t: 'tool.leave', toolId: a.k.toolId, badge: badge(cost, why) });
    tools.delete(a.k.toolId);
    a.need.live--;
  };

  /** Постучать кандидатом; resolve — строки или null («no source»). */
  async function knock(need: Need, settle: (v: Row[] | null) => void, pick?: DiscoverItem): Promise<void> {
    const c = pick ?? need.queue.shift();
    if (need.denied) return settle(null);
    if (!c) return need.live ? undefined : settle(null); // «no source» — только когда никто не ждёт Admit/run
    need.live++;
    const ins = await d.monid.inspect(c.provider, c.endpoint);
    const kd = knockData(need.cap, ins);
    const k: Knocked = { toolId: `tool-${++n}`, c, ins, priceUsd: kd.priceUsd, p50Ms: kd.p50Ms ?? 0 };
    tools.set(k.toolId, { k, settle, need });
    d.emit({ t: 'tool.knock', toolId: k.toolId, capability: need.cap, displayName: kd.displayName, priceUsd: k.priceUsd, p50Ms: k.p50Ms });
  }

  const failover = (a: Active & { need: Need }) => knock(a.need, a.settle);

  async function runTool(a: Active & { need: Need }): Promise<void> {
    const { k, need } = a;
    const est = k.priceUsd;
    const t0 = Date.now();
    if (!d.canSpend(est) || est > d.perRunMaxUsd) {
      d.emit({ t: 'tool.status', toolId: k.toolId, state: 'blocked' });
      leave(a, 'blocked', 0, 0, 0, 'blocked by cap');
      return failover(a);
    }
    a.ac = new AbortController();
    d.emit({ t: 'tool.status', toolId: k.toolId, state: 'running', ms: 0 });
    const tick = setInterval(() => d.emit({ t: 'tool.status', toolId: k.toolId, state: 'running', ms: Date.now() - t0 }), d.progressMs ?? 1000);
    try {
      const input = await d.llm(
        'Сопоставь аргументы запроса со схемой входа провайдера. Верни JSON {body?, queryParams?}.',
        JSON.stringify({ args: need.args, schema: k.ins.input }),
        { type: 'object', additionalProperties: true });
      const o = await d.monid.run({ provider: k.c.provider, endpoint: k.c.endpoint, input: input as object,
        maxCost: est * 1.2, idempotencyKey: k.toolId, signal: a.ac.signal });
      let rows: Row[] = [];
      if (o.state === 'ok') {
        const out = JSON.stringify(o.output).slice(0, 12 * 1024);
        const r = (await d.llm('Извлеки строки из ответа провайдера по схеме. Ничего не выдумывай.', out,
          { type: 'object', additionalProperties: false, required: ['rows'], properties: { rows: { type: 'array', items: ROWS[need.cap] } } })) as { rows?: Row[] };
        rows = (r.rows ?? []).filter((x) => need.cap === 'search' || (typeof x.evidence === 'string' && x.evidence)); // R-28
      }
      if (!tools.has(k.toolId)) return; // уже ушёл (Kick)
      clearInterval(tick);
      if (rows.length) {
        d.emit({ t: 'tool.status', toolId: k.toolId, state: 'done', costUsd: o.costUsd, rows: rows.length, ms: o.ms });
        a.settle(rows);
        return leave(a, 'done', o.costUsd, o.ms, rows.length, 'done');
      }
      const why = o.state === 'ok' || o.state === 'empty' ? 'empty' : o.state === 'timeout' ? 'timed out' : o.state;
      leave(a, o.state === 'failed' || o.state === 'timeout' ? 'failed' : o.state === 'stopped' ? 'stopped' : 'empty', o.costUsd, o.ms, 0, why);
      await failover(a);
    } finally {
      clearInterval(tick);
    }
  }

  return {
    ledger,
    totalUsd: () => ledger.reduce((s, r) => s + r.costUsd, 0),
    /** Новый need: discover → отбор → стучится первичный (+ премиальный); альтернативы ждут failover. */
    async need(cap: Capability, args: CapabilityArgs[Capability], query: string): Promise<Row[] | null> {
      const picked = pickCandidates(await d.monid.discover(query, 8), d.perRunMaxUsd);
      if (!picked.length) return null;
      return new Promise((settle) => {
        const need: Need = { cap, args, queue: picked, denied: false, live: 0 };
        const primary = estimatePrice(picked[0]!.price);
        const premium = picked.slice(1).find((c) => estimatePrice(c.price) >= 10 * primary);
        if (premium) need.queue = [picked[0]!, ...picked.slice(1).filter((c) => c !== premium)];
        void knock(need, settle);
        if (premium) void knock(need, settle, premium);
      });
    },
    admit: (toolId: string) => { const a = tools.get(toolId); return a ? runTool(a) : Promise.resolve(); },
    deny(toolId: string) {
      const a = tools.get(toolId);
      if (!a) return;
      a.need.denied = true; // альтернативы не стучатся — человек сказал «нет»
      d.emit({ t: 'tool.status', toolId, state: 'denied' });
      leave(a, 'denied', 0, 0, 0, 'denied');
      a.settle(null);
    },
    /** Kick: работающий → stop (STOPPED не тарифицируется) и failover; ждущий в Lobby — просто уходит. */
    async kick(toolId: string) {
      const a = tools.get(toolId);
      if (!a) return;
      a.ac?.abort();
      leave(a, 'stopped', 0, 0, 0, 'kicked');
      await failover(a);
    },
  };
}
