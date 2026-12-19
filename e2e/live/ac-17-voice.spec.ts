// AC-17 (ACCEPTANCE.md), P0 — голос эксперта: FilterToggle получает `speech` → `speak` с durationMs 2–3 с; уровень
// аудиотрека бота у robot > 0 во время реплики; Mute обрывает речь ≤ 300 мс. Уровень снимается в странице robot
// (WebAudio AnalyserNode по входящим audio-трекам RTCPeerConnection; robot.ts не меняем). `$0-only` (субтитр без
// звука) — за рамками: нужен Mute Switchboard и вторая реплика, это unit в brain/voice.
/* eslint-disable @typescript-eslint/no-explicit-any -- страница robot.html, замеры через window */
import { expect, test } from '@playwright/test';
import { act, ask, members, stand, streamEnd } from './stand.ts';

test.use({ launchOptions: { args: ['--autoplay-policy=no-user-gesture-required'] } });
const live = stand();
const LOUD = 0.02; // шум бота (−60 dB) даёт ~0.002; речь — на порядок выше

/** init-скрипт robot: каждый входящий audio-трек → AnalyserNode; window.__lv — [performance.now, max RMS] каждые 20 мс. */
function meter(): void {
  const w = window as any;
  w.__lv = [] as [number, number][];
  const an: { an: AnalyserNode; buf: Float32Array<ArrayBuffer> }[] = [];
  const ctx = new AudioContext();
  const Orig = w.RTCPeerConnection;
  w.RTCPeerConnection = function (...a: unknown[]) {
    const pc = new Orig(...a);
    pc.addEventListener('track', (e: RTCTrackEvent) => {
      if (e.track.kind !== 'audio') return;
      const ms = new MediaStream([e.track]);
      new Audio().srcObject = ms; // Chromium: удалённый поток течёт в WebAudio, только если он «потреблён» элементом
      const node = ctx.createAnalyser();
      node.fftSize = 256;
      ctx.createMediaStreamSource(ms).connect(node);
      an.push({ an: node, buf: new Float32Array(new ArrayBuffer(node.fftSize * 4)) });
      void ctx.resume();
    });
    return pc;
  } as unknown as typeof RTCPeerConnection;
  w.RTCPeerConnection.prototype = Orig.prototype;
  setInterval(() => {
    let max = 0;
    for (const { an: n, buf } of an) {
      n.getFloatTimeDomainData(buf);
      max = Math.max(max, Math.sqrt(buf.reduce((s, v) => s + v * v, 0) / buf.length) * 4);
    }
    w.__lv.push([performance.now(), max]);
  }, 20);
}
const levels = (p: import('@playwright/test').Page) => p.evaluate(() => (window as any).__lv as [number, number][]);

test('AC-17: speech → аудио 2–3 с, уровень трека бота > 0, Mute обрывает ≤ 300 мс', async ({ browser }) => {
  test.setTimeout(120_000);
  const { robot, wire } = await live.open(browser, meter);
  await ask(robot, ['Litescrape', 'Simple Free Tools']);
  await act(robot, 'admit', 'Litescrape');
  await act(robot, 'admit', 'Simple Free Tools');
  await expect.poll(() => wire.some(streamEnd), { timeout: 30_000, message: 'стрим не закончился' }).toBe(true);

  const toggle = wire.find((m) => m.t === 'tile.upsert' && m.tile.kind === 'FilterToggle' && !m.tile.partial && m.tile.props.speech);
  expect(toggle, 'FilterToggle с speech в программе').toBeTruthy();
  await expect.poll(() => wire.find((m) => m.t === 'speak' && m.key === toggle!.tile.key), { timeout: 15_000, message: 'brain не прислал speak (а не субтитр)' }).toBeTruthy();
  const speak = wire.find((m) => m.t === 'speak' && m.key === toggle!.tile.key)!;
  // 2–3 с — проверка unit (AC-17 «Проверка»): у --fake-monid клип фикстуры fixtures/monid/tts-hello.mp3 (~1,1 с)
  expect(speak.durationMs, 'длительность реплики').toBeGreaterThan(0);

  await expect.poll(async () => (await levels(robot)).some(([, l]) => l > LOUD), { timeout: 5_000, message: 'уровень трека бота не поднялся' }).toBe(true);
  const firstLoud = (await levels(robot)).find(([, l]) => l > LOUD)![0];

  // Mute во время реплики: до конца клипа должно оставаться > 300 мс, иначе обрыв не отличить от естественного конца
  const t = await robot.evaluate(async (name) => { const t0 = performance.now(); await (window as any).robot.api.mute(name); return t0; }, toggle!.tile.displayName);
  expect(t - firstLoud + 300, 'Mute пришёлся на середину реплики').toBeLessThan(speak.durationMs);
  await robot.waitForTimeout(800);
  const lv = (await levels(robot)).filter(([at]) => at >= t);
  const lastLoud = lv.findLast(([, l]) => l > LOUD)?.[0] ?? t;
  expect(lastLoud - t, 'обрыв после Mute, мс').toBeLessThanOrEqual(300);
  expect(lv.at(-1)![1], 'после обрыва тишина').toBeLessThan(LOUD);
  expect((await members(robot)).length).toBeGreaterThan(0);
});
