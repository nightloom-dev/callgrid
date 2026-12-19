// Ядро движка (SPEC §6.1): WS-клиент протокола, плитки → canvas → view-боты Jitsi, mirror без Jitsi.
// Браузерный код без глобалов Jitsi: вход бота приходит снаружи (`join`), чтобы ядро проверялось без Jitsi.
import { parseBrainToBody } from '../../contracts/index.ts';
import type { BodyToBrain, BrainToBody } from '../../contracts/index.ts';
import type { TileRenderer } from '../../contracts/ports.ts';
import type { TileSpec } from '../../contracts/tiles.ts';
import { drawGeneric } from './generic.ts';

type Init = Extract<BrainToBody, { t: 'session.init' }>;
export interface Bot {
  participantId: string;
  leave(): Promise<void>;
  onKicked(cb: (by: string) => void): void;
  /** Remote mute/unmute аудиотрека плитки (не своё). */
  onMuted(cb: (muted: boolean, by: string) => void): void;
  /** Сообщения чата: публичные и приватные боту. */
  onChat?(cb: (text: string, from: string, priv: boolean) => void): void;
  say?(text: string): void;
}
/** Настоящий Deny человека (ADR-0004): уходит `lobby.denied{by}`; любая другая ошибка входа — технический сбой, без `by`. */
export class LobbyDenied extends Error {
  readonly by = 'moderator';
}

type Knock = Extract<BrainToBody, { t: 'tool.knock' }>;
export interface EngineDeps {
  url: string;
  sessionId: string;
  /** false — mirror: боты не создаются, Jitsi не трогаем. */
  join?: (a: { init: Init; spec: TileSpec; canvas: HTMLCanvasElement }) => Promise<Bot>;
  /** Стук tool-бота в лобби: резолвится при Admit, отклоняется при Deny. */
  knock?: (a: { init: Init; knock: Knock; canvas: HTMLCanvasElement }) => Promise<Bot>;
  /** Один раз на session.init до первого входа бота (загрузка lib-jitsi-meet). */
  prepare?: (init: Init) => Promise<void>;
  container: HTMLElement;
  renderers: Partial<Record<TileSpec['kind'], TileRenderer<never>>>;
  exit?: { start(key: string, now: number): void; forget(key: string): void };
}

interface Entry { spec: TileSpec; canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; bot?: Promise<Bot | undefined> }

const FRAME_MS = 1000 / 15;
const EXIT_MS = 650; // «👋» ≤ 600 мс (SPEC §6.3) + запас на последний кадр

const REJOIN_MS = 2000;

export function startEngine(d: EngineDeps): () => void {
  const ws = new WebSocket(d.url);
  const entries = new Map<string, Entry>();
  const send = (m: { t: BodyToBrain['t'] } & Record<string, unknown>): void => {
    if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ ...m, ts: Date.now() }));
  };
  const tools = new Map<string, Bot>(); // впущенные tool-боты
  const rejoin = new Map<string, ReturnType<typeof setTimeout>>(); // ждущие перезахода операторы
  let init: Promise<Init> | undefined;
  let ended = false;
  let frames = 0;
  let lastEvent = 0; // момент последнего tile.upsert, ещё не показанного кадром
  let lastEventToFrameMs: number | undefined;

  // события бота → протокол; chat публичный — только от оператора, приватный — от плитки-адресата
  function wire(bot: Bot, target: { key: string } | { toolId: string }, publicChat: boolean, onKicked?: () => void): void {
    bot.onKicked((by) => { onKicked?.(); void bot.leave().catch(() => undefined); send({ t: 'tile.kicked', ...target, by }); });
    bot.onMuted((muted, by) => send({ t: 'tile.muted', ...target, muted, by }));
    bot.onChat?.((text, from, priv) => {
      if (priv) send({ t: 'chat.received', text, from, toKey: 'key' in target ? target.key : `tool:${target.toolId}` });
      else if (publicChat) send({ t: 'chat.received', text, from });
    });
  }

  function drop(key: string): void {
    const e = entries.get(key);
    if (!e) return;
    entries.delete(key);
    e.canvas.remove();
    d.exit?.forget(key);
  }

  function upsert(spec: TileSpec): void {
    lastEvent = performance.now();
    const old = entries.get(spec.key);
    if (old) { old.spec = spec; return; }
    const canvas = d.container.ownerDocument.createElement('canvas');
    canvas.width = 640; canvas.height = 360; canvas.dataset.key = spec.key;
    canvas.style.order = String(spec.order);
    d.container.append(canvas);
    const e: Entry = { spec, canvas, ctx: canvas.getContext('2d')! };
    entries.set(spec.key, e);
    // Роль tool — бот инструмента (U3b: tool.knock/lobby), здесь только рисуется.
    if (d.join && spec.role !== 'tool') {
      e.bot = (init ?? Promise.reject(new Error('tile.upsert before session.init')))
        .then((i) => d.join!({ init: i, spec, canvas }))
        .then((bot) => {
          if (entries.get(spec.key) !== e) { void bot.leave(); return undefined; } // плитку убрали, пока бот входил
          send({ t: 'bot.joined', key: spec.key, participantId: bot.participantId });
          if (spec.role === 'operator') send({ t: 'engine.ready', sessionId: d.sessionId });
          wire(bot, { key: spec.key }, spec.role === 'operator', () => {
            drop(spec.key);
            if (spec.role === 'operator') rejoin.set(spec.key, setTimeout(() => { rejoin.delete(spec.key); if (!ended) upsert(spec); }, REJOIN_MS)); // §5.8: Kick Switchboard — оператор возвращается
          });
          return bot;
        }, (err) => { console.error('bot join failed', spec.key, err); return undefined; });
    }
  }

  function remove(key: string): void {
    clearTimeout(rejoin.get(key)); rejoin.delete(key); // tile.remove отменяет перезаход после Kick
    const e = entries.get(key);
    if (!e) return;
    d.exit?.start(key, Date.now());
    setTimeout(() => {
      if (entries.get(key) !== e) return;
      drop(key);
      void e.bot?.then(async (bot) => {
        if (!bot) return;
        await bot.leave();
        send({ t: 'bot.left', key, participantId: bot.participantId });
      });
    }, EXIT_MS);
  }

  function knock(m: Knock): void {
    if (!d.knock || tools.has(m.toolId)) return;
    const canvas = d.container.ownerDocument.createElement('canvas'); // камера-ценник; в DOM не нужна
    canvas.width = 640; canvas.height = 360;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#111'; ctx.fillRect(0, 0, 640, 360);
    ctx.fillStyle = '#fff'; ctx.font = '36px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(m.displayName, 320, 190);
    // лобби включает оператор: до его входа не стучимся
    const operator = Promise.all([...entries.values()].filter((e) => e.spec.role === 'operator').map((e) => e.bot));
    void (init ?? Promise.reject(new Error('tool.knock before session.init')))
      .then(async (i) => {
        // оператор не вошёл (не включил лобби) → tool-бот вошёл бы без стука: технический сбой
        if ((await operator).some((b) => !b)) throw new Error('operator not in lobby mode');
        return d.knock!({ init: i, knock: m, canvas });
      })
      .then((bot) => {
        tools.set(m.toolId, bot);
        send({ t: 'lobby.admitted', toolId: m.toolId });
        send({ t: 'bot.joined', toolId: m.toolId, participantId: bot.participantId });
        wire(bot, { toolId: m.toolId }, false, () => tools.delete(m.toolId));
      }, (err) => send({ t: 'lobby.denied', toolId: m.toolId, ...(err instanceof LobbyDenied ? { by: err.by } : {}) })); // без by — сбой (ADR-0004)
  }

  ws.onmessage = (ev) => {
    const p = parseBrainToBody(ev.data as string);
    if (!p.ok) { console.error('bad message', p.error); return; }
    const m = p.msg;
    if (m.t === 'session.init') {
      init = Promise.resolve(d.prepare?.(m)).then(() => m);
      if (!d.join) send({ t: 'engine.ready', sessionId: d.sessionId });
    } else if (m.t === 'tile.upsert') upsert(m.tile);
    else if (m.t === 'tile.remove') remove(m.key);
    else if (m.t === 'tool.knock') knock(m);
    else if (m.t === 'chat.send') { for (const e of entries.values()) if (e.spec.role === 'operator') void e.bot?.then((b) => b?.say?.(m.text)); }
    else if (m.t === 'session.end') {
      ended = true;
      for (const k of [...entries.keys()]) remove(k);
      for (const b of tools.values()) void b.leave();
      tools.clear();
    }
  };

  const frame = setInterval(() => {
    const now = Date.now();
    for (const e of entries.values()) {
      const r = d.renderers[e.spec.kind] as TileRenderer | undefined;
      if (r) r.draw(e.ctx, e.spec, now); else drawGeneric(e.ctx, e.spec);
    }
    frames++;
    if (lastEvent) { lastEventToFrameMs = performance.now() - lastEvent; lastEvent = 0; }
  }, FRAME_MS);
  const metrics = setInterval(() => {
    send({ t: 'metrics', fps: frames, ...(lastEventToFrameMs === undefined ? {} : { lastEventToFrameMs }) });
    frames = 0; lastEventToFrameMs = undefined;
  }, 1000);

  return () => { clearInterval(frame); clearInterval(metrics); ws.close(); };
}
