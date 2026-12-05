// Competitions CPT-2b (CP-5a, CP-5b): the organiser's phone reruns an entry waiting for its rerun
// (the real simulator firmware, in a Web Worker) and keeps the result; a run that needs a check
// is removed with a reason; then the results can be confirmed. A learner sees only "We are
// checking this run". The /db/ proxy is faked; the database checks every rule (packages/db
// competition-reruns tests).
import { expect, test } from './fixtures';

const COMP = '33333333-3333-4333-8333-333333333333';
const ORG = '55555555-5555-4555-8555-555555555555';
const SESSION = JSON.stringify({
  accessToken: 'a1',
  refreshToken: 'r1',
  expiresAt: 4102444800,
  userId: 'u1'
});

test('the organiser’s phone reruns what waits, then the organiser decides a check', async ({
  page
}) => {
  test.setTimeout(60_000);
  await page.addInitScript((s) => localStorage.setItem('rfa-session', s), SESSION);
  const calls: { fn: string; body: unknown }[] = [];
  let stage: 'waiting' | 'check' | 'clear' | 'confirmed' = 'waiting';
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    const reply = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    const fn = url.pathname.replace('/db/rest/v1/rpc/', '');
    if (url.pathname.startsWith('/db/rest/v1/rpc/'))
      calls.push({ fn, body: route.request().postDataJSON() });
    switch (url.pathname) {
      case '/db/rest/v1/organisation_staff':
        return reply([
          {
            role: 'admin',
            organisations: {
              id: ORG,
              name: 'Sizwe Primary',
              kind: 'school',
              verified_at: '2026-01-01'
            }
          }
        ]);
      case '/db/rest/v1/classes':
        return reply([]);
      case '/db/rest/v1/rpc/my_competitions':
        return reply([
          {
            id: COMP,
            organisation_id: ORG,
            class_id: null,
            name: 'Maze Cup',
            description: null,
            format: 'sim_challenge',
            world_id: 'open-floor',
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
            maze_number: 7
          }
        ]);
      case '/db/rest/v1/rpc/competition_results_state':
        return reply([
          {
            closed: true,
            confirmed_at: stage === 'confirmed' ? '2026-12-04T10:00:00Z' : null,
            flagged: 0,
            appeals_waiting: 0,
            awards: stage === 'confirmed' ? 2 : 0,
            reruns_waiting: stage === 'waiting' ? 1 : 0,
            reruns_to_check: stage === 'check' ? 1 : 0
          }
        ]);
      case '/db/rest/v1/rpc/reruns_waiting':
        return reply([
          {
            id: 'e1',
            world_id: 'open-floor',
            maze_number: 7,
            maze_size: 4,
            format: 'sim_challenge',
            competition_world: 'open-floor',
            program:
              'import rfa_robot\nfrom microbit import sleep\nrfa_robot.motor("left", 80)\n' +
              'sleep(1000)\nrfa_robot.stop()\n',
            calls: [
              [0, 0, 80],
              [50, 2, 0]
            ],
            inputs: [],
            random_seed: 12345,
            end_ms: 2000,
            share: '0.050',
            ms: 100
          }
        ]);
      case '/db/rest/v1/rpc/record_organiser_rerun':
        stage = 'check';
        return reply(null);
      case '/db/rest/v1/rpc/competition_rerun_checks':
        return reply([
          {
            id: 'e2',
            why: 'mismatch',
            entrant: 'Zee',
            world_id: 'open-floor',
            status: 'done',
            score: 90,
            time_ms: 12000,
            rerun_by: 'service',
            detail: {
              at: 1,
              why: 'time',
              recorded: { step: 20, call: 'stop', value: 0 },
              rerun: { step: 50, call: 'stop', value: 0 }
            },
            program: 'import rfa_robot\n'
          }
        ]);
      case '/db/rest/v1/rpc/decide_rerun':
        stage = 'clear';
        return reply(null);
      case '/db/rest/v1/rpc/confirm_competition_results':
        stage = 'confirmed';
        return reply(2);
      default:
        return reply([]);
    }
  });

  await page.goto('/competitions/');
  await expect(page.getByRole('heading', { name: 'Results' })).toBeVisible();
  // The waiting entry is rerun on this phone straight away, and its result kept.
  await expect(page.getByRole('heading', { name: 'Rerun checks' })).toBeVisible();
  await expect(page.getByText('Zee', { exact: false })).toBeVisible({ timeout: 30_000 });
  expect(calls.find((c) => c.fn === 'record_organiser_rerun')?.body).toEqual({
    p_entry: 'e1',
    p_result: 'match',
    p_detail: { calls: 2 }
  });
  await expect(page.getByText(/didn't make the same robot calls/)).toBeVisible();
  await expect(page.getByText(/A robot call at a different time/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Confirm the results' })).toBeDisabled();
  await page.getByLabel('Your reason (kept for appeals)').fill('The stop came 0.6 s early.');
  await page.getByRole('button', { name: 'Remove this run' }).click();
  await expect(page.getByRole('heading', { name: 'Rerun checks' })).toBeHidden();
  expect(calls.find((c) => c.fn === 'decide_rerun')?.body).toEqual({
    p_entry: 'e2',
    p_stands: false,
    p_reason: 'The stop came 0.6 s early.'
  });
  await page.getByRole('button', { name: 'Confirm the results' }).click();
  await expect(page.getByText('Results confirmed on', { exact: false })).toBeVisible();
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
});

test('a learner sees that a run is being checked, never why', async ({ page }) => {
  await page.addInitScript((s) => localStorage.setItem('rfa-session', s), SESSION);
  const now = Date.now();
  await page.route('**/db/**', (route) => {
    const url = route.request().url();
    const body = url.endsWith('/rpc/competitions_to_enter')
      ? [
          {
            id: COMP,
            name: 'Maze Cup',
            format: 'sim_challenge',
            world_id: 'dark-tunnel',
            opens_at: new Date(now - 86_400_000).toISOString(),
            closes_at: new Date(now + 86_400_000).toISOString(),
            max_attempts: 3,
            attempts: 1,
            maze_number: 7,
            maze_size: 4
          }
        ]
      : url.endsWith('/rpc/my_runs_being_checked')
        ? [{ competition_id: COMP, name: 'Maze Cup' }]
        : [];
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(body)
    });
  });
  await page.goto('/lessons/p2-robot-01/');
  await page.getByRole('link', { name: 'Open the starter program in the code editor' }).click();
  await page.locator('.simulator').getByRole('button', { name: 'Run' }).click();
  await expect(
    page.frameLocator('iframe[title="On-screen micro:bit"]').locator('#ButtonA')
  ).toBeAttached({ timeout: 15_000 });
  await page.waitForTimeout(1500);
  await page.locator('.simulator').getByRole('button', { name: 'Stop' }).click();
  const panel = page.getByRole('region', { name: 'Enter a competition' });
  await expect(panel.getByText('We are checking this run.')).toBeVisible({ timeout: 15_000 });
  await expect(panel.getByText(/mismatch|robot calls/)).toHaveCount(0);
});
