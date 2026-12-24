// Event builder EV-90 (EV-SF-d1; migration 0426): levels that feed the next one on the
// exhibition. The organiser marks the round and how projects go through, and may choose by hand;
// everyone sees who goes through with the results. The database checks every change
// (packages/db event-rounds tests).
import AxeBuilder from '@axe-core/playwright';
import type { Page, Route } from '@playwright/test';
import { expect, test } from './fixtures';

const ID = '77777777-7777-4777-8777-777777777779';

function mock(page: Page, over: Record<string, unknown>) {
  const calls: { fn: string; body: Record<string, unknown> }[] = [];
  void page.route('**/db/**', async (route: Route) => {
    const fn = route.request().url().split('/').pop() ?? '';
    const body = (route.request().postDataJSON() ?? {}) as Record<string, unknown>;
    calls.push({ fn, body });
    const edit = over['can_edit'] === true;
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
            bands: [{ kind: 'gold', min: 80 }],
            bands_only: false,
            rubric_on: false,
            criteria: [],
            docs_on: false,
            documents: [],
            round_on: true,
            round_level: 'school',
            go_through: { by: 'band', bands: ['gold'] },
            ...over,
            stands: [
              {
                id: 's1',
                name: 'Solar oven',
                place: null,
                about: null,
                team_id: null,
                team: null,
                mark: 85,
                judges: 2,
                votes: 0,
                band: 'gold',
                my_scores: null,
                goes: true,
                goes_set: edit ? false : null
              },
              {
                id: 's2',
                name: 'Wind pump',
                place: null,
                about: null,
                team_id: null,
                team: null,
                mark: 60,
                judges: 2,
                votes: 0,
                band: null,
                my_scores: null,
                goes: false,
                goes_set: edit ? false : null
              }
            ],
            teams: []
          }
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

test('everyone sees the round and who goes through with the results', async ({ page }) => {
  mock(page, {});
  await page.goto(`/competitions/exhibition/?c=${ID}`);
  await expect(page.getByTestId('round-level')).toHaveText('School round');
  const stands = page.getByTestId('stands');
  await expect(stands.getByTestId('goes-through')).toHaveCount(1);
  await expect(stands.locator('li', { hasText: 'Solar oven' })).toContainText(
    'Goes through to the next round'
  );
  await expect(page.getByTestId('round-form')).toHaveCount(0);
  await check(page);
});

test('the organiser sets the round and takes a project off by hand', async ({ page }) => {
  await signIn(page);
  const calls = mock(page, { can_edit: true });
  await page.goto(`/competitions/exhibition/?c=${ID}`);
  const form = page.getByTestId('round-form');
  await form.getByLabel('This event is a').selectOption('district');
  await form.getByRole('radio', { name: 'The top places by final mark' }).check();
  await form.getByLabel('How many places').fill('3');
  await form.getByRole('button', { name: 'Save the round' }).click();
  await expect(page.getByText('Round saved.')).toBeVisible();
  expect(calls.find((c) => c.fn === 'save_event_round')?.body).toEqual({
    p_comp: ID,
    p_level: 'district',
    p_rule: { by: 'top', n: 3 }
  });
  await page
    .getByTestId('stands')
    .locator('li', { hasText: 'Solar oven' })
    .getByLabel('Going through')
    .selectOption('no');
  await expect(page.getByText('Choice saved.')).toBeVisible();
  expect(calls.find((c) => c.fn === 'set_stand_goes_through')?.body).toEqual({
    p_stand: 's1',
    p_goes: false
  });
  await check(page);
});
