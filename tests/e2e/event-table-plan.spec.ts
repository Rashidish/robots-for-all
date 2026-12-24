// Event builder EV-91 and EV-92 (EV-SF-e, EV-SF-f; migrations 0440, 0441): the table plan and the
// judging-hall rule on /competitions/table-plan/. Everyone who may see the event sees where each
// project stands and the judging times; the organiser lays out halls and tables, gives projects a
// category and places them, and sets the judging times. The database checks every change
// (packages/db event-table-plan tests).
import AxeBuilder from '@axe-core/playwright';
import type { Page, Route } from '@playwright/test';
import { expect, test } from './fixtures';

const ID = '77777777-7777-4777-8777-777777777779';
const soon = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();

function mock(page: Page, over: { can_edit?: boolean }) {
  const calls: { fn: string; body: Record<string, unknown> }[] = [];
  void page.route('**/db/**', async (route: Route) => {
    const fn = route.request().url().split('/').pop() ?? '';
    const body = (route.request().postDataJSON() ?? {}) as Record<string, unknown>;
    calls.push({ fn, body });
    const table = {
      hall: 'Main hall',
      hall_id: 'h1',
      row: 'A',
      number: 2,
      width_cm: 150,
      depth_cm: 80
    };
    const reply =
      fn === 'table_plan'
        ? {
            id: ID,
            on: true,
            can_edit: !!over.can_edit,
            halls: [
              {
                id: 'h1',
                name: 'Main hall',
                rows: [{ label: 'A', tables: 2, width_cm: 150, depth_cm: 80 }],
                tables: [
                  { id: 't1', row: 'A', number: 1, width_cm: 150, depth_cm: 80 },
                  { id: 't2', row: 'A', number: 2, width_cm: 150, depth_cm: 80 }
                ]
              }
            ],
            projects: [
              {
                stand_id: 's1',
                name: 'Solar oven',
                team: 'Ants',
                category: 'ENG',
                code: 'ENG-001',
                table_id: 't2',
                table
              },
              ...(over.can_edit
                ? [
                    {
                      stand_id: 's2',
                      name: 'Bee counter',
                      team: null,
                      category: null,
                      code: null,
                      table_id: null,
                      table: null
                    }
                  ]
                : [])
            ]
          }
        : fn === 'hall_closures'
          ? [
              {
                id: 'c1',
                hall: 'h1',
                hall_name: 'Main hall',
                starts_at: soon(-1),
                ends_at: soon(1)
              }
            ]
          : fn === 'set_project_category'
            ? 'BIO-001'
            : fn === 'auto_place_projects'
              ? 1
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

test('everyone sees where each project stands and when a hall is closed', async ({ page }) => {
  mock(page, {});
  await page.goto(`/competitions/table-plan/?c=${ID}`);
  const where = page.getByTestId('tp-projects');
  await expect(where).toContainText('ENG-001');
  await expect(where).toContainText('Main hall · A2');
  await expect(where).not.toContainText('Bee counter');
  const times = page.getByTestId('hr-times');
  await expect(times).toContainText('Main hall');
  await expect(times).toContainText('Closed now');
  await expect(page.getByTestId('tp-halls')).toHaveCount(0);
  await check(page);
});

test('the organiser gives a project a category and places the rest', async ({ page }) => {
  await signIn(page);
  const calls = mock(page, { can_edit: true });
  await page.goto(`/competitions/table-plan/?c=${ID}`);
  const where = page.getByTestId('tp-projects');
  const bee = where.getByRole('listitem').filter({ hasText: 'Bee counter' });
  await bee.getByLabel('Category code').fill('bio');
  await bee.getByRole('button', { name: 'Save the category' }).click();
  await expect(page.getByText('Category saved.')).toBeVisible();
  expect(calls.find((c) => c.fn === 'set_project_category')?.body).toEqual({
    p_stand: 's2',
    p_category: 'BIO'
  });
  await where.getByRole('button', { name: 'Place the rest by category' }).click();
  await expect(page.getByText('Projects placed on the free tables')).toBeVisible();
  await check(page);
});

test('the organiser lays out a hall and sets a judging time', async ({ page }) => {
  await signIn(page);
  const calls = mock(page, { can_edit: true });
  await page.goto(`/competitions/table-plan/?c=${ID}`);
  const halls = page.getByTestId('tp-halls');
  await halls.getByRole('button', { name: 'Add a row' }).click();
  await halls.getByRole('button', { name: 'Save the halls' }).click();
  await expect(page.getByText('Halls saved.')).toBeVisible();
  expect(calls.find((c) => c.fn === 'save_table_plan_halls')?.body['p_halls']).toEqual([
    {
      id: 'h1',
      name: 'Main hall',
      rows: [
        { label: 'A', tables: 2, width_cm: 150, depth_cm: 80 },
        { label: 'B', tables: 10, width_cm: 150, depth_cm: 80 }
      ]
    }
  ]);
  const form = page.getByTestId('hr-form');
  await form.getByRole('button', { name: 'Save the judging times' }).click();
  await expect(page.getByText('Judging times saved.')).toBeVisible();
  const sent = calls.find((c) => c.fn === 'save_hall_closures')?.body['p_times'] as {
    hall: string | null;
  }[];
  expect(sent.map((x) => x.hall)).toEqual(['h1']);
  await check(page);
});
