// Coach with us (LS-7c1; docs/specs/live-sessions.md §8, FR-1): an adult agrees to the code of
// conduct and applies, then sees which checks are done. The /db/ proxy is faked; the database
// checks every rule (packages/db live-safeguarding tests).
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

const json = (body: unknown) => ({
  status: 200,
  contentType: 'application/json',
  body: JSON.stringify(body)
});

const KINDS = [
  'identity',
  'police_clearance',
  'nrso',
  'child_protection',
  'code_of_conduct',
  'training'
];

async function fake(page: Page, calls: unknown[], verified = false) {
  let applied = false;
  await page.route('**/db/rest/v1/rpc/live_coach_status', (route) =>
    route.fulfill(
      json(
        applied || verified
          ? KINDS.map((kind) => ({
              applied_at: '2026-12-16T10:00:00Z',
              verified,
              revoked: false,
              kind,
              about: kind,
              required: true,
              done: verified || kind === 'code_of_conduct'
            }))
          : []
      )
    )
  );
  await page.route('**/db/rest/v1/rpc/live_coach_apply', (route) => {
    calls.push(route.request().postDataJSON());
    applied = true;
    return route.fulfill(json(null));
  });
}

test('an adult agrees to the code of conduct, applies and sees the checks', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });
  const calls: unknown[] = [];
  await fake(page, calls);
  await page.goto('/live/coach/');
  await expect(page.getByRole('heading', { name: "The coach's code of conduct" })).toBeVisible();
  const apply = page.getByRole('button', { name: 'Apply to coach' });
  await expect(apply).toBeDisabled();
  await page.getByLabel("I agree to the coach's code of conduct").check();
  await apply.click();
  await expect(page.getByText('The team is doing your checks.')).toBeVisible();
  expect(calls).toEqual([{ p_agree: true }]);
  await expect(page.getByText('Police clearance')).toBeVisible();
  await expect(page.getByText('Done', { exact: true })).toHaveCount(1);
  await expect(page.getByText('Not yet', { exact: true })).toHaveCount(5);
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
});

test('a verified coach is sent to the studio', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });
  await fake(page, [], true);
  await page.goto('/live/coach/');
  await expect(page.getByText('You are a verified coach.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Go to your studio' })).toHaveAttribute(
    'href',
    '/live/studio/'
  );
});

test('without signing in, the page asks an adult to sign in', async ({ page }) => {
  await page.goto('/live/coach/');
  await expect(page.getByText('Sign in as an adult to apply.')).toBeVisible();
});
