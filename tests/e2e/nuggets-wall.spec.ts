// The wall of fame on a 360 px phone (nuggets NG-31, NG-35 to NG-38, NG-e2b; migrations 0556,
// 0557): a teacher opens the class board to the class, a parent picks their child's wall name and
// keeps them off the boards, and a learner picks a wall name on /nuggets/wall/ and sees the board.
// /db/ is faked.
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

const SESSION = JSON.stringify({
  accessToken: 'a1',
  refreshToken: 'r1',
  expiresAt: 4102444800,
  userId: 'u1'
});
const LEARNER = '00000000-0000-4000-8000-0000000000a1';
const json = (body: unknown) => ({
  status: 200,
  contentType: 'application/json',
  body: JSON.stringify(body)
});
const noOverflow = (page: Page) =>
  page
    .evaluate(() => document.documentElement.scrollWidth > 360)
    .then((o) => expect(o).toBe(false));

/** Twelve on the board: places 1 to 10 for others, and the learner 12th. */
const TOP = Array.from({ length: 10 }, (_, i) => ({
  place: i + 1,
  adjective: 'swift',
  animal: 'rhino',
  number: i + 1,
  stars: 30 - i,
  me: false,
  taking_part: 12
}));

test('a teacher sees the class board and opens it to the class', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.addInitScript((s) => localStorage.setItem('rfa-session', s), SESSION);
  const chosen: unknown[] = [];
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    switch (url.pathname) {
      case '/db/rest/v1/organisation_staff':
        return route.fulfill(
          json([
            {
              role: 'admin',
              organisations: {
                id: 'o1',
                name: 'Sizwe Primary',
                kind: 'school',
                verified_at: '2026-11-25'
              }
            }
          ])
        );
      case '/db/rest/v1/classes':
        return route.fulfill(
          json(
            url.searchParams.get('select') === 'nuggets_board'
              ? [{ nuggets_board: 'staff' }]
              : [
                  {
                    id: 'c1',
                    organisation_id: 'o1',
                    name: 'Grade 5A',
                    grade_band: '5-6',
                    language: 'en',
                    class_code: 'BCDFGH',
                    enrol_token: 'f'.repeat(32)
                  }
                ]
          )
        );
      case '/db/rest/v1/class_learners':
        return route.fulfill(json([{ class_id: 'c1' }]));
      case '/db/rest/v1/rpc/nuggets_class_board':
        return route.fulfill(json(TOP));
      case '/db/rest/v1/rpc/set_class_nuggets_board':
        chosen.push(route.request().postDataJSON());
        return route.fulfill({ status: 204, body: '' });
      default:
        return route.fulfill(json(url.pathname.includes('/rpc/') ? null : []));
    }
  });

  await page.goto('/account/');
  await page.locator('summary', { hasText: 'Grade 5A' }).click();
  await page.locator('summary', { hasText: 'Wall of fame for this class' }).click();
  const box = page.getByTestId('class-nuggets-board');
  await expect(box.getByTestId('board-line')).toHaveCount(10);
  await expect(box.getByTestId('board-line').first()).toContainText('Swift Rhino 1');
  await expect(box.getByLabel("Only the class's teachers and coaches")).toBeChecked();
  await box.getByLabel("The class's learners too").check();
  await expect(box.getByText('Saved.')).toBeVisible();
  expect(chosen).toEqual([{ p_class: 'c1', p_who: 'class' }]);
  await noOverflow(page);
});

test('a parent picks their child’s wall name and keeps them off the boards', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.addInitScript((s) => localStorage.setItem('rfa-session', s), SESSION);
  const named: unknown[] = [];
  const hidden: unknown[] = [];
  await page.route('**/db/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/rpc/my_parent_settings'))
      return route.fulfill(
        json({
          is_parent: true,
          saved: true,
          channels: ['inbox'],
          send_day: 6,
          show_nickname: false,
          phone: null,
          consents: {}
        })
      );
    if (path.endsWith('/rpc/my_children_nuggets_wall'))
      return route.fulfill(
        json([
          {
            learner: LEARNER,
            nickname: 'Bee',
            adjective: null,
            animal: null,
            number: null,
            hidden: false
          }
        ])
      );
    if (path.endsWith('/rpc/set_nuggets_wall_name')) {
      named.push(route.request().postDataJSON());
      return route.fulfill({ status: 204, body: '' });
    }
    if (path.endsWith('/rpc/set_nuggets_wall_hidden')) {
      hidden.push(route.request().postDataJSON());
      return route.fulfill({ status: 204, body: '' });
    }
    if (path.endsWith('/adults')) return route.fulfill(json([{ display_name: 'Ma Dube' }]));
    return route.fulfill(json(path.includes('/rpc/') ? null : []));
  });

  await page.goto('/account/');
  const box = page.getByTestId('parent-nuggets-wall');
  await expect(box.getByRole('heading', { name: 'Bee' })).toBeVisible();
  await expect(box.getByText("No wall name yet, so you're on no board.")).toBeVisible();
  await box.getByLabel('Word').selectOption('brave');
  await box.getByLabel('Animal').selectOption('kudu');
  await box.getByLabel('Number (1 to 99)').fill('7');
  await box.getByRole('button', { name: 'Save the wall name' }).click();
  await expect(box.getByText('Wall name: Brave Kudu 7')).toBeVisible();
  expect(named).toEqual([
    { p_learner: LEARNER, p_adjective: 'brave', p_animal: 'kudu', p_number: 7 }
  ]);
  await box.getByLabel('Show on boards').uncheck();
  await expect.poll(() => hidden).toEqual([{ p_learner: LEARNER, p_hidden: true }]);
  await noOverflow(page);
});

test('a learner picks a wall name and sees their class board', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  let name: Record<string, unknown> = { adjective: null, animal: null, number: null };
  await page.route('**/db/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/db/rest/v1/rpc/my_nuggets_wall')
      return route.fulfill(json({ ...name, boards: [{ class: 'c1', name: 'Grade 5A' }] }));
    if (path === '/db/rest/v1/rpc/set_nuggets_wall_name') {
      const b = route.request().postDataJSON() as Record<string, unknown>;
      name = { adjective: b['p_adjective'], animal: b['p_animal'], number: b['p_number'] };
      return route.fulfill({ status: 204, body: '' });
    }
    if (path === '/db/rest/v1/rpc/nuggets_class_board')
      return route.fulfill(
        json(
          name['adjective']
            ? [...TOP, { ...name, place: 12, stars: 4, me: true, taking_part: 12 }]
            : TOP
        )
      );
    return route.fulfill(json(path.includes('/rpc/') ? null : []));
  });
  await page.goto('/nuggets/wall/');
  await expect(page.getByRole('link', { name: 'Sign in' }).first()).toBeVisible();
  await page.goto('/class/');
  await page.evaluate(
    async ({ id }) => {
      await new Promise<void>((resolve, reject) => {
        const req = indexedDB.open('rfa-learners', 1);
        req.onupgradeneeded = () =>
          req.result.createObjectStore('sessions', { keyPath: 'learnerId' });
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const tx = req.result.transaction('sessions', 'readwrite');
          tx.objectStore('sessions').put({
            learnerId: id,
            nickname: 'Sipho',
            avatar: 'rocket',
            token: 'learner.token.sig',
            expiresAt: Math.floor(Date.now() / 1000) + 86400
          });
          tx.oncomplete = () => resolve();
        };
      });
      sessionStorage.setItem('rfa-learner-now', JSON.stringify({ id, at: Date.now() }));
    },
    { id: LEARNER }
  );
  await page.goto('/nuggets/');
  await page.getByTestId('wall-link').click();
  const wall = page.getByTestId('nuggets-wall');
  await expect(wall.getByRole('heading', { name: 'Grade 5A' })).toBeVisible();
  await expect(wall.getByTestId('board-mine')).toHaveCount(0);
  await wall.getByLabel('Word').selectOption('bold');
  await wall.getByLabel('Animal').selectOption('lion');
  await wall.getByLabel('Number (1 to 99)').fill('150');
  await wall.getByRole('button', { name: 'Save the wall name' }).click();
  await expect(wall.getByRole('alert')).toContainText('1 to 99');
  await wall.getByLabel('Number (1 to 99)').fill('3');
  await wall.getByRole('button', { name: 'Save the wall name' }).click();
  await expect(wall.getByText('Wall name: Bold Lion 3')).toBeVisible();
  await expect(wall.getByTestId('board-mine')).toContainText('Bold Lion 3');
  await expect(wall.getByTestId('board-mine')).toContainText('12');
  expect(
    (await new AxeBuilder({ page }).include('[data-testid="nuggets-wall"]').analyze()).violations
  ).toEqual([]);
  await noOverflow(page);
});
