// Голос эксперта (SPEC §5.9, §6.4): TTS через Monid → кэш в памяти → speak {audioUrl: /api/audio/<id>}.
// Кандидат выбирается раз на сессию, без стука в Lobby (R-14); стоимость — отдельной строкой в ledger (onCost).

import { randomUUID } from 'node:crypto';

/** Инъекция (реализация — monid/tts.ts, связывание в main.ts). */
export type Synth = (text: string, signal?: AbortSignal) =>
  Promise<{ audio?: Uint8Array; mime?: string; costUsd?: number; label?: string } | null>;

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

export function createVoice(o: { synth: Synth; paid: boolean; onCost?: (c: { label: string; costUsd: number }) => void }) {
  const clips = new Map<string, Clip>(); // id → аудио (раздаёт /api/audio/<id>)
  const byText = new Map<string, string>(); // текст → id (кэш повторов)

  const fetchClip = async (text: string): Promise<Clip | undefined> => {
    const r = await o.synth(text);
    if (!r) return;
    if (r.costUsd) o.onCost?.({ label: r.label ?? '🔊', costUsd: r.costUsd });
    if (!r.audio) return;
    const bytes = Buffer.from(r.audio);
    return { bytes, mime: r.mime ?? 'audio/mpeg', durationMs: durationMs(bytes) };
  };

  const store = (text: string, clip: Clip) => {
    const id = randomUUID();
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
