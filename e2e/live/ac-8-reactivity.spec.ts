// AC-8 (ACCEPTANCE.md), P0: reactivity without the LLM (K4). Lisbon plan on --fake-llm: Mute FilterToggle, answer to
// Poll, Kick a tile. For each action: brain sends tile.upsert for neighbours ≤ 50 ms after the event (sender ts),
// no new LLM calls, the Switchboard shows llmTokensLastAction = 0, the engine reports lastEventToFrameMs ≤ 150.
// "On the human's screen ≤ 300 ms" is the manual part of AC-8, not checked here.
import { expect, test } from '@playwright/test';
import { act, ask, knocking, members, stand, type Wire } from './stand.ts';

const live = stand();
const LISBON = 'Plan 3 days in Lisbon'; // fixtures/llm/probe.jsonl → plan-2: Poll (QUERY has none)
const BRAIN_MS = 50, FRAME_MS = 150;

test('AC-8: Mute, Poll, Kick recompute locally: ≤ 50 ms, ≤ 150 ms to frame, 0 LLM', async ({ browser }) => {
  test.setTimeout(240_000);
  const { robot, wire } = await live.open(browser);
  const names = async () => (await members(robot)).map((m) => m.name);
  const noTools = (n: string[]) => !n.some((x) => /^[⛅📍💬🛒]/u.test(x));

  // domain 1 (QUERY): FilterToggle "Reddit reviews" is on, three cards
  await ask(robot, ['Litescrape', 'Simple Free Tools']);
  await act(robot, 'admit', 'Litescrape');
  await act(robot, 'admit', 'Simple Free Tools');
  await expect.poll(async () => { const n = await names(); return n.includes('Reddit reviews') && n.includes('AirPods Max') && noTools(n); },
    { timeout: 60_000, message: 'QUERY UI did not assemble or tools did not leave' }).toBe(true);
  await robot.waitForTimeout(4_000); // last upserts with data and tool bots leaving

  // last Switchboard state (brain does not resend an upsert with the same props)
  const lastTokens = () => wire.filter((m) => m.t === 'tile.upsert' && m.tile.key === 'switchboard').at(-1)?.tile.props.llmTokensLastAction;
  const calls = live.llmCalls();
  const step = async (name: string, isEvent: (m: Wire) => boolean, doIt: () => Promise<unknown>, frame = true) => {
    const from = wire.length;
    await doIt();
    await expect.poll(() => wire.slice(from).some(isEvent), { timeout: 10_000, message: `${name}: event did not reach brain` }).toBe(true);
    await robot.waitForTimeout(2_500); // ≥ one metrics tick (once per second)
    const after = wire.slice(from);
    const ev = after.find(isEvent)!;
    const upserts = after.filter((m) => m.t === 'tile.upsert' && m.ts >= ev.ts && m.tile.key !== ev.key);
    expect(upserts.length, `${name}: no neighbour tile.upsert`).toBeGreaterThan(0);
    expect(upserts[0]!.ts - ev.ts, `${name}: brain → tile.upsert`).toBeLessThanOrEqual(BRAIN_MS);
    expect(lastTokens(), `${name}: "0 LLM tokens" on the Switchboard`).toBe(0);
    const lat = after.filter((m) => m.t === 'metrics' && m.lastEventToFrameMs !== undefined).map((m) => m.lastEventToFrameMs as number);
    if (!frame) { expect(live.llmCalls(), `${name}: no new LLM calls`).toBe(calls); return; }
    expect(lat.length, `${name}: no metrics.lastEventToFrameMs`).toBeGreaterThan(0);
    expect(Math.max(...lat), `${name}: event → new frame`).toBeLessThanOrEqual(FRAME_MS);
    expect(live.llmCalls(), `${name}: no new LLM calls`).toBe(calls);
  };
  await step('mute', (m) => m.t === 'tile.muted' && m.key === 'reddit_toggle', () => act(robot, 'mute', 'Reddit reviews'));
  await step('kick', (m) => m.t === 'tile.kicked' && m.key === 'airpods-max', () => act(robot, 'kick', 'AirPods Max'));

  // domain 2 (Lisbon) is only for the Poll; the query itself makes LLM calls, so reset the counter
  await act(robot, 'say', LISBON);
  await expect.poll(async () => (await knocking(robot)).length, { timeout: 30_000, message: 'Lisbon tools did not knock' }).toBeGreaterThan(0);
  await robot.waitForTimeout(2_000);
  for (const n of await knocking(robot)) await act(robot, 'admit', n);
  await expect.poll(async () => { const n = await names(); return n.includes('Budget') && noTools(n) && wire.some((m) => m.t === 'poll.open'); },
    { timeout: 60_000, message: 'Lisbon UI or Poll did not appear' }).toBe(true);
  await robot.waitForTimeout(4_000);
  const calls2 = live.llmCalls();
  await step2();
  async function step2() {
    const from = wire.length;
    // answer via the native Jitsi poll (kqg.46); chat (R-10) stays the product fallback
    const native = await robot.evaluate(() => (window as any).robot.api.answer('museums').then(() => true, () => false)); // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(native, 'poll: native Jitsi poll reached robot').toBe(true);
    await expect.poll(() => wire.slice(from).some((m) => m.t === 'poll.answered'), { timeout: 10_000 }).toBe(true);
    await robot.waitForTimeout(2_500);
    const after = wire.slice(from);
    const ev = after.find((m) => m.t === 'poll.answered')!;
    const upserts = after.filter((m) => m.t === 'tile.upsert' && m.ts >= ev.ts);
    expect(upserts.length, 'poll: no tile.upsert').toBeGreaterThan(0);
    expect(upserts[0]!.ts - ev.ts, 'poll: brain → tile.upsert').toBeLessThanOrEqual(BRAIN_MS);
    expect(lastTokens(), 'poll: «0 LLM tokens»').toBe(0);
    const lat = after.filter((m) => m.t === 'metrics' && m.lastEventToFrameMs !== undefined).map((m) => m.lastEventToFrameMs as number);
    expect(lat.length, 'poll: no metrics.lastEventToFrameMs').toBeGreaterThan(0);
    expect(Math.max(...lat), 'poll: event → new frame').toBeLessThanOrEqual(FRAME_MS);
    expect(live.llmCalls(), 'poll: no new LLM calls').toBe(calls2);
  }
});
