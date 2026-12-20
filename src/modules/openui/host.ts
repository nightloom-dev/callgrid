// Runtime-хост OpenUI (SPEC §5.7, ядро): стрим-цикл lang-core, аллокатор плиток, дифф → tile.upsert/remove,
// биндинги Mute/Poll через $state, host-патч Kick, тикер. Библиотека компонентов — снаружи (параметр).
// Хост-плитки способностей и tool.bind — findHosts/bind.
import { dataSources, isElementNode, mergeStatements, type ElementNode, type Library, type ParseResult } from '@openuidev/lang-core';
import { createRendererRuntime, type RendererRuntime, type ToolProviderInput } from '@openuidev/lang-core/runtime';
import { parseBrainToBody, type BrainToBody, type TileKind, type TileProps, type TileSpec } from '../../contracts/index.ts';

const MAX_TILES = 7;
const THROTTLE_MS = 100;
const FAREWELL = '👋';

type Out = BrainToBody extends infer M ? (M extends unknown ? Omit<M, 'ts'> : never) : never;

interface HostOptions {
  library: Library; // ponytail: дефолтные дженерики
  toolProvider?: () => ToolProviderInput | undefined;
  emit(msg: BrainToBody): void;
  onTicker?(lines: string[]): void;
  warn?(msg: string): void;
}

interface Rec {
  statementId: string;
  kind: TileKind;
  sig: string;          // отправленные props (JSON)
  partial: boolean;     // отправлено как partial
  lastAt: number;
  timer?: ReturnType<typeof setTimeout>;
  warned?: string;      // последнее предупреждение о выброшенных строках
  binds: Record<string, string>; // prop → $var (reactive)
  action?: string;      // props.action плитки (запрос-патч по 🔥 / приватному сообщению)
}

// Виды плиток, которые могут быть хостом способности, по приоритету (SPEC §5.7).
const HOST_KINDS: Record<string, string[]> = {
  opinions: ['FilterToggle', 'Radar'], prices: ['BarChart', 'LineChart'], weather: ['LineChart'], places: ['MapView', 'Itinerary'],
};

type Required<T> = { [P in keyof T as undefined extends T[P] ? never : P]: T[P] };
/** tiles.ts: у partial-плитки «недостающее — пустым» — обязательные props до данных (рендереры их не проверяют). */
const EMPTY: { [K in TileKind]: Required<TileProps[K]> } = {
  BarChart: { title: '', labels: [], values: [] }, LineChart: { title: '', labels: [], values: [] },
  Donut: { title: '', labels: [], values: [] }, Radar: { title: '', axes: [], series: [] },
  ComparisonCard: { id: '', name: '', pros: [], cons: [] }, MapView: { title: '', pins: [] },
  Itinerary: { title: '', steps: [] }, FilterToggle: { label: '', on: false }, VerdictBanner: { headline: '', value: '' },
  MonidSwitchboard: { mode: 'paid', capUsd: 0, spentUsd: 0, rows: [], ticker: [], llmTokensLastAction: 0, status: '' },
  Tool: { name: '', capability: '', priceUsd: 0, state: 'knocking' },
};
const isReactive = (v: unknown): v is { __reactive: 'assign'; target: string } =>
  !!v && typeof v === 'object' && (v as { __reactive?: unknown }).__reactive === 'assign';

/** Строка проходит контракт плитки: проверяем парсером протокола на плитке с пустыми остальными props. */
const rowOk = (kind: TileKind, prop: string, row: unknown) => parseBrainToBody({
  t: 'tile.upsert', ts: 0, tile: { key: 'x', kind, props: { ...EMPTY[kind], [prop]: [row] }, partial: false, displayName: 'x', role: 'view', order: 1 },
}).ok;

/** Строка списка: null-поля (нерешённая ссылка, опущенный аргумент) убираем; строка без обязательного поля роняла бы весь tile.upsert у движка — выбрасываем, считаем выброшенные. */
const cleanRows = (v: unknown, item: (row: unknown) => boolean): { rows: unknown; dropped: number } => {
  if (!Array.isArray(v)) return { rows: v, dropped: 0 };
  const rows = v.map((r) => (r && typeof r === 'object' && !Array.isArray(r) ? Object.fromEntries(Object.entries(r).filter(([, x]) => x != null)) : r))
    .filter((r) => r !== null && item(r));
  return { rows, dropped: v.length - rows.length };
};

export function createHost(o: HostOptions) {
  let rt: RendererRuntime;
  let unsub: () => void;
  let program = '';
  let patch: string | null = null; // идёт патч модели (edit mode)
  let streaming = false;
  let syncing = false;
  const recs = new Map<string, Rec>();
  let pollKey: string | undefined;
  let ticker: string[] = [];
  let parsed: ParseResult | null = null;
  let hosts: { capability: string; key: string }[] = []; // по одной на Query программы
  const bound = new Map<string, string>(); // toolId → key хост-плитки

  const send = (m: Out) => o.emit({ ...m, ts: Date.now() } as BrainToBody);
  const setTicker = (lines: string[]) => { ticker = lines; o.onTicker?.(lines); };
  const text = () => (patch === null ? program : `${program}\n${patch}`);

  const open = () => {
    rt = createRendererRuntime({ library: o.library, toolProvider: o.toolProvider, callbacks: () => ({ onParseResult: (r) => { parsed = r; } }) });
    rt.mount();
    unsub = rt.subscribe(() => sync());
  };

  const emitTile = (spec: TileSpec, r: Rec, sig: string, now: number) => {
    clearTimeout(r.timer);
    r.timer = undefined;
    r.sig = sig;
    r.partial = spec.partial;
    r.lastAt = now;
    send({ t: 'tile.upsert', tile: spec });
  };

  const remove = (key: string, reason: 'program' | 'kicked' | 'session', farewell?: string) => {
    const r = recs.get(key);
    if (!r) return;
    clearTimeout(r.timer);
    recs.delete(key);
    send({ t: 'tile.remove', key, reason, ...(farewell ? { farewell } : {}) });
  };

  const kicked = new Set<string>();

  function sync() {
    if (syncing) return;
    syncing = true;
    try {
      const { tree, view } = rt.render(text(), streaming);
      rt.commit();
      const els = ((tree.root?.props.tiles as unknown[]) ?? []).filter((t): t is ElementNode => isElementNode(t));
      const polls = els.filter((e) => e.typeName === 'Poll');
      const tiles = els.filter((e) => e.typeName !== 'Poll');
      if (tiles.length > MAX_TILES) o.warn?.(`openui: ${tiles.length} tiles, only ${MAX_TILES} admitted`);
      const seen = new Set<string>();
      const now = Date.now();
      tiles.slice(0, MAX_TILES).forEach((el, i) => {
        const key = (el.props.id as string | undefined) ?? el.statementId ?? el.componentId ?? `#${i}`;
        seen.add(key);
        const binds: Rec['binds'] = {};
        const props: Record<string, unknown> = {};
        const schema = o.library.components[el.typeName]?.props as { safeParse?: (v: unknown) => { success: boolean } } | undefined;
        const lost: Record<string, number> = {};
        for (const [k, v] of Object.entries(el.props)) {
          if (isReactive(v)) { binds[k] = v.target; props[k] = view.store.get(v.target); } else props[k] = v;
          const c = cleanRows(props[k], (row) => rowOk(el.typeName as TileKind, k, row));
          props[k] = c.rows;
          if (c.dropped) lost[k] = c.dropped;
          if (props[k] === null) delete props[k]; // опущенный аргумент и нерешённая ссылка OpenUI Lang — null, в контракте опциональное — отсутствие
        }
        // Query ждёт ответ или обязательные props ещё пусты (данных нет) — скелетон, не готовая плитка
        const partial = (streaming && el.partial) || tree.isQueryLoading || schema?.safeParse?.(props).success === false
          || Object.keys(lost).some((k) => (props[k] as unknown[]).length === 0); // выброшены все строки — не «готовый» пустой список
        if (partial) for (const [k, v] of Object.entries(EMPTY[el.typeName as TileKind] ?? {})) props[k] ??= v;
        const sig = JSON.stringify(props);
        const r = recs.get(key) ?? { statementId: el.statementId ?? key, kind: el.typeName as TileKind, sig: '', partial: true, lastAt: -Infinity, binds };
        r.binds = binds;
        r.action = typeof props.action === 'string' && props.action ? props.action : undefined;
        const wmsg = Object.entries(lost).map(([k, n]) => `openui: ${key}.${k}: пропущено ${n} строк с null-полем`);
        if (!(streaming && el.partial) && !tree.isQueryLoading && wmsg.join() !== r.warned) { r.warned = wmsg.join(); wmsg.forEach((m) => o.warn?.(m)); } // при partial-стриминге null — недостриманный элемент
        recs.set(key, r);
        if (sig === r.sig && (partial || !r.partial)) { clearTimeout(r.timer); r.timer = undefined; return; } // K5: неизменённые молчат; отложенный flush отменяем
        const name = String(props.name || props.title || props.label || el.typeName).slice(0, 40); // пустое из EMPTY — не имя: бот без имени brain примет за человека
        const spec: TileSpec = { key, kind: r.kind, props: props as never, partial, displayName: name, role: 'view', order: i + 1 };
        const wait = r.lastAt + THROTTLE_MS - now;
        if (!partial || wait <= 0) emitTile(spec, r, sig, now);
        else {
          clearTimeout(r.timer);
          r.timer = setTimeout(() => emitTile(spec, r, sig, Date.now()), wait); // trailing, со свежим spec
        }
      });
      if (!streaming) {
        hosts = findHosts(tiles.slice(0, MAX_TILES));
        for (const [id, key] of bound) if (!seen.has(key)) bound.delete(id);
        for (const key of [...recs.keys()]) if (!seen.has(key)) remove(key, kicked.delete(key) ? 'kicked' : 'program');
        const p = polls[0];
        if (p && !pollKey) {
          pollKey = p.statementId ?? p.componentId ?? 'poll';
          const b = Object.values(p.props).find(isReactive);
          if (b) pollBind = b.target;
          send({ t: 'poll.open', pollKey, question: String(p.props.question), options: p.props.options as string[] });
        } else if (!p && pollKey) closePoll();
      }
    } finally {
      syncing = false;
    }
  }

  /** Для каждого Query — первая по порядку плитка, зависящая от него, с приоритетом видов (§5.7). */
  function findHosts(tiles: ElementNode[]) {
    const src = parsed && dataSources(parsed);
    if (!src || !parsed) return [];
    const out: typeof hosts = [];
    for (const q of parsed.queryStatements) {
      const cap = q.toolAST?.k === 'Str' ? q.toolAST.v : '';
      const kinds = HOST_KINDS[cap];
      if (!kinds) continue;
      const cands = tiles.filter((el) => kinds.includes(el.typeName) && src.components[el.statementId ?? el.componentId ?? '']?.queries.includes(q.statementId));
      const best = kinds.map((k) => cands.find((el) => el.typeName === k)).find(Boolean);
      if (best) out.push({ capability: cap, key: (best.props.id as string | undefined) ?? best.statementId ?? best.componentId ?? '' });
    }
    return out;
  }

  let pollBind: string | undefined;
  const closePoll = () => {
    if (pollKey) send({ t: 'poll.close', pollKey });
    pollKey = pollBind = undefined;
  };

  const local = (fn: () => void) => { fn(); sync(); };

  open();

  return {
    /** Чанк программы от LLM. */
    push(chunk: string) {
      streaming = true;
      if (patch === null) {
        program += chunk;
        setTicker(program.split('\n').filter((l) => l.trim()).slice(-3));
      } else patch += chunk;
      sync();
    },
    /** Конец стрима программы/патча. */
    end() {
      if (patch !== null) {
        const p = patch;
        program = mergeStatements(program, p);
        patch = null;
        setTicker([p.split('\n').filter((l) => l.trim()).pop() ?? '']);
      } else setTicker([program.split('\n').filter((l) => l.trim()).pop() ?? '']);
      streaming = false;
      sync();
    },
    /** Начало патча модели: чанки идут через push, рендер = program + patchSoFar. */
    beginPatch() { patch = ''; },
    /** Новый домен: старые плитки уходят с farewell, Query — заново. */
    newProgram() {
      unsub();
      rt.unmount();
      for (const key of [...recs.keys()]) remove(key, 'program', FAREWELL);
      closePoll();
      hosts = [];
      bound.clear();
      program = '';
      patch = null;
      open();
    },
    /**
     * Впущенный инструмент способности становится хост-плиткой: `tool.bind`. Нет свободного хоста —
     * undefined, тогда инструмент транзитный (brain шлёт tool.leave).
     */
    bind(toolId: string, capability: string): string | undefined {
      const taken = new Set(bound.values());
      const h = hosts.find((x) => x.capability === capability && !taken.has(x.key));
      if (!h) return undefined;
      bound.set(toolId, h.key);
      send({ t: 'tool.bind', toolId, key: h.key });
      return h.key;
    },
    /** Kick плитки: mergeStatements(`<statementId> = null`), для ComparisonCard — ещё $kicked. */
    kick(key: string) {
      const r = recs.get(key);
      if (!r) return;
      const patchLine = `${r.statementId} = null`;
      local(() => {
        kicked.add(key);
        program = mergeStatements(program, patchLine);
        if (r.kind === 'ComparisonCard') {
          const { view } = rt.render(text(), streaming);
          const cur = view.store.get('$kicked');
          view.store.set('$kicked', [...(Array.isArray(cur) ? cur : []), key]);
        }
        setTicker([patchLine]);
      });
    },
    /** Mute/unmute FilterToggle → $var из prop `on` := !muted. */
    mute(key: string, muted: boolean) {
      const target = recs.get(key)?.binds.on;
      if (target) local(() => rt.render(text(), streaming).view.store.set(target, !muted));
    },
    /** Ответ опроса → $var из Poll.value. */
    answerPoll(key: string, option: string) {
      if (key === pollKey && pollBind) local(() => rt.render(text(), streaming).view.store.set(pollBind!, option));
    },
    /** Строка action плитки `key`; без key — VerdictBanner текущей программы (AC-28). */
    action(key?: string): string | undefined {
      if (key) return recs.get(key)?.action;
      return [...recs.values()].find((r) => r.kind === 'VerdictBanner' && r.action)?.action;
    },
    get ticker() { return ticker; },
    get program() { return program; },
    dispose() { unsub(); rt.unmount(); for (const r of recs.values()) clearTimeout(r.timer); },
  };
}
