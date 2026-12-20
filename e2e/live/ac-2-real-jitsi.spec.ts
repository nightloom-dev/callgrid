// AC-2 (ACCEPTANCE.md), P0: real Jitsi. Automated part: every tile is a room participant (visible in the robot moderator's
// participant list, each has the stock Mute, Kick removes it from the room), participant count = tiles + operator
// + robot; images are stock, changes only in .env/config. The "frame: grid, Lobby, tile menu, Poll" part is manual.
import { expect, test } from '@playwright/test';
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { act, ask, frames, members, stand, streamEnd } from './stand.ts';

test.describe('static: stock images', () => {
  const tag = /^JITSI_IMAGE_VERSION=(\S+)/m.exec(readFileSync('deploy/jitsi/.env.example', 'utf8'))?.[1];
  const files = execSync('git ls-files deploy', { encoding: 'utf8' }).split('\n').filter(Boolean);

  test('AC-2: deploy/: jitsi tag is pinned, no custom jitsi images', () => {
    expect(tag, 'JITSI_IMAGE_VERSION in deploy/jitsi/.env.example').toMatch(/^stable-\d+/);
    for (const f of ['deploy/jitsi-dev.sh', 'deploy/vm/setup.sh']) // the same docker-jitsi-meet release tag everywhere
      expect(readFileSync(f, 'utf8'), f).toMatch(new RegExp(`^JITSI_TAG=${tag}\\b`, 'm'));
    expect(files.filter((f) => f.startsWith('deploy/jitsi/') && /dockerfile/i.test(f)), 'Dockerfile for Jitsi').toEqual([]);
    for (const f of files.filter((f) => /dockerfile|compose.*\.ya?ml$/i.test(f))) { // our only image is the app, not Jitsi
      const text = readFileSync(f, 'utf8');
      expect(text, f).not.toMatch(/^\s*(FROM|image:)\s*\S*jitsi\//m);
      if (/dockerfile/i.test(f)) expect(text, f).not.toMatch(/^FROM\s+\S*jitsi/m);
    }
  });
});

test.describe('live Jitsi', () => {
  const live = stand();

  test('AC-2: after Admit every tile is a room participant: stock Mute/Kick, count = tiles + operator + robot', async ({ browser }) => {
    test.setTimeout(120_000);
    const { engine, robot, wire } = await live.open(browser);
    await ask(robot, ['Litescrape', 'Simple Free Tools']);
    await act(robot, 'admit', 'Litescrape');
    await act(robot, 'admit', 'Simple Free Tools');
    await expect.poll(() => wire.some(streamEnd), { timeout: 30_000, message: 'stream did not finish' }).toBe(true);
    // tools left, program tiles joined and settled; the engine frame has one canvas per tile (plus the Switchboard)
    await expect.poll(async () => (await members(robot)).some((m) => /^[🛒💬]/u.test(m.name)), { timeout: 30_000 }).toBe(false);
    await robot.waitForTimeout(2_000);

    const tiles = Object.keys(await frames(engine));
    const room = await members(robot); // room participants excluding robot itself
    console.log('tiles:', tiles, '| participants:', room.map((m) => m.name));
    expect(tiles, 'Switchboard is both operator and tile').toContain('switchboard');
    expect(tiles.length, 'besides the operator, program tiles').toBeGreaterThanOrEqual(4);
    expect(room.some((m) => m.name.includes('Switchboard')), 'operator in the participant list').toBe(true);
    expect(room.length, 'participants (without robot) = tiles; with robot, tiles + 1').toBe(tiles.length);
    expect(new Set(room.map((m) => m.id)).size, 'ids are unique').toBe(room.length);

    // stock Mute (conference.muteParticipant from the moderator) is accepted by every tile; act throws if the tile is missing
    const names = room.map((m) => m.name).filter((n) => !n.includes('Switchboard')); // Mute Switchboard = $0-only, leave it alone
    for (const n of names) await act(robot, 'mute', n);
    // stock Kick removes exactly that tile from the room
    const victim = 'AirPods Max';
    const stay = room.filter((m) => !m.name.includes(victim)).map((m) => m.id).sort();
    await act(robot, 'kick', victim);
    await expect.poll(async () => (await members(robot)).some((m) => m.name.includes(victim)), { timeout: 10_000 }).toBe(false);
    expect((await members(robot)).map((m) => m.id).sort()).toEqual(stay);
  });
});
