// Nuggets NG-e2a (docs/specs/nuggets.md NG-31, NG-35 to NG-38) on a 360 px phone: the wall of fame
// page signed out; a learner picks a wall name from the word list, sees their class board (top 10
// and their own place), and stars that waited on the phone go once there is a connection;
// a teacher sees a small board (no ranks) and chooses who sees it. /db/ is faked.
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures';

const LEARNER = '11111111-1111-4111-8111-111111111111';
const TOKEN = 'learner.token.sig';
const CLASS = '22222222-2222-4222-8222-222222222222';

async function fits(page: import('@playwright/test').Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  const axe = await new AxeBuilder({ page }).include('main').analyze();
  expect(axe.violations).toEqual([]);
}

const ADJ = ['swift', 'brave', 'clever', 'bright', 'happy', 'mighty', 'quiet', 'lucky', 'busy'];
const top = ADJ.map((adjective, i) => ({
  place: i + 1,
  adjective,
  animal: 'kudu',
  number: i + 1,
  stars: 30 - i,
  me: false,
  taking_part: 14
}));

test('signed out, the page says to sign in', async ({ page }) => {
  await page.goto('/nuggets/wall/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Wall of fame');
  await expect(page.getByText('Sign in as a learner')).toBeVisible();
  await fits(page);
});

test('a learner picks a wall name, sees the board, and waiting stars go', async ({ page }) => {
  const calls: { fn: string; body: Record<string, unknown> }[] = [];
  let name: Record<string, unknown> | null = null;
  await page.route('**/db/rest/v1/rpc/**', async (route) => {
    const fn = new URL(route.request().url()).pathname.split('/').pop() ?? '';
    const body = (route.request().postDataJSON() ?? {}) as Record<string, unknown>;
    calls.push({ fn, body });
    let reply: unknown = null;
    if (fn === 'my_nuggets_wall')
      reply = {
        learner: true,
        name,
        hidden: false,
        boards: [{ class: CLASS, name: 'Grade 5A', who: 'class', staff: false }]
      };
    if (fn === 'set_nuggets_wall_name')
      name = { adjective: body['p_adjective'], animal: body['p_animal'], number: body['p_number'] };
    if (fn === 'nuggets_class_board')
      reply = [...top, { place: 12, ...name, stars: 4, me: true, taking_part: 14 }];
    if (fn === 'record_nugget_stars') reply = 2;
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(reply)
    });
  });

  await page.goto('/class/');
  await page.evaluate(
    async ({ id, token }) => {
      await new Promise<void>((resolve, reject) => {
        const req = indexedDB.open('rfa-learners', 1);
        req.onupgradeneeded = () =>
          req.result.createObjectStore('sessions', { keyPath: 'learnerId' });
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const tx = req.result.transaction('sessions', 'readwrite');
          tx.objectStore('sessions').put({
            learnerId: id,
            nickname: 'Thandi R',
            avatar: 'rocket',
            token,
            expiresAt: Math.floor(Date.now() / 1000) + 86400
          });
          tx.oncomplete = () => resolve();
        };
      });
      sessionStorage.setItem('rfa-learner-now', JSON.stringify({ id, at: Date.now() }));
      // Stars this learner earned in the editor while offline, waiting on the phone.
      localStorage.setItem(
        'rfa-nugget-send',
        JSON.stringify({
          [id]: {
            'fix-the-turn': { nugget: 'fix-the-turn', stars: 2, size: 7, solvedAt: Date.now() }
          }
        })
      );
    },
    { id: LEARNER, token: TOKEN }
  );

  await page.goto('/nuggets/wall/');
  await expect(page.getByText('You have no wall name yet')).toBeVisible();
  // The waiting stars went, with the learner's own session.
  await expect.poll(() => calls.filter((c) => c.fn === 'record_nugget_stars').length).toBe(1);
  expect(calls.find((c) => c.fn === 'record_nugget_stars')?.body).toMatchObject({
    p_nugget: 'fix-the-turn',
    p_stars: 2,
    p_size: 7
  });
  expect(await page.evaluate(() => localStorage.getItem('rfa-nugget-send'))).toBe('{}');

  await page.getByLabel('Word').selectOption('swift');
  await page.getByLabel('Animal').selectOption('rhino');
  await page.getByLabel('Number (1 to 99)').fill('42');
  await page.getByRole('button', { name: 'Save my wall name' }).click();
  await expect(page.getByText('Your wall name is Swift Rhino 42.')).toBeVisible();
  expect(calls.find((c) => c.fn === 'set_nuggets_wall_name')?.body).toEqual({
    p_learner: LEARNER,
    p_adjective: 'swift',
    p_animal: 'rhino',
    p_number: 42
  });

  // The class's one board opens by itself: the top and your own place, marked.
  const rows = page.locator('table tbody tr');
  await expect(rows).toHaveCount(10);
  await expect(rows.last()).toContainText('Swift Rhino 42 (you)');
  await expect(rows.last()).toContainText('12');
  await expect(page.getByText('14 taking part.')).toBeVisible();
  await fits(page);
  await page.screenshot({ path: 'test-results/nuggets-wall-360.png' });
});

test('a teacher sees a small board without ranks and chooses who sees it', async ({ page }) => {
  const calls: { fn: string; body: Record<string, unknown> }[] = [];
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    const fn = url.pathname.split('/').pop() ?? '';
    const body = (route.request().postDataJSON() ?? {}) as Record<string, unknown>;
    calls.push({ fn, body });
    let reply: unknown = null;
    if (fn === 'my_nuggets_wall')
      reply = {
        learner: false,
        name: null,
        hidden: false,
        boards: [{ class: CLASS, name: 'Grade 5A', who: 'staff', staff: true }]
      };
    if (fn === 'nuggets_class_board')
      reply = [
        {
          place: null,
          adjective: null,
          animal: null,
          number: null,
          stars: null,
          me: false,
          taking_part: 6
        }
      ];
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(reply)
    });
  });
  await page.addInitScript(() =>
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({
        accessToken: 'adult.token.sig',
        refreshToken: 'r1',
        expiresAt: Math.floor(Date.now() / 1000) + 3600,
        userId: 'u1'
      })
    )
  );
  await page.goto('/nuggets/wall/');
  await expect(
    page.getByText('6 taking part. A board shows places once 10 people take part.')
  ).toBeVisible();
  await expect(page.locator('table')).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Your wall name' })).toHaveCount(0);
  await page.getByLabel('Who sees this board').selectOption('class');
  await page.getByRole('button', { name: 'Save who sees it' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Saved.' })).toBeVisible();
  expect(calls.find((c) => c.fn === 'set_class_nuggets_board')?.body).toEqual({
    p_class: CLASS,
    p_who: 'class'
  });
  await fits(page);
});
