// AC-2 (ACCEPTANCE.md), P0 — настоящий Jitsi. Автоматическая часть: каждая плитка — участник комнаты (видна в списке
// участников robot-модератора, у каждой штатный Mute, Kick уводит её из комнаты), число участников = плитки + оператор
// + robot; образы — стоковые, изменения только .env/конфиг. Часть «кадр: сетка, Lobby, меню плитки, Poll» — ручная.
import { expect, test } from '@playwright/test';
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { act, ask, frames, members, stand, streamEnd } from './stand.ts';

test.describe('статика: образы стоковые', () => {
  const tag = /^JITSI_IMAGE_VERSION=(\S+)/m.exec(readFileSync('deploy/jitsi/.env.example', 'utf8'))?.[1];
  const files = execSync('git ls-files deploy', { encoding: 'utf8' }).split('\n').filter(Boolean);

  test('AC-2: deploy/ — тег jitsi закреплён, своих образов jitsi нет', () => {
    expect(tag, 'JITSI_IMAGE_VERSION в deploy/jitsi/.env.example').toMatch(/^stable-\d+/);
    for (const f of ['deploy/jitsi-dev.sh', 'deploy/vm/setup.sh']) // тот же тег релиза docker-jitsi-meet во всех местах
      expect(readFileSync(f, 'utf8'), f).toMatch(new RegExp(`^JITSI_TAG=${tag}\\b`, 'm'));
    expect(files.filter((f) => f.startsWith('deploy/jitsi/') && /dockerfile/i.test(f)), 'Dockerfile у Jitsi').toEqual([]);
    for (const f of files.filter((f) => /dockerfile|compose.*\.ya?ml$/i.test(f))) { // единственный наш образ — приложение, не Jitsi
      const text = readFileSync(f, 'utf8');
      expect(text, f).not.toMatch(/^\s*(FROM|image:)\s*\S*jitsi\//m);
      if (/dockerfile/i.test(f)) expect(text, f).not.toMatch(/^FROM\s+\S*jitsi/m);
    }
  });
});

test.describe('живой Jitsi', () => {
  const live = stand();

  test('AC-2: после Admit каждая плитка — участник комнаты: Mute/Kick штатно, число = плитки + оператор + robot', async ({ browser }) => {
    test.setTimeout(120_000);
    const { engine, robot, wire } = await live.open(browser);
    await ask(robot, ['Litescrape', 'Simple Free Tools']);
    await act(robot, 'admit', 'Litescrape');
    await act(robot, 'admit', 'Simple Free Tools');
    await expect.poll(() => wire.some(streamEnd), { timeout: 30_000, message: 'стрим не закончился' }).toBe(true);
    // инструменты ушли, плитки программы вошли и устоялись; в кадре движка — по канвасу на каждую плитку (и Switchboard)
    await expect.poll(async () => (await members(robot)).some((m) => /^[🛒💬]/u.test(m.name)), { timeout: 30_000 }).toBe(false);
    await robot.waitForTimeout(2_000);

    const tiles = Object.keys(await frames(engine));
    const room = await members(robot); // участники комнаты без самого robot
    console.log('плитки:', tiles, '| участники:', room.map((m) => m.name));
    expect(tiles, 'Switchboard — оператор и плитка').toContain('switchboard');
    expect(tiles.length, 'кроме оператора — плитки программы').toBeGreaterThanOrEqual(4);
    expect(room.some((m) => m.name.includes('Switchboard')), 'оператор в списке участников').toBe(true);
    expect(room.length, 'участников (без robot) = плитки; с robot — плитки + 1').toBe(tiles.length);
    expect(new Set(room.map((m) => m.id)).size, 'id уникальны').toBe(room.length);

    // штатный Mute (conference.muteParticipant от модератора) принимается у каждой плитки; act бросает, если плитки нет
    const names = room.map((m) => m.name).filter((n) => !n.includes('Switchboard')); // Mute Switchboard = $0-only, не трогаем
    for (const n of names) await act(robot, 'mute', n);
    // штатный Kick уводит из комнаты ровно её
    const victim = 'AirPods Max';
    const stay = room.filter((m) => !m.name.includes(victim)).map((m) => m.id).sort();
    await act(robot, 'kick', victim);
    await expect.poll(async () => (await members(robot)).some((m) => m.name.includes(victim)), { timeout: 10_000 }).toBe(false);
    expect((await members(robot)).map((m) => m.id).sort()).toEqual(stay);
  });
});
