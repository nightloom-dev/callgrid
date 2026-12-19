// TTS через Monid (SPEC §5.9): кандидат — самый дешёвый PER_CALL/PER_UNIT не в outage, выбирается раз на сессию (R-14).
import { estimatePrice } from './client.ts';
import type { Inspect, Monid } from './client.ts';

export type SynthResult = { audio?: Uint8Array; mime?: string; costUsd: number; label: string };

export function createSynth(m: Monid, f: typeof fetch = fetch) {
  let pick: Promise<Inspect | undefined> | undefined;
  let seq = 0;
  const choose = async () => {
    const best = (await m.discover('text to speech'))
      .filter((i) => i.metrics?.status !== 'outage' && (i.price.type === 'PER_UNIT' || i.price.type === 'PER_CALL'))
      .sort((a, b) => estimatePrice(a.price) - estimatePrice(b.price))[0];
    return best && m.inspect(best.provider, best.endpoint);
  };
  return async (text: string, signal?: AbortSignal): Promise<SynthResult | null> => {
    pick ??= choose();
    const c = await pick.catch((e) => { pick = undefined; throw e; });
    if (!c || signal?.aborted) return null;
    const r = await m.run({ provider: c.provider, endpoint: c.endpoint, input: { body: { text } },
      maxCost: estimatePrice(c.price, 1, text.length) * 2, idempotencyKey: `tts-${++seq}-${text}` });
    const label = `🔊 ${c.providerName ?? c.provider}`;
    if (r.state !== 'ok') return { costUsd: r.costUsd, label }; // пустой run тарифицируется (R-14)
    const out = r.output as string | { audioBase64?: string; audioUrl?: string; mime?: string } | undefined;
    const o = typeof out === 'string' ? { audioBase64: out } : (out ?? {});
    // run уже оплачен: сбой скачивания ссылки — результат без аудио, цена не теряется
    const audio = o.audioBase64 ? Buffer.from(o.audioBase64, 'base64')
      : o.audioUrl ? await f(o.audioUrl, { signal }).then(async (x) => Buffer.from(await x.arrayBuffer())).catch(() => undefined) : undefined;
    return { audio, mime: o.mime ?? 'audio/mpeg', costUsd: r.costUsd, label };
  };
}
