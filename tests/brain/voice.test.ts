import { describe, expect, it, vi } from 'vitest';
import { createVoice, durationMs } from '../../src/modules/brain/voice.ts';
import type { Synth } from '../../src/modules/brain/voice.ts';

const wav = (ms: number) => {
  const b = Buffer.alloc(44 + 2 * ms); // 2 kHz, 8 bit
  b.write('RIFF'); b.writeUInt32LE(2000, 24); b.writeUInt32LE(2000, 28); b.writeUInt32LE(2 * ms, 40);
  return b;
};
const synthOf = (ms: number): Synth => vi.fn(async () => ({ audio: wav(ms), mime: 'audio/wav', costUsd: 0.0004, label: '🔊 voxfake' }));

describe('expert voice', () => {
  it('speak: 2–3 s audio is served by id, ledger row', async () => {
    const costs: unknown[] = [];
    const v = createVoice({ synth: synthOf(2500), onCost: (c) => costs.push(c) });
    const m = await v.speak('k1', 'Found three options');
    expect(m).toMatchObject({ type: 'speak', key: 'k1', durationMs: 2500 });
    const id = (m as { audioUrl: string }).audioUrl.replace('/api/audio/', '');
    expect(id).toMatch(/^[0-9a-f-]{36}$/); // unguessable, not a1/a2
    expect(v.audio(id)!.mime).toBe('audio/wav');
    expect(v.audio('a1')).toBeUndefined();
    expect(costs).toEqual([{ label: '🔊 voxfake', costUsd: 0.0004 }]);
  });

  it('repeated text comes from the cache, no second synth', async () => {
    const synth = synthOf(2500);
    const v = createVoice({ synth });
    const a = await v.speak('k1', 'Hello');
    const b = await v.speak('k2', 'Hello');
    expect(synth).toHaveBeenCalledTimes(1);
    expect(b).toMatchObject({ audioUrl: (a as { audioUrl: string }).audioUrl });
  });

  it('audio > 3.5 s → text cut to 50 chars and one retry', async () => {
    const synth = synthOf(4000);
    const m = await createVoice({ synth }).speak('k', 'a'.repeat(60));
    expect(synth).toHaveBeenCalledTimes(2);
    expect(vi.mocked(synth).mock.calls[1]![0]).toBe('a'.repeat(50));
    expect(m.type).toBe('speak');
  });

  it('TTS failure → silent subtitle', async () => {
    const synth = vi.fn(async () => null);
    const v = createVoice({ synth });
    expect((await v.speak('k', 'test')).type).toBe('subtitle');
  });

  it('synth with no audio but a price → onCost gets the price, subtitle', async () => {
    const costs: unknown[] = [];
    const synth: Synth = async () => ({ costUsd: 0.0004, label: '🔊 v' });
    const v = createVoice({ synth, onCost: (c) => costs.push(c) });
    expect((await v.speak('k', 'test')).type).toBe('subtitle');
    expect(costs).toEqual([{ label: '🔊 v', costUsd: 0.0004 }]);
  });

  it('durationMs: WAV from the header', () => expect(durationMs(wav(2500))).toBe(2500));
});
