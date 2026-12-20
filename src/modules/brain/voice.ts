// Expert voice (SPEC §5.9, §6.4): TTS via Monid → in-memory cache → speak {audioUrl: /api/audio/<id>}.
// The candidate is picked once per session, without knocking in the Lobby (R-14); the cost is a separate ledger line (onCost).

import { randomUUID } from 'node:crypto';

/** Injection (implementation in monid/tts.ts, wiring in main.ts). */
export type Synth = (text: string, signal?: AbortSignal) =>
  Promise<{ audio?: Uint8Array; mime?: string; costUsd?: number; label?: string } | null>;

export type Speak = { type: 'speak'; key: string; audioUrl: string; text: string; durationMs: number };
export type Subtitle = { type: 'subtitle'; key: string; text: string };
type Clip = { bytes: Buffer; mime: string; durationMs: number };

const MAX_TEXT = 60, SHORT_TEXT = 50, MAX_MS = 3500;

/** Duration: WAV from the header; otherwise (mp3) an estimate at 128 kbit/s. */
export function durationMs(b: Buffer): number {
  if (b.toString('ascii', 0, 4) === 'RIFF' && b.length >= 44) return Math.round((b.readUInt32LE(40) / b.readUInt32LE(28)) * 1000);
  return Math.round((b.length * 8) / 128); // ponytail: 128 kbps instead of parsing mp3 frames
}

export function createVoice(o: { synth: Synth; onCost?: (c: { label: string; costUsd: number }) => void }) {
  const clips = new Map<string, Clip>(); // id → audio (served by /api/audio/<id>)
  const byText = new Map<string, string>(); // text → id (repeat cache)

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
    /** TTS failure → silent subtitle. Audio too long → 50 chars and one retry. */
    async speak(key: string, speech: string): Promise<Speak | Subtitle> {
      const sub: Subtitle = { type: 'subtitle', key, text: speech };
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
      } catch { /* TTS is not critical: subtitle */ }
      return sub;
    },
    /** GET /api/audio/:id */
    audio: (id: string) => clips.get(id),
  };
}
