// Серверный вход: связывание модулей (порты — src/contracts/ports.ts, структурные типы — brain/session.ts).
// `npm run dev -- --fake-llm --fake-monid` — сессия на записях; `--replay <сценарий>` — только Body по фикстуре.
import { createSession } from './modules/brain/session.ts';
import { createVoice } from './modules/brain/voice.ts';
import { llmFromEnv } from './modules/llm/fake.ts';
import { extractRows, mapArgs } from './modules/llm/extract.ts';
import { generateUi } from './modules/llm/ui.ts';
import { plan, warmPlanner } from './modules/llm/planner.ts';
import { monidFromEnv } from './modules/monid/fake.ts';
import { createLobby } from './modules/monid/lobby.ts';
import { createDaily, createSpend, DEFAULT_LIMITS } from './modules/monid/spend.ts';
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

const SESSION_CAP_USD = Number(process.env.SESSION_CAP_USD ?? 0.03);
const PER_RUN_MAX_USD = Number(process.env.PER_RUN_MAX_USD ?? 0.01);

export function brainFor(llm: LlmProvider, monid: Monid) {
  const voice = createVoice({ synth: createSynth(monid), paid: true });
  const daily = createDaily(); // суточный счётчик общий на процесс
  const create = (emit: Parameters<typeof createSession>[0]['emit']) => {
    const spend = createSpend({ ...DEFAULT_LIMITS, sessionCapUsd: SESSION_CAP_USD, perRunMaxUsd: PER_RUN_MAX_USD }, daily);
    return createSession({
    emit,
    voice,
    setZeroOnly: (on) => spend.setMuted(on), // Mute Switchboard → $0-only
    board: spend.board,
    plan: (q, names) => plan(llm, q, names),
    // brain о статусе впуска не знает в момент generate — все способности pending
    generate: ({ query, plan: p, program, patch }) => generateUi(llm, {
      system: buildSystemPrompt([...new Set(p.needs.map((n) => n.capability))], patch),
      query,
      plan: p,
      offered: p.needs.map((n) => ({ capability: n.capability, args: n.args, status: 'pending' as const })),
      current: patch ? program : undefined,
    }, 4000),
    makeLobby: (send) => createLobby({
      monid, mapArgs: (a, sch) => mapArgs(llm, a, sch), extractRows: (c, o) => extractRows(llm, c, o), emit: send, perRunMaxUsd: PER_RUN_MAX_USD,
      canSpend: spend.canSpend, zeroOnly: () => spend.mode() === '$0-only', hold: spend.hold, settle: spend.settle,
    }),
    makeHost: (o) => createHost({ library, ...o }),
    });
  };
  return { create, voice };
}

/** Связывание сервера; env вынесен параметром ради теста. */
export function wire(argv: string[], env: NodeJS.ProcessEnv, hub: () => Hub) {
  if (env.NODE_ENV === 'production' && (!env.JWT_APP_SECRET || env.JWT_APP_SECRET === 'change-me')) {
    throw new Error('JWT_APP_SECRET не задан или равен дефолту «change-me»: в проде запрещено');
  }
  const llm = llmFromEnv(argv, env);
  if (!argv.includes('--fake-llm')) void warmPlanner(llm); // фейк считают e2e по вызовам
  const { create, voice } = brainFor(llm, monidFromEnv(argv, env));
  const jitsiUrl = env.JITSI_URL || 'http://localhost:8000';
  const domain = env.JITSI_DOMAIN || new URL(jitsiUrl).host;
  const auth = createJitsiAuth({ appId: env.JWT_APP_ID ?? 'callgrid', secret: env.JWT_APP_SECRET ?? 'change-me', domain });
  const maxSessions = Number(env.MAX_SESSIONS || 2);
  const sessions = createSessions({
    makeBrain: (emit) => create(emit), send: (id, m) => hub().send(id, m),
    max: maxSessions, ttlMs: Number(env.SESSION_TTL_S || 600) * 1000,
  });
  // ENGINE_MODE=chromium: лаунчер на `/` + Chromium на сессию; иначе — manual (ссылки в консоль, см. onStart).
  const host = env.ENGINE_MODE === 'chromium'
    ? createPlaywrightHost({ max: maxSessions, executablePath: env.CHROMIUM_PATH, onGone: (id) => sessions.end(id, 'engine gone') }) : undefined;
  const launcher = env.ENGINE_MODE === 'chromium' ? createLauncher({
    sessions, trustProxy: env.TRUST_PROXY === '1', auth, jitsiUrl, maxSessions, ttlMs: Number(env.SESSION_TTL_S || 600) * 1000,
    engineUrl: () => `http://localhost:${hub().port}`,
    host: host!,
  }) : undefined;
  return {
    handle: launcher?.handle,
    auth: sessions.auth,
    audio: voice.audio,
    onEvent: sessions.onEvent,
    onConnect(id: string) {
      const h = sessions.get(id);
      if (h) for (const m of bootstrap(h, auth, { domain, jitsiUrl, capUsd: SESSION_CAP_USD })) hub().send(id, m);
    },
    // ENGINE_MODE=manual (SPEC §6.5): без лаунчера сессию заводим на старте и печатаем ссылки.
    onStart(h: Hub) {
      if (launcher) { void host?.warm().catch((e) => console.error('launcher: Chromium не стартовал:', e)); console.log(`launcher: http://localhost:${h.port}/`); return; }
      const s = sessions.create({ ip: 'dev' });
      console.log(`engine: http://localhost:${h.port}/engine.html?session=${s.id}&token=${s.engineToken}`);
      console.log(`human:  ${jitsiUrl.replace(/\/$/, '')}/${s.room}?jwt=${auth.mint(s.room, 'human', 'You')}#config.prejoinConfig.enabled=false`);
    },
  };
}

const argv = process.argv.slice(2);
if (import.meta.main) await run(argv, argv.includes('--replay') ? undefined : (hub) => wire(argv, process.env, hub));
