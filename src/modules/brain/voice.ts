// Голос эксперта (SPEC §5.9, §6.4): TTS через Monid → кэш в памяти → speak {audioUrl: /api/audio/<id>}.
// Кандидат выбирается раз на сессию, без стука в Lobby (R-14); стоимость — отдельной строкой в ledger (onCost).
import { estimatePrice } from '../monid/client.ts';
import type { Inspect, Monid } from '../monid/client.ts';

export type Speak = { type: 'speak'; key: string; audioUrl: string; text: string; durationMs: number };
export type Subtitle = { type: 'subtitle'; key: string; text: string };
export type Stop = { type: 'speak.stop'; key: string };
type Clip = { bytes: Buffer; mime: string; durationMs: number };

const MAX_TEXT = 60, SHORT_TEXT = 50, MAX_MS = 3500;

/** Длительность: WAV — по заголовку; иначе (mp3) — оценка по 128 кбит/с. */
export function durationMs(b: Buffer): number {
  if (b.toString('ascii', 0, 4) === 'RIFF' && b.length >= 44) return Math.round((b.readUInt32LE(40) / b.readUInt32LE(28)) * 1000);
  return Math.round((b.length * 8) / 128); // ponytail: 128 kbps вместо разбора кадров mp3
}

export function createVoice(o: {
  monid: Monid; paid: boolean; fetch?: typeof fetch;
  onCost?: (c: { label: string; costUsd: number }) => void;
}) {
  const f = o.fetch ?? fetch;
  const clips = new Map<string, Clip>(); // id → аудио (раздаёт /api/audio/<id>)
  const byText = new Map<string, string>(); // текст → id (кэш повторов)
  let tts: Promise<Inspect | undefined> | undefined;
  let seq = 0;

  const pick = async () => {
    const items = (await o.monid.discover('text to speech')).filter((i) =>
      i.metrics?.status !== 'outage' && (i.price.type === 'PER_UNIT' || i.price.type === 'PER_CALL'));
    const best = items.sort((a, b) => estimatePrice(a.price) - estimatePrice(b.price))[0];
    return best && o.monid.inspect(best.provider, best.endpoint);
  };

  const fetchClip = async (text: string): Promise<Clip | undefined> => {
    const c = await (tts ??= pick());
    if (!c) return;
    const r = await o.monid.run({ provider: c.provider, endpoint: c.endpoint, input: { body: { text } },
      maxCost: estimatePrice(c.price, 1, text.length) * 2, idempotencyKey: `tts-${++seq}-${text}` });
    if (r.costUsd) o.onCost?.({ label: `🔊 ${c.providerName ?? c.provider}`, costUsd: r.costUsd });
    if (r.state !== 'ok') return;
    const out = r.output as string | { audioBase64?: string; audioUrl?: string; mime?: string };
    const mime = typeof out === 'string' ? 'audio/mpeg' : (out.mime ?? 'audio/mpeg');
    const b64 = typeof out === 'string' ? out : out.audioBase64;
    const url = typeof out === 'string' ? undefined : out.audioUrl;
    const bytes = b64 ? Buffer.from(b64, 'base64') : url ? Buffer.from(await (await f(url)).arrayBuffer()) : undefined;
    return bytes && { bytes, mime, durationMs: durationMs(bytes) };
  };

  const store = (text: string, clip: Clip) => {
    const id = `a${clips.size + 1}`;
    clips.set(id, clip);
    byText.set(text, id);
    return id;
  };

  return {
    /** `$0-only` или сбой TTS → субтитр без звука. Слишком длинное аудио → 50 символов и один повтор. */
    async speak(key: string, speech: string): Promise<Speak | Subtitle> {
      const sub: Subtitle = { type: 'subtitle', key, text: speech };
      if (!o.paid) return sub;
      let text = speech.slice(0, MAX_TEXT);
      try {
        for (let attempt = 0; attempt < 2; attempt++) {
          let id = byText.get(text);
          if (!id) {
            const clip = await fetchClip(text);
            if (!clip) return sub;
            id = store(text, clip);
          }
          const { durationMs } = clips.get(id)!;
          if (durationMs <= MAX_MS || attempt) return { type: 'speak', key, audioUrl: `/api/audio/${id}`, text, durationMs };
          text = text.slice(0, SHORT_TEXT);
        }
      } catch { /* TTS не критичен: субтитр */ }
      return sub;
    },
    /** Mute / speak.stop: движок делает source.stop(); сервер шлёт сообщение. */
    stop: (key: string): Stop => ({ type: 'speak.stop', key }),
    /** GET /api/audio/:id */
    audio: (id: string) => clips.get(id),
  };
}
