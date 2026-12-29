// The wall of fame's class boards on screen (nuggets NG-31, NG-35 to NG-38; NG-e2b) on a 360 px
// phone: the teacher sees the class's board and shows it to the whole class, the parent picks the
// child's wall name and keeps the child off boards others see, and a signed-in learner sees their
// class's board on /nuggets/wall/ (a small board: no places, only how many take part) and picks a
// wall name from the word list; the teacher switches the board to this week and to this term
// (NG-e3a: no term dates set, so the term board says so) and to Fastest this week on this week's
// Nugget, times in minutes and seconds (NG-e3b2). /db/ is faked.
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
type Call = { fn: string; body: unknown };

const noOverflow = (page: Page) =>
  page
    .evaluate(() => document.documentElement.scrollWidth > 360)
    .then((o) => expect(o).toBe(false));

const ADJ = [
  'swift',
  'brave',
  'clever',
  'bright',
  'happy',
  'mighty',
  'quiet',
  'lucky',
  'busy',
  'gentle',
  'bold',
  'sunny'
];

test('a teacher sees the class board and shows it to the whole class', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.addInitScript((s) => localStorage.setItem('rfa-session', s), SESSION);
  const calls: Call[] = [];
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    const rpc = /^\/db\/rest\/v1\/rpc\/(\w+)$/.exec(url.pathname)?.[1];
    if (rpc) calls.push({ fn: rpc, body: route.request().postDataJSON() });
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
      case '/db/rest/v1/rpc/nuggets_class_fastest':
        return route.fulfill(
          json(
            ADJ.map((a, i) => ({
              place: i + 1,
              adjective: a,
              animal: 'zebra',
              number: i + 1,
              ms: 65_000 + i * 1000,
              me: false,
              taking_part: 12
            })).slice(0, 10)
          )
        );
      case '/db/rest/v1/rpc/nuggets_class_board_by': {
        const body = route.request().postDataJSON() as { p_view: string };
        if (body.p_view === 'term')
          return route.fulfill({
            status: 400,
            contentType: 'application/json',
            body: JSON.stringify({ message: 'no term dates are set for this class' })
          });
        const week = body.p_view === 'week';
        return route.fulfill(
          json(
            ADJ.map((a, i) => ({
              place: i + 1,
              adjective: week ? ADJ[11 - i] : a,
              animal: 'rhino',
              number: i + 1,
              score: (week ? 10 : 30) - i,
              me: false,
              taking_part: 12
            })).slice(0, 10)
          )
        );
      }
      default:
        return route.fulfill(json(rpc ? null : []));
    }
  });

  await page.goto('/account/');
  await page.locator('summary', { hasText: 'Grade 5A' }).click();
  const panel = page.getByTestId('class-nugget-board');
  await panel.locator('summary').click();
  await expect(panel.getByTestId('nugget-board-row')).toHaveCount(10);
  await expect(panel.getByTestId('nugget-board-row').first()).toContainText('Swift Rhino 1');
  await expect(panel.getByText('Taking part: 12')).toBeVisible();
  await expect(panel.getByTestId('nugget-board-way')).toHaveValue('stars-all');
  await panel.getByLabel('Show the board for').selectOption('stars-week');
  await expect(panel.getByTestId('nugget-board-row').first()).toContainText('Sunny Rhino 1');
  await expect(panel.getByTestId('nugget-board-row').first()).toContainText('10');
  expect(calls).toContainEqual({
    fn: 'nuggets_class_board_by',
    body: { p_class: 'c1', p_way: 'stars', p_view: 'week' }
  });
  await panel.getByLabel('Show the board for').selectOption('stars-term');
  await expect(panel.getByTestId('nugget-board-no-term')).toBeVisible();
  await panel.getByLabel('Show the board for').selectOption('shortest-all');
  await expect(panel.getByRole('columnheader', { name: 'Shortest' })).toBeVisible();
  // NG-e3b2: Fastest this week on this week's Nugget, the one worked out on the phone.
  await panel.getByLabel('Show the board for').selectOption('fastest-week');
  await expect(panel.getByTestId('nugget-board-row').first()).toContainText('Swift Zebra 1');
  await expect(panel.getByTestId('nugget-board-row').first()).toContainText('1 min 05 s');
  const fastest = calls.find((c) => c.fn === 'nuggets_class_fastest');
  expect(fastest?.body).toMatchObject({ p_class: 'c1' });
  expect(typeof (fastest?.body as { p_nugget: unknown }).p_nugget).toBe('string');
  await expect(panel.getByTestId('nugget-board-who-staff')).toBeChecked();
  await panel.getByLabel('The whole class').check();
  await expect(panel.getByText('Saved: The whole class.')).toBeVisible();
  expect(calls).toContainEqual({
    fn: 'set_class_nuggets_board',
    body: { p_class: 'c1', p_who: 'class' }
  });
  await noOverflow(page);
});

test('a parent picks the wall name and keeps the child off boards others see', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.addInitScript((s) => localStorage.setItem('rfa-session', s), SESSION);
  const calls: Call[] = [];
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    const rpc = /^\/db\/rest\/v1\/rpc\/(\w+)$/.exec(url.pathname)?.[1];
    if (rpc) calls.push({ fn: rpc, body: route.request().postDataJSON() });
    if (url.pathname === '/db/rest/v1/learners')
      return route.fulfill(
        json([
          {
            id: 'l1',
            nickname: 'Thandi R',
            grade: 5,
            avatar: 'rocket',
            language: 'en',
            created_at: '2026-11-25T05:00:00Z',
            wall_adjective: 'brave',
            wall_animal: 'kudu',
            wall_number: 7,
            nuggets_wall_hidden: false
          }
        ])
      );
    return url.pathname.startsWith('/db/rest/v1/')
      ? route.fulfill(json(rpc ? null : []))
      : route.fulfill({ status: 404, body: '{}' });
  });

  await page.goto('/account/');
  const wall = page.getByTestId('child-wall');
  await expect(wall.locator('summary')).toContainText('Nugget wall of fame: Shown');
  await wall.locator('summary').click();
  await expect(wall.getByTestId('wall-name-now')).toHaveText('Wall name: Brave Kudu 7');
  await wall.getByTestId('wall-animal').selectOption('meerkat');
  await wall.getByTestId('wall-name-save').click();
  await expect(wall.getByText('Wall name saved.')).toBeVisible();
  await expect(wall.getByTestId('wall-name-now')).toHaveText('Wall name: Brave Meerkat 7');
  await wall.getByLabel('Keep my child off the boards others see').check();
  await expect(wall.getByText('Your child is now off every board others see.')).toBeVisible();
  await expect(wall.locator('summary')).toContainText('Nugget wall of fame: Hidden');
  expect(calls).toContainEqual({
    fn: 'set_nuggets_wall_name',
    body: { p_learner: 'l1', p_adjective: 'brave', p_animal: 'meerkat', p_number: 7 }
  });
  expect(calls).toContainEqual({
    fn: 'set_nuggets_wall_hidden',
    body: { p_learner: 'l1', p_hidden: true }
  });
  await noOverflow(page);
});

test('a learner sees the class board and picks a wall name', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  const calls: Call[] = [];
  let named = false;
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    const rpc = /^\/db\/rest\/v1\/rpc\/(\w+)$/.exec(url.pathname)?.[1];
    if (rpc) calls.push({ fn: rpc, body: route.request().postDataJSON() });
    switch (url.pathname) {
      case '/db/rest/v1/learners':
        return route.fulfill(
          json([
            named
              ? {
                  wall_adjective: 'lucky',
                  wall_animal: 'lion',
                  wall_number: 3,
                  nuggets_wall_hidden: false
                }
              : {
                  wall_adjective: null,
                  wall_animal: null,
                  wall_number: null,
                  nuggets_wall_hidden: false
                }
          ])
        );
      case '/db/rest/v1/rpc/set_nuggets_wall_name':
        named = true;
        return route.fulfill(json(null));
      case '/db/rest/v1/rpc/nuggets_class_fastest':
        return route.fulfill(
          json([
            {
              place: null,
              adjective: 'lucky',
              animal: 'lion',
              number: 3,
              ms: 42_300,
              me: true,
              taking_part: 4
            }
          ])
        );
      case '/db/rest/v1/rpc/my_nuggets_boards':
        return route.fulfill(json([{ class_id: 'c1', class_name: 'Grade 5A' }]));
      case '/db/rest/v1/rpc/nuggets_class_board_by':
        return route.fulfill(
          json([
            named
              ? {
                  place: null,
                  adjective: 'lucky',
                  animal: 'lion',
                  number: 3,
                  score: 6,
                  me: true,
                  taking_part: 4
                }
              : {
                  place: null,
                  adjective: null,
                  animal: null,
                  number: null,
                  score: 6,
                  me: true,
                  taking_part: 3
                }
          ])
        );
      default:
        return route.fulfill(json(rpc ? null : []));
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
  await page.getByTestId('wall-link').click();
  await expect(page).toHaveURL(/\/nuggets\/wall\/$/);
  const wall = page.getByTestId('nugget-wall');
  await expect(wall.getByTestId('wall-name-now')).toHaveText(
    'No wall name yet, so you are on no board.'
  );
  await expect(page.getByRole('heading', { name: 'Grade 5A' })).toBeVisible();
  await expect(wall.getByTestId('nugget-board-small')).toBeVisible();
  await expect(wall.getByTestId('nugget-board-row')).toHaveCount(0);
  await expect(wall.getByTestId('nugget-board-mine')).toContainText('Your stars: 6');
  await wall.getByTestId('wall-adjective').selectOption('lucky');
  await wall.getByTestId('wall-animal').selectOption('lion');
  await wall.getByTestId('wall-number').selectOption('3');
  await wall.getByTestId('wall-name-save').click();
  await expect(wall.getByText('Wall name saved.')).toBeVisible();
  await expect(wall.getByTestId('wall-name-now')).toHaveText('Wall name: Lucky Lion 3');
  await expect(wall.getByTestId('nugget-board-mine')).toContainText('You: Lucky Lion 3');
  expect(calls).toContainEqual({
    fn: 'set_nuggets_wall_name',
    body: { p_learner: LEARNER, p_adjective: 'lucky', p_animal: 'lion', p_number: 3 }
  });
  // A best time in words, not "undefined s" (NG-e3b2 fix).
  await wall.getByTestId('nugget-board-way').selectOption('fastest-week');
  await expect(wall.getByTestId('nugget-board-mine')).toContainText(
    'Your best time this week: 42.3 s'
  );
  await noOverflow(page);
  const axe = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(axe.violations).toEqual([]);
});
