// Session flow: chat → planner → knocks (lobby) → UI stream on the first Admit → host → tiles.
// Neighbour modules come in structurally (INV-6); src/main.ts wires them.
import type { TileProps } from '../../contracts/tiles.ts';
import type { BodyToBrain, BrainToBody, Capability, CapabilityArgs, Plan } from '../../contracts/index.ts';

type Out = BrainToBody extends infer M ? (M extends unknown ? Omit<M, 'ts'> : never) : never;
type Row = Record<string, unknown>;
type BoardRow = TileProps['MonidSwitchboard']['rows'][number];

export interface SessionDeps {
  /** Send to the engine (the session stamps ts; host has its own). */
  emit(m: BrainToBody): void;
  plan(query: string, tileNames: string[]): Promise<Plan | null>;
  /** Stream of the UI program (or a patch) for the request and plan. */
  generate(req: { query: string; plan: Plan; program: string; patch: boolean }): AsyncIterable<string>;
  makeLobby(emit: (m: Out) => void): {
    need(cap: Capability, args: CapabilityArgs[Capability], query: string, userQuery?: string): Promise<Row[] | null>;
    admit(toolId: string): Promise<void>;
    /** `failed`: a technical join failure (denied without by): no human decision, knock an alternative. */
    deny(toolId: string, failed?: boolean): void | Promise<void>;
    kick(toolId: string): Promise<void>;
  };
  makeHost(o: {
    emit(m: BrainToBody): void; toolProvider: () => Record<string, (args: Record<string, unknown>) => Promise<unknown>>;
    onTicker(lines: string[]): void;
  }): {
    push(chunk: string): void; end(): void; beginPatch(): void; newProgram(): void;
    /** Host tile of the capability → `tool.bind`; none free → undefined (the tool is transit). */
    bind(toolId: string, capability: string): string | undefined;
    kick(key: string): void; mute(key: string, muted: boolean): void; answerPoll(key: string, option: string): void;
    /** action of tile `key`; without key, the program's VerdictBanner. */
    action?(key?: string): string | undefined;
    readonly program: string;
  };
  /** Expert voice (brain/voice.ts); without it FilterToggle stays silent. */
  voice?: { speak(key: string, text: string): Promise<{ type: string; audioUrl?: string; durationMs?: number }> };
  admitWaitMs?: number; // fallback wait before streaming UI (default 8 s)
  /** Mute Switchboard → `$0-only` mode; main.ts wires it to spend (monid). */
  setZeroOnly?(on: boolean): void;
  /** Mode and spend for the Switchboard tile (monid/spend.board). */
  board?(): { mode: 'paid' | '$0-only'; capUsd: number; spentUsd: number };
  /** Accumulated LLM tokens of the session (plan, generate, lobby); "last action" is the delta since the request started. */
  llmTokens?(): number;
  humanGoneMs?: number; // the human left > 60 s ago
  maxRequests?: number; // 8
}

type SessionState = 'idle' | 'planning' | 'knocking' | 'generating' | 'live' | 'ended';

const SWITCHBOARD = 'switchboard';

export function createSession(d: SessionDeps) {
  let dead = false;
  const emit = (m: BrainToBody) => { if (!dead) d.emit(m); };
  const send = (m: Out) => emit({ ...m, ts: Date.now() } as BrainToBody);
  const chat = (text: string) => send({ t: 'chat.send', text });
  const needs = new Map<string, Promise<Row[] | null>>(); // capability[:source] → rows
  const names = new Map<string, string>(); // tile key → name (for the planner)
  const spoken = new Map<string, string>();
  let busy = false;
  let queued: string | undefined;
  let admitted: () => void = () => {};
  let boardTimer: ReturnType<typeof setTimeout> | undefined;
  let state: SessionState = 'idle';
  let requests = 0;
  const humans = new Set<string>();
  let goneTimer: ReturnType<typeof setTimeout> | undefined;
  const ended = () => state === 'ended'; // a separate function: TS doesn't narrow state through closures
  const end = (reason: string) => {
    if (state === 'ended') return;
    state = 'ended';
    clearTimeout(goneTimer);
    send({ t: 'session.end', reason });
    dead = true; // after session.end generate doesn't push to host and boardTimer doesn't fire
    clearTimeout(boardTimer);
  };
  // The session TTL is owned by server/sessions.ts (SESSION_TTL_S) alone; there is no timer here.

  const speak = (key: string, text: string) => void d.voice?.speak(key, text).then((s) => {
    if (s.type === 'speak') send({ t: 'speak', key, text, audioUrl: s.audioUrl!, durationMs: s.durationMs! });
  });
  const knocked = new Map<string, string>(); // toolId → capability, while the tool is alive
  const unbound = new Set<string>(); // admitted tools that don't have a host tile yet (it appears as the stream goes)
  const bound = new Set<string>(); // bound to a host tile: they live as long as the tile (outcome via tool.status); no tool.leave for them
  const tryBind = () => {
    for (const id of unbound) if (host.bind(id, knocked.get(id)!) !== undefined) { unbound.delete(id); bound.add(id); }
  };
  // The operator tile has a single owner, here: rows from lobby tool.*, ticker from host, pause status; the initial one goes out when the engine connects (`connected`, right after session.init): engine.ready won't arrive without the operator tile.
  const rows = new Map<string, BoardRow>();
  let ticker: string[] = [];
  let status = 'ready';
  let tokensBase = 0; // llmTokens() at the start of the last action; a local action (Mute/Kick/Poll) moves it → 0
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
      // a bound tool with a successful run stays the tile host; blocked/failed/kicked leaves
      if (bound.delete(m.toolId) && m.badge.endsWith('done')) return;
    }
    send(m);
    if (trackTool(m)) board();
  });

  async function chatReceived(query: string): Promise<void> {
    if (ended()) return;
    if (busy) { // a queue of one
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
      if (!plan || plan.domain === 'other') return chat('Try asking to compare products or plan a trip — e.g. "Compare Sony WH-1000XM5, AirPods Max and Bose QC Ultra" or "Plan 3 days in Lisbon under $1,200".');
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
    /** TTS is a separate ledger line without a knock: the voice reports the price (onCost). */
    ledger(label: string, costUsd: number): void {
      if (dead || ended()) return;
      rows.set(`tts:${++ttsRows}`, { tool: label, capability: 'tts', state: 'done', priceUsd: costUsd, costUsd });
      board();
    },
    /** Session end: timers stop, events and output are ignored, generate is aborted. */
    dispose(): void { dead = true; clearTimeout(goneTimer); clearTimeout(boardTimer); },
    /** The engine connected and got session.init: initial operator tile (the engine sends engine.ready after it). */
    connected(): void { if (!dead && !ended()) board(); },
    /** Body → Brain events. */
    async onEvent(e: BodyToBrain): Promise<void> {
      if (dead || ended()) return;
      switch (e.t) {
        case 'engine.ready': board(); break; // initial tile (also after an engine re-init)
        case 'human.joined': humans.add(e.participantId); clearTimeout(goneTimer); break;
        case 'human.left':
          humans.delete(e.participantId);
          if (humans.size === 0) {
            clearTimeout(goneTimer);
            goneTimer = setTimeout(() => end('human left'), d.humanGoneMs ?? 60_000);
          }
          break;
        case 'chat.received': { // private "on"/"off" without an action is handled by the engine (ADR-0008)
          const q = e.toKey ? host.action?.(e.toKey) : e.text;
          if (q) await chatReceived(q);
          break;
        }
        case 'reaction': { // 🔥 → action VerdictBanner
          const q = e.emoji === '🔥' ? host.action?.() : undefined;
          if (q) await chatReceived(q);
          break;
        }
        case 'lobby.admitted':
          admitted();
          if (knocked.has(e.toolId)) {
            const transit = unbound.size; // already waiting for a host tile; at most 1 in transit
            unbound.add(e.toolId); tryBind();
            if (unbound.has(e.toolId) && transit > 0) {
              unbound.delete(e.toolId); // no host and a transit tool is already in the room: leaves right away, the run continues
              send({ t: 'tool.leave', toolId: e.toolId, badge: 'no host · running' });
            }
          }
          await lobby.admit(e.toolId);
          break;
        case 'lobby.denied': await lobby.deny(e.toolId, !e.by); break;
        case 'tile.muted':
          if (e.key === SWITCHBOARD) { d.setZeroOnly?.(e.muted); board(); } // mode on the tile right away, and after unmute (ADR-0008)
          else if (e.key) local(() => { host.mute(e.key!, e.muted); if (e.muted) send({ t: 'speak.stop', key: e.key! }); });
          break;
        case 'tile.kicked':
          if (e.toolId) await lobby.kick(e.toolId);
          if (e.key === SWITCHBOARD) boardTimer = setTimeout(() => chat('the accountant always comes back'), 2000); // the engine restarts the operator
          else if (e.key) local(() => host.kick(e.key!));
          break;
        case 'poll.answered': local(() => host.answerPoll(e.pollKey, e.option)); break;
      }
    },
  };
}
