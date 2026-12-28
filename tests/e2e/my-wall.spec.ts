// The wall of fame on the learner's own page (nuggets NG-31, NG-35 to NG-37; NG-e2b): the
// learner picks a wall name from the word list and sees the class board their teacher opened,
// their own row marked. The learner's session is put on the phone directly; /db/ is faked.
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

const LEARNER = '22222222-2222-4222-8222-222222222222';
const TOKEN = 'learner.token.sig';

async function signIn(page: Page, onDb: (url: URL, body: unknown) => unknown) {
  await page.route('**/db/rest/v1/**', (route) => {
    const url = new URL(route.request().url());
    const posted = route.request().method() === 'POST' ? route.request().postDataJSON() : null;
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(onDb(url, posted) ?? [])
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
            nickname: 'Sipho',
            avatar: 'rocket',
            token,
            expiresAt: Math.floor(Date.now() / 1000) + 86400
          });
          tx.oncomplete = () => resolve();
        };
      });
      sessionStorage.setItem('rfa-learner-now', JSON.stringify({ id, at: Date.now() }));
    },
    { id: LEARNER, token: TOKEN }
  );
  await page.goto('/me/');
}

test('a learner picks a wall name and sees the class board', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  let picked: unknown = null;
  await signIn(page, (url, body) => {
    if (url.pathname === '/db/rest/v1/learners' && url.searchParams.get('select')?.includes('wall'))
      return [
        { wall_adjective: null, wall_animal: null, wall_number: null, nuggets_wall_hidden: false }
      ];
    if (url.pathname === '/db/rest/v1/learners') return [{ grade: 5 }];
    if (url.pathname.endsWith('/rpc/set_nuggets_wall_name')) {
      picked = body;
      return null;
    }
    if (url.pathname.endsWith('/rpc/my_nuggets_boards'))
      return [{ class_id: 'c1', class_name: 'Grade 5A' }];
    if (url.pathname.endsWith('/rpc/nuggets_class_board'))
      return picked
        ? [
            {
              place: 1,
              adjective: 'swift',
              animal: 'lion',
              number: 3,
              stars: 25,
              me: false,
              taking_part: 12
            },
            {
              place: 4,
              adjective: 'brave',
              animal: 'kudu',
              number: 42,
              stars: 12,
              me: true,
              taking_part: 12
            }
          ]
        : [
            {
              place: null,
              adjective: null,
              animal: null,
              number: null,
              stars: null,
              me: false,
              taking_part: 12
            }
          ];
    return url.pathname.includes('/rpc/') ? null : [];
  });
  const wall = page.getByTestId('my-wall');
  await expect(wall.getByTestId('my-wall-name')).toHaveText(
    'You have no wall name yet, so you are on no board.'
  );
  await wall.getByTestId('my-wall-adjective').selectOption('brave');
  await wall.getByTestId('my-wall-animal').selectOption('kudu');
  await wall.getByTestId('my-wall-number').fill('42');
  await wall.getByRole('button', { name: 'Save my wall name' }).click();
  await expect(wall.getByRole('status')).toHaveText('Saved.');
  expect(picked).toEqual({
    p_learner: LEARNER,
    p_adjective: 'brave',
    p_animal: 'kudu',
    p_number: 42
  });
  await expect(wall.getByTestId('my-wall-name')).toHaveText('Your wall name: Brave Kudu 42');
  const rows = wall.getByTestId('my-wall-row');
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText('Swift Lion 3');
  await expect(rows.last()).toContainText('Brave Kudu 42 (You)');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > 360);
  expect(overflow).toBe(false);
});
