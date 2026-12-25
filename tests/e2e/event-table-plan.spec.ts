// Event builder EV-91 and EV-92 (EV-SF-e, EV-SF-f; migrations 0440, 0441): the table plan and the
// judging-hall rule on /competitions/table-plan/. Everyone who may see the event sees where each
// project stands and the judging times; the organiser lays out halls and tables, gives projects a
// category and places them, and sets the judging times. The database checks every change
// (packages/db event-table-plan tests).
import AxeBuilder from '@axe-core/playwright';
import type { Page, Route } from '@playwright/test';
import { expect, test } from './fixtures';

// Categories come from the event's template; none here, so the 13 every table plan starts with.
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
  // The table plan offers the event's project categories (EV-SF-g2a): pick one from the list.
  await bee.getByRole('combobox').first().selectOption('BIO');
  await expect(bee).toContainText('Sub-categories: Plants');
  await bee.getByRole('button', { name: 'Save the category' }).click();
  await expect(page.getByText('Category saved.')).toBeVisible();
  expect(calls.find((c) => c.fn === 'set_project_category')?.body).toEqual({
    p_stand: 's2',
    p_category: 'BIO'
  });
  // Another code is still typed by hand.
  const ants = where.getByRole('listitem').filter({ hasText: 'Solar oven' });
  await expect(ants).toContainText('Engineering');
  await ants.getByRole('combobox').first().selectOption('other');
  await expect(ants.getByLabel('Category code')).toBeVisible();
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

test("a team pass shows the team's table and the hall closed for judging", async ({ page }) => {
  await signIn(page);
  const PASS = '66666666-6666-4666-8666-666666666667';
  const TEAM = '44444444-4444-4444-8444-444444444445';
  void page.route('**/db/**', async (route: Route) => {
    const fn = route.request().url().split('/').pop() ?? '';
    const reply =
      fn === 'my_event_passes'
        ? [
            {
              pass: PASS,
              competition: ID,
              kind: 'team',
              team: TEAM,
              team_name: 'Ants',
              roles: null,
              secret: Buffer.alloc(32, 9).toString('base64url'),
              title: 'School Science Fair'
            }
          ]
        : fn === 'my_pass_halls'
          ? [
              {
                pass: PASS,
                competition: ID,
                adults_wait: true,
                closed: [{ hall_name: 'Main hall', starts_at: soon(-1), ends_at: soon(1) }]
              }
            ]
          : fn === 'my_project_tables'
            ? [
                {
                  competition_id: ID,
                  team_id: TEAM,
                  name: 'Solar oven',
                  code: 'ENG-001',
                  table: {
                    hall: 'Main hall',
                    hall_id: 'h1',
                    row: 'A',
                    number: 2,
                    width_cm: 150,
                    depth_cm: 80
                  }
                }
              ]
            : null;
    await route.fulfill({ json: reply });
  });
  await page.goto('/competitions/passes/');
  await expect(page.getByTestId('pass-table')).toContainText('ENG-001');
  await expect(page.getByTestId('pass-table')).toContainText('Main hall · A2');
  const closed = page.getByTestId('pass-hall-closed');
  await expect(closed).toContainText('Hall closed for judging: Main hall');
  await expect(closed).toContainText('the adults wait outside');
  await check(page);
});
