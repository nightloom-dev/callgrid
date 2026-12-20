// AC-23 (ACCEPTANCE.md), P0 — публичный лаунчер, лимиты и конец сессии (SPEC §6.5; unit: tests/launcher/launcher.test.ts).
// Лимит MAX_SESSIONS: третий клик видит «All rooms are busy, retrying…», после конца сессии входит сам. TTL закрывает
// сессию и освобождает слот; падение движка (SIGKILL его Chromium) тоже. «Боты ушли из комнаты» — test.fixme: сейчас
// оператор висит в комнате ~60 с после конца сессии (баг, см. fixme). Ручная часть на VM (unwinned) — не здесь.
import { expect, test, type Browser, type Page } from '@playwright/test';
import { inRoom, launcherStand, members } from './stand.ts';

type Live = ReturnType<typeof launcherStand>;
const GRACE_MS = 15_000; // после конца сессии (TTL или падение): sweeper лаунчера 2 с + выход ботов из комнаты

/** Боты движка в комнате (без человека лаунчера — он 'You'), по robot-модератору. */
const bots = async (robot: Page) => (await members(robot)).filter((m) => m.name !== 'You').map((m) => m.name);

/** Клик → человек в комнате, robot рядом, оператор на месте. */
async function join(live: Live, browser: Browser) {
  const { page, url, t0 } = await live.click();
  await expect.poll(() => inRoom(page), { timeout: 15_000 }).toBe(true);
  const robot = await live.robot(browser, await url);
  await expect.poll(async () => (await bots(robot)).some((n) => n.includes('Switchboard')), { timeout: 15_000, message: 'оператора нет в комнате' }).toBe(true);
  return { page, robot, t0 };
}

test.describe('MAX_SESSIONS=2', () => {
  const live = launcherStand({ MAX_SESSIONS: '2', SESSION_TTL_S: '25' });

  test('AC-23: третья сессия — «All rooms are busy, retrying…», после конца сессий входит сама', async () => {
    test.setTimeout(120_000);
    for (let i = 0; i < 2; i++) {
      const { page } = await live.click();
      await expect.poll(() => inRoom(page), { timeout: 15_000 }).toBe(true);
    }

    const c = await live.click();
    await expect(c.page.locator('#msg'), 'страница «занято» с автоповтором').toHaveText(/All rooms are busy, retrying/, { timeout: 10_000 });
    expect(await inRoom(c.page), 'пока заняты оба слота, третий не в комнате').toBe(false);
    // TTL (25 с) кончает первые две сессии; автоповтор страницы сам пускает третьего — клик не повторяем
    await expect.poll(() => inRoom(c.page), { timeout: 60_000, intervals: [500], message: 'третий не вошёл сам после конца сессии' }).toBe(true);
  });
});

test.describe('SESSION_TTL_S: слот', () => {
  const live = launcherStand({ MAX_SESSIONS: '1', SESSION_TTL_S: '20' });

  test('AC-23: TTL кончает сессию — слот свободен, следующий клик входит', async ({ browser }) => {
    test.setTimeout(120_000);
    const { t0 } = await join(live, browser);
    await new Promise((r) => setTimeout(r, Math.max(0, t0 + 20_000 + GRACE_MS - Date.now())));
    const next = await live.click();
    await expect.poll(() => inRoom(next.page), { timeout: 30_000, message: 'слот не освободился после TTL' }).toBe(true);
  });
});

test.describe('SESSION_TTL_S: боты', () => {
  const live = launcherStand({ SESSION_TTL_S: '20' });

  // БАГ (callgrid-hzf.15): оператор остаётся в комнате ~60 с после TTL (замер: клик → боты ушли ≈ 82 с при TTL 20 с) — движок убивают сразу
  // после session.end, выход ботов из MUC не успевает, Prosody держит призрак до тайм-аута.
  test.fixme('AC-23: TTL закрывает комнату — боты движка ушли ≤ 15 с после TTL', async ({ browser }) => {
    test.setTimeout(240_000);
    const { robot, t0 } = await join(live, browser);
    await expect.poll(() => bots(robot), { timeout: 20_000 + GRACE_MS + 5_000 }).toEqual([]);
    expect(Date.now() - t0).toBeLessThanOrEqual(20_000 + GRACE_MS);
  });
});

test.describe('падение движка: слот', () => {
  const live = launcherStand({ MAX_SESSIONS: '1' });

  test('AC-23: убит Chromium движка — сессия завершена, слот свободен', async ({ browser }) => {
    test.setTimeout(120_000);
    await join(live, browser);
    const pids = live.enginePids();
    expect(pids.length, 'Chromium движка найден').toBeGreaterThan(0);
    for (const p of pids) process.kill(p, 'SIGKILL');
    // MAX_SESSIONS=1: новый клик пускает, только если сессия завершена и слот освобождён (движок поднимается заново)
    const next = await live.click();
    await expect.poll(() => inRoom(next.page), { timeout: 30_000, message: 'слот не освободился после падения' }).toBe(true);
  });
});

test.describe('падение движка: боты', () => {
  const live = launcherStand({ MAX_SESSIONS: '1' });

  // БАГ (callgrid-hzf.16): после падения Chromium оператор остаётся в комнате (≥ 30 с, ~60 с до тайм-аута Prosody) — «зависший бот».
  test.fixme('AC-23: падение движка — зависших ботов в комнате нет ≤ 15 с', async ({ browser }) => {
    test.setTimeout(120_000);
    const { robot } = await join(live, browser);
    for (const p of live.enginePids()) process.kill(p, 'SIGKILL');
    await expect.poll(() => bots(robot), { timeout: GRACE_MS, message: 'после падения движка в комнате остались боты' }).toEqual([]);
  });
});
