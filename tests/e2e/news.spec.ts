// The in-app newsletter (newsletter NL-0) on a 360 px phone: a learner sees the new-issue dot on
// Inbox, opens the child edition, and the dot goes; an adult reads the adult edition with earlier
// issues folded, and a link off the site never shows for a learner. /db/ is faked.
import { expect, test } from '@playwright/test';

const LEARNER = '00000000-0000-4000-8000-0000000000b2';
const SESSION = JSON.stringify({
  accessToken: 'a1',
  refreshToken: 'r1',
  expiresAt: 4102444800,
  userId: 'u1'
});
const LATEST = '2026-12-01T08:00:00+00:00';
const child = [
  {
    id: 'c1',
    month: '2026-12',
    special: 0,
    published_at: LATEST,
    edition: 'child',
    title: 'Build a rhino that nods',
    blocks: [
      { type: 'headline', text: 'New this month' },
      { type: 'text', text: 'Two new lessons and a challenge.' },
      { type: 'button', text: 'Try this challenge', href: '/code/' },
      { type: 'button', text: 'Shop', href: 'https://shop.example.com/' }
    ]
  }
];
const adult = [
  {
    id: 'a2',
    month: '2026-12',
    special: 0,
    published_at: LATEST,
    edition: 'adult',
    title: 'December for teachers and parents',
    blocks: [
      {
        type: 'items',
        items: [{ title: 'Teacher courses', text: 'Four courses are open.', href: '/courses/' }]
      }
    ]
  },
  {
    id: 'a1',
    month: '2026-11',
    special: 0,
    published_at: '2026-11-01T08:00:00+00:00',
    edition: 'adult',
    title: 'November news',
    blocks: [{ type: 'text', text: 'Competitions open.' }]
  }
];

test('a learner sees the dot, reads the child edition and the dot goes', async ({ page }) => {
  await page.route('**/db/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    const ok = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (path.endsWith('/rpc/news_latest')) return ok(LATEST);
    if (path.endsWith('/rpc/news_issues')) return ok(child);
    return ok([]);
  });
  await page.route('**/cert/**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '{"awarded":[]}' })
  );
  await page.goto('/class/');
  await page.evaluate(async (id) => {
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
          token: 'learner.token.sig',
          expiresAt: Math.floor(Date.now() / 1000) + 86400
        });
        tx.oncomplete = () => resolve();
      };
    });
    sessionStorage.setItem('rfa-learner-now', JSON.stringify({ id, at: Date.now() }));
  }, LEARNER);
  await page.goto('/me/');
  const menu = page.getByRole('navigation', { name: 'Shortcuts' });
  const news = menu.getByRole('link', { name: /^Inbox/ });
  await expect(news).toHaveAccessibleName('Inbox New issue');
  await page.screenshot({ path: 'test-results/news-dot-360.png' });

  await news.click();
  await expect(page.getByRole('heading', { name: 'Build a rhino that nods' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Try this challenge' })).toHaveAttribute(
    'href',
    '/code/'
  );
  await expect(page.getByRole('link', { name: 'Shop' })).toHaveCount(0);
  await expect(page.locator('html')).not.toHaveAttribute('data-news', 'new');
  await page.screenshot({ path: 'test-results/news-child-360.png', fullPage: true });

  // Back on the learner's page the dot has gone; offline the issue still opens.
  await page.goto('/me/');
  await expect(menu.getByRole('link', { name: /^Inbox/ })).toHaveAccessibleName('Inbox');
  await page.route('**/db/**', (route) => route.abort());
  await page.goto('/news/');
  await expect(page.getByText('No connection: this is the news last opened')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Build a rhino that nods' })).toBeVisible();
});

test('an adult reads the adult edition, earlier issues folded, and can mute the dot', async ({
  page
}) => {
  await page.addInitScript((s) => localStorage.setItem('rfa-session', s), SESSION);
  await page.route('**/db/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    const ok = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (path.endsWith('/rpc/news_issues')) return ok(adult);
    return ok(path.includes('/rpc/') ? null : []);
  });
  await page.goto('/news/');
  await expect(
    page.getByRole('heading', { name: 'December for teachers and parents' })
  ).toBeVisible();
  await expect(
    page.getByRole('article').getByRole('link', { name: 'Teacher courses' })
  ).toHaveAttribute('href', '/courses/');
  await expect(page.getByText('Competitions open.')).toBeHidden();
  await page.getByText('November news').click();
  await expect(page.getByText('Competitions open.')).toBeVisible();
  await page.getByLabel("Don't show the new-issue dot on this phone").check();
  expect(await page.evaluate(() => localStorage.getItem('rfa-news-mute'))).toBe('1');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > 360);
  expect(overflow).toBe(false);
});

test('someone signed out is asked to sign in', async ({ page }) => {
  await page.goto('/news/');
  await expect(page.getByText('Sign in to read the news.')).toBeVisible();
});
