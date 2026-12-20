// Server entry: module wiring (ports in src/contracts/ports.ts, structural types in brain/session.ts).
// `npm run dev -- --fake-llm --fake-monid`: a session on recordings; `--replay <scenario>`: Body only, from a fixture.
import { createSession } from './modules/brain/session.ts';
import { createVoice } from './modules/brain/voice.ts';
import { llmFromEnv } from './modules/llm/fake.ts';
import { extractRows, mapArgs } from './modules/llm/extract.ts';
import { generateUi } from './modules/llm/ui.ts';
import { plan, warmPlanner } from './modules/llm/planner.ts';
import { monidFromEnv } from './modules/monid/fake.ts';
import { createLobby } from './modules/monid/lobby.ts';
import { createDaily, createSpend, limitsFromEnv } from './modules/monid/spend.ts';
import { createSynth } from './modules/monid/tts.ts';
import { createHost } from './modules/openui/host.ts';
import { library } from './modules/openui/library.ts';
import { buildSystemPrompt } from './modules/openui/prompt.ts';
import { createJitsiAuth, createLauncher, createPlaywrightHost } from './modules/launcher/index.ts';
import { bootstrap } from './modules/server/bootstrap.ts';
import { run } from './modules/server/cli.ts';
import { createSessions } from './modules/server/sessions.ts';
import type { Hub } from './modules/server/server.ts';
import type { LlmProvider } from './modules/llm/provider.ts';
import type { Monid } from './modules/monid/client.ts';

const TTS_EST_USD = 0.001; // margin over the actual cost (run-tts ≈ 0.0002): TTS goes through canSpend/hold like any run (§5.4)

export function brainFor(base: LlmProvider, monid: Monid, env: NodeJS.ProcessEnv = {}) {
  const limits = limitsFromEnv(env);
  const synth = createSynth(monid);
  const daily = createDaily(); // one daily counter per process
  const voices: ReturnType<typeof createVoice>[] = []; // ponytail: clips live until the process ends (as before); clean up on session.end if memory gets tight
  const create = (emit: Parameters<typeof createSession>[0]['emit']) => {
    const spend = createSpend(limits, daily);
    let llmTokens = 0; // this session's LLM tokens (Switchboard tile)
    const llm = { stream: (r: Parameters<LlmProvider['stream']>[0]) => base.stream({ ...r, onUsage: (n) => { llmTokens += n; r.onUsage?.(n); } }) };
    const call = () => { if (!spend.llmCall()) throw new Error('llm limit'); }; // failure → "Something went wrong" / failed lobby request
    const v = createVoice({ synth, onCost: (c) => { spend.settle(0, c.costUsd); session.ledger(c.label, c.costUsd); } });
    voices.push(v);
    const session = createSession({
    emit,
    // $0-only: the line goes out as a subtitle, no TTS call (AC-15)
    voice: { speak: async (key, text) => {
      if (!spend.ttsAllowed() || !spend.canSpend(TTS_EST_USD)) return { type: 'subtitle', key, text } as const;
      spend.hold(TTS_EST_USD);
      try { return await v.speak(key, text); } finally { spend.settle(TTS_EST_USD, 0); } // the actual price comes via onCost
    } },
    maxRequests: limits.maxPrompts,
    setZeroOnly: (on) => spend.setMuted(on), // Mute Switchboard → $0-only
    board: spend.board,
    llmTokens: () => llmTokens,
    plan: (q, names) => { call(); return plan(llm, q, names); },
    // brain doesn't know the admit status at generate time: all capabilities are pending
    generate: ({ query, plan: p, program, patch }) => { call(); return generateUi(llm, {
      system: buildSystemPrompt([...new Set(p.needs.map((n) => n.capability))], patch),
      query,
      plan: p,
      offered: p.needs.map((n) => ({ capability: n.capability, args: n.args, status: 'pending' as const })),
      current: patch ? program : undefined,
    }, 4000); },
    makeLobby: (send) => createLobby({
      monid, mapArgs: (a, sch) => { call(); return mapArgs(llm, a, sch); }, extractRows: (c, o, a, q) => { call(); return extractRows(llm, c, o, a, q); },
      emit: send, perRunMaxUsd: limits.perRunMaxUsd,
      canSpend: spend.canSpend, zeroOnly: () => spend.mode() === '$0-only', hold: spend.hold, settle: spend.settle,
    }),
    makeHost: (o) => createHost({ library, ...o }),
    });
    return session;
  };
  return { create, limits, audio: (id: string) => voices.reduce<ReturnType<ReturnType<typeof createVoice>['audio']>>((r, x) => r ?? x.audio(id), undefined) };
}

/** Server wiring; env is a parameter for the tests. */
export function wire(argv: string[], env: NodeJS.ProcessEnv, hub: () => Hub) {
  if (env.NODE_ENV === 'production' && (!env.JWT_APP_SECRET || env.JWT_APP_SECRET === 'change-me')) {
    throw new Error('JWT_APP_SECRET is not set or equals the default "change-me": not allowed in production');
  }
  const llm = llmFromEnv(argv, env);
  if (!argv.includes('--fake-llm')) void warmPlanner(llm); // e2e counts calls to the fake
  const { create, audio } = brainFor(llm, monidFromEnv(argv, env), env);
  const jitsiUrl = env.JITSI_URL || 'http://localhost:8000';
  const domain = env.JITSI_DOMAIN || new URL(jitsiUrl).host;
  const auth = createJitsiAuth({ appId: env.JWT_APP_ID || 'callgrid', secret: env.JWT_APP_SECRET || 'change-me', domain });
  const maxSessions = Number(env.MAX_SESSIONS || 2);
  const sessions = createSessions({
    makeBrain: (emit) => create(emit), send: (id, m) => hub().send(id, m),
    max: maxSessions, ttlMs: Number(env.SESSION_TTL_S || 600) * 1000,
  });
  // ENGINE_MODE=chromium: launcher on `/` + Chromium per session; otherwise manual (links to the console, see onStart).
  const host = env.ENGINE_MODE === 'chromium'
    ? createPlaywrightHost({ max: maxSessions, executablePath: env.CHROMIUM_PATH, onGone: (id) => sessions.end(id, 'engine gone') }) : undefined;
  const launcher = env.ENGINE_MODE === 'chromium' ? createLauncher({
    sessions, trustProxy: env.TRUST_PROXY === '1', auth, jitsiUrl, maxSessions,
    engineUrl: () => `http://localhost:${hub().port}`,
    host: host!,
  }) : undefined;
  return {
    handle: launcher?.handle,
    auth: sessions.auth,
    audio,
    onEvent: sessions.onEvent,
    onConnect(id: string) {
      const h = sessions.get(id);
      if (h) for (const m of bootstrap(h, auth, { domain, jitsiUrl })) hub().send(id, m);
      sessions.connect(id);
    },
    // ENGINE_MODE=manual (SPEC §6.5): no launcher, so the session is created at startup and the links are printed.
    onStart(h: Hub) {
      if (launcher) { void host?.warm().catch((e) => console.error('launcher: Chromium failed to start:', e)); console.log(`launcher: http://localhost:${h.port}/`); return; }
      const s = sessions.create({ ip: 'dev' });
      console.log(`engine: http://localhost:${h.port}/engine.html?session=${s.id}&token=${s.engineToken}`);
      console.log(`human:  ${jitsiUrl.replace(/\/$/, '')}/${s.room}?jwt=${auth.mint(s.room, 'human', 'You')}#config.prejoinConfig.enabled=false`);
    },
  };
}

const argv = process.argv.slice(2);
if (import.meta.main) await run(argv, argv.includes('--replay') ? undefined : (hub) => wire(argv, process.env, hub));
