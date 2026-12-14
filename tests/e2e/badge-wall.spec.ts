// The learner's badge wall (badge wall spec BW-1 to BW-3, BW-10): badges earned with dates, next
// badges as outlines opening their lesson, the Junior wall in pictures only, and offline from the
// copy on the phone. The learner's session is put on the phone directly; /db/ is faked.
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

const LEARNER = '22222222-2222-4222-8222-222222222222';
const TOKEN = 'learner.token.sig';

const index = {
  badges: [
    { id: 'first-build', rule: { kind: 'lessons_done', count: 1 } },
    { id: 'lever-master', rule: { kind: 'mechanism_done', mechanism: 'lever' } },
    { id: 'cardboard-builder', rule: { kind: 'phase_done', phase: 1, count: 3 } }
  ],
  lessons: [
    { id: 'p1-lever-01', phase: 1, mechanism: 'lever' },
    { id: 'p1-lever-02', phase: 1, mechanism: 'lever' },
    { id: 'p1-crank-01', phase: 1, mechanism: 'crank' }
  ],
  boxes: {}
};

async function signIn(page: Page, grade: number) {
  await page.route('**/badges.json', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(index) })
  );
  await page.route('**/db/rest/v1/**', (route) => {
    const url = route.request().url();
    const body = url.includes('/badge_awards')
      ? [
          { badge_id: 'first-build', awarded_at: '2026-11-25T10:00:00Z' },
          { badge_id: 'i-can', awarded_at: '2026-12-01T10:00:00Z' }
        ]
      : url.includes('/learners?')
        ? [{ grade }]
        : [];
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(body)
    });
  });
  await page.route('**/cert/badges', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '{"awarded":[]}' })
  );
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

test.describe('badge wall (BW-a)', () => {
  test('earned badges with dates, newest first; next badges open their lesson', async ({
    page
  }) => {
    await signIn(page, 5);
    const wall = page.getByRole('region', { name: 'My badge wall' });
    await expect(wall).toBeVisible();
    const earned = wall.locator('ul').first().locator('li');
    await expect(earned).toHaveCount(2);
    await expect(earned.first()).toContainText('Earned');
    await expect(earned.first().locator('img')).toHaveAttribute('src', '/badges/i-can.svg');
    // Tapping a badge says what it was for.
    await earned.first().getByRole('button').click();
    await expect(earned.first().getByRole('button')).toHaveAttribute('aria-expanded', 'true');

    await expect(wall.getByRole('heading', { name: 'Badges to earn next' })).toBeVisible();
    const lever = wall.getByRole('link', { name: /Lever Master/i });
    await expect(lever).toHaveAttribute('href', '/lessons/p1-lever-01/');
    await expect(lever).toContainText('2 to go');
    // No ranking, no other learners (BW-8): only this learner's own badges.
    await expect(wall.getByRole('link')).toHaveCount(2);
  });

  test('Junior wall: pictures only, each named for screen readers, no next list', async ({
    page
  }) => {
    await signIn(page, 1);
    const wall = page.getByRole('region', { name: 'My badge wall' });
    await expect(wall.getByRole('button', { name: /First Build, Earned/ })).toBeVisible();
    await expect(wall.getByRole('heading', { name: 'Badges to earn next' })).toHaveCount(0);
    await expect(wall.getByText('Earned', { exact: false })).toHaveCount(0);
  });

  test('opens from the copy on the phone when the account data can’t be reached', async ({
    page
  }) => {
    await signIn(page, 5);
    const wall = page.getByRole('region', { name: 'My badge wall' });
    await expect(wall.locator('ul').first().locator('li')).toHaveCount(2);
    // No signal for account data: the awards come from this phone's copy (BW-10).
    await page.unroute('**/db/rest/v1/**');
    await page.route('**/db/rest/v1/**', (route) => route.abort('internetdisconnected'));
    await page.route('**/cert/badges', (route) => route.abort('internetdisconnected'));
    await page.reload();
    await expect(wall.locator('ul').first().locator('li')).toHaveCount(2);
    await expect(wall.locator('img[src="/badges/i-can.svg"]')).toBeVisible();
  });
});
