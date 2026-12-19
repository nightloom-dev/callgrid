import { describe, expect, it, vi } from 'vitest';
import { createVoice, durationMs } from '../../src/modules/brain/voice.ts';
import { createFakeMonid } from '../../src/modules/monid/fake.ts';

const wav = (ms: number) => {
  const b = Buffer.alloc(44 + 2 * ms); // 2 кГц, 8 бит
  b.write('RIFF'); b.writeUInt32LE(2000, 24); b.writeUInt32LE(2000, 28); b.writeUInt32LE(2 * ms, 40);
  return b;
};

describe('голос эксперта', () => {
  it('speak: дешёвый не-outage PER_CALL, аудио 2–3 с отдаётся по id, ledger-строка', async () => {
    const monid = createFakeMonid();
    const run = vi.spyOn(monid, 'run');
    const costs: unknown[] = [];
    const v = createVoice({ monid, paid: true, onCost: (c) => costs.push(c) });
    const m = await v.speak('k1', 'Нашёл три варианта');
    expect(m).toMatchObject({ type: 'speak', key: 'k1', audioUrl: '/api/audio/a1' });
    if (m.type !== 'speak') throw new Error();
    expect(m.durationMs).toBeGreaterThanOrEqual(2000);
    expect(m.durationMs).toBeLessThanOrEqual(3000);
    expect(run.mock.calls[0]![0].provider).toBe('voxfake'); // не outage и не премиум
    expect(v.audio('a1')!.mime).toBe('audio/wav');
    expect(costs).toEqual([{ label: '🔊 voxfake', costUsd: 0.0004 }]);
  });

  it('повтор текста — из кэша, без второго run', async () => {
    const monid = createFakeMonid();
    const run = vi.spyOn(monid, 'run');
    const v = createVoice({ monid, paid: true });
    const a = await v.speak('k1', 'Привет');
    const b = await v.speak('k2', 'Привет');
    expect(run).toHaveBeenCalledTimes(1);
    expect(b).toMatchObject({ audioUrl: (a as { audioUrl: string }).audioUrl });
  });

  it('аудио > 3,5 с — текст до 50 символов и один повтор', async () => {
    const monid = createFakeMonid();
    const run = vi.spyOn(monid, 'run').mockResolvedValue({ state: 'ok', costUsd: 0, ms: 0,
      output: { audioBase64: wav(4000).toString('base64'), mime: 'audio/wav' } });
    const v = createVoice({ monid, paid: true });
    const m = await v.speak('k', 'я'.repeat(60));
    expect(run).toHaveBeenCalledTimes(2);
    expect(run.mock.calls[1]![0].input).toEqual({ body: { text: 'я'.repeat(50) } });
    expect(m.type).toBe('speak');
  });

  it('$0-only и сбой TTS — субтитр без звука; Mute — speak.stop', async () => {
    const monid = createFakeMonid();
    const run = vi.spyOn(monid, 'run');
    expect(await createVoice({ monid, paid: false }).speak('k', 'тест')).toEqual({ type: 'subtitle', key: 'k', text: 'тест' });
    expect(run).not.toHaveBeenCalled();
    run.mockResolvedValue({ state: 'failed', costUsd: 0, ms: 0 });
    const v = createVoice({ monid, paid: true });
    expect((await v.speak('k', 'тест')).type).toBe('subtitle');
    expect(v.stop('k')).toEqual({ type: 'speak.stop', key: 'k' });
  });

  it('durationMs: WAV по заголовку', () => expect(durationMs(wav(2500))).toBe(2500));
});
