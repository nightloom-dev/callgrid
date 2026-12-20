// Bot voice (§6.4) in real Chromium: speech goes into the track, waveform from AnalyserNode, stop cuts off in ≤300 ms.
// Without Chromium (CHROMIUM_PATH) the test is skipped.
import { build } from 'esbuild';
import { chromium } from '@playwright/test';
import type { Browser } from '@playwright/test';
import { afterAll, beforeAll, expect, it } from 'vitest';

const root = new URL('../../', import.meta.url).pathname;
let browser: Browser | undefined;
let code = '';
beforeAll(async () => {
  try { browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--autoplay-policy=no-user-gesture-required'] }); } catch { return; }
  code = (await build({ entryPoints: [`${root}src/modules/engine/audio.ts`], bundle: true, format: 'iife', globalName: 'A', write: false })).outputFiles[0]!.text;
}, 30_000);
afterAll(async () => { await browser?.close(); });

it('speak plays into the track, level > 0 while playing, stop cuts off in ≤300 ms', async (ctx) => {
  if (!browser) return ctx.skip();
  const page = await browser.newPage();
  await page.goto('about:blank');
  await page.addScriptTag({ content: code });
  const r = await page.evaluate(async () => {
    // WAV 440 Hz, 5 s, as served by /api/audio
    const rate = 8000, n = rate * 5, b = new DataView(new ArrayBuffer(44 + n * 2));
    const w = (o: number, s: string) => [...s].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0)));
    w(0, 'RIFF'); b.setUint32(4, 36 + n * 2, true); w(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true);
    b.setUint32(24, rate, true); b.setUint32(28, rate * 2, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); w(36, 'data'); b.setUint32(40, n * 2, true);
    for (let i = 0; i < n; i++) b.setInt16(44 + i * 2, Math.sin(i * 2 * Math.PI * 440 / rate) * 16000, true);
    const url = URL.createObjectURL(new Blob([b], { type: 'audio/wav' }));
    const v = (window as unknown as { A: { createVoice(): import('../../src/modules/engine/audio.ts').Voice } }).A.createVoice();
    const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
    const done = v.speak(url);
    await sleep(500);
    const speaking = v.speaking(), level = v.level(), tracks = v.stream.getAudioTracks().length;
    const t0 = performance.now();
    v.stop();
    await done;
    return { speaking, level, tracks, stopMs: performance.now() - t0, after: v.speaking() };
  });
  expect(r).toMatchObject({ speaking: true, tracks: 1, after: false });
  expect(r.level).toBeGreaterThan(0.05);
  expect(r.stopMs).toBeLessThan(300);
  await page.close();
});
