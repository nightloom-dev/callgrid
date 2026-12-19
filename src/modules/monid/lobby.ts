// Жизненный цикл инструмента (SPEC §5.3): стук → Admit → run → извлечение строк → failover; Deny; Kick; ledger.
import type { BrainToBody, Capability, CapabilityArgs } from '../../contracts/index.ts';
import { knockData, pickPlan } from './client.ts';
import type { DiscoverItem, Inspect, Monid, RunOutcome } from './client.ts';

type Out = BrainToBody extends infer M ? (M extends { t: infer T } ? Omit<M, 'ts'> & { t: T } : never) : never;
export type LedgerRow = {
  toolId: string; provider: string; endpoint: string; capability: Capability;
  state: 'denied' | 'blocked' | 'done' | 'empty' | 'failed' | 'stopped'; priceUsd: number; costUsd: number; ms: number; rows: number;
};
export type Row = Record<string, unknown>;
/** Structured output: schema → разобранный JSON. LLM_MODEL_FAST подставляет вызывающий (monid не импортирует llm). */
type Llm = (system: string, user: string, schema: object) => Promise<unknown>;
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

const badge = (cost: number, why: string) => `${cost === 0 ? '$0.00' : `$${cost.toFixed(4)}`} · ${why}`;

type Knocked = { toolId: string; c: DiscoverItem; ins: Inspect; priceUsd: number; p50Ms: number };
type Active = { k: Knocked; ac?: AbortController; kicked?: boolean; settle(v: Row[] | null): void };

export function createLobby(d: LobbyDeps) {
  const ledger: LedgerRow[] = [];
  const tools = new Map<string, Active & { need: Need }>();
  let n = 0;
  type Need = { cap: Capability; args: CapabilityArgs[Capability]; queue: DiscoverItem[]; denied: boolean; settled: boolean; live: number };

  const leave = (a: Active & { need: Need }, state: LedgerRow['state'], cost: number, ms: number, rows: number, why: string) => {
    ledger.push({ toolId: a.k.toolId, provider: a.k.c.provider, endpoint: a.k.c.endpoint, capability: a.need.cap, state, priceUsd: a.k.priceUsd, costUsd: cost, ms, rows });
    d.emit({ t: 'tool.status', toolId: a.k.toolId, state, costUsd: cost, rows, ms, badge: badge(cost, why) });
    d.emit({ t: 'tool.leave', toolId: a.k.toolId, badge: badge(cost, why) });
    tools.delete(a.k.toolId);
    a.need.live--;
  };

  /** Постучать кандидатом; resolve — строки или null («no source»). */
  async function knock(need: Need, settle: (v: Row[] | null) => void, pick?: DiscoverItem): Promise<void> {
    if (need.settled) return; // строки уже отданы — альтернативы закрытому need не стучатся
    const c = pick ?? need.queue.shift();
    if (need.denied) return settle(null);
    if (!c) return need.live ? undefined : settle(null); // «no source» — только когда никто не ждёт Admit/run
    need.live++;
    let ins: Inspect;
    try {
      ins = await d.monid.inspect(c.provider, c.endpoint);
    } catch {
      need.live--; // не удалось узнать цену — пропускаем кандидата
      return knock(need, settle);
    }
    const kd = knockData(need.cap, ins);
    const k: Knocked = { toolId: `tool-${++n}`, c, ins, priceUsd: kd.priceUsd, p50Ms: kd.p50Ms ?? 0 };
    tools.set(k.toolId, { k, settle, need });
    d.emit({ t: 'tool.knock', toolId: k.toolId, capability: need.cap, displayName: kd.displayName, priceUsd: k.priceUsd, p50Ms: k.p50Ms });
  }

  const failover = (a: Active & { need: Need }) => knock(a.need, a.settle);

  async function runTool(a: Active & { need: Need }): Promise<void> {
    if (a.ac) return; // повторный Admit — не второй run, даже если cap уже исчерпан холдом первого
    const { k, need } = a;
    const est = k.priceUsd;
    const t0 = Date.now();
    if (!d.canSpend(est) || est > d.perRunMaxUsd) {
      leave(a, 'blocked', 0, 0, 0, 'blocked by cap');
      return failover(a);
    }
    a.ac = new AbortController();
    d.emit({ t: 'tool.status', toolId: k.toolId, state: 'running', ms: 0 });
    const tick = setInterval(() => d.emit({ t: 'tool.status', toolId: k.toolId, state: 'running', ms: Date.now() - t0 }), d.progressMs ?? 1000);
    let o: RunOutcome | undefined;
    try {
      const input = await d.llm(
        'Сопоставь аргументы запроса со схемой входа провайдера. Верни JSON {body?, queryParams?}.',
        JSON.stringify({ args: need.args, schema: k.ins.input }),
        { type: 'object', additionalProperties: true });
      if (!a.kicked) {
        o = await d.monid.run({ provider: k.c.provider, endpoint: k.c.endpoint, input: input as object,
          maxCost: est * 1.2, idempotencyKey: k.toolId, signal: a.ac.signal });
      }
      let rows: Row[] = [];
      if (o?.state === 'ok') {
        const out = JSON.stringify(o.output).slice(0, 12 * 1024);
        const r = (await d.llm('Извлеки строки из ответа провайдера по схеме. Ничего не выдумывай.', out,
          { type: 'object', additionalProperties: false, required: ['rows'], properties: { rows: { type: 'array', items: ROWS[need.cap] } } })) as { rows?: Row[] };
        rows = (r.rows ?? []).filter((x) => need.cap === 'search' || (typeof x.evidence === 'string' && x.evidence)); // R-28
      }
      clearInterval(tick);
      const cost = o?.costUsd ?? 0, ms = o?.ms ?? 0;
      if (a.kicked) leave(a, 'stopped', cost, ms, 0, 'kicked'); // run мог быть уже оплачен — фактическая цена
      else if (rows.length) {
        need.settled = true;
        a.settle(rows);
        return leave(a, 'done', cost, ms, rows.length, 'done');
      } else {
        const why = o?.state === 'timeout' ? 'timed out' : o?.state === 'failed' || o?.state === 'stopped' ? o.state : 'empty';
        leave(a, why === 'empty' ? 'empty' : why === 'stopped' ? 'stopped' : 'failed', cost, ms, 0, why);
      }
    } catch {
      clearInterval(tick);
      if (!tools.has(k.toolId)) return;
      leave(a, a.kicked ? 'stopped' : 'failed', o?.costUsd ?? 0, o?.ms ?? 0, 0, a.kicked ? 'kicked' : 'failed');
    } finally {
      clearInterval(tick);
    }
    await failover(a);
  }

  return {
    ledger,
    totalUsd: () => ledger.reduce((s, r) => s + r.costUsd, 0),
    /** Новый need: discover → отбор → стучится первичный (+ премиальный); альтернативы ждут failover. */
    async need(cap: Capability, args: CapabilityArgs[Capability], query: string): Promise<Row[] | null> {
      const { list: picked, premium } = pickPlan(await d.monid.discover(query, 8), d.perRunMaxUsd);
      if (!picked.length) return null;
      return new Promise((settle) => {
        const need: Need = { cap, args, queue: picked.filter((c) => c !== premium), denied: false, settled: false, live: 0 };
        void knock(need, settle);
        if (premium) void knock(need, settle, premium);
      });
    },
    admit: (toolId: string) => { const a = tools.get(toolId); return a ? runTool(a) : Promise.resolve(); },
    async deny(toolId: string, failed = false) {
      const a = tools.get(toolId);
      if (!a || a.ac) return; // работающий гасится только Kick
      if (failed) { leave(a, 'failed', 0, 0, 0, 'failed'); return failover(a); } // сбой входа ≠ «нет» человека (§5.3)
      a.need.denied = true; // альтернативы не стучатся — человек сказал «нет»
      leave(a, 'denied', 0, 0, 0, 'denied');
      a.settle(null);
    },
    /** Kick: работающий → stop (STOPPED не тарифицируется) и failover; ждущий в Lobby — просто уходит. */
    async kick(toolId: string) {
      const a = tools.get(toolId);
      if (!a) return;
      a.kicked = true;
      if (a.ac) a.ac.abort(); // дальше runTool сам уйдёт с фактической ценой run
      else { leave(a, 'stopped', 0, 0, 0, 'kicked'); await failover(a); }
    },
  };
}
