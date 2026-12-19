import { describe, expect, it, vi } from 'vitest';
import { createVoice, durationMs } from '../../src/modules/brain/voice.ts';
import type { Synth } from '../../src/modules/brain/voice.ts';

const wav = (ms: number) => {
  const b = Buffer.alloc(44 + 2 * ms); // 2 кГц, 8 бит
  b.write('RIFF'); b.writeUInt32LE(2000, 24); b.writeUInt32LE(2000, 28); b.writeUInt32LE(2 * ms, 40);
  return b;
};
const synthOf = (ms: number): Synth => vi.fn(async () => ({ audio: wav(ms), mime: 'audio/wav', costUsd: 0.0004, label: '🔊 voxfake' }));

describe('голос эксперта', () => {
  it('speak: аудио 2–3 с отдаётся по id, ledger-строка', async () => {
    const costs: unknown[] = [];
    const v = createVoice({ synth: synthOf(2500), paid: true, onCost: (c) => costs.push(c) });
    const m = await v.speak('k1', 'Нашёл три варианта');
    expect(m).toMatchObject({ type: 'speak', key: 'k1', durationMs: 2500 });
    const id = (m as { audioUrl: string }).audioUrl.replace('/api/audio/', '');
    expect(id).toMatch(/^[0-9a-f-]{36}$/); // неугадываемый, не a1/a2
    expect(v.audio(id)!.mime).toBe('audio/wav');
    expect(v.audio('a1')).toBeUndefined();
    expect(costs).toEqual([{ label: '🔊 voxfake', costUsd: 0.0004 }]);
  });

  it('повтор текста — из кэша, без второго synth', async () => {
    const synth = synthOf(2500);
    const v = createVoice({ synth, paid: true });
    const a = await v.speak('k1', 'Привет');
    const b = await v.speak('k2', 'Привет');
    expect(synth).toHaveBeenCalledTimes(1);
    expect(b).toMatchObject({ audioUrl: (a as { audioUrl: string }).audioUrl });
  });

  it('аудио > 3,5 с — текст до 50 символов и один повтор', async () => {
    const synth = synthOf(4000);
    const m = await createVoice({ synth, paid: true }).speak('k', 'я'.repeat(60));
    expect(synth).toHaveBeenCalledTimes(2);
    expect(vi.mocked(synth).mock.calls[1]![0]).toBe('я'.repeat(50));
    expect(m.type).toBe('speak');
  });

  it('$0-only и сбой TTS — субтитр без звука; Mute — speak.stop', async () => {
    const synth = vi.fn(async () => null);
    expect(await createVoice({ synth, paid: false }).speak('k', 'тест')).toEqual({ type: 'subtitle', key: 'k', text: 'тест' });
    expect(synth).not.toHaveBeenCalled();
    const v = createVoice({ synth, paid: true });
    expect((await v.speak('k', 'тест')).type).toBe('subtitle');
    expect(v.stop('k')).toEqual({ type: 'speak.stop', key: 'k' });
  });

  it('synth без аудио, но с ценой — onCost получает цену, субтитр', async () => {
    const costs: unknown[] = [];
    const synth: Synth = async () => ({ costUsd: 0.0004, label: '🔊 v' });
    const v = createVoice({ synth, paid: true, onCost: (c) => costs.push(c) });
    expect((await v.speak('k', 'тест')).type).toBe('subtitle');
    expect(costs).toEqual([{ label: '🔊 v', costUsd: 0.0004 }]);
  });

  it('durationMs: WAV по заголовку', () => expect(durationMs(wav(2500))).toBe(2500));
});
