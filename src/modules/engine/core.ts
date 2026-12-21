// Engine core: protocol WS client, tiles → canvas → Jitsi view bots, mirror without Jitsi.
// Browser code without Jitsi globals: bot join is passed in (`join`) so the core can be tested without Jitsi.
import { parseBrainToBody } from '../../contracts/index.ts';
import type { BodyToBrain, BrainToBody } from '../../contracts/index.ts';
import type { TileRenderer } from '../../contracts/ports.ts';
import type { TileSpec } from '../../contracts/tiles.ts';
import type { Voice } from './audio.ts';

type Init = Extract<BrainToBody, { t: 'session.init' }>;
const KICK_LEAVE_MS = 2000; // fallback deadline: a kicked bot's leave is heavy and synchronous, it runs after the frame with brain's response, not inside its window
const TRIGGER_TTL_MS = 5000; // Mute/Kick not followed by upsert/remove must not inflate the next touch() measurement
/** Start of the "event → frame" measurement: trigger if fresh, otherwise now. */
export const eventStart = (trigger: number, now: number): number => (trigger && now - trigger <= TRIGGER_TTL_MS ? trigger : now);

export interface Bot {
  participantId: string;
  leave(): Promise<void>;
  onKicked(cb: (by: string) => void): void;
  /** Remote mute/unmute of the tile's audio track (not our own). */
  onMuted(cb: (muted: boolean, by: string) => void): void;
  /** Turn our own audio track back on (private "on", ADR-0008). */
  unmute?(): Promise<void> | void;
  /** Chat messages: public and private to the bot. */
  onChat?(cb: (text: string, from: string, priv: boolean) => void): void;
  say?(text: string): void;
  /** Participant name (tool.bind: the tool's bot becomes a tile). */
  rename?(name: string): void;
  /** Bot voice: speak plays into its audio track. */
  voice?: Voice;
  /** Native poll; no method or failure means the chat fallback. */
  createPoll?(p: { pollKey: string; question: string; options: string[] }): Promise<void>;
  /** Poll answer: `pollId` is our pollKey or someone else's (a human created the poll). */
  onPollAnswer?(cb: (pollId: string, option: string, by: string) => void): void;
  onReaction?(cb: (emoji: string, from: string) => void): void;
  /** Conference participants joining/leaving (everyone; bots are filtered in the core). */
  onParticipant?(cb: (joined: boolean, p: { participantId: string; name: string; moderator: boolean }) => void): void;
}
/** A real Deny by a human (ADR-0004): sends `lobby.denied{by}`; any other join error is a technical failure, without `by`. */
export class LobbyDenied extends Error {
  readonly by = 'moderator';
}

const GREETING = 'Type what you want to compare or plan — e.g. "Compare Sony WH-1000XM5, AirPods Max and Bose QC Ultra" or "Plan 3 days in Lisbon under $1,200". Admit or deny tools in the lobby. Mute a filter, kick a card.';
type Knock = Extract<BrainToBody, { t: 'tool.knock' }>;
export interface EngineDeps {
  url: string;
  sessionId: string;
  /** false means mirror: no bots are created, Jitsi is not touched. */
  join?: (a: { init: Init; spec: TileSpec; canvas: HTMLCanvasElement }) => Promise<Bot>;
  /** Tool bot knocks in the lobby: resolves on Admit, rejects on Deny. */
  knock?: (a: { init: Init; knock: Knock; canvas: HTMLCanvasElement }) => Promise<Bot>;
  /** Once per session.init before the first bot joins (loads lib-jitsi-meet). */
  prepare?: (init: Init) => Promise<void>;
  /** On session.end and stop(): release what bots don't own (untouched pool connections). */
  release?: () => void;
  container: HTMLElement;
  renderers: Partial<Record<TileSpec['kind'], TileRenderer<never>>>;
  exit?: { start(key: string, now: number): void; forget(key: string): void };
}

/** Admitted tool bot: its camera is drawn in the frame loop (a static canvas gives captureStream no frames). */
interface ToolBot { bot: Bot; canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; name: string; key: string; bound: boolean; target: { key?: string; toolId: string }; badge?: string }
interface Entry { spec: TileSpec; canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; dirty: boolean; exiting?: boolean; bot?: Promise<Bot | undefined>; voice?: Voice; talking?: boolean }

const FRAME_MS = 1000 / 15;
const RECONNECT_MS = [250, 500, 1000, 2000, 5000]; // delay before the n-th attempt, then the last one repeats
const BUFFER_MAX = 200; // events during an outage; older ones are dropped
const EXIT_MS = 650; // "👋" ≤ 600 ms + margin for the last frame

const REJOIN_MS = 2000;
const BADGE_MS = 1500; // result badge on the tool's camera before it leaves: ≤ 2 s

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
  const pending: string[] = []; // sends during a WS outage
  const send = (m: { t: BodyToBrain['t'] } & Record<string, unknown>): void => {
    const raw = JSON.stringify({ ...m, ts: Date.now() });
    if (ws.readyState === WebSocket.OPEN) ws.send(raw);
    else if (m.t === 'metrics') return; // at 1/s it would push important events out of the buffer
    else if (pending.push(raw) > BUFFER_MAX) pending.shift();
  };
  const tools = new Map<string, ToolBot>(); // admitted tool bots
  const rejoin = new Map<string, ReturnType<typeof setTimeout>>(); // operators waiting to rejoin
  let operatorReady = false;
  let prepared: Promise<void> | undefined;
  let latest: Init | undefined;
  const knocking = new Set<string>(); // knock sent, no answer yet
  // tokens are refreshed by a repeated session.init (JWT lives 15 min): use the latest
  const getInit = (): Promise<Init> | undefined => prepared?.then(() => latest!);
  let ended = false;
  const polls = new Map<string, string[]>(); // open polls: pollKey → options
  const kickLeaves = new Set<ReturnType<typeof setTimeout>>(); // deferred leaves of kicked bots: cleared on session.end/stop
  const clearKickLeaves = (): void => { kickLeaves.forEach(clearTimeout); kickLeaves.clear(); afterFrame.length = 0; };
  const afterFrame: Array<() => void> = []; // leaves of kicked bots: run right after the frame that showed brain's response
  const leaveKicked = (bot: Bot): void => {
    const go = (): void => { clearTimeout(h); kickLeaves.delete(h); const i = afterFrame.indexOf(go); if (i >= 0) afterFrame.splice(i, 1); void bot.leave().catch(() => undefined); };
    const h = setTimeout(go, KICK_LEAVE_MS);
    kickLeaves.add(h); afterFrame.push(go);
  };
  const ours = new Set<string>(); // names of our bots: not humans
  let frames = 0;
  let frameMs = 0; // longest frame in the last second
  let lastEvent = 0; // time of the last tile.upsert not yet shown in a frame
  let lastEventToFrameMs: number | undefined;
  let trigger = 0; // time of Mute/Kick from a bot: K4 measures up to the frame with brain's response, not just from its upsert
  const touch = (): void => { const now = performance.now(); lastEvent = eventStart(trigger, now); trigger = 0; };

  // bot events → protocol; public chat only from the operator, private chat from the addressed tile
  function wire(bot: Bot, target: { key: string } | { toolId: string }, publicChat: boolean, onKicked?: () => void): void {
    bot.onKicked((by) => { trigger = performance.now(); onKicked?.(); send({ t: 'tile.kicked', ...target, by }); leaveKicked(bot); });
    let muted = false; // whether the tile is muted by remote Mute
    bot.onMuted((m, by) => { muted = m; trigger = performance.now(); if (m) bot.voice?.stop(); send({ t: 'tile.muted', ...target, muted: m, by }); }); // Mute cuts speech off mid-word
    bot.onChat?.((text, from, priv) => {
      if (priv && text.trim().toLowerCase() === 'on') { // ADR-0008: "on" is not chat, it unmutes the tile
        if (!muted) return;
        muted = false; trigger = performance.now();
        void Promise.resolve(bot.unmute?.()).catch(() => undefined);
        send({ t: 'tile.muted', ...target, muted: false, by: from });
      } else if (priv) send({ t: 'chat.received', text, from, toKey: 'key' in target ? target.key : `tool:${target.toolId}` });
      else if (publicChat) {
        // an option word while a poll is open is an answer (chat fallback), not a planner query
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

  /** Answer → option of an open poll: by id (our pollKey), otherwise by matching text to an option (human's poll / chat). */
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
          // no native poll: the human creates it from the hint, and a word in chat also counts as an answer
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
    // Role tool is the tool's bot (U3b: tool.knock/lobby), only drawn here.
    if (d.join && spec.role !== 'tool') {
      e.bot = (getInit() ?? Promise.reject(new Error('tile.upsert before session.init')))
        .then((i) => d.join!({ init: i, spec, canvas }))
        .then((bot) => {
          if (entries.get(spec.key) !== e) { void bot.leave(); return undefined; } // tile was removed while the bot was joining
          e.voice = bot.voice;
          send({ t: 'bot.joined', key: spec.key, participantId: bot.participantId });
          if (spec.role === 'operator') { operatorReady = true; send({ t: 'engine.ready', sessionId: d.sessionId }); bot.say?.(GREETING); }
          wire(bot, { key: spec.key }, spec.role === 'operator', () => {
            drop(spec.key);
            if (spec.role !== 'operator') return;
            operatorReady = false;
            rejoin.set(spec.key, setTimeout(() => { rejoin.delete(spec.key); if (!ended) upsert(spec); }, REJOIN_MS)); // Kick Switchboard: the operator comes back
          });
          return bot;
        }, (err) => { console.error('bot join failed', spec.key, err); return undefined; });
    }
  }

  function remove(key: string): void {
    clearTimeout(rejoin.get(key)); rejoin.delete(key); // tile.remove cancels the rejoin after Kick
    const leaveBound = (): void => { for (const [id, t] of tools) if (t.bound && t.key === key) leaveTool(id); }; // the bound tile's bot leaves with it
    const e = entries.get(key);
    if (!e) { leaveBound(); return; }
    touch();
    d.exit?.start(key, Date.now());
    e.exiting = true; // keep drawing until the exit animation ends, whatever the renderer returns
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
    if (badge) { // show the badge, then leave; a repeated leave does not add timers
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
    const canvas = d.container.ownerDocument.createElement('canvas'); // price-tag camera; not needed in the DOM
    canvas.width = 640; canvas.height = 360;
    const rec = { canvas, ctx: canvas.getContext('2d')!, name: m.displayName, key: `tool:${m.toolId}`, bound: false, target: { toolId: m.toolId } };
    drawPrice(rec.ctx, m.displayName); // a frame exists as soon as the camera is published
    // the operator enables the lobby: no knocking before it joins
    const operator = Promise.all([...entries.values()].filter((e) => e.spec.role === 'operator').map((e) => e.bot));
    void (getInit() ?? Promise.reject(new Error('tool.knock before session.init')))
      .then(async (i) => {
        // operator did not join (lobby not enabled) → the tool bot would join without knocking: technical failure
        if ((await operator).some((b) => !b)) throw new Error('operator not in lobby mode');
        return d.knock!({ init: i, knock: m, canvas });
      })
      .then((bot) => {
        knocking.delete(m.toolId);
        tools.set(m.toolId, { ...rec, bot });
        send({ t: 'lobby.admitted', toolId: m.toolId });
        send({ t: 'bot.joined', toolId: m.toolId, participantId: bot.participantId });
        wire(bot, tools.get(m.toolId)!.target, false, () => tools.delete(m.toolId));
      }, (err) => { knocking.delete(m.toolId); send({ t: 'lobby.denied', toolId: m.toolId, ...(err instanceof LobbyDenied ? { by: err.by } : {}) }); }); // no by means failure (ADR-0004)
  }

  function bind(m: Extract<BrainToBody, { t: 'tool.bind' }>): void {
    const t = tools.get(m.toolId);
    if (!t) return;
    t.key = m.key; t.bound = true;
    t.target.key = m.key; // the bound bot's events carry both key and toolId (wire reads target when sending)
    rename(t);
    // one participant per key: the host tile's view bot gives way to the bound tool
    const e = entries.get(m.key);
    const view = e?.bot;
    if (e && view) {
      e.bot = undefined; e.voice = t.bot.voice; // the tile's voice and waveform now belong to the tool's bot
      void view.then(async (bot) => { if (!bot) return; await bot.leave(); send({ t: 'bot.left', key: m.key, participantId: bot.participantId }); }).catch(() => undefined);
    }
  }

  // voice of a key: the tile's view bot, or for a bound tile (view bot gone) the tool's bot
  function voiceOf(key: string): Promise<Voice | undefined> | undefined {
    const view = entries.get(key)?.bot;
    if (view) return view.then((b) => b?.voice);
    for (const t of tools.values()) if (t.bound && t.key === key) return Promise.resolve(t.bot.voice);
  }

  // participant name = displayName of the tile the bot is bound to; the tile may arrive after bind
  function rename(t: ToolBot): void {
    const name = t.bound ? entries.get(t.key)?.spec.displayName : undefined;
    if (name && name !== t.name) { t.name = name; t.bot.rename?.(name); }
  }

  function toolStatus(m: Extract<BrainToBody, { t: 'tool.status' }>): void {
    // tile tool:<id> and (after bind) the bound key's tile: the status is not lost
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
      // repeated init after a WS reconnect: bots and tiles stay alive, nothing is reloaded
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
      // 4000 'replaced': the server accepted another client for the session, don't kick it back
      if (!stopped && ev.code !== 4000) reconnect = setTimeout(connect, RECONNECT_MS[Math.min(attempt++, RECONNECT_MS.length - 1)]);
    };
  }
  connect();

  const frame = setInterval(() => {
    const now = Date.now();
    const t0 = performance.now();
    let drawn = 0;
    for (const e of entries.values()) {
      // FilterToggle waveform (tiles/toggle.ts) runs while the bot speaks and sound is audible in AnalyserNode
      const talk = e.voice !== undefined && e.voice.speaking() && e.voice.level() > 0.02;
      if (!e.dirty && !e.exiting && !talk && !e.talking) continue;
      e.talking = talk;
      const spec = e.spec.kind === 'FilterToggle' && talk ? { ...e.spec, props: { ...e.spec.props, speaking: true } } as TileSpec : e.spec;
      const r = d.renderers[spec.kind] as TileRenderer | undefined;
      // void = animating; false = static until the next upsert; no renderer = nothing to draw
      e.dirty = r ? r.draw(e.ctx, spec, now) !== false : false;
      drawn++;
    }
    // tool-bot cameras every tick: a static canvas gives captureStream no frames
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
