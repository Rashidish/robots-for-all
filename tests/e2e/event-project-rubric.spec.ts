// Event builder EV-88 (EV-SF-b1; migration 0412): the project judging rubric on the exhibition.
// Results rank by the final mark as a percentage; the organiser starts from the template, weighs
// the criteria and chooses moderated marks; the head judge moderates and locks. The database
// checks every change (packages/db event-project-rubric tests).
import AxeBuilder from '@axe-core/playwright';
import type { Page, Route } from '@playwright/test';
import { expect, test } from './fixtures';

const ID = '77777777-7777-4777-8777-777777777777';

interface Over {
  can_edit?: boolean;
  can_moderate?: boolean;
  rubric_mode?: string;
  locked?: boolean;
  criteria?: unknown[];
}
function mock(page: Page, over: Over) {
  const calls: { fn: string; body: Record<string, unknown> }[] = [];
  void page.route('**/db/**', async (route: Route) => {
    const fn = route.request().url().split('/').pop() ?? '';
    const body = (route.request().postDataJSON() ?? {}) as Record<string, unknown>;
    calls.push({ fn, body });
    const head = over.can_moderate ?? false;
    const stand = (id: string, name: string, mark: number, final: number) => ({
      id,
      name,
      place: null,
      about: null,
      team_id: null,
      team: null,
      mark,
      final,
      computed: head ? final : null,
      moderated: null,
      judges: 2,
      votes: 0,
      band: null,
      my_scores: null
    });
    const reply =
      fn === 'exhibition'
        ? {
            id: ID,
            name: 'School Science Fair',
            on: true,
            can_edit: false,
            can_judge: head,
            can_moderate: false,
            voting_open: false,
            published: true,
            bands_on: false,
            bands: [],
            bands_only: false,
            rubric_on: true,
            rubric_mode: 'average',
            locked: false,
            criteria: [
              { id: 'c1', name: 'Method', max_points: 10, weight: 75 },
              { id: 'c2', name: 'Poster', max_points: 20, weight: 25 }
            ],
            ...over,
            stands: [stand('s1', 'Solar oven', 22, 71.25), stand('s2', 'Water filter', 25, 64)],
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
  await expect(results).toContainText('1. Solar oven · 71.3%');
  await expect(results).toContainText('2. Water filter · 64%');
  await check(page);
});

test('the organiser starts from the template and chooses moderated marks', async ({ page }) => {
  await signIn(page);
  const calls = mock(page, { can_edit: true, criteria: [] });
  await page.goto(`/competitions/exhibition/?c=${ID}`);
  await page.getByTestId('rub-template').click();
  await expect(page.getByText('Project rubric added.')).toBeVisible();
  const sent = calls.find((c) => c.fn === 'save_project_rubric')?.body;
  expect((sent?.['p_criteria'] as { name: string }[]).map((c) => c.name)).toEqual([
    'Introduction',
    'Method',
    'Results and discussion',
    'Limitations and conclusion',
    'Originality and creativity',
    'Communication, with the interview'
  ]);
  await page.getByLabel('Final mark').selectOption('moderated');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Final mark setting saved.')).toBeVisible();
  expect(calls.find((c) => c.fn === 'set_rubric_mode')?.body).toEqual({
    p_comp: ID,
    p_mode: 'moderated'
  });
  await check(page);
});

test('the head judge moderates a mark and locks the results', async ({ page }) => {
  await signIn(page);
  const calls = mock(page, { can_moderate: true, rubric_mode: 'moderated' });
  await page.goto(`/competitions/exhibition/?c=${ID}`);
  const head = page.getByTestId('rub-head');
  await expect(head).toContainText('Solar oven · From the judges: 71.3% (2 judges)');
  await check(page);

  // Checked on the phone first.
  await head.getByLabel('Moderated mark (%)').first().fill('101');
  await head.getByRole('button', { name: 'Save the moderated mark' }).first().click();
  await expect(page.getByText('A moderated mark is 0 to 100')).toBeVisible();
  expect(calls.some((c) => c.fn === 'moderate_stand')).toBe(false);

  await head.getByLabel('Moderated mark (%)').first().fill('68,5');
  await head.getByRole('button', { name: 'Save the moderated mark' }).first().click();
  await expect(page.getByText('Moderated mark saved.')).toBeVisible();
  expect(calls.find((c) => c.fn === 'moderate_stand')?.body).toEqual({
    p_stand: 's1',
    p_percent: 68.5
  });

  await head.getByRole('button', { name: 'Lock the results' }).click();
  await expect(page.getByText('Results locked.')).toBeVisible();
  expect(calls.find((c) => c.fn === 'lock_stand_results')?.body).toEqual({
    p_comp: ID,
    p_on: true
  });
});
