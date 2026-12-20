// --fake-monid (SPEC §4.4): responses from fixtures/monid, no network. Forbidden in production (R-19).
import { readdirSync, readFileSync } from 'node:fs';
import { createMonid } from './client.ts';
import type { DiscoverItem, Inspect, Monid, RunOutcome, RunResult } from './client.ts';

const DIR = new URL('../../../fixtures/monid/', import.meta.url);
const load = (prefix: string) =>
  readdirSync(DIR).filter((n) => n.startsWith(prefix)).sort()
    .map((n) => ({ name: n, j: JSON.parse(readFileSync(new URL(n, DIR), 'utf8')) }));

// download_link in the TTS recording is dead (sfs.monid.ai/redacted): replace it with a data: URL of tts-hello.mp3, which fetch in synth reads
function withLocalAudio(out: unknown): unknown {
  const a = (out as { audio?: { download_link?: string } } | null)?.audio;
  if (!a?.download_link) return out;
  const b64 = readFileSync(new URL('tts-hello.mp3', DIR)).toString('base64');
  return { ...(out as object), audio: { ...a, download_link: `data:audio/mpeg;base64,${b64}` } };
}

/** Scenario of the FIRST run (the primary tool); alternatives after failover follow the recordings (AC-14). */
export type FakeScenario = 'empty' | 'slow' | 'timeout';
const SLOW_MS = 15_000;

export function createFakeMonid(scenario?: FakeScenario): Monid {
  let first = true;
  const words = (s: string) => s.toLowerCase().match(/[a-z]+/g) ?? [];
  return {
    async discover(query, limit = 8) {
      const q = new Set(words(query));
      const score = (n: string) => words(n.replace(/^discover-/, '')).filter((w) => q.has(w)).length;
      const best = load('discover-').sort((a, b) => score(b.name) - score(a.name))[0];
      return (best?.j.results as DiscoverItem[]).slice(0, limit);
    },
    async inspect(provider, endpoint) {
      const hit = load('inspect-').find((f) => f.j.provider === provider && f.j.endpoint === endpoint);
      if (hit) return hit.j as Inspect;
      const item = load('discover-').flatMap((f) => f.j.results as DiscoverItem[])
        .find((i) => i.provider === provider && i.endpoint === endpoint);
      if (!item) throw new Error(`fake-monid: no fixture for ${provider}${endpoint}`);
      return item as Inspect;
    },
    async run({ provider, endpoint, maxCost, signal }) {
      const sc = first ? scenario : undefined;
      first = false;
      if (sc === 'timeout') return { state: 'timeout', costUsd: 0, ms: 12_000 };
      if (sc === 'slow') { // a "working" run: waits for Kick (abort) → stop is not billed, same as the client
        const stopped = await new Promise<boolean>((res) => {
          const t = setTimeout(() => res(false), SLOW_MS);
          signal?.addEventListener('abort', () => { clearTimeout(t); res(true); }, { once: true });
        });
        if (stopped) return { state: 'stopped', costUsd: 0, ms: 0 };
      }
      // several recordings per endpoint: ones with data first (happy path), empty ones as fallback; empty is the reverse
      const sorted = load('run-').filter((f) => f.j.provider === provider && f.j.endpoint === endpoint)
        .sort((a, b) => Number(!a.j.resultCount) - Number(!b.j.resultCount));
      const hit = sc === 'empty' ? sorted.at(-1) : sorted[0];
      if (!hit) throw new Error(`fake-monid: no run fixture for ${provider}${endpoint}`);
      const r = hit.j as RunResult;
      if ((r.cost?.value ?? 0) > maxCost) return { state: 'failed', costUsd: 0, ms: 0, error: 'MAX_COST_EXCEEDED' } satisfies RunOutcome;
      const empty = r.output == null || r.resultCount === 0;
      return { state: empty ? 'empty' : 'ok', costUsd: r.cost?.value ?? 0, ms: 0, output: withLocalAudio(r.output) };
    },
    async balance() {
      const j = load('wallet-')[0]!.j;
      return { balance: j.balance.value, held: j.held.value };
    },
  };
}

/** `--fake-monid` → fake; forbidden in production. */
export function monidFromEnv(argv: string[], env: Record<string, string | undefined>): Monid {
  if (argv.some((a) => a === '--fake-monid' || a.startsWith('--fake-monid='))) {
    if (env.NODE_ENV === 'production') throw new Error('--fake-monid is forbidden in production');
    const sc = argv.find((a) => a.startsWith('--fake-monid='))?.slice(13);
    if (sc && !['empty', 'slow', 'timeout'].includes(sc)) throw new Error(`--fake-monid=${sc}: expected empty|slow|timeout`);
    return createFakeMonid(sc as FakeScenario | undefined);
  }
  if (!env.MONID_API_KEY) throw new Error('MONID_API_KEY is not set');
  const t = Number(env.RUN_TIMEOUT_MS);
  return createMonid({ apiKey: env.MONID_API_KEY, runTimeoutMs: Number.isInteger(t) && t > 0 ? t : undefined }); // SPEC §9: 8 s by default
}
