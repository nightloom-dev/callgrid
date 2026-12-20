// Ядро движка (SPEC §6.1): WS-клиент протокола, плитки → canvas → view-боты Jitsi, mirror без Jitsi.
// Браузерный код без глобалов Jitsi: вход бота приходит снаружи (`join`), чтобы ядро проверялось без Jitsi.
import { parseBrainToBody } from '../../contracts/index.ts';
import type { BodyToBrain, BrainToBody } from '../../contracts/index.ts';
import type { TileRenderer } from '../../contracts/ports.ts';
import type { TileSpec } from '../../contracts/tiles.ts';
import type { Voice } from './audio.ts';

type Init = Extract<BrainToBody, { t: 'session.init' }>;
const KICK_LEAVE_MS = 2000; // запасной срок: leave кикнутого бота тяжёлый и синхронный, идёт после кадра с ответом brain (AC-8), а не в его окне
const TRIGGER_TTL_MS = 5000; // Mute/Kick без последовавшего upsert/remove не должен завышать замер следующего touch()
/** Начало замера «событие → кадр»: trigger, если он свежий, иначе now. */
export const eventStart = (trigger: number, now: number): number => (trigger && now - trigger <= TRIGGER_TTL_MS ? trigger : now);

export interface Bot {
  participantId: string;
  leave(): Promise<void>;
  onKicked(cb: (by: string) => void): void;
  /** Remote mute/unmute аудиотрека плитки (не своё). */
  onMuted(cb: (muted: boolean, by: string) => void): void;
  /** Включить свой аудиотрек обратно (приватное «on», ADR-0008). */
  unmute?(): Promise<void> | void;
  /** Сообщения чата: публичные и приватные боту. */
  onChat?(cb: (text: string, from: string, priv: boolean) => void): void;
  say?(text: string): void;
  /** Имя участника (tool.bind: бот инструмента становится плиткой). */
  rename?(name: string): void;
  /** Голос бота (SPEC §6.4): speak играет в его аудиотрек. */
  voice?: Voice;
  /** Нативный опрос (R-10); нет метода или отказ — запасной план в чате. */
  createPoll?(p: { pollKey: string; question: string; options: string[] }): Promise<void>;
  /** Ответ на опрос: `pollId` — наш pollKey или чужой (опрос создал человек). */
  onPollAnswer?(cb: (pollId: string, option: string, by: string) => void): void;
  onReaction?(cb: (emoji: string, from: string) => void): void;
  /** Вход/выход участников конференции (всех, фильтр ботов — в ядре). */
  onParticipant?(cb: (joined: boolean, p: { participantId: string; name: string; moderator: boolean }) => void): void;
}
/** Настоящий Deny человека (ADR-0004): уходит `lobby.denied{by}`; любая другая ошибка входа — технический сбой, без `by`. */
export class LobbyDenied extends Error {
  readonly by = 'moderator';
}

const GREETING = 'Type what you want to compare or plan. Admit or deny tools in the lobby. Mute a filter, kick a card.';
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
  /** На session.end и при stop(): освободить то, что не принадлежит ботам (нетронутые соединения пула). */
  release?: () => void;
  container: HTMLElement;
  renderers: Partial<Record<TileSpec['kind'], TileRenderer<never>>>;
  exit?: { start(key: string, now: number): void; forget(key: string): void };
}

/** Впущенный tool-бот: камера рисуется в цикле кадра (статичный canvas captureStream кадров не даёт). */
interface ToolBot { bot: Bot; canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; name: string; key: string; bound: boolean; target: { key?: string; toolId: string }; badge?: string }
interface Entry { spec: TileSpec; canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; dirty: boolean; exiting?: boolean; bot?: Promise<Bot | undefined>; voice?: Voice; talking?: boolean }

const FRAME_MS = 1000 / 15;
const RECONNECT_MS = [250, 500, 1000, 2000, 5000]; // пауза перед n-й попыткой, дальше — последняя
const BUFFER_MAX = 200; // события за время обрыва; старее — теряем
const EXIT_MS = 650; // «👋» ≤ 600 мс (SPEC §6.3) + запас на последний кадр

const REJOIN_MS = 2000;
const BADGE_MS = 1500; // бейдж итога на камере инструмента до выхода: ≤ 2 с (SPEC §4.2)

function drawPrice(ctx: CanvasRenderingContext2D, name: string): void {
  ctx.fillStyle = '#111'; ctx.fillRect(0, 0, 640, 360);
  ctx.fillStyle = '#fff'; ctx.font = '36px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(name, 320, 190);
}

function drawBadge(ctx: CanvasRenderingContext2D, text: string): void {
  ctx.fillStyle = 'rgba(0,0,0,0.75)'; ctx.fillRect(0, 140, 640, 80);
  ctx.fillStyle = '#fff'; ctx.font = 'bold 40px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(text, 320, 195);
}

export function startEngine(d: EngineDeps): () => void {
  let ws: WebSocket;
  let stopped = false;
  let attempt = 0;
  let reconnect: ReturnType<typeof setTimeout> | undefined;
  const entries = new Map<string, Entry>();
  const pending: string[] = []; // отправка во время обрыва WS
  const send = (m: { t: BodyToBrain['t'] } & Record<string, unknown>): void => {
    const raw = JSON.stringify({ ...m, ts: Date.now() });
    if (ws.readyState === WebSocket.OPEN) ws.send(raw);
    else if (m.t === 'metrics') return; // 1/с вытеснила бы из буфера важные события
    else if (pending.push(raw) > BUFFER_MAX) pending.shift();
  };
  const tools = new Map<string, ToolBot>(); // впущенные tool-боты
  const rejoin = new Map<string, ReturnType<typeof setTimeout>>(); // ждущие перезахода операторы
  let operatorReady = false;
  let prepared: Promise<void> | undefined;
  let latest: Init | undefined;
  const knocking = new Set<string>(); // стук отправлен, ответа ещё нет
  // токены обновляются повторным session.init (JWT живёт 15 мин): берём последний
  const getInit = (): Promise<Init> | undefined => prepared?.then(() => latest!);
  let ended = false;
  const polls = new Map<string, string[]>(); // открытые опросы: pollKey → варианты
  const kickLeaves = new Set<ReturnType<typeof setTimeout>>(); // отложенные leave кикнутых: чистим на session.end/stop
  const clearKickLeaves = (): void => { kickLeaves.forEach(clearTimeout); kickLeaves.clear(); afterFrame.length = 0; };
  const afterFrame: Array<() => void> = []; // leave кикнутых: уходят сразу после кадра, показавшего ответ brain
  const leaveKicked = (bot: Bot): void => {
    const go = (): void => { clearTimeout(h); kickLeaves.delete(h); const i = afterFrame.indexOf(go); if (i >= 0) afterFrame.splice(i, 1); void bot.leave().catch(() => undefined); };
    const h = setTimeout(go, KICK_LEAVE_MS);
    kickLeaves.add(h); afterFrame.push(go);
  };
  const ours = new Set<string>(); // имена наших ботов: не люди (SPEC §6.2)
  let frames = 0;
  let frameMs = 0; // самый долгий кадр за секунду
  let lastEvent = 0; // момент последнего tile.upsert, ещё не показанного кадром
  let lastEventToFrameMs: number | undefined;
  let trigger = 0; // момент Mute/Kick от бота: K4 меряет до кадра с ответом brain, а не только с его upsert
  const touch = (): void => { const now = performance.now(); lastEvent = eventStart(trigger, now); trigger = 0; };

  // события бота → протокол; chat публичный — только от оператора, приватный — от плитки-адресата
  function wire(bot: Bot, target: { key: string } | { toolId: string }, publicChat: boolean, onKicked?: () => void): void {
    bot.onKicked((by) => { trigger = performance.now(); onKicked?.(); send({ t: 'tile.kicked', ...target, by }); leaveKicked(bot); });
    let muted = false; // выключена ли плитка remote Mute
    bot.onMuted((m, by) => { muted = m; trigger = performance.now(); if (m) bot.voice?.stop(); send({ t: 'tile.muted', ...target, muted: m, by }); }); // Mute обрывает речь на полуслове (§6.4)
    bot.onChat?.((text, from, priv) => {
      if (priv && text.trim().toLowerCase() === 'on') { // ADR-0008: «on» — не чат, а unmute плитки
        if (!muted) return;
        muted = false; trigger = performance.now();
        void Promise.resolve(bot.unmute?.()).catch(() => undefined);
        send({ t: 'tile.muted', ...target, muted: false, by: from });
      } else if (priv) send({ t: 'chat.received', text, from, toKey: 'key' in target ? target.key : `tool:${target.toolId}` });
      else if (publicChat) {
        // слово варианта при открытом опросе — ответ (запасной план R-10), а не запрос к planner
        const hit = answer(undefined, text);
        if (hit) send({ t: 'poll.answered', ...hit, by: from });
        else send({ t: 'chat.received', text, from });
      }
    });
    if (!publicChat) return;
    bot.onPollAnswer?.((id, option, by) => {
      const hit = answer(id, option);
      if (hit) send({ t: 'poll.answered', ...hit, by });
    });
    bot.onReaction?.((emoji, from) => send({ t: 'reaction', emoji, from }));
    bot.onParticipant?.((joined, p) => { if (!ours.has(p.name)) send({ t: joined ? 'human.joined' : 'human.left', ...p }); });
  }

  /** Ответ → вариант открытого опроса: по id (наш pollKey), иначе по совпадению текста с вариантом (опрос человека / чат). */
  function answer(id: string | undefined, text: string): { pollKey: string; option: string } | undefined {
    const t = text.trim().toLowerCase();
    for (const [pollKey, options] of id && polls.has(id) ? [[id, polls.get(id)!] as const] : polls) {
      const option = options.find((o) => o.toLowerCase() === t);
      if (option) return { pollKey, option };
    }
  }

  function openPoll(m: { pollKey: string; question: string; options: string[] }): void {
    polls.set(m.pollKey, m.options);
    for (const e of entries.values()) {
      if (e.spec.role !== 'operator') continue;
      void e.bot?.then(async (b) => {
        if (!b) return;
        try { await b.createPoll!(m); } catch {
          // нативного опроса нет: человек создаёт его сам по подсказке, ответом считаем и слово в чате
          b.say?.(`${m.question} Create a poll with options ${m.options.join(' / ')}, or just type one.`);
        }
      });
    }
  }

  function drop(key: string): void {
    const e = entries.get(key);
    if (!e) return;
    entries.delete(key);
    e.canvas.remove();
    d.exit?.forget(key);
  }

  function upsert(spec: TileSpec): void {
    touch();
    const old = entries.get(spec.key);
    if (old) { old.spec = spec; old.dirty = true; } else newEntry(spec);
    for (const t of tools.values()) if (t.key === spec.key) rename(t);
  }

  function newEntry(spec: TileSpec): void {
    const canvas = d.container.ownerDocument.createElement('canvas');
    canvas.width = 640; canvas.height = 360; canvas.dataset.key = spec.key;
    canvas.style.order = String(spec.order);
    d.container.append(canvas);
    ours.add(spec.displayName);
    const e: Entry = { spec, canvas, ctx: canvas.getContext('2d')!, dirty: true };
    entries.set(spec.key, e);
    // Роль tool — бот инструмента (U3b: tool.knock/lobby), здесь только рисуется.
    if (d.join && spec.role !== 'tool') {
      e.bot = (getInit() ?? Promise.reject(new Error('tile.upsert before session.init')))
        .then((i) => d.join!({ init: i, spec, canvas }))
        .then((bot) => {
          if (entries.get(spec.key) !== e) { void bot.leave(); return undefined; } // плитку убрали, пока бот входил
          e.voice = bot.voice;
          send({ t: 'bot.joined', key: spec.key, participantId: bot.participantId });
          if (spec.role === 'operator') { operatorReady = true; send({ t: 'engine.ready', sessionId: d.sessionId }); bot.say?.(GREETING); }
          wire(bot, { key: spec.key }, spec.role === 'operator', () => {
            drop(spec.key);
            if (spec.role !== 'operator') return;
            operatorReady = false;
            rejoin.set(spec.key, setTimeout(() => { rejoin.delete(spec.key); if (!ended) upsert(spec); }, REJOIN_MS)); // §5.8: Kick Switchboard — оператор возвращается
          });
          return bot;
        }, (err) => { console.error('bot join failed', spec.key, err); return undefined; });
    }
  }

  function remove(key: string): void {
    clearTimeout(rejoin.get(key)); rejoin.delete(key); // tile.remove отменяет перезаход после Kick
    const leaveBound = (): void => { for (const [id, t] of tools) if (t.bound && t.key === key) leaveTool(id); }; // бот привязанной плитки уходит вместе с ней
    const e = entries.get(key);
    if (!e) { leaveBound(); return; }
    touch();
    d.exit?.start(key, Date.now());
    e.exiting = true; // рисуем до конца анимации выхода, что бы ни вернул рендерер
    setTimeout(() => {
      if (entries.get(key) !== e) return;
      drop(key);
      leaveBound();
      void e.bot?.then(async (bot) => {
        if (!bot) return;
        await bot.leave();
        send({ t: 'bot.left', key, participantId: bot.participantId });
      });
    }, EXIT_MS);
  }

  function leaveTool(toolId: string, badge?: string): void {
    const t = tools.get(toolId);
    if (!t) return;
    if (badge) { // покажем бейдж, потом уйдём; повторный leave не множит таймеры
      if (t.badge) return;
      t.badge = badge;
      setTimeout(() => leaveTool(toolId), BADGE_MS);
      return;
    }
    tools.delete(toolId);
    void t.bot.leave().then(() => send({ t: 'bot.left', toolId, participantId: t.bot.participantId }), () => undefined);
  }

  function knock(m: Knock): void {
    if (!d.knock || tools.has(m.toolId) || knocking.has(m.toolId)) return;
    knocking.add(m.toolId);
    ours.add(m.displayName);
    const canvas = d.container.ownerDocument.createElement('canvas'); // камера-ценник; в DOM не нужна
    canvas.width = 640; canvas.height = 360;
    const rec = { canvas, ctx: canvas.getContext('2d')!, name: m.displayName, key: `tool:${m.toolId}`, bound: false, target: { toolId: m.toolId } };
    drawPrice(rec.ctx, m.displayName); // кадр есть уже при публикации камеры
    // лобби включает оператор: до его входа не стучимся
    const operator = Promise.all([...entries.values()].filter((e) => e.spec.role === 'operator').map((e) => e.bot));
    void (getInit() ?? Promise.reject(new Error('tool.knock before session.init')))
      .then(async (i) => {
        // оператор не вошёл (не включил лобби) → tool-бот вошёл бы без стука: технический сбой
        if ((await operator).some((b) => !b)) throw new Error('operator not in lobby mode');
        return d.knock!({ init: i, knock: m, canvas });
      })
      .then((bot) => {
        knocking.delete(m.toolId);
        tools.set(m.toolId, { ...rec, bot });
        send({ t: 'lobby.admitted', toolId: m.toolId });
        send({ t: 'bot.joined', toolId: m.toolId, participantId: bot.participantId });
        wire(bot, tools.get(m.toolId)!.target, false, () => tools.delete(m.toolId));
      }, (err) => { knocking.delete(m.toolId); send({ t: 'lobby.denied', toolId: m.toolId, ...(err instanceof LobbyDenied ? { by: err.by } : {}) }); }); // без by — сбой (ADR-0004)
  }

  function bind(m: Extract<BrainToBody, { t: 'tool.bind' }>): void {
    const t = tools.get(m.toolId);
    if (!t) return;
    t.key = m.key; t.bound = true;
    t.target.key = m.key; // события привязанного бота несут и key, и toolId (wire читает target при отправке)
    rename(t);
    // участник ключа один (R-13): view-бот хост-плитки уступает место привязанному инструменту
    const e = entries.get(m.key);
    const view = e?.bot;
    if (e && view) {
      e.bot = undefined; e.voice = t.bot.voice; // голос и волна плитки — теперь у бота инструмента
      void view.then(async (bot) => { if (!bot) return; await bot.leave(); send({ t: 'bot.left', key: m.key, participantId: bot.participantId }); }).catch(() => undefined);
    }
  }

  // голос ключа: view-бот плитки, а у привязанной (view-бот ушёл) — бот инструмента
  function voiceOf(key: string): Promise<Voice | undefined> | undefined {
    const view = entries.get(key)?.bot;
    if (view) return view.then((b) => b?.voice);
    for (const t of tools.values()) if (t.bound && t.key === key) return Promise.resolve(t.bot.voice);
  }

  // имя участника = displayName плитки, к которой привязан бот; плитка может прийти позже bind
  function rename(t: ToolBot): void {
    const name = t.bound ? entries.get(t.key)?.spec.displayName : undefined;
    if (name && name !== t.name) { t.name = name; t.bot.rename?.(name); }
  }

  function toolStatus(m: Extract<BrainToBody, { t: 'tool.status' }>): void {
    // плитка tool:<id> и (после bind) плитка привязанного ключа: статус не теряется
    for (const key of new Set([`tool:${m.toolId}`, tools.get(m.toolId)?.key])) {
      const e = key === undefined ? undefined : entries.get(key);
      if (!e || e.spec.kind !== 'Tool') continue;
      e.spec = { ...e.spec, props: { ...e.spec.props, state: m.state, ...(m.badge === undefined ? {} : { badge: m.badge }) } };
      touch();
    }
  }

  function onMessage(raw: string): void {
    const p = parseBrainToBody(raw);
    if (!p.ok) { console.error('bad message', p.error); return; }
    const m = p.msg;
    if (m.t === 'session.init') {
      // повторный init после переподключения WS: боты и плитки живут, заново ничего не грузим
      latest = m;
      prepared ??= Promise.resolve(d.prepare?.(m));
      if (!d.join || operatorReady) send({ t: 'engine.ready', sessionId: d.sessionId });
    } else if (m.t === 'tool.bind') bind(m);
    else if (m.t === 'tool.status') toolStatus(m);
    else if (m.t === 'tool.leave') leaveTool(m.toolId, m.badge);
    else if (m.t === 'speak') void voiceOf(m.key)?.then((v) => v?.speak(m.audioUrl)).catch((err) => console.error('speak failed', m.key, err));
    else if (m.t === 'speak.stop') void voiceOf(m.key)?.then((v) => v?.stop());
    else if (m.t === 'tile.upsert') upsert(m.tile);
    else if (m.t === 'tile.remove') remove(m.key);
    else if (m.t === 'tool.knock') knock(m);
    else if (m.t === 'poll.open') openPoll(m);
    else if (m.t === 'poll.close') polls.delete(m.pollKey);
    else if (m.t === 'chat.send') { for (const e of entries.values()) if (e.spec.role === 'operator') void e.bot?.then((b) => b?.say?.(m.text)); }
    else if (m.t === 'session.end') {
      ended = true;
      clearKickLeaves();
      for (const k of [...entries.keys()]) remove(k);
      for (const t of tools.values()) void t.bot.leave();
      tools.clear();
      d.release?.();
    }
  }

  function connect(): void {
    ws = new WebSocket(d.url);
    ws.onopen = () => { attempt = 0; for (const raw of pending.splice(0)) ws.send(raw); };
    ws.onmessage = (ev) => onMessage(ev.data as string);
    ws.onclose = (ev) => {
      // 4000 'replaced': сервер принял другого клиента сессии — не выбиваем его в ответ
      if (!stopped && ev.code !== 4000) reconnect = setTimeout(connect, RECONNECT_MS[Math.min(attempt++, RECONNECT_MS.length - 1)]);
    };
  }
  connect();

  const frame = setInterval(() => {
    const now = Date.now();
    const t0 = performance.now();
    let drawn = 0;
    for (const e of entries.values()) {
      // волна FilterToggle (tiles/toggle.ts) идёт, пока бот говорит и звук слышен в AnalyserNode (§6.4)
      const talk = e.voice !== undefined && e.voice.speaking() && e.voice.level() > 0.02;
      if (!e.dirty && !e.exiting && !talk && !e.talking) continue;
      e.talking = talk;
      const spec = e.spec.kind === 'FilterToggle' && talk ? { ...e.spec, props: { ...e.spec.props, speaking: true } } as TileSpec : e.spec;
      const r = d.renderers[spec.kind] as TileRenderer | undefined;
      // void = анимация идёт; false — статика до следующего upsert; нет рендерера — рисовать нечего
      e.dirty = r ? r.draw(e.ctx, spec, now) !== false : false;
      drawn++;
    }
    // камеры tool-ботов — каждый тик: статичный canvas captureStream кадров не даёт
    for (const t of tools.values()) {
      const spec = entries.get(t.key)?.spec;
      const r = spec && d.renderers[spec.kind] as TileRenderer | undefined;
      if (spec && r) r.draw(t.ctx, spec, now); else if (!spec) drawPrice(t.ctx, t.name);
      if (t.badge) drawBadge(t.ctx, t.badge);
    }
    if (drawn) { frameMs = Math.max(frameMs, performance.now() - t0); frames++; }
    if (lastEvent && drawn) { lastEventToFrameMs = performance.now() - lastEvent; lastEvent = 0; for (const go of afterFrame.slice()) setTimeout(go, 0); }
  }, FRAME_MS);
  const metrics = setInterval(() => {
    send({ t: 'metrics', fps: frames, frameMs, ...(lastEventToFrameMs === undefined ? {} : { lastEventToFrameMs }) });
    frames = 0; frameMs = 0; lastEventToFrameMs = undefined;
  }, 1000);

  return () => { stopped = true; clearTimeout(reconnect); clearInterval(frame); clearInterval(metrics); ws.close(); clearKickLeaves(); d.release?.(); };
}
