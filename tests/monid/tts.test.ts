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
    expect(r!.audio.length).toBeGreaterThan(44);
    await synth('ещё');
    expect(discover).toHaveBeenCalledTimes(1);
  });

  it('сбой run → null', async () => {
    const monid = createFakeMonid();
    vi.spyOn(monid, 'run').mockResolvedValue({ state: 'failed', costUsd: 0, ms: 0 });
    expect(await createSynth(monid)('x')).toBeNull();
  });
});
