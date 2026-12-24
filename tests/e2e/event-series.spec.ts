// Event builder EV-90 (EV-SF-d1; migration 0430): levels that feed the next one. The district's
// organiser makes a round code with a rule and invites the projects the school fair's published
// results choose; the school's organiser links their fair with the code. The database checks
// every step (packages/db event-series tests).
import AxeBuilder from '@axe-core/playwright';
import type { Page, Route } from '@playwright/test';
import { expect, test } from './fixtures';

const ID = '44444444-4444-4444-8444-444444444444';

const chosen = (invited: boolean) => [
  { stand: 's1', name: 'Solar car', category: '4-6', band: 'gold', invited },
  { stand: 's2', name: 'Water filter', category: '7-9', band: 'silver', invited }
];

function mock(page: Page, side: 'district' | 'school') {
  const calls: { fn: string; body: Record<string, unknown> }[] = [];
  let code: string | null = null;
  let invited = false;
  let linked = false;
  void page.route('**/db/**', async (route: Route) => {
    const fn = (route.request().url().split('/').pop() ?? '').split('?')[0] ?? '';
    const body = (route.request().postDataJSON() ?? {}) as Record<string, unknown>;
    calls.push({ fn, body });
    if (fn === 'make_series_code') code = 'BCDFGHJK';
    if (fn === 'invite_series_projects') invited = true;
    if (fn === 'join_series') linked = true;
    const fed = [
      {
        id: 'l1',
        code: null,
        rule: 'band',
        min_band: 'silver',
        top_n: null,
        event: 'Hill Science Fair',
        level: 'school',
        organisation: 'Hill Primary',
        official: false,
        published: true,
        invited: invited ? 2 : 0,
        chosen: chosen(invited)
      },
      ...(code
        ? [
            {
              id: 'l2',
              code,
              rule: 'top',
              min_band: null,
              top_n: 3,
              event: null,
              level: null,
              organisation: null,
              official: false,
              published: false,
              chosen: []
            }
          ]
        : [])
    ];
    const reply =
      fn === 'event_series'
        ? {
            on: true,
            may: true,
            exhibition: true,
            level: side,
            fed_by: side === 'district' ? fed : [],
            feeds:
              side === 'school' && linked
                ? {
                    id: 'l1',
                    rule: 'band',
                    min_band: 'silver',
                    top_n: null,
                    event: 'District Expo',
                    level: 'district',
                    organisation: 'District Office',
                    official: false,
                    published: false,
                    chosen: []
                  }
                : null
          }
        : fn === 'make_series_code'
          ? code
          : fn === 'invite_series_projects'
            ? 2
            : fn === 'join_series'
              ? ID
              : null;
    await route.fulfill({ json: reply });
  });
  return calls;
}

const signIn = (page: Page) =>
  page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });

const check = async (page: Page) => {
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
};

test("the next round's organiser makes a round code and invites the chosen projects", async ({
  page
}) => {
  await signIn(page);
  const calls = mock(page, 'district');
  await page.goto(`/competitions/rounds/?c=${ID}`);
  const fed = page.getByTestId('fed-by');
  await expect(fed).toContainText('Hill Science Fair');
  await expect(fed).toContainText('Silver or better');
  await expect(fed).toContainText('Solar car');
  await expect(fed).toContainText('Gold');
  await page.getByLabel('The top in each category').check();
  await page.getByLabel('How many in each category').fill('3');
  await page.getByRole('button', { name: 'Make a round code' }).click();
  await expect(page.getByRole('status')).toContainText('Round code made');
  await expect(fed).toContainText('BCDFGHJK');
  await expect(fed).toContainText('Top 3 in each category');
  expect(calls.find((c) => c.fn === 'make_series_code')?.body).toEqual({
    p_comp: ID,
    p_rule: 'top',
    p_min_band: null,
    p_top_n: 3
  });
  await page.getByRole('button', { name: 'Invite the chosen projects' }).click();
  await expect(page.getByRole('status')).toContainText('are invited');
  await expect(fed.getByText('Invited')).toHaveCount(2);
  expect(calls.find((c) => c.fn === 'invite_series_projects')?.body).toEqual({ p_id: 'l1' });
  await check(page);
});

test("the earlier round's organiser links their fair to the next round", async ({ page }) => {
  await signIn(page);
  const calls = mock(page, 'school');
  await page.goto(`/competitions/rounds/?c=${ID}`);
  await page.getByLabel('Round code').fill('short');
  await page.getByRole('button', { name: 'Link', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('8-letter');
  await page.getByLabel('Round code').fill('bcdfghjk');
  await page.getByRole('button', { name: 'Link', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Linked');
  expect(calls.find((c) => c.fn === 'join_series')?.body).toEqual({
    p_code: 'BCDFGHJK',
    p_comp: ID
  });
  const feeds = page.getByTestId('feeds');
  await expect(feeds).toContainText('District Expo');
  await expect(feeds).toContainText('once you publish');
  await check(page);
});
