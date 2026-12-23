// Event builder EV-88 (EV-SF-b1; migration 0411): the project judging rubric on the exhibition.
// Results rank by the final mark as a percentage; the organiser puts the reviewed rubric in place
// and weighs criteria; the chief judge moderates marks and locks the results. The database checks
// every change (packages/db event-project-rubric tests).
import AxeBuilder from '@axe-core/playwright';
import type { Page, Route } from '@playwright/test';
import { expect, test } from './fixtures';

const ID = '77777777-7777-4777-8777-777777777777';

interface Over {
  can_edit?: boolean;
  can_moderate?: boolean;
  can_judge?: boolean;
  published?: boolean;
  locked?: boolean;
}
function mock(page: Page, over: Over) {
  const calls: { fn: string; body: Record<string, unknown> }[] = [];
  const inside = over.can_edit || over.can_moderate;
  void page.route('**/db/**', async (route: Route) => {
    const fn = route.request().url().split('/').pop() ?? '';
    const body = (route.request().postDataJSON() ?? {}) as Record<string, unknown>;
    calls.push({ fn, body });
    const stand = (id: string, name: string, percent: number, moderated: number | null) => ({
      id,
      name,
      place: null,
      about: null,
      team_id: null,
      team: null,
      mark: 10,
      percent,
      average: inside ? (moderated === null ? percent : 70) : null,
      moderated: inside ? moderated : null,
      judges: 2,
      votes: 0,
      band: percent >= 80 ? 'gold' : null,
      my_scores: over.can_judge ? {} : null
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
            bands: [{ kind: 'gold', min: 80 }],
            bands_only: false,
            rubric_on: true,
            locked: false,
            can_moderate: false,
            ...over,
            criteria: [
              { id: 'c1', name: 'Method', max_points: 10, weight: 30 },
              { id: 'c2', name: 'Results', max_points: 10, weight: 10 }
            ],
            stands: [stand('s1', 'Water filter', 85, 85), stand('s2', 'Solar oven', 62.5, null)],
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

test('results rank by the final mark as a percentage', async ({ page }) => {
  mock(page, {});
  await page.goto(`/competitions/exhibition/?c=${ID}`);
  const results = page.getByTestId('exh-results');
  await expect(results).toContainText('1. Water filter · 85% · Gold');
  await expect(results).toContainText('2. Solar oven · 62.5%');
  await expect(page.getByTestId('exh-chief')).toHaveCount(0);
  await check(page);
});

test('the organiser puts the rubric in place and weighs a criterion', async ({ page }) => {
  await signIn(page);
  const calls = mock(page, { can_edit: true, published: false });
  await page.goto(`/competitions/exhibition/?c=${ID}`);
  await expect(page.getByText('Method (0–10, weight 30)')).toBeVisible();
  await check(page);

  await page.getByTestId('exh-use-rubric').click();
  await expect(page.getByText('Project judging rubric in place.')).toBeVisible();
  const rubric = calls.find((c) => c.fn === 'apply_project_rubric')?.body;
  expect(rubric?.['p_criteria']).toHaveLength(6);
  expect((rubric?.['p_criteria'] as { name: string }[])[0]?.name).toBe('Introduction');

  // Checked on the phone first: a weight out of range isn't sent.
  const weight = page.getByLabel('Weight (1 to 100; blank for its points)').first();
  await weight.fill('101');
  await page.getByRole('button', { name: 'Save the weight' }).first().click();
  await expect(page.getByText('A weight is a whole number from 1 to 100.')).toBeVisible();
  expect(calls.some((c) => c.fn === 'set_criterion_weight')).toBe(false);
  await weight.fill('25');
  await page.getByRole('button', { name: 'Save the weight' }).first().click();
  await expect(page.getByText('Weight saved.')).toBeVisible();
  expect(calls.find((c) => c.fn === 'set_criterion_weight')?.body).toEqual({
    p_comp: ID,
    p_id: 'c1',
    p_weight: 25
  });
});

test('the chief judge moderates a mark and locks the results', async ({ page }) => {
  await signIn(page);
  const calls = mock(page, { can_moderate: true, can_judge: true, published: false });
  await page.goto(`/competitions/exhibition/?c=${ID}`);
  const first = page.getByTestId('exh-moderate').first();
  await expect(first).toContainText("Judges' average: 70% · Final mark: 85%");
  await check(page);

  const box = page.getByLabel("Moderated mark (%; blank for the judges' average)").nth(1);
  await box.fill('72.25');
  await page.getByRole('button', { name: 'Save the moderated mark' }).nth(1).click();
  await expect(page.getByText('at most one decimal')).toBeVisible();
  expect(calls.some((c) => c.fn === 'moderate_stand')).toBe(false);
  await box.fill('72,5');
  await page.getByRole('button', { name: 'Save the moderated mark' }).nth(1).click();
  await expect(page.getByText('Moderated mark saved.')).toBeVisible();
  expect(calls.find((c) => c.fn === 'moderate_stand')?.body).toEqual({
    p_stand: 's2',
    p_percent: 72.5
  });

  await page.getByRole('button', { name: 'Lock the results' }).click();
  await expect(page.getByText('Results locked.')).toBeVisible();
  expect(calls.find((c) => c.fn === 'lock_rubric_results')?.body).toEqual({
    p_comp: ID,
    p_lock: true
  });
});

test('locked results take away the score and moderation forms', async ({ page }) => {
  await signIn(page);
  mock(page, { can_moderate: true, can_judge: true, published: false, locked: true });
  await page.goto(`/competitions/exhibition/?c=${ID}`);
  await expect(page.getByTestId('exh-locked')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save my scores' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Save the moderated mark' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Unlock the results' })).toBeVisible();
  await check(page);
});
