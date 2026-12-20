import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { createFakeMonid } from '../../src/modules/monid/fake.ts';
import { createSynth } from '../../src/modules/monid/tts.ts';

// fixtures fixtures/monid/{inspect-stepfun-tts,run-tts}.json and tts-hello.mp3 were recorded from live Monid (kqg.13)
const mp3 = readFileSync(new URL('../../fixtures/monid/tts-hello.mp3', import.meta.url));
const download = vi.fn(async () => new Response(mp3, { status: 200 }));

describe('TTS via Monid (recorded stepfun response)', () => {
  it('TTS Idempotency-Key is unique across synth instances', async () => {
    const monid = createFakeMonid();
    const run = vi.spyOn(monid, 'run');
    await createSynth(monid, download as unknown as typeof fetch)('Hi');
    await createSynth(monid, download as unknown as typeof fetch)('Hi');
    expect(run.mock.calls[0]![0].idempotencyKey).not.toBe(run.mock.calls[1]![0].idempotencyKey);
  });

  it('stepfun, body {model,input,voice}, audio from download_link; inspect once per session', async () => {
    const monid = createFakeMonid();
    const inspect = vi.spyOn(monid, 'inspect');
    const run = vi.spyOn(monid, 'run');
    const synth = createSynth(monid, download as unknown as typeof fetch);
    const r = await synth('Hello there');
    expect(run.mock.calls[0]![0]).toMatchObject({ provider: 'stepfun', endpoint: '/text-to-speech',
      input: { body: { model: 'stepaudio-3-tts', input: 'Hello there' } } });
    expect(run.mock.calls[0]![0].maxCost).toBeCloseTo(0.36 / 10000 * 'Hello there'.length * 2);
    expect(r).toMatchObject({ mime: 'audio/mpeg', costUsd: 0.000216, label: '🔊 StepFun' });
    expect(Buffer.from(r!.audio!).equals(mp3)).toBe(true);
    await synth('again');
    expect(inspect).toHaveBeenCalledTimes(1);
  });

  it('run failure: no audio, price from the result', async () => {
    const monid = createFakeMonid();
    vi.spyOn(monid, 'run').mockResolvedValue({ state: 'failed', costUsd: 0, ms: 0 });
    expect(await createSynth(monid)('x')).toEqual({ costUsd: 0, label: '🔊 StepFun' });
  });

  it('link download failure or non-2xx: the paid price is returned without audio', async () => {
    const monid = createFakeMonid();
    for (const f of [async () => { throw new Error('net'); }, async () => new Response('no', { status: 403 })]) {
      const r = await createSynth(monid, f as unknown as typeof fetch)('Hello there'); // the recorded run is for this text
      expect(r).toMatchObject({ costUsd: 0.000216, label: '🔊 StepFun' });
      expect(r!.audio).toBeUndefined();
    }
  });

  it('empty run and unrecognized output: the price is still returned', async () => {
    const monid = createFakeMonid();
    const run = vi.spyOn(monid, 'run').mockResolvedValue({ state: 'empty', costUsd: 0.0004, ms: 0 });
    const synth = createSynth(monid);
    expect(await synth('x')).toMatchObject({ costUsd: 0.0004 });
    run.mockResolvedValue({ state: 'ok', costUsd: 0.0004, ms: 0, output: { foo: 1 } });
    const r = await synth('y');
    expect(r).toMatchObject({ costUsd: 0.0004 });
    expect(r!.audio).toBeUndefined();
  });

  it('a rejected inspect is not cached: the next call retries', async () => {
    const monid = createFakeMonid();
    const inspect = vi.spyOn(monid, 'inspect').mockRejectedValueOnce(new Error('net'));
    const synth = createSynth(monid, download as unknown as typeof fetch);
    await expect(synth('Hello there')).rejects.toThrow('net');
    expect((await synth('Hello there'))!.audio).toBeDefined();
    expect(inspect).toHaveBeenCalledTimes(2);
  });
});
