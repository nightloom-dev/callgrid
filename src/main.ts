// Серверный вход: связывание модулей (порты — src/contracts/ports.ts, структурные типы — brain/session.ts).
// `npm run dev -- --fake-llm --fake-monid` — сессия на записях; `--replay <сценарий>` — только Body по фикстуре.
import { createSession } from './modules/brain/session.ts';
import { createVoice } from './modules/brain/voice.ts';
import { llmFromEnv } from './modules/llm/fake.ts';
import { plan } from './modules/llm/planner.ts';
import { monidFromEnv } from './modules/monid/fake.ts';
import { createLobby } from './modules/monid/lobby.ts';
import { createSynth } from './modules/monid/tts.ts';
import { createHost } from './modules/openui/host.ts';
import { library } from './modules/openui/library.ts';
import { buildSystemPrompt } from './modules/openui/prompt.ts';
import { run } from './modules/server/cli.ts';
import type { LlmProvider } from './modules/llm/provider.ts';
import type { Monid } from './modules/monid/client.ts';

const SESSION_CAP_USD = Number(process.env.SESSION_CAP_USD ?? 0.03);
const PER_RUN_MAX_USD = Number(process.env.PER_RUN_MAX_USD ?? 0.01);

/** LLM-вызов со structured output для lobby: стрим → JSON. */
const json = (llm: LlmProvider) => async (system: string, user: string, schema: object) => {
  let text = '';
  for await (const c of llm.stream({ system, user, schema })) text += c;
  return JSON.parse(text);
};

export function brainFor(llm: LlmProvider, monid: Monid) {
  const voice = createVoice({ synth: createSynth(monid), paid: true });
  const create = (emit: Parameters<typeof createSession>[0]['emit']) => createSession({
    emit,
    voice,
    plan: (q, names) => plan(llm, q, names),
    generate: ({ query, plan: p, program, patch }) => llm.stream({
      system: buildSystemPrompt([...new Set(p.needs.map((n) => n.capability))], patch),
      user: `${query}\nПлан: ${JSON.stringify(p)}${patch ? `\nТекущая программа:\n${program}` : ''}`,
      model: process.env.LLM_MODEL_UI,
      maxTokens: 4000,
    }),
    makeLobby(send) {
      const lobby: ReturnType<typeof createLobby> = createLobby({
        monid, llm: json(llm), emit: send, perRunMaxUsd: PER_RUN_MAX_USD,
        canSpend: (est) => lobby.totalUsd() + est <= SESSION_CAP_USD,
      });
      return lobby;
    },
    makeHost: (o) => createHost({ library, ...o }),
  });
  return { create, voice };
}

const argv = process.argv.slice(2);
const fake = argv.includes('--fake-llm') || argv.includes('--fake-monid');
if (import.meta.main) await run(argv, fake ? (hub) => {
  const { create, voice } = brainFor(llmFromEnv(argv, process.env), monidFromEnv(argv, process.env));
  const sessions = new Map<string, ReturnType<typeof create>>();
  return {
    auth: () => true, // ponytail: dev на записях, токены не проверяем; прод — launcher выдаёт engineToken
    audio: voice.audio,
    onEvent(id, msg) {
      let s = sessions.get(id);
      if (!s) sessions.set(id, s = create((m) => hub().send(id, m)));
      s.onEvent(msg).catch((err) => console.error(`session ${id}: onEvent`, err));
    },
  };
} : undefined);
