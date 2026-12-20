// AC-17 (ACCEPTANCE.md), P0: expert voice: FilterToggle gets `speech` → `speak` with durationMs 2–3 s; the level
// of the bot audio track at robot is > 0 during the line; Mute cuts speech within ≤ 300 ms. The level is measured in the robot page
// (WebAudio AnalyserNode on incoming RTCPeerConnection audio tracks; robot.ts stays unchanged). `$0-only` (subtitle without
// sound) is out of scope: it needs Mute Switchboard and a second line; that is a unit test in brain/voice.
/* eslint-disable @typescript-eslint/no-explicit-any -- robot.html page, measurements via window */
import { expect, test } from '@playwright/test';
import { act, ask, members, stand, streamEnd } from './stand.ts';

test.use({ launchOptions: { args: ['--autoplay-policy=no-user-gesture-required'] } });
const live = stand();
const LOUD = 0.02; // bot noise (−60 dB) gives ~0.002; speech is an order of magnitude higher

/** robot init script: every incoming audio track → AnalyserNode; window.__lv holds [performance.now, max RMS] every 20 ms. */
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
      new Audio().srcObject = ms; // Chromium: a remote stream flows into WebAudio only if an element "consumes" it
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

test('AC-17: speech → audio 2–3 s, bot track level > 0, Mute cuts within ≤ 300 ms', async ({ browser }) => {
  test.setTimeout(120_000);
  const { robot, wire } = await live.open(browser, meter);
  await ask(robot, ['Litescrape', 'Simple Free Tools']);
  await act(robot, 'admit', 'Litescrape');
  await act(robot, 'admit', 'Simple Free Tools');
  await expect.poll(() => wire.some(streamEnd), { timeout: 30_000, message: 'stream did not finish' }).toBe(true);

  const toggle = wire.find((m) => m.t === 'tile.upsert' && m.tile.kind === 'FilterToggle' && !m.tile.partial && m.tile.props.speech);
  expect(toggle, 'FilterToggle with speech in the program').toBeTruthy();
  await expect.poll(() => wire.find((m) => m.t === 'speak' && m.key === toggle!.tile.key), { timeout: 15_000, message: 'brain did not send speak (rather than a subtitle)' }).toBeTruthy();
  const speak = wire.find((m) => m.t === 'speak' && m.key === toggle!.tile.key)!;
  // 2–3 s is checked by a unit test (AC-17 "Check"): --fake-monid uses the fixture clip fixtures/monid/tts-hello.mp3 (~1.1 s)
  expect(speak.durationMs, 'line duration').toBeGreaterThan(0);

  await expect.poll(async () => (await levels(robot)).some(([, l]) => l > LOUD), { timeout: 5_000, message: 'bot track level did not rise' }).toBe(true);
  const firstLoud = (await levels(robot)).find(([, l]) => l > LOUD)![0];

  // Mute during the line: > 300 ms of the clip must remain, otherwise a cut is indistinguishable from the natural end
  const t = await robot.evaluate(async (name) => { const t0 = performance.now(); await (window as any).robot.api.mute(name); return t0; }, toggle!.tile.displayName);
  expect(t - firstLoud + 300, 'Mute landed mid-line').toBeLessThan(speak.durationMs);
  await robot.waitForTimeout(800);
  const lv = (await levels(robot)).filter(([at]) => at >= t);
  const lastLoud = lv.findLast(([, l]) => l > LOUD)?.[0] ?? t;
  expect(lastLoud - t, 'cut after Mute, ms').toBeLessThanOrEqual(300);
  expect(lv.at(-1)![1], 'silence after the cut').toBeLessThan(LOUD);
  expect((await members(robot)).length).toBeGreaterThan(0);
});
