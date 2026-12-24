// Event builder EV-90 (EV-SF-d1; migration 0432): an event as a round of a series on
// /competitions/series/, for its organiser: the round, the code for the rounds before, the link to
// the next round and who goes through. The database checks every change (packages/db
// event-series tests).
import AxeBuilder from '@axe-core/playwright';
import type { Page, Route } from '@playwright/test';
import { expect, test } from './fixtures';

const ID = '77777777-7777-4777-8777-777777777777';

function mock(page: Page) {
  const calls: { fn: string; body: Record<string, unknown> }[] = [];
  let feeds: { name: string; round: string } | null = null;
  let rule: unknown = null;
  void page.route('**/db/**', async (route: Route) => {
    const fn = route.request().url().split('/').pop() ?? '';
    const body = (route.request().postDataJSON() ?? {}) as Record<string, unknown>;
    calls.push({ fn, body });
    if (fn === 'feed_next_round')
      feeds = body['p_code'] ? { name: 'District Expo', round: 'district' } : null;
    if (fn === 'save_advance_rule') rule = body['p_rule'];
    const goes = (rule as { by?: string } | null)?.by === 'top';
    const reply =
      fn === 'series_round'
        ? {
            id: ID,
            name: 'Hill School Science Fair',
            on: true,
            bands_on: true,
            round: 'school',
            code: 'BCDFGH2345',
            feeds,
            rule,
            projects: [
              { id: 's1', name: 'Solar oven', category: '4-6', final: 88, band: 'gold', goes },
              {
                id: 's2',
                name: 'Water filter',
                category: '4-6',
                final: 61,
                band: 'bronze',
                goes: false
              },
              { id: 's3', name: 'Wind meter', category: '7-9', final: 74, band: 'silver', goes }
            ],
            fed_by: [{ name: 'Valley Primary Expo', round: 'school', going: 2 }]
          }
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

test('the organiser links the next round and chooses who goes through', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });
  const calls = mock(page);
  await page.goto(`/competitions/series/?c=${ID}`);
  await expect(page.getByTestId('series-code-value')).toHaveText('BCDFGH2345');
  await expect(page.getByTestId('series-fed-by')).toContainText(
    'Valley Primary Expo (School): going through: 2'
  );
  await check(page);

  await page.getByTestId('series-next-code').fill('kjhg-fdcb 23');
  await page.getByRole('button', { name: 'Link to the next round' }).click();
  await expect(page.getByTestId('series-feeds')).toContainText('District Expo (District)');
  expect(calls.find((c) => c.fn === 'feed_next_round')?.body).toEqual({
    p_comp: ID,
    p_code: 'KJHGFDCB23'
  });

  // Checked on the phone first: a number out of range isn't sent.
  await page.getByRole('radio', { name: 'The top projects in each category' }).check();
  await page.getByTestId('series-top').fill('0');
  await page.getByRole('button', { name: 'Save who goes through' }).click();
  await expect(page.getByText('a whole number from 1 to 50')).toBeVisible();
  expect(calls.some((c) => c.fn === 'save_advance_rule')).toBe(false);

  await page.getByTestId('series-top').fill('1');
  await page.getByRole('button', { name: 'Save who goes through' }).click();
  await expect(page.getByTestId('series-going')).toContainText('Going through: 2');
  expect(calls.find((c) => c.fn === 'save_advance_rule')?.body).toEqual({
    p_comp: ID,
    p_rule: { by: 'top', top: 1 }
  });
  await check(page);
});

test('someone else sees only that the round is the organiser’s', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u2' })
    );
  });
  void page.route('**/db/**', (route: Route) => route.fulfill({ json: null }));
  await page.goto(`/competitions/series/?c=${ID}`);
  await expect(page.getByRole('alert')).toHaveText("Only the event's organiser can see its round.");
  await check(page);
});
