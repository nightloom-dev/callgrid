import { describe, expect, it, vi } from 'vitest';
import { createFakeMonid } from '../../src/modules/monid/fake.ts';
import { createSynth } from '../../src/modules/monid/tts.ts';

describe('TTS через Monid (синтетические фикстуры)', () => {
  it('самый дешёвый PER_CALL не в outage и не премиум; кандидат — раз на сессию', async () => {
    const monid = createFakeMonid();
    const discover = vi.spyOn(monid, 'discover');
    const run = vi.spyOn(monid, 'run');
    const synth = createSynth(monid);
    const r = await synth('привет');
    expect(run.mock.calls[0]![0].provider).toBe('voxfake');
    expect(r).toMatchObject({ mime: 'audio/wav', costUsd: 0.0004, label: '🔊 voxfake' });
    expect(r!.audio!.length).toBeGreaterThan(44);
    await synth('ещё');
    expect(discover).toHaveBeenCalledTimes(1);
  });

  it('сбой run — без аудио, цена 0', async () => {
    const monid = createFakeMonid();
    vi.spyOn(monid, 'run').mockResolvedValue({ state: 'failed', costUsd: 0, ms: 0 });
    expect(await createSynth(monid)('x')).toEqual({ costUsd: 0, label: '🔊 voxfake' });
  });

  it('сбой скачивания audioUrl — оплаченная цена возвращается без аудио', async () => {
    const monid = createFakeMonid();
    vi.spyOn(monid, 'run').mockResolvedValue({ state: 'ok', costUsd: 0.0004, ms: 0, output: { audioUrl: 'http://x/a.mp3' } });
    const r = await createSynth(monid, async () => { throw new Error('net'); })('x');
    expect(r).toMatchObject({ costUsd: 0.0004, label: '🔊 voxfake' });
    expect(r!.audio).toBeUndefined();
  });

  it('failed/пустой run и нераспознанный output — цена всё равно возвращается', async () => {
    const monid = createFakeMonid();
    const run = vi.spyOn(monid, 'run').mockResolvedValue({ state: 'empty', costUsd: 0.0004, ms: 0 });
    const synth = createSynth(monid);
    expect(await synth('x')).toMatchObject({ costUsd: 0.0004, label: '🔊 voxfake' });
    run.mockResolvedValue({ state: 'ok', costUsd: 0.0004, ms: 0, output: { foo: 1 } });
    const r = await synth('y');
    expect(r).toMatchObject({ costUsd: 0.0004 });
    expect(r!.audio).toBeUndefined();
  });

  it('отклонённый discover не кэшируется — следующий вызов повторяет', async () => {
    const monid = createFakeMonid();
    const discover = vi.spyOn(monid, 'discover').mockRejectedValueOnce(new Error('net'));
    const synth = createSynth(monid);
    await expect(synth('x')).rejects.toThrow('net');
    expect((await synth('x'))!.audio).toBeDefined();
    expect(discover).toHaveBeenCalledTimes(2);
  });
});
