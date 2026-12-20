// AC-20 (ACCEPTANCE.md, SPEC §9, K11): scenario A latency budgets with timestamps (`at` is the test Date.now()).
// Default is `--fake-llm --fake-monid` (CI); E2E_LIVE_LLM=1 means live LLM (ANTHROPIC_API_KEY from env) + `--fake-monid`:
// this measures the real budgets. Stop flag 2 (DOD §5): after Mute/Kick, silence > 1–2 s before neighbouring tiles update.
import { expect, test } from '@playwright/test';
import { act, knocking, members, stand, streamEnd, type Wire } from './stand.ts';

const LIVE_LLM = !!process.env.E2E_LIVE_LLM;
const live = stand({ llm: !LIVE_LLM, monid: process.env.E2E_LIVE_MONID ? '' : '--fake-monid' }); // E2E_LIVE_MONID=1 means live Monid (MONID_API_KEY, spends up to the session cap)
const QUERY = 'Compare Sony WH-1000XM5, AirPods Max and Bose QC Ultra';
const card = (m: Wire) => m.t === 'tile.upsert' && m.tile.key !== 'switchboard';
/** Moments when the human sees the system is alive: tool status, Switchboard ticker, a tile, a bot joining/leaving. */
const visible = (m: Wire) => ['tool.knock', 'tool.status', 'tool.leave', 'tile.upsert', 'tile.remove', 'bot.joined', 'bot.left'].includes(m.t);
/** Pauses > 1 s between visible events from the first Admit to the end of the stream (the human's wait before Admit does not count). */
const pauses = (wire: Wire[], from: number, to: number) => {
  const at = wire.filter((m) => visible(m) && m.at >= from && m.at <= to).map((m) => m.at);
  return at.flatMap((a, i) => i && a - at[i - 1]! > 1_000 ? [{ from: at[i - 1]! - from, ms: a - at[i - 1]! }] : []);
};

test(`AC-20: Admit → tile ≤ 2 s, statement → tile ≤ 2 s, query → knocks ≤ 3 s${LIVE_LLM ? ' (live LLM)' : ''}`, async ({ browser }) => {
  test.setTimeout(LIVE_LLM ? 240_000 : 120_000);
  const { robot, wire } = await live.open(browser);

  // query → first knocks: tool.knock from brain (log ts) and a knock in the human's lobby
  const tSay = Date.now();
  await act(robot, 'say', QUERY);
  let lobby = 0;
  await expect.poll(async () => { const k = await knocking(robot); if (k.length && !lobby) lobby = Date.now() - tSay; return k.length >= 2; },
    { timeout: 30_000, intervals: [50], message: 'no knocks in the lobby' }).toBe(true);
  const firstKnock = wire.find((m) => m.t === 'tool.knock')!;
  const toKnock = firstKnock.at - tSay;
  console.log('query → first tool.knock', toKnock, 'ms; → first lobby knock', lobby, 'ms');
  expect(toKnock, 'query → first knocks').toBeLessThanOrEqual(3_000);
  expect(lobby, 'query → knock visible in the lobby').toBeLessThanOrEqual(3_000 + 1_000); // + polling and Jitsi transport

  // Admit → tile: two tools, the bot joins the room (bot.joined) no later than 2 s after Admit
  const admitted: number[] = [];
  for (const name of (await knocking(robot)).slice(0, 2).map((n) => n.split(' · ')[0]!)) {
    const knock = wire.find((m) => m.t === 'tool.knock' && m.displayName.includes(name))!;
    const t = Date.now();
    admitted.push(t);
    await act(robot, 'admit', name);
    await expect.poll(() => wire.some((m) => m.t === 'bot.joined' && m.toolId === knock.toolId), { timeout: 10_000, intervals: [25] }).toBe(true);
    const ms = wire.find((m) => m.t === 'bot.joined' && m.toolId === knock.toolId)!.at - t;
    console.log('Admit', name, '→ bot.joined', ms, 'ms');
    expect(ms, `Admit ${name} → tile`).toBeLessThanOrEqual(2_000);
  }

  await expect.poll(() => wire.some(streamEnd), { timeout: LIVE_LLM ? 90_000 : 30_000, message: 'stream did not finish' }).toBe(true);
  const end = wire.find(streamEnd)!;
  const firstUi = wire.find((m) => card(m) && m.at >= admitted[0]!)!;
  console.log('first Admit → first UI chunk', firstUi.at - admitted[0]!, 'ms (tile', firstUi.tile.key + ')');
  expect(firstUi.at - admitted[0]!, 'first Admit → first UI chunk (§9 ≤ 3 s)').toBeLessThanOrEqual(3_000);

  // statement complete → tile in the grid: first upsert of a key → bot.joined of the same key
  const keys = [...new Set(wire.filter(card).map((m) => m.tile.key as string))];
  await expect.poll(() => keys.every((k) => wire.some((m) => m.t === 'bot.joined' && m.key === k)), { timeout: 10_000, message: 'not all tiles joined' }).toBe(true);
  const lag = keys.map((k) => [k, wire.find((m) => m.t === 'bot.joined' && m.key === k)!.at - wire.find((m) => card(m) && m.tile.key === k)!.at] as const);
  console.log('upsert → bot.joined, ms:', JSON.stringify(lag));
  expect(keys.length).toBeGreaterThanOrEqual(3);
  for (const [k, ms] of lag) expect(ms, `statement ${k} → tile`).toBeLessThanOrEqual(2_000);

  const gaps = pauses(wire, admitted[0]!, end.at);
  console.log('pauses > 1 s without visible events (from the first Admit):', JSON.stringify(gaps));
  // every pause > 1 s is covered by a Switchboard status ≠ 'ready' (planning/lobby/streaming, kqg.41)
  const statusAt = (t: number) => wire.filter((m) => m.t === 'tile.upsert' && m.tile.key === 'switchboard' && m.at <= t).at(-1)?.tile.props.status;
  for (const g of gaps) expect(statusAt(admitted[0]! + g.from), `pause of ${g.ms} ms at ${g.from} ms without a status`).not.toBe('ready');
  console.log('Switchboard.status over the run:', [...new Set(wire.flatMap((m) => m.t === 'tile.upsert' && m.tile.key === 'switchboard' ? [m.tile.props.status] : []))]);

  // stop flag 2: Mute and Kick → response (tile.muted / tile.remove) ≤ 2 s, frame ≤ 150 ms (metrics, if received)
  await robot.waitForTimeout(1_000);
  const tMute = Date.now();
  await act(robot, 'mute', 'Sony');
  await expect.poll(() => wire.some((m) => m.t === 'tile.muted' && m.at >= tMute), { timeout: 5_000, intervals: [25] }).toBe(true);
  const muteMs = wire.find((m) => m.t === 'tile.muted' && m.at >= tMute)!.at - tMute;
  const tKick = Date.now();
  await act(robot, 'kick', 'AirPods Max');
  await expect.poll(() => wire.some((m) => m.t === 'tile.remove' && m.at >= tKick), { timeout: 5_000, intervals: [25] }).toBe(true);
  const kickMs = wire.find((m) => m.t === 'tile.remove' && m.at >= tKick)!.at - tKick;
  await robot.waitForTimeout(1_500);
  const frameMs = wire.filter((m) => m.t === 'metrics' && m.at >= tMute).map((m) => m.lastEventToFrameMs as number | undefined).filter((x) => x !== undefined);
  console.log('Mute → tile.muted', muteMs, 'ms; Kick → tile.remove', kickMs, 'ms; lastEventToFrameMs', JSON.stringify(frameMs), '; in room', (await members(robot)).length);
  expect(muteMs, 'stop flag 2: Mute').toBeLessThanOrEqual(2_000);
  expect(kickMs, 'stop flag 2: Kick').toBeLessThanOrEqual(2_000);
  for (const f of frameMs) expect(f, 'Mute/Kick → canvas frame (§9 ≤ 150 ms)').toBeLessThanOrEqual(150);
});
