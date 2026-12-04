// Competitions CPT-5 (docs/specs/competitions.md CP-11 to CP-13): an organiser decides an appeal
// and confirms the results; a teacher appeals for a team; anyone checks a competition
// certificate's code, with no name. The /db/ proxy is faked here; the database checks every rule
// (packages/db competition-results tests).
import { expect, test } from './fixtures';

const COMP = '33333333-3333-4333-8333-333333333333';
const CLASS = '44444444-4444-4444-8444-444444444444';
const ORG = '55555555-5555-4555-8555-555555555555';

test('a competition certificate code shows the competition and place, never a name', async ({
  page
}) => {
  await page.route('**/db/rest/v1/rpc/verify_certificate', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        {
          badge_id: null,
          course_id: null,
          competition: 'Robot Race',
          place: 2,
          issued_on: '2026-12-04',
          issued_by_label: 'Sizwe Primary',
          valid: true
        }
      ])
    })
  );
  await page.goto('/verify/#RFA-ABCD-23');
  await expect(page.getByText('This certificate is real.')).toBeVisible();
  await expect(page.getByText('Second place in the competition')).toBeVisible();
  await expect(page.getByText('Robot Race')).toBeVisible();
});

test('the organiser decides an appeal, then confirms; a teacher appeals for a team', async ({
  page
}) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });
  const calls: { fn: string; body: unknown }[] = [];
  let waiting = true;
  let confirmed = false;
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
      case '/db/rest/v1/rpc/competition_results_state':
        return reply([
          {
            closed: true,
            confirmed_at: confirmed ? '2026-12-04T10:00:00Z' : null,
            flagged: 0,
            appeals_waiting: waiting ? 1 : 0,
            awards: confirmed ? 4 : 0
          }
        ]);
      case '/db/rest/v1/rpc/competition_appeals_list':
        return reply([
          {
            id: 'a1',
            entrant: 'Bolts',
            reason: 'The robot was pushed by another team.',
            lodged_at: '2026-12-02T10:00:00Z',
            outcome: waiting ? null : 'dismissed',
            decision: waiting ? null : 'No push seen on the video.',
            decided_at: null,
            mine: false
          }
        ]);
      case '/db/rest/v1/rpc/decide_competition_appeal':
        waiting = false;
        return reply(null);
      case '/db/rest/v1/rpc/confirm_competition_results':
        confirmed = true;
        return reply(4);
      case '/db/rest/v1/rpc/my_class_competitions':
        return reply([
          {
            id: COMP,
            name: 'Robot Race',
            closes_at: '2026-12-01T17:00:00Z',
            appeals_until: '2099-12-04T17:00:00Z',
            confirmed: false,
            class_id: CLASS,
            class_name: 'Grade 5A',
            entrants: [{ team: 'team-1', learner: null, name: 'Nuts' }]
          }
        ]);
      case '/db/rest/v1/rpc/lodge_competition_appeal':
        return reply('a2');
      default:
        return reply([]);
    }
  });
  await page.goto('/competitions/');
  await expect(page.getByRole('heading', { name: 'Results' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Confirm the results' })).toBeDisabled();
  await page.getByLabel('Your decision, in a sentence').fill('No push seen on the video.');
  await page.getByRole('button', { name: 'Dismiss' }).click();
  await expect(page.getByText('Dismissed: No push seen on the video.')).toBeVisible();
  await page.getByRole('button', { name: 'Confirm the results' }).click();
  await expect(page.getByText('Results confirmed on', { exact: false })).toBeVisible();

  await page.getByRole('button', { name: 'Appeal', exact: true }).click();
  await page
    .getByLabel('What should the organiser look at again?', { exact: false })
    .fill('Our robot started before the judge said go.');
  await page.getByRole('button', { name: 'Send the appeal' }).click();
  await expect(page.getByText('Your appeal was sent to the organiser.')).toBeVisible();
  expect(calls.find((c) => c.fn === 'lodge_competition_appeal')?.body).toEqual({
    p_id: COMP,
    p_team: 'team-1',
    p_learner: null,
    p_reason: 'Our robot started before the judge said go.'
  });
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
});
