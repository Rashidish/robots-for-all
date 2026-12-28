// The wall of fame's class boards on screen (nuggets NG-e2b; NG-31, NG-35 to NG-38; migrations
// 0551, 0552) on a 360 px phone: the teacher chooses who sees the board and sees it; a learner
// picks a wall name from our words and sees the boards opened for the class; a parent switches
// their child off the boards. /db/ is faked.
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

const TOP = Array.from({ length: 10 }, (_, i) => ({
  place: i + 1,
  adjective: 'brave',
  animal: 'kudu',
  number: i + 1,
  stars: 30 - i,
  me: false,
  taking_part: 14
}));

test('a teacher opens the board to the whole class and sees the top 10', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.addInitScript((s) => localStorage.setItem('rfa-session', s), SESSION);
  let chose: unknown = null;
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
        if (url.searchParams.get('select') === 'nuggets_board')
          return route.fulfill(json([{ nuggets_board: 'staff' }]));
        return route.fulfill(
          json([
            {
              id: 'c1',
              organisation_id: 'o1',
              name: 'Grade 5A',
              grade_band: '5-6',
              language: 'en',
              class_code: 'BCDFGH',
              enrol_token: 'f'.repeat(32)
            }
          ])
        );
      case '/db/rest/v1/class_learners':
        return route.fulfill(json([{ class_id: 'c1' }]));
      case '/db/rest/v1/rpc/nuggets_class_board':
        return route.fulfill(json(TOP));
      case '/db/rest/v1/rpc/set_class_nuggets_board':
        chose = route.request().postDataJSON();
        return route.fulfill(json(null));
      default:
        return route.fulfill(json(url.pathname.includes('/rpc/') ? null : []));
    }
  });

  await page.goto('/account/');
  await page.locator('summary', { hasText: 'Grade 5A' }).click();
  const wall = page.getByTestId('class-wall');
  await wall.locator('summary').click();
  await expect(wall.getByTestId('class-wall-count')).toHaveText('Taking part: 14');
  const rows = wall.getByTestId('class-wall-board').locator('li');
  await expect(rows).toHaveCount(10);
  await expect(rows.first()).toContainText('Brave Kudu 1');
  await expect(rows.first()).toContainText('30 stars');
  await expect(wall.getByTestId('class-wall-staff')).toBeChecked();
  await wall.getByTestId('class-wall-all').check();
  await expect.poll(() => chose).toEqual({ p_class: 'c1', p_who: 'class' });
  await noOverflow(page);
});

test('a learner picks a wall name and sees the class board, with their own place', async ({
  page
}) => {
  await page.setViewportSize({ width: 360, height: 780 });
  let named: unknown = null;
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    switch (url.pathname) {
      case '/db/rest/v1/rpc/my_nuggets_wall':
        return route.fulfill(
          json({
            adjective: null,
            animal: null,
            number: null,
            classes: [{ id: 'c1', name: 'Grade 5A' }]
          })
        );
      case '/db/rest/v1/rpc/set_nuggets_wall_name':
        named = route.request().postDataJSON();
        return route.fulfill(json(null));
      case '/db/rest/v1/rpc/nuggets_class_board':
        return route.fulfill(
          json([
            ...TOP,
            {
              place: 13,
              adjective: 'swift',
              animal: 'rhino',
              number: 42,
              stars: 3,
              me: true,
              taking_part: 14
            }
          ])
        );
      default:
        return route.fulfill(json(url.pathname.includes('/rpc/') ? null : []));
    }
  });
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
  const wall = page.getByTestId('wall');
  await expect(wall).toBeVisible();
  await expect(wall.getByTestId('wall-yours')).toHaveText(
    'No wall name yet, so you are on no board.'
  );
  // Only our words can be picked: there is nothing to type.
  await expect(wall.locator('input[type="text"], textarea')).toHaveCount(0);
  await wall.locator('select[name="adjective"]').selectOption('swift');
  await wall.locator('select[name="animal"]').selectOption('rhino');
  await wall.locator('select[name="number"]').selectOption('42');
  await wall.getByTestId('wall-keep').click();
  await expect(wall.getByTestId('wall-yours')).toHaveText('Your wall name: Swift Rhino 42');
  expect(named).toEqual({
    p_learner: LEARNER,
    p_adjective: 'swift',
    p_animal: 'rhino',
    p_number: 42
  });
  const board = wall.getByTestId('wall-board').first();
  await expect(board).toContainText('Board: Grade 5A');
  await expect(board.locator('li')).toHaveCount(10);
  await expect(board.getByTestId('wall-your-place')).toHaveText('Your place: 13');
  await noOverflow(page);
});

test('a parent switches their child off the class boards', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.addInitScript((s) => localStorage.setItem('rfa-session', s), SESSION);
  let hidden: unknown = null;
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    switch (url.pathname) {
      case '/db/rest/v1/rpc/my_parent_settings':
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
      case '/db/rest/v1/rpc/my_children_walls':
        return route.fulfill(
          json([
            {
              learner: LEARNER,
              nickname: 'Sipho',
              adjective: 'swift',
              animal: 'rhino',
              number: 42,
              hidden: false
            }
          ])
        );
      case '/db/rest/v1/rpc/set_nuggets_wall_hidden':
        hidden = route.request().postDataJSON();
        return route.fulfill(json(null));
      case '/db/rest/v1/adults':
        return route.fulfill(json([{ display_name: 'Ma Dube' }]));
      default:
        return route.fulfill(json(url.pathname.includes('/rpc/') ? null : []));
    }
  });
  await page.goto('/account/');
  const wall = page.getByTestId('parent-wall');
  await expect(wall).toBeVisible();
  await expect(wall.locator('select').first()).toHaveValue('swift');
  const show = wall.getByTestId('parent-wall-show');
  await expect(show).toBeChecked();
  await show.uncheck();
  await expect.poll(() => hidden).toEqual({ p_learner: LEARNER, p_hidden: true });
  await noOverflow(page);
});
