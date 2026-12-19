// Ядро движка (SPEC §6.1): WS-клиент протокола, плитки → canvas → view-боты Jitsi, mirror без Jitsi.
// Браузерный код без глобалов Jitsi: вход бота приходит снаружи (`join`), чтобы ядро проверялось без Jitsi.
import { parseBrainToBody } from '../../contracts/index.ts';
import type { BodyToBrain, BrainToBody } from '../../contracts/index.ts';
import type { TileRenderer } from '../../contracts/ports.ts';
import type { TileSpec } from '../../contracts/tiles.ts';
import { drawGeneric } from './generic.ts';

type Init = Extract<BrainToBody, { t: 'session.init' }>;
export interface Bot { participantId: string; leave(): Promise<void>; onKicked(cb: (by: string) => void): void }
export interface EngineDeps {
  url: string;
  sessionId: string;
  /** false — mirror: боты не создаются, Jitsi не трогаем. */
  join?: (a: { init: Init; spec: TileSpec; canvas: HTMLCanvasElement }) => Promise<Bot>;
  /** Один раз на session.init до первого входа бота (загрузка lib-jitsi-meet). */
  prepare?: (init: Init) => Promise<void>;
  container: HTMLElement;
  renderers: Partial<Record<TileSpec['kind'], TileRenderer<never>>>;
  exit?: { start(key: string, now: number): void; forget(key: string): void };
}

interface Entry { spec: TileSpec; canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; bot?: Promise<Bot | undefined> }

const FRAME_MS = 1000 / 15;
const EXIT_MS = 650; // «👋» ≤ 600 мс (SPEC §6.3) + запас на последний кадр

export function startEngine(d: EngineDeps): () => void {
  const ws = new WebSocket(d.url);
  const entries = new Map<string, Entry>();
  const send = (m: { t: BodyToBrain['t'] } & Record<string, unknown>): void => {
    if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ ...m, ts: Date.now() }));
  };
  let init: Promise<Init> | undefined;
  let frames = 0;
  let lastEvent = 0; // момент последнего tile.upsert, ещё не показанного кадром
  let lastEventToFrameMs: number | undefined;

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
          bot.onKicked((by) => { drop(spec.key); send({ t: 'tile.kicked', key: spec.key, by }); });
          return bot;
        }, (err) => { console.error('bot join failed', spec.key, err); return undefined; });
    }
  }

  function remove(key: string): void {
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

  ws.onmessage = (ev) => {
    const p = parseBrainToBody(ev.data as string);
    if (!p.ok) { console.error('bad message', p.error); return; }
    const m = p.msg;
    if (m.t === 'session.init') {
      init = Promise.resolve(d.prepare?.(m)).then(() => m);
      if (!d.join) send({ t: 'engine.ready', sessionId: d.sessionId });
    } else if (m.t === 'tile.upsert') upsert(m.tile);
    else if (m.t === 'tile.remove') remove(m.key);
    else if (m.t === 'session.end') for (const k of [...entries.keys()]) remove(k);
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
