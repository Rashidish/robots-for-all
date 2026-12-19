// Event builder EV-58 (EV-k3h; migration 0303): an official event's sponsor packages. Anyone sees
// each package with its sponsors (signed out too, no asking price); the organiser adds a package,
// puts a sponsor from the back office's list in it and takes one out. The database checks every
// change (packages/db event-sponsor-packages tests).
import AxeBuilder from '@axe-core/playwright';
import type { Page, Route } from '@playwright/test';
import { expect, test } from './fixtures';

const ID = '99999999-9999-4999-8999-999999999999';

function mock(page: Page, edit: boolean) {
  const calls: { fn: string; body: Record<string, unknown> }[] = [];
  void page.route('**/db/**', async (route: Route) => {
    const fn = route.request().url().split('/').pop() ?? '';
    const body = (route.request().postDataJSON() ?? {}) as Record<string, unknown>;
    calls.push({ fn, body });
    const reply =
      fn === 'event_sponsor_packages'
        ? {
            id: ID,
            name: 'Rhino Run',
            can_edit: edit,
            packages: [
              {
                id: 'p1',
                name: 'Gold',
                benefits: ['Logo on the big screen', 'A stand at the event'],
                rank: 1,
                places: edit ? 2 : null,
                price_cents: edit ? 500000 : null,
                sponsors: [
                  {
                    id: edit ? 's1' : null,
                    name: 'Acme Motors',
                    message: 'Proud to back young builders',
                    link: 'https://example.org/',
                    logo: null
                  }
                ]
              }
            ],
            sponsors: edit
              ? [
                  { id: 's1', name: 'Acme Motors' },
                  { id: 's2', name: 'Bolt Labs' }
                ]
              : null
          }
        : fn === 'save_sponsor_package'
          ? 'new-id'
          : null;
    await route.fulfill({ json: reply });
  });
  return calls;
}

const check = async (page: Page) => {
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
};

test('anyone sees the packages and their sponsors, never the asking price', async ({ page }) => {
  const calls = mock(page, false);
  await page.goto(`/competitions/sponsors/?c=${ID}`);
  await expect(page.getByRole('heading', { name: 'Gold' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Acme Motors' })).toHaveAttribute(
    'rel',
    'sponsored noopener noreferrer'
  );
  await expect(page.getByText('Logo on the big screen')).toBeVisible();
  await expect(page.getByText('Asking price')).toHaveCount(0);
  await expect(page.getByTestId('spk-form')).toHaveCount(0);
  expect(calls.find((c) => c.fn === 'event_sponsor_packages')?.body).toEqual({ p_comp: ID });
  await check(page);
});

test('the organiser adds a package and puts sponsors in and out', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });
  const calls = mock(page, true);
  await page.goto(`/competitions/sponsors/?c=${ID}`);
  await expect(page.getByText(/Places left: 1/)).toBeVisible();
  await check(page);

  // Acme is already in Gold: only Bolt Labs is offered.
  const add = page.getByLabel('Add a sponsor (Gold)');
  await expect(add.locator('option')).toHaveText(['—', 'Bolt Labs']);
  await add.selectOption('s2');
  await page.getByRole('button', { name: 'Put in the package' }).click();
  await expect(page.getByRole('status')).toHaveText('Sponsor added.');
  expect(calls.find((c) => c.fn === 'set_package_sponsor')?.body).toEqual({
    p_package: 'p1',
    p_sponsor: 's2',
    p_on: true
  });
  await page.getByRole('button', { name: 'Take out (Acme Motors)' }).click();
  await expect(page.getByRole('status')).toHaveText('Sponsor taken out.');
  expect(calls.filter((c) => c.fn === 'set_package_sponsor')[1]?.body).toEqual({
    p_package: 'p1',
    p_sponsor: 's1',
    p_on: false
  });

  const form = page.getByTestId('spk-form');
  await form.getByLabel('How many sponsors it takes (1 to 20)').fill('30');
  await form.getByRole('button', { name: 'Save package' }).click();
  await expect(form.getByText('A name is 2 to 40 letters.')).toBeVisible();
  await expect(form.getByText('A package takes 1 to 20 sponsors.')).toBeVisible();
  await form.getByLabel('Name (for example Gold)').fill('Friend');
  await form
    .getByLabel('What a sponsor gets, one per line (at most 6)')
    .fill('Name on the website');
  await form.getByLabel('How many sponsors it takes (1 to 20)').fill('5');
  await form.getByLabel('Order on the page (1 shows first)').fill('2');
  await form.getByRole('button', { name: 'Save package' }).click();
  await expect(page.getByRole('status')).toHaveText('Package saved.');
  expect(calls.find((c) => c.fn === 'save_sponsor_package')?.body).toEqual({
    p_comp: ID,
    p_id: null,
    p: { name: 'Friend', benefits: ['Name on the website'], places: 5, price_cents: null, rank: 2 }
  });
});
