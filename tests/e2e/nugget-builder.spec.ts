// The Nugget builder (nuggets NG-7, NG-h1; migration 0544) on a 360 px phone: a teacher makes a
// Nugget for the class in the class console (the words checked before sending), and a learner of
// the class finds it on /nuggets/ under "From your class" and opens it in the code editor with its
// three goals. /db/ is faked.
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

const SESSION = JSON.stringify({
  accessToken: 'a1',
  refreshToken: 'r1',
  expiresAt: 4102444800,
  userId: 'u1'
});
const LEARNER = '00000000-0000-4000-8000-0000000000a1';
const NUGGET = '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
const json = (body: unknown) => ({
  status: 200,
  contentType: 'application/json',
  body: JSON.stringify(body)
});

const noOverflow = (page: Page) =>
  page
    .evaluate(() => document.documentElement.scrollWidth > 360)
    .then((o) => expect(o).toBe(false));

test('a teacher makes a Nugget for the class', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.addInitScript((s) => localStorage.setItem('rfa-session', s), SESSION);
  let saved: Record<string, unknown> | null = null;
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
          json([
            {
              id: 'c1',
              organisation_id: 'o1',
              name: 'Grade 4A',
              grade_band: '3-4',
              language: 'en',
              class_code: 'BCDFGH',
              enrol_token: 'f'.repeat(32)
            }
          ])
        );
      case '/db/rest/v1/class_learners':
        return route.fulfill(json([{ class_id: 'c1' }]));
      case '/db/rest/v1/class_nuggets':
        return route.fulfill(json(saved ? [{ id: NUGGET, needs_goal: true, ...saved }] : []));
      case '/db/rest/v1/rpc/save_class_nugget': {
        const b = route.request().postDataJSON() as Record<string, unknown>;
        saved = {
          world: b['p_world'],
          maps: b['p_maps'],
          short: b['p_short'],
          title: b['p_title'],
          tip: b['p_tip']
        };
        return route.fulfill(json(NUGGET));
      }
      default:
        return route.fulfill(json(url.pathname.includes('/rpc/') ? null : []));
    }
  });

  await page.goto('/account/');
  await page.locator('summary', { hasText: 'Grade 4A' }).click();
  await page.locator('summary', { hasText: 'Make a Nugget for this class' }).click();
  const builder = page.getByTestId('nugget-builder');
  await expect(builder.getByTestId('builder-none')).toBeVisible();
  const worlds = await builder.getByLabel('Robot world').locator('option').count();
  expect(worlds).toBeGreaterThan(2);
  await builder.getByLabel('Robot world').selectOption({ index: 1 });
  await builder.getByLabel('Another map for the every-map star').selectOption({ index: 1 });
  await builder.getByLabel('Name (at most 60 characters)').fill('Our own drive');
  await builder.getByLabel("Bona's tip (at most 200 characters)").fill('Ask at www.example.org');
  await builder.getByRole('button', { name: 'Save the Nugget' }).click();
  await expect(builder.getByRole('alert')).toContainText('no links');
  expect(saved).toBeNull();
  await builder.getByLabel("Bona's tip (at most 200 characters)").fill('Count the squares first.');
  await builder.getByRole('button', { name: 'Save the Nugget' }).click();
  await expect(builder.getByText('Saved. Your class can play it now.')).toBeVisible();
  expect(saved).toMatchObject({ title: 'Our own drive', tip: 'Count the squares first.' });
  await expect(builder.getByTestId('builder-nugget')).toContainText('Our own drive');
  await noOverflow(page);
});

test('a learner plays the class’s Nugget from /nuggets/', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/db/rest/v1/rpc/my_class_nuggets')
      return route.fulfill(
        json([
          {
            id: NUGGET,
            class_id: 'c1',
            world: 'box-and-back',
            maps: ['open-floor'],
            needs_goal: true,
            short: 8,
            title: 'Our own drive',
            tip: 'Count the squares first.'
          }
        ])
      );
    return route.fulfill(json(url.pathname.includes('/rpc/') ? null : []));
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
  const list = page.getByTestId('class-nuggets-list');
  await expect(list).toBeVisible();
  await expect(list).toContainText("Bona's tip: Count the squares first.");
  await noOverflow(page);
  await list.getByRole('link', { name: 'Our own drive' }).click();
  await expect(page).toHaveURL(/\/code\/#open=.*world=box-and-back.*nugget=cn-/);
  await expect(page.getByText('Nugget: three goals')).toBeVisible();
});
