// Поток сессии (SPEC §5.1, §5.8, §3.2): чат → planner → стуки (lobby) → по первому Admit UI-стрим → host → плитки.
// Модули-соседи сюда приходят структурно (INV-6); связывает их src/main.ts.
import type { BodyToBrain, BrainToBody, Capability, CapabilityArgs, Plan } from '../../contracts/index.ts';

type Out = BrainToBody extends infer M ? (M extends unknown ? Omit<M, 'ts'> : never) : never;
type Row = Record<string, unknown>;

export interface SessionDeps {
  /** Отправка в движок (ts проставляет сессия, у host — свой). */
  emit(m: BrainToBody): void;
  plan(query: string, tileNames: string[]): Promise<Plan | null>;
  /** Стрим программы UI (или патча) под запрос и план. */
  generate(req: { query: string; plan: Plan; program: string; patch: boolean }): AsyncIterable<string>;
  makeLobby(emit: (m: Out) => void): {
    need(cap: Capability, args: CapabilityArgs[Capability], query: string): Promise<Row[] | null>;
    admit(toolId: string): Promise<void>;
    /** `failed` — технический сбой входа (denied без by): без решения человека, стучим альтернативу. */
    deny(toolId: string, failed?: boolean): void | Promise<void>;
    kick(toolId: string): Promise<void>;
  };
  makeHost(o: { emit(m: BrainToBody): void; toolProvider: () => Record<string, (args: Record<string, unknown>) => Promise<unknown>> }): {
    push(chunk: string): void; end(): void; beginPatch(): void; newProgram(): void;
    kick(key: string): void; mute(key: string, muted: boolean): void; answerPoll(key: string, option: string): void;
    readonly program: string;
  };
  /** Голос эксперта (brain/voice.ts); без него FilterToggle молчит. */
  voice?: { speak(key: string, text: string): Promise<{ type: string; audioUrl?: string; durationMs?: number }> };
  admitWaitMs?: number; // «или через 8 с» (§3.2)
  /** Mute Switchboard → режим `$0-only` (§5.8); связывает main.ts со spend (monid). */
  setZeroOnly?(on: boolean): void;
  humanGoneMs?: number; // `human.left` дольше этого → session.end (§5.8, 60 с)
}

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
  let goneTimer: ReturnType<typeof setTimeout> | undefined;
  let boardTimer: ReturnType<typeof setTimeout> | undefined;
  const humans = new Set<string>();

  const speak = (key: string, text: string) => void d.voice?.speak(key, text).then((s) => {
    if (s.type === 'speak') send({ t: 'speak', key, text, audioUrl: s.audioUrl!, durationMs: s.durationMs! });
  });
  const host = d.makeHost({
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
  const lobby = d.makeLobby(send);

  async function chatReceived(query: string): Promise<void> {
    if (busy) { queued = query; return; } // очередь из одного (§5.1)
    busy = true;
    try {
      const plan = await d.plan(query, [...names.values()]);
      if (!plan || plan.domain === 'other') return chat('Не понял, переформулируйте');
      const patch = plan.mode === 'patch';
      if (!patch) { host.newProgram(); needs.clear(); spoken.clear(); }
      const first = new Promise<void>((r) => { admitted = r; });
      const settled = plan.needs.map((n) => {
        const p = lobby.need(n.capability, n.args, n.discover).catch(() => null);
        needs.set(n.capability === 'opinions' ? `opinions:${(n.args as CapabilityArgs['opinions']).source}` : n.capability, p);
        return p;
      });
      let timer: ReturnType<typeof setTimeout> | undefined;
      await Promise.race([first, Promise.all(settled), new Promise((r) => { timer = setTimeout(r, d.admitWaitMs ?? 8000); })]);
      clearTimeout(timer);
      if (patch) host.beginPatch();
      try {
        for await (const c of d.generate({ query, plan, program: host.program, patch })) { if (dead) break; host.push(c); }
      } finally { host.end(); }
    } catch {
      chat('Не получилось, попробуйте ещё раз');
    } finally {
      busy = false;
      const q = queued;
      queued = undefined;
      if (q) void chatReceived(q);
    }
  }

  return {
    /** Конец сессии: таймеры стоят, события и вывод игнорируются, generate обрывается. */
    dispose(): void { dead = true; clearTimeout(goneTimer); clearTimeout(boardTimer); },
    /** События Body → Brain (§5.8). */
    async onEvent(e: BodyToBrain): Promise<void> {
      if (dead) return;
      switch (e.t) {
        case 'chat.received': if (!e.toKey) await chatReceived(e.text); break;
        case 'lobby.admitted': admitted(); await lobby.admit(e.toolId); break;
        case 'lobby.denied': await lobby.deny(e.toolId, !e.by); break;
        case 'human.joined': humans.add(e.participantId); clearTimeout(goneTimer); break;
        case 'human.left':
          humans.delete(e.participantId);
          if (humans.size === 0) {
            clearTimeout(goneTimer);
            goneTimer = setTimeout(() => send({ t: 'session.end', reason: 'human left' }), d.humanGoneMs ?? 60_000);
          }
          break;
        case 'tile.muted':
          if (e.key === SWITCHBOARD) d.setZeroOnly?.(e.muted);
          else if (e.key) { host.mute(e.key, e.muted); if (e.muted) send({ t: 'speak.stop', key: e.key }); }
          break;
        case 'tile.kicked':
          if (e.toolId) await lobby.kick(e.toolId);
          else if (e.key === SWITCHBOARD) boardTimer = setTimeout(() => chat('the accountant always comes back'), 2000); // оператора перезаводит движок
          else if (e.key) host.kick(e.key);
          break;
        case 'poll.answered': host.answerPoll(e.pollKey, e.option); break;
      }
    },
  };
}
