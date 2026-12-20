// Поток сессии (SPEC §5.1, §5.8, §3.2): чат → planner → стуки (lobby) → по первому Admit UI-стрим → host → плитки.
// Модули-соседи сюда приходят структурно (INV-6); связывает их src/main.ts.
import type { TileProps } from '../../contracts/tiles.ts';
import type { BodyToBrain, BrainToBody, Capability, CapabilityArgs, Plan } from '../../contracts/index.ts';

type Out = BrainToBody extends infer M ? (M extends unknown ? Omit<M, 'ts'> : never) : never;
type Row = Record<string, unknown>;
type BoardRow = TileProps['MonidSwitchboard']['rows'][number];

export interface SessionDeps {
  /** Отправка в движок (ts проставляет сессия, у host — свой). */
  emit(m: BrainToBody): void;
  plan(query: string, tileNames: string[]): Promise<Plan | null>;
  /** Стрим программы UI (или патча) под запрос и план. */
  generate(req: { query: string; plan: Plan; program: string; patch: boolean }): AsyncIterable<string>;
  makeLobby(emit: (m: Out) => void): {
    need(cap: Capability, args: CapabilityArgs[Capability], query: string, userQuery?: string): Promise<Row[] | null>;
    admit(toolId: string): Promise<void>;
    /** `failed` — технический сбой входа (denied без by): без решения человека, стучим альтернативу. */
    deny(toolId: string, failed?: boolean): void | Promise<void>;
    kick(toolId: string): Promise<void>;
  };
  makeHost(o: {
    emit(m: BrainToBody): void; toolProvider: () => Record<string, (args: Record<string, unknown>) => Promise<unknown>>;
    onTicker(lines: string[]): void;
  }): {
    push(chunk: string): void; end(): void; beginPatch(): void; newProgram(): void;
    /** Хост-плитка способности → `tool.bind`; нет свободной — undefined (инструмент транзитный). */
    bind(toolId: string, capability: string): string | undefined;
    kick(key: string): void; mute(key: string, muted: boolean): void; answerPoll(key: string, option: string): void;
    /** action плитки `key`; без key — VerdictBanner программы (AC-28). */
    action?(key?: string): string | undefined;
    readonly program: string;
  };
  /** Голос эксперта (brain/voice.ts); без него FilterToggle молчит. */
  voice?: { speak(key: string, text: string): Promise<{ type: string; audioUrl?: string; durationMs?: number }> };
  admitWaitMs?: number; // «или через 8 с» (§3.2)
  /** Mute Switchboard → режим `$0-only` (§5.8); связывает main.ts со spend (monid). */
  setZeroOnly?(on: boolean): void;
  /** Режим и траты для плитки Switchboard (monid/spend.board). */
  board?(): { mode: 'paid' | '$0-only'; capUsd: number; spentUsd: number };
  /** Накопленные токены LLM сессии (plan, generate, лобби); «последнее действие» — разность от начала запроса. */
  llmTokens?(): number;
  humanGoneMs?: number; // человек ушёл > 60 с
  maxRequests?: number; // 8
}

type SessionState = 'idle' | 'planning' | 'knocking' | 'generating' | 'live' | 'ended';

const SWITCHBOARD = 'switchboard';

export function createSession(d: SessionDeps) {
  let dead = false;
  const emit = (m: BrainToBody) => { if (!dead) d.emit(m); };
  const send = (m: Out) => emit({ ...m, ts: Date.now() } as BrainToBody);
  const chat = (text: string) => send({ t: 'chat.send', text });
  const needs = new Map<string, Promise<Row[] | null>>(); // способность[:источник] → строки
  const names = new Map<string, string>(); // key плитки → имя (для planner)
  const spoken = new Map<string, string>();
  let busy = false;
  let queued: string | undefined;
  let admitted: () => void = () => {};
  let boardTimer: ReturnType<typeof setTimeout> | undefined;
  let state: SessionState = 'idle';
  let requests = 0;
  const humans = new Set<string>();
  let goneTimer: ReturnType<typeof setTimeout> | undefined;
  const ended = () => state === 'ended'; // отдельная функция: TS не сужает state через замыкания
  const end = (reason: string) => {
    if (state === 'ended') return;
    state = 'ended';
    clearTimeout(goneTimer);
    send({ t: 'session.end', reason });
    dead = true; // после session.end generate не пушит в host, boardTimer не стреляет
    clearTimeout(boardTimer);
  };
  // TTL сессии (§5.1) держит server/sessions.ts (SESSION_TTL_S) — единственный владелец, здесь таймера нет.

  const speak = (key: string, text: string) => void d.voice?.speak(key, text).then((s) => {
    if (s.type === 'speak') send({ t: 'speak', key, text, audioUrl: s.audioUrl!, durationMs: s.durationMs! });
  });
  const knocked = new Map<string, string>(); // toolId → способность, пока инструмент жив
  const unbound = new Set<string>(); // впущенные, которым хост-плитки ещё не нашлось (она появляется по ходу стрима)
  const bound = new Set<string>(); // привязанные к хост-плитке: живут, пока жива плитка (итог — tool.status), tool.leave им не шлём
  const tryBind = () => {
    for (const id of unbound) if (host.bind(id, knocked.get(id)!) !== undefined) { unbound.delete(id); bound.add(id); }
  };
  // Плитка оператора — единственный владелец здесь: строки из tool.* лобби, ticker из хоста, статус паузы, начальная — при подключении движка (`connected`, сразу после session.init): engine.ready без плитки оператора не придёт.
  const rows = new Map<string, BoardRow>();
  let ticker: string[] = [];
  let status = 'ready';
  let tokensBase = 0; // llmTokens() на начало последнего действия; локальное действие (Mute/Kick/Poll) сдвигает его → 0
  const local = (fn: () => void) => { fn(); tokensBase = d.llmTokens?.() ?? 0; board(); };
  const board = (next?: string) => {
    if (next !== undefined) status = next;
    send({ t: 'tile.upsert', tile: { key: SWITCHBOARD, kind: 'MonidSwitchboard', partial: false, order: 0,
      displayName: 'Monid Switchboard', role: 'operator',
      props: { ...(d.board?.() ?? { mode: 'paid', capUsd: 0, spentUsd: 0 }), rows: [...rows.values()], ticker, llmTokensLastAction: (d.llmTokens?.() ?? 0) - tokensBase, status } } });
  };
  let ttsRows = 0;
  const trackTool = (m: Out) => {
    if (m.t === 'tool.knock') rows.set(m.toolId, { tool: m.displayName.split(' · ')[0]!, capability: m.capability, state: 'knocking', priceUsd: m.priceUsd });
    else if (m.t === 'tool.status') {
      const r = rows.get(m.toolId);
      if (r) rows.set(m.toolId, { ...r, state: m.state, ...(m.costUsd !== undefined && { costUsd: m.costUsd }), ...(m.ms !== undefined && { ms: m.ms }) });
    } else return false;
    return true;
  };
  const host = d.makeHost({
    onTicker: (lines) => { ticker = lines.slice(-3); board(); },
    emit(m) {
      emit(m);
      if (m.t === 'tile.remove') names.delete(m.key);
      if (m.t !== 'tile.upsert') return;
      const { tile } = m;
      names.set(tile.key, tile.displayName);
      const text = (tile.props as { speech?: string }).speech;
      if (tile.kind === 'FilterToggle' && !tile.partial && text && spoken.get(tile.key) !== text) {
        spoken.set(tile.key, text);
        speak(tile.key, text);
      }
    },
    toolProvider: () => Object.fromEntries((['prices', 'opinions', 'weather', 'places', 'search'] as const).map((cap) =>
      [cap, async (a) => ({ rows: (await needs.get(cap === 'opinions' ? `${cap}:${a.source}` : cap)) ?? [] })])),
  });
  const lobby = d.makeLobby((m) => {
    if (m.t === 'tool.knock') knocked.set(m.toolId, m.capability);
    else if (m.t === 'tool.leave') {
      knocked.delete(m.toolId); unbound.delete(m.toolId);
      // привязанный с успешным run остаётся хостом плитки (SPEC §5.7); blocked/failed/kicked — уходит
      if (bound.delete(m.toolId) && m.badge.endsWith('done')) return;
    }
    send(m);
    if (trackTool(m)) board();
  });

  async function chatReceived(query: string): Promise<void> {
    if (ended()) return;
    if (busy) { // очередь из одного (§5.1)
      if (queued === undefined) chat('Queued: will handle after the current request');
      queued = query;
      return;
    }
    if (requests >= (d.maxRequests ?? 8)) return end('limit');
    requests++;
    tokensBase = d.llmTokens?.() ?? 0;
    busy = true;
    state = 'planning';
    try {
      const plan = await d.plan(query, [...names.values()]);
      if (!plan || plan.domain === 'other') return chat("Sorry, I didn't get that — please rephrase");
      const patch = plan.mode === 'patch';
      if (!patch) { host.newProgram(); needs.clear(); spoken.clear(); }
      state = 'knocking';
      board(`${plan.needs.length} tools waiting in the lobby`);
      const first = new Promise<void>((r) => { admitted = r; });
      const settled = plan.needs.map((n) => {
        const p = lobby.need(n.capability, n.args, n.discover, query).catch(() => null);
        needs.set(n.capability === 'opinions' ? `opinions:${(n.args as CapabilityArgs['opinions']).source}` : n.capability, p);
        return p;
      });
      let timer: ReturnType<typeof setTimeout> | undefined;
      await Promise.race([first, Promise.all(settled), new Promise((r) => { timer = setTimeout(r, d.admitWaitMs ?? 8000); })]);
      clearTimeout(timer);
      if (ended()) return;
      state = 'generating';
      board('streaming UI…');
      if (patch) host.beginPatch();
      try {
        for await (const c of d.generate({ query, plan, program: host.program, patch })) { if (dead) break; host.push(c); }
      } finally { host.end(); tryBind(); }
    } catch {
      chat('Something went wrong, please try again');
    } finally {
      busy = false;
      if (!ended()) { state = 'live'; board('ready'); }
      const q = queued;
      queued = undefined;
      if (q) void chatReceived(q);
    }
  }

  return {
    get state() { return state; },
    end,
    /** TTS — отдельная строка ledger без стука (§5.9, R-14): цену сообщает голос (onCost). */
    ledger(label: string, costUsd: number): void {
      if (dead || ended()) return;
      rows.set(`tts:${++ttsRows}`, { tool: label, capability: 'tts', state: 'done', priceUsd: costUsd, costUsd });
      board();
    },
    /** Конец сессии: таймеры стоят, события и вывод игнорируются, generate обрывается. */
    dispose(): void { dead = true; clearTimeout(goneTimer); clearTimeout(boardTimer); },
    /** Движок подключился и получил session.init: начальная плитка оператора (от неё движок шлёт engine.ready). */
    connected(): void { if (!dead && !ended()) board(); },
    /** События Body → Brain (§5.8). */
    async onEvent(e: BodyToBrain): Promise<void> {
      if (dead || ended()) return;
      switch (e.t) {
        case 'engine.ready': board(); break; // начальная плитка (и после повторного init движка)
        case 'human.joined': humans.add(e.participantId); clearTimeout(goneTimer); break;
        case 'human.left':
          humans.delete(e.participantId);
          if (humans.size === 0) {
            clearTimeout(goneTimer);
            goneTimer = setTimeout(() => end('human left'), d.humanGoneMs ?? 60_000);
          }
          break;
        case 'chat.received': { // приватное «on»/«off» без action — движок (ADR-0008)
          const q = e.toKey ? host.action?.(e.toKey) : e.text;
          if (q) await chatReceived(q);
          break;
        }
        case 'reaction': { // 🔥 → action VerdictBanner (AC-28)
          const q = e.emoji === '🔥' ? host.action?.() : undefined;
          if (q) await chatReceived(q);
          break;
        }
        case 'lobby.admitted':
          admitted();
          if (knocked.has(e.toolId)) {
            const transit = unbound.size; // уже ждущие хост-плитку; «транзитных ≤ 1» (§5.7)
            unbound.add(e.toolId); tryBind();
            if (unbound.has(e.toolId) && transit > 0) {
              unbound.delete(e.toolId); // хоста нет, транзитный уже в комнате: уходит сразу, run идёт
              send({ t: 'tool.leave', toolId: e.toolId, badge: 'no host · running' });
            }
          }
          await lobby.admit(e.toolId);
          break;
        case 'lobby.denied': await lobby.deny(e.toolId, !e.by); break;
        case 'tile.muted':
          if (e.key === SWITCHBOARD) { d.setZeroOnly?.(e.muted); board(); } // режим на плитке — сразу, и после unmute (ADR-0008)
          else if (e.key) local(() => { host.mute(e.key!, e.muted); if (e.muted) send({ t: 'speak.stop', key: e.key! }); });
          break;
        case 'tile.kicked':
          if (e.toolId) await lobby.kick(e.toolId);
          if (e.key === SWITCHBOARD) boardTimer = setTimeout(() => chat('the accountant always comes back'), 2000); // оператора перезаводит движок
          else if (e.key) local(() => host.kick(e.key!));
          break;
        case 'poll.answered': local(() => host.answerPoll(e.pollKey, e.option)); break;
      }
    },
  };
}
