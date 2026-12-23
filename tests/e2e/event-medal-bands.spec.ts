// Event builder EV-87 (EV-SF-a; migration 0411): medal bands on the exhibition's results. Signed
// out, with bands only, anyone sees the projects grouped by band and no marks; with marks, each
// place shows its band; the organiser sets the bands and bands only. The database checks every
// change (packages/db event-medal-bands tests).
import AxeBuilder from '@axe-core/playwright';
import type { Page, Route } from '@playwright/test';
import { expect, test } from './fixtures';

const ID = '66666666-6666-4666-8666-666666666666';
const BANDS = [
  { kind: 'gold', min: 80 },
  { kind: 'silver', min: 70 },
  { kind: 'bronze', min: 60 },
  { kind: 'commended', min: 50 }
];

interface Over {
  can_edit?: boolean;
  bands_only?: boolean;
  bands?: unknown[];
}
function mock(page: Page, over: Over) {
  const calls: { fn: string; body: Record<string, unknown> }[] = [];
  const marks = !over.bands_only || over.can_edit;
  void page.route('**/db/**', async (route: Route) => {
    const fn = route.request().url().split('/').pop() ?? '';
    const body = (route.request().postDataJSON() ?? {}) as Record<string, unknown>;
    calls.push({ fn, body });
    const stand = (id: string, name: string, mark: number, band: string | null) => ({
      id,
      name,
      place: null,
      about: null,
      team_id: null,
      team: null,
      mark: marks ? mark : null,
      judges: 2,
      votes: 0,
      band,
      my_scores: null
    });
    const reply =
      fn === 'exhibition'
        ? {
            id: ID,
            name: 'School Science Fair',
            on: true,
            can_edit: false,
            can_judge: false,
            voting_open: false,
            published: true,
            bands_on: true,
            bands: BANDS,
            bands_only: false,
            ...over,
            criteria: [
              { id: 'c1', name: 'Method', max_points: 10 },
              { id: 'c2', name: 'Results', max_points: 10 }
            ],
            stands: [
              stand('s1', 'Solar oven', 17, 'gold'),
              stand('s2', 'Water filter', 14, 'silver'),
              stand('s3', 'Wind meter', 14.5, 'silver'),
              stand('s4', 'Paper bridge', 8, null)
            ],
            teams: []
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

test('each place shows its band', async ({ page }) => {
  mock(page, {});
  await page.goto(`/competitions/exhibition/?c=${ID}`);
  const results = page.getByTestId('exh-results');
  await expect(results).toContainText('1. Solar oven · 17 / 20 · Gold');
  await expect(results).toContainText('2. Wind meter · 14.5 / 20 · Silver');
  await expect(results).toContainText('4. Paper bridge · 8 / 20');
  await expect(results).not.toContainText('Paper bridge · 8 / 20 ·');
  await check(page);
});

test('with bands only, projects are grouped by band and no marks show', async ({ page }) => {
  mock(page, { bands_only: true });
  await page.goto(`/competitions/exhibition/?c=${ID}`);
  const bands = page.getByTestId('exh-bands');
  await expect(bands).toContainText('Gold');
  await expect(bands).toContainText('Solar oven');
  await expect(bands).toContainText('Water filter, Wind meter');
  await expect(bands).not.toContainText('Paper bridge');
  await expect(page.getByTestId('exh-results')).not.toContainText('/ 20');
  await check(page);
});

test('the organiser sets the bands and bands only', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });
  const calls = mock(page, { can_edit: true });
  await page.goto(`/competitions/exhibition/?c=${ID}`);
  const form = page.getByTestId('exh-bands-form');
  await expect(form.getByRole('heading', { name: 'Medal bands' })).toBeVisible();
  await check(page);

  // Checked on the phone first: a band not lower than the one before isn't sent.
  await form.getByLabel('Silver from (%)').fill('85');
  await form.getByRole('button', { name: 'Save the bands' }).click();
  await expect(page.getByText('lower than the band before')).toBeVisible();
  expect(calls.some((c) => c.fn === 'save_medal_bands')).toBe(false);

  await form.getByLabel('Silver from (%)').fill('70');
  await form.getByLabel('Gold from (%)').fill('85');
  await form.getByRole('checkbox', { name: 'Highly commended' }).uncheck();
  await form.getByRole('checkbox', { name: 'Show bands only (no marks or places)' }).check();
  await form.getByRole('button', { name: 'Save the bands' }).click();
  await expect(page.getByText('Medal bands saved.')).toBeVisible();
  expect(calls.find((c) => c.fn === 'save_medal_bands')?.body).toEqual({
    p_comp: ID,
    p_bands: [
      { kind: 'gold', min: 85 },
      { kind: 'silver', min: 70 },
      { kind: 'bronze', min: 60 }
    ],
    p_bands_only: true
  });
});
