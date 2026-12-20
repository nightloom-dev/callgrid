// TTS via Monid (SPEC §5.9, decision 0rt): a single provider, stepfun, no auto-selection. Format verified live (callgrid-kqg.13).
import { randomUUID } from 'node:crypto';
import { estimatePrice } from './client.ts';
import type { Inspect, Monid } from './client.ts';

export type SynthResult = { audio?: Uint8Array; mime?: string; costUsd: number; label: string };

const PROVIDER = 'stepfun';
const ENDPOINT = '/text-to-speech';
const MODEL = 'stepaudio-3-tts'; // cheapest matrix variant
const VOICE = 'magnetic-voiced-male'; // system voice from /voices
const MAX_CHARS = 1000; // maxLength of the input schema

type Output = { content_type?: string; audio?: { download_link?: string; content_type?: string } };

export function createSynth(m: Monid, f: typeof fetch = fetch) {
  let ins: Promise<Inspect> | undefined;
  let seq = 0;
  const prefix = randomUUID().slice(0, 8); // Monid remembers keys across processes
  return async (text: string, signal?: AbortSignal): Promise<SynthResult | null> => {
    ins ??= m.inspect(PROVIDER, ENDPOINT);
    const c = await ins.catch((e) => { ins = undefined; throw e; });
    if (signal?.aborted) return null;
    const input = text.slice(0, MAX_CHARS);
    const v = c.price.variants?.find((x) => x.when.model === MODEL)?.price;
    if (!v) return null; // no rate for the model: don't spend blind
    const estimate = estimatePrice(v, 1, input.length);
    const r = await m.run({ provider: PROVIDER, endpoint: ENDPOINT, input: { body: { model: MODEL, input, voice: VOICE } },
      maxCost: estimate * 2, idempotencyKey: `${prefix}-tts-${++seq}-${text}` });
    const label = `🔊 ${c.providerName ?? c.provider}`;
    if (r.state !== 'ok') return { costUsd: r.costUsd, label }; // an empty run is billed (R-14)
    const out = (r.output ?? {}) as Output;
    const link = out.audio?.download_link;
    // the run is already paid for: if downloading the link fails, return no audio but keep the price
    const audio = link ? await f(link, { signal }).then(async (x) => (x.ok ? Buffer.from(await x.arrayBuffer()) : undefined)).catch(() => undefined) : undefined;
    return { audio, mime: out.audio?.content_type ?? out.content_type ?? 'audio/mpeg', costUsd: r.costUsd, label };
  };
}
