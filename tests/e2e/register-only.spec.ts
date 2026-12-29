// Registration-only areas (access and profile AP-3, AP-a2c2): signed out, the newsletter, The
// Build, Build together, live help sessions and sharing to the project library ask to register in the same words as Register
// free to keep going: Register free to use this, the area's own reason, and the two ways in.
// Nothing is faked: signed out, none of these pages asks the database anything.
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test, openMore } from './fixtures';

async function asksToRegister(page: Page, reason: string, learnerHref: string) {
  const ways = page.getByTestId('register-ways');
  await expect(ways.getByText('Register free to use this')).toBeVisible();
  await expect(ways.getByText(reason)).toBeVisible();
  await expect(ways.getByRole('link', { name: "I'm registered: sign in" })).toHaveAttribute(
    'href',
    learnerHref
  );
  await expect(ways.getByRole('link', { name: 'Register free' })).toHaveAttribute(
    'href',
    '/account/'
  );
  // Nothing wider than a 360 px phone.
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  expect(overflow).toBe(false);
}

test('signed out, the news asks to register', async ({ page }) => {
  await page.goto('/news/');
  await asksToRegister(page, 'Sign in to read the news.', '/class/');
  const results = await new AxeBuilder({ page }).include('#news').analyze();
  expect(results.violations).toEqual([]);
});

test('signed out, The Build shelf and an issue ask to register', async ({ page }) => {
  await page.goto('/build/');
  await asksToRegister(page, 'Sign in to read The Build.', '/class/');
  await page.goto('/build-issue/?month=2027-02');
  await asksToRegister(page, 'Sign in to read The Build.', '/class/');
});

test('signed out, Build together asks to register', async ({ page }) => {
  await page.goto('/code/');
  await (await openMore(page)).getByRole('button', { name: 'Build together' }).click();
  const panel = page.getByRole('region', { name: 'Build together' });
  await expect(panel.getByTestId('register-ways')).toBeVisible();
  await asksToRegister(page, 'Sign in to build together.', '/class/');
});

test('signed out, live help sessions ask to register', async ({ page }) => {
  await page.goto('/live/');
  await asksToRegister(page, 'Sign in on this phone to see your live sessions.', '/me/');
  const results = await new AxeBuilder({ page }).include('#live').analyze();
  expect(results.violations).toEqual([]);
});

test('signed out, sharing to the project library asks to register', async ({ page }) => {
  await page.goto('/projects/mine/');
  await asksToRegister(page, 'Sign in to share a project.', '/class/');
});
