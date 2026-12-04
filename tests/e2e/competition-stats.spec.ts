// Competitions CPT-6 (docs/specs/competitions.md §4.5): an organiser opens their competition's
// statistics (counts only; small groups shown as "fewer than 10") and enters the event cost; a
// shared link counts one anonymous view, sent without a session. The /db/ proxy is faked here; the
// database counts and hides small groups (packages/db competition-stats tests).
import { expect, test } from './fixtures';

const COMP = '33333333-3333-4333-8333-333333333333';
const CLASS = '44444444-4444-4444-8444-444444444444';
const ORG = '55555555-5555-4555-8555-555555555555';

const statistics = (cost: number | null) => ({
  min_group: 10,
  format: 'robot_timed',
  cost_zar: cost,
  participation: {
    learners: 24,
    adults: 0,
    teams: 8,
    classes: 2,
    schools: 1,
    teachers: 2,
    first_time: 20,
    returning: null
  },
  who: {
    grade: { '5': 24 },
    gender: { female: 13, male: 11 },
    province: { Gauteng: 24 },
    quintile: { '2': 24 },
    area: { township: 24 }
  },
  activity: {
    attempts: 0,
    finished: 0,
    offline: 3,
    runs: 16,
    runs_finished: 14,
    first_entry_hours: null
  },
  results: { times: { under_one: 9, under_two: 5 } },
  judging: { judges: 3, scores: 32, appeals: 1, upheld: 0, results_hours: 20 },
  views: {
    competition: 12,
    leaderboard: 140,
    results: 60,
    signed_in: 90,
    by_day: [{ day: '2026-12-01', views: 212 }]
  },
  outcomes: { certificates: 24, learning_after: null }
});

test('the organiser sees statistics and enters the cost; a shared link counts one view', async ({
  page
}) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });
  const views: { body: unknown; auth: string | undefined }[] = [];
  let cost: number | null = null;
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    const reply = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    switch (url.pathname) {
      case '/db/rest/v1/organisation_staff':
        return reply([
          {
            role: 'teacher',
            organisations: {
              id: ORG,
              name: 'Sizwe Primary',
              kind: 'school',
              verified_at: '2026-01-01'
            }
          }
        ]);
      case '/db/rest/v1/classes':
        return reply([{ id: CLASS, name: 'Grade 5A', organisation_id: ORG }]);
      case '/db/rest/v1/rpc/my_competitions':
        return reply([
          {
            id: COMP,
            organisation_id: null,
            class_id: CLASS,
            name: 'Robot Race',
            description: null,
            format: 'robot_timed',
            world_id: null,
            brackets: ['4-6'],
            opens_at: '2026-11-01T08:00:00Z',
            closes_at: '2026-12-01T17:00:00Z',
            team_min: 1,
            team_max: 3,
            max_attempts: 3,
            entry: 'own',
            visibility: 'entrants',
            status: 'open',
            invite_code: 'BCDFGHJK',
            needs_check: false,
            hidden_reason: null,
            maze_number: null
          }
        ]);
      case '/db/rest/v1/rpc/count_competition_view':
        views.push({
          body: route.request().postDataJSON(),
          auth: route.request().headers().authorization
        });
        return reply(true);
      case '/db/rest/v1/rpc/competition_statistics':
        return reply(statistics(cost));
      case '/db/rest/v1/rpc/set_competition_cost':
        cost = (route.request().postDataJSON() as { p_rand: number }).p_rand;
        return reply(null);
      default:
        return reply([]);
    }
  });
  await page.goto(`/competitions/?c=${COMP}`);
  await expect.poll(() => views.length).toBe(1);
  expect(views[0]).toEqual({
    body: { p_id: COMP, p_page: 'competition', p_signed_in: true },
    auth: undefined
  });

  await page.getByText('Statistics', { exact: true }).click();
  const stats = page.locator('details.stats');
  await expect(stats).toContainText('Learners');
  await expect(stats).toContainText('24');
  await expect(stats).toContainText('fewer than 10');
  await expect(stats).toContainText('Gender: female 13 · male 11');
  await expect(stats).toContainText('Area: township 24');
  await expect(stats).toContainText('30 s to 1 min: 9');
  await stats.getByLabel('What the event cost (rand, optional)').fill('1500');
  await stats.getByRole('button', { name: 'Save' }).click();
  await expect(stats.getByRole('status')).toContainText('Saved');
  expect(cost).toBe(1500);
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
});
