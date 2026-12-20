// Жизненный цикл инструмента (SPEC §5.3): стук → Admit → run → извлечение строк → failover; Deny; Kick.
import type { BrainToBody, Capability, CapabilityArgs } from '../../contracts/index.ts';
import { randomUUID } from 'node:crypto';
import { estimatePrice, knockData, pickPlan } from './client.ts';
import type { ToolState } from '../../contracts/tiles.ts';
import type { DiscoverItem, Inspect, Monid, RunOutcome } from './client.ts';

type Out = BrainToBody extends infer M ? (M extends { t: infer T } ? Omit<M, 'ts'> & { t: T } : never) : never;
export type Row = Record<string, unknown>;
export interface LobbyDeps {
  monid: Monid;
  /** маппинг args на схему входа (llm/extract.ts); null — не вышло */
  mapArgs(args: object, inputSchema: object): Promise<object | null>;
  /** сырой output → строки с evidence (llm/extract.ts) */
  extractRows(cap: Capability, output: unknown, args?: object, query?: string): Promise<Row[]>;
  emit(m: Out): void;
  /** spend cap §5.4: можно ли тратить estimate сейчас */
  canSpend(estimateUsd: number): boolean;
  perRunMaxUsd: number;
  /** $0-only: стучатся только кандидаты с ценой 0 */
  zeroOnly?(): boolean;
  /** холд estimate на время run и учёт факта после (spend.hold/settle) */
  hold?(estimateUsd: number): void;
  settle?(estimateUsd: number, costUsd: number): void;
  progressMs?: number;
}

const badge = (cost: number, why: string) => `${cost === 0 ? '$0.00' : `$${cost.toFixed(4)}`} · ${why}`;

type Knocked = { toolId: string; c: DiscoverItem; ins: Inspect; priceUsd: number; p50Ms: number };
type Active = { k: Knocked; ac?: AbortController; kicked?: boolean; settle(v: Row[] | null): void };

export function createLobby(d: LobbyDeps) {
  const tools = new Map<string, Active & { need: Need }>();
  let n = 0;
  const runPrefix = randomUUID().slice(0, 8); // Monid помнит ключи между сессиями (на API-ключ)
  type Need = { cap: Capability; args: CapabilityArgs[Capability]; queue: DiscoverItem[]; denied: boolean; settled: boolean; live: number; userQuery?: string };

  const leave = (a: Active & { need: Need }, state: ToolState, cost: number, ms: number, rows: number, why: string) => {
    d.emit({ t: 'tool.status', toolId: a.k.toolId, state, costUsd: cost, rows, ms, badge: badge(cost, why) });
    d.emit({ t: 'tool.leave', toolId: a.k.toolId, badge: badge(cost, why) });
    tools.delete(a.k.toolId);
    a.need.live--;
  };

  /** Постучать кандидатом; resolve — строки или null («no source»). */
  async function knock(need: Need, settle: (v: Row[] | null) => void, pick?: DiscoverItem): Promise<void> {
    if (need.settled) return; // строки уже отданы — альтернативы закрытому need не стучатся
    let c = pick;
    if (!c) do c = need.queue.shift(); while (c && d.zeroOnly?.() && estimatePrice(c.price) > 0);
    if (c && pick && d.zeroOnly?.() && estimatePrice(c.price) > 0) c = undefined;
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
      console.error(`tool ${k.c.provider}${k.c.endpoint}: blocked by cap (est $${est})`);
      leave(a, 'blocked', 0, 0, 0, 'blocked by cap');
      return failover(a);
    }
    a.ac = new AbortController();
    d.emit({ t: 'tool.status', toolId: k.toolId, state: 'running', ms: 0 });
    const tick = setInterval(() => d.emit({ t: 'tool.status', toolId: k.toolId, state: 'running', ms: Date.now() - t0 }), d.progressMs ?? 1000);
    // Litescrape на «A, B, C» отдаёт листинги одного товара: prices по нескольким товарам — run на каждый (дёшево, параллельно)
    const items = need.cap === 'prices' ? (need.args as CapabilityArgs['prices']).items : [];
    const parts = items.length > 1 ? items.map((i) => ({ ...need.args, items: [i] })) : [need.args];
    const one = async (args: object, key: string, first: boolean) => {
      let o: RunOutcome | undefined;
      let rows: Row[] = [];
      let failed = false;
      if (!first && (!d.canSpend(est) || a.kicked)) return { o, rows, failed: true };
      d.hold?.(est);
      try {
        const input = await d.mapArgs(args, k.ins.input ?? {});
        if (!input) throw new Error('mapArgs failed');
        if (!a.kicked) {
          o = await d.monid.run({ provider: k.c.provider, endpoint: k.c.endpoint, input,
            maxCost: est * 1.2, idempotencyKey: key, signal: a.ac!.signal });
        }
        if (o && o.state !== 'ok') console.error(`tool ${k.c.provider}${k.c.endpoint}: run ${o.state} ${o.ms}ms`, o.error ?? "");
        if (o?.state === 'ok') rows = await d.extractRows(need.cap, o.output, args, need.userQuery);
      } catch (e) {
        failed = true;
        console.error(`tool ${k.c.provider}${k.c.endpoint} failed (${o ? `run ${o.state} ${o.ms}ms` : 'before run'}):`, String(e).slice(0, 300)); // причина сбоя — в docker logs
      } finally {
        d.settle?.(est, o?.costUsd ?? 0);
      }
      return { o, rows, failed };
    };
    const res = await Promise.all(parts.map((args, i) => one(args, `${runPrefix}-${k.toolId}${parts.length > 1 ? `-${i}` : ''}`, i === 0)));
    clearInterval(tick);
    const rows = res.flatMap((r) => r.rows);
    const cost = res.reduce((x, r) => x + (r.o?.costUsd ?? 0), 0), ms = Math.max(0, ...res.map((r) => r.o?.ms ?? 0));
    if (a.kicked) leave(a, 'stopped', cost, ms, 0, 'kicked'); // run мог быть уже оплачен — фактическая цена
    else if (rows.length) {
      need.settled = true;
      a.settle(rows);
      return leave(a, 'done', cost, ms, rows.length, 'done');
    } else {
      const o = res.find((r) => r.o && r.o.state !== 'ok')?.o ?? res[0]!.o;
      const why = res.some((r) => r.failed) ? 'failed' : o?.state === 'timeout' ? 'timed out' : o?.state === 'failed' || o?.state === 'stopped' ? o.state : 'empty';
      leave(a, why === 'empty' ? 'empty' : why === 'stopped' ? 'stopped' : 'failed', cost, ms, 0, why);
    }
    await failover(a);
  }

  return {
    /** Новый need: discover → отбор → стучится первичный (+ премиальный); альтернативы ждут failover. */
    async need(cap: Capability, args: CapabilityArgs[Capability], query: string, userQuery?: string): Promise<Row[] | null> {
      const { list: picked, premium } = pickPlan(await d.monid.discover(query, 8), d.perRunMaxUsd);
      if (!picked.length) return null;
      return new Promise((settle) => {
        const need: Need = { cap, args, queue: picked.filter((c) => c !== premium), denied: false, settled: false, live: 0, userQuery };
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
