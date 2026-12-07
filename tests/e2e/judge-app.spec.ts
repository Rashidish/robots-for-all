// Competitions CPT-4 (docs/specs/competitions.md CP-7): a judge times a run at a venue without
// internet; the score is kept on the phone and sent when the connection returns. The /db/ proxy
// is faked here; the database checks every rule (packages/db real-robot tests).
import { expect, test } from './fixtures';

const ID = '33333333-3333-4333-8333-333333333333';
const event = {
  id: ID,
  name: 'Robot Race',
  format: 'robot_timed',
  opens_at: '2026-01-01T08:00:00Z',
  closes_at: '2099-01-01T17:00:00Z',
  two_judges: false,
  head: true,
  teams: [{ id: 'team-1', name: 'Bolts', class: 'Grade 5A', members: ['Zee', 'Amo'] }]
};

test('a judge scores a timed run offline; it is sent when back online', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });
  let offline = false;
  const sent: unknown[] = [];
  await page.route('**/db/**', async (route) => {
    if (offline) return route.abort('internetdisconnected');
    const url = new URL(route.request().url());
    const reply = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.pathname === '/db/rest/v1/rpc/judge_competition') return reply([event]);
    if (url.pathname === '/db/rest/v1/rpc/save_judge_scores') {
      sent.push(route.request().postDataJSON());
      return reply(1);
    }
    return route.fulfill({ status: 404, body: '{}' });
  });
  await page.goto(`/competitions/judge/?c=${ID}`);
  await expect(page.getByRole('heading', { name: 'Robot Race' })).toBeVisible();

  offline = true;
  await page.getByLabel('Team').selectOption({ label: 'Bolts (Grade 5A: Zee, Amo)' });
  await page.getByLabel('Or type the time', { exact: false }).fill('42.5');
  await page.getByRole('button', { name: 'One penalty more' }).click();
  await expect(page.getByText('0:47.50')).toBeVisible();
  await page.getByRole('button', { name: 'Save the score' }).click();
  await expect(page.getByRole('heading', { name: 'Waiting to send: 1' })).toBeVisible();
  await expect(page.getByText('not sent yet')).toBeVisible();
  expect(sent).toEqual([]);

  offline = false;
  await page.getByRole('button', { name: 'Send now' }).click();
  await expect(page.getByRole('heading', { name: 'Waiting to send: 0' })).toBeVisible();
  expect(sent).toEqual([
    {
      p_scores: [
        expect.objectContaining({
          competition: ID,
          team: 'team-1',
          run: 1,
          time_ms: 42500,
          penalties: 1,
          did_not_finish: false
        })
      ]
    }
  ]);
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
});

test('the event pack prints the safety rules, course tiles and judge sheets', async ({ page }) => {
  await page.goto('/competitions/pack/');
  await expect(page.getByText('Battery robots only', { exact: false })).toBeVisible();
  await expect(page.getByRole('img', { name: 'Wiggle tile' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Judge sheet: showcase' })).toBeVisible();
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
});

test('a referee scores a mission round from counts; the printed sheet matches', async ({
  page
}) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });
  const sheet = {
    category: 'all',
    items: [
      { id: 'block_in_zone', label: 'Block pushed into its zone', points: 10, max: 4 },
      { id: 'flag_raised', label: 'Flag raised', points: 15, max: 1 }
    ],
    bonuses: [
      {
        id: 'all_blocks',
        label: 'Every block in its zone',
        points: 10,
        all_of: [{ item: 'block_in_zone', at_least: 4 }]
      }
    ],
    penalties: [{ id: 'robot_touched', label: 'Robot touched during the run', points: 5, max: 5 }],
    floor_zero: true
  };
  const sent: unknown[] = [];
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    const reply = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.pathname === '/db/rest/v1/rpc/judge_competition')
      return reply([{ ...event, name: 'Mission Day', format: 'robot_missions' }]);
    if (url.pathname === '/db/rest/v1/rpc/competition_scoring')
      return reply({
        template: 'mission-day',
        sheets: [sheet],
        timer: {
          seconds: 120,
          direction: 'down',
          start: 'timer_first',
          reset: 'keep_time_and_penalties',
          early_stop: true
        },
        draw: {
          positions: 6,
          pieces: [{ id: 'block', label: 'Block', count: 4 }],
          when: 'each_round',
          mirrored: true
        }
      });
    if (url.pathname === '/db/rest/v1/rpc/save_judge_scores') {
      sent.push(route.request().postDataJSON());
      return reply(1);
    }
    return route.fulfill({ status: 404, body: '{}' });
  });
  await page.goto(`/competitions/judge/?c=${ID}`);
  await expect(page.getByRole('heading', { name: 'Mission Day' })).toBeVisible();
  await page.getByLabel('Team').selectOption({ label: 'Bolts (Grade 5A: Zee, Amo)' });
  await expect(page.getByText('2:00')).toBeVisible();
  await expect(page.getByText('Position', { exact: false })).toHaveCount(4);
  const more = page.getByRole('button', { name: 'One more: Block pushed into its zone' });
  for (let i = 0; i < 5; i++) await more.click();
  await page.getByRole('button', { name: 'One more: Robot touched during the run' }).click();
  // 4 blocks (capped) = 40, bonus 10, one touch −5.
  await expect(page.locator('p', { hasText: 'Total:' })).toContainText('45');
  await page.getByRole('button', { name: 'Save the score' }).click();
  await expect(page.getByRole('heading', { name: 'Waiting to send: 0' })).toBeVisible();
  expect(sent).toEqual([
    {
      p_scores: [
        expect.objectContaining({
          team: 'team-1',
          run: 1,
          counts: { block_in_zone: 4, robot_touched: 1 }
        })
      ]
    }
  ]);
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);

  await page.goto('/competitions/sheet/mission-day/');
  await expect(
    page.getByRole('heading', { name: 'Mission score sheet: Mission day' })
  ).toBeVisible();
  await expect(page.getByRole('rowheader', { name: /Block pushed into its zone/ })).toBeVisible();
  await expect(page.getByRole('rowheader', { name: /Robot touched/ })).toBeVisible();
  const sheetWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(sheetWidth).toBeLessThanOrEqual(360);
});

test("each team plays its category's sheet; the draw shows only for the category it names", async ({
  page
}) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });
  const sheet = (category: string, label: string) => ({
    category,
    items: [{ id: 'kit', label, points: 3, max: 10 }],
    bonuses: [],
    penalties: [],
    floor_zero: false
  });
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    const reply = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.pathname === '/db/rest/v1/rpc/judge_competition')
      return reply([
        {
          ...event,
          name: 'Health Challenge',
          format: 'robot_missions',
          teams: [
            { id: 'j', name: 'Medics', class: null, members: null, category: 'junior' },
            { id: 's', name: 'Rescuers', class: null, members: null, category: 'senior' }
          ]
        }
      ]);
    if (url.pathname === '/db/rest/v1/rpc/competition_scoring')
      return reply({
        template: 'rfg-2026-27',
        sheets: [sheet('junior', 'Junior kit placed'), sheet('senior', 'Senior kit placed')],
        timer: null,
        draw: {
          positions: 12,
          pieces: [{ id: 'red', label: 'Red patient', count: 4 }],
          when: 'each_round',
          mirrored: true,
          categories: ['senior']
        }
      });
    return route.fulfill({ status: 404, body: '{}' });
  });
  await page.goto(`/competitions/judge/?c=${ID}`);
  await expect(page.getByRole('heading', { name: 'Health Challenge' })).toBeVisible();
  await page.getByLabel('Team').selectOption('j');
  await expect(page.getByRole('button', { name: 'One more: Junior kit placed' })).toBeVisible();
  await expect(page.getByText('Position', { exact: false })).toHaveCount(0);
  await page.getByLabel('Team').selectOption('s');
  await expect(page.getByRole('button', { name: 'One more: Senior kit placed' })).toBeVisible();
  await expect(page.getByText('Position', { exact: false })).toHaveCount(4);
});
