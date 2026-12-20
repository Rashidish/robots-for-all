// Children's names at events, EN-b (migration 0320; docs/specs/event-names.md EN-4, EN-8): a
// parent says Yes or No for their child at an approved event and can stop it again; the results
// show the name for a signed-in adult only from the certificate service, and never keep it on the
// phone. /db/ and /cert/ are faked; the database and service check every rule.
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures';

const SESSION = JSON.stringify({
  accessToken: 'a1',
  refreshToken: 'r1',
  expiresAt: 4102444800,
  userId: 'u1'
});
const ID = '55555555-5555-4555-8555-555555555555';
const json = (body: unknown) => ({
  status: 200,
  contentType: 'application/json',
  body: JSON.stringify(body)
});

test.beforeEach(({ page }) =>
  page.addInitScript((s) => localStorage.setItem('rfa-session', s), SESSION)
);

test('a parent says yes to their child’s name at an event, then stops it', async ({ page }) => {
  const calls: unknown[] = [];
  let yes: boolean | null = null;
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    switch (url.pathname) {
      case '/db/rest/v1/learners':
        return route.fulfill(
          json([
            {
              id: 'l1',
              nickname: 'Rocket',
              grade: 5,
              avatar: 'rocket',
              language: 'en',
              created_at: '2026-11-25T05:00:00Z'
            }
          ])
        );
      case '/db/rest/v1/rpc/my_children_event_names':
        return route.fulfill(
          json([
            {
              request: 'r1',
              learner: 'l1',
              event: 'Club Championship',
              organiser: 'Robot Club',
              places: ['results', 'certificates'],
              name_level: 'first',
              names_until: '2027-03-01T10:00:00Z',
              other_bodies: null,
              yes
            }
          ])
        );
      case '/db/rest/v1/rpc/answer_event_names': {
        const body = route.request().postDataJSON() as { p_yes: boolean };
        calls.push(body);
        yes = body.p_yes;
        return route.fulfill(json(null));
      }
      default:
        return route.fulfill(json(url.pathname.includes('/rpc/') ? null : []));
    }
  });
  await page.goto('/account/');
  const control = page.getByTestId('event-names-control');
  await expect(control.locator('summary')).toContainText('Name at Club Championship: No');
  await expect(control).toContainText(
    "Robot Club asks to show your child's name (First name only) on: Results and leaderboard, Certificates."
  );
  await expect(control).toContainText('No answer means no.');
  expect(
    (await new AxeBuilder({ page }).include('[data-testid="event-names-control"]').analyze())
      .violations
  ).toEqual([]);
  await control.getByRole('button', { name: "Yes, show my child's name" }).click();
  await expect(control.locator('summary')).toContainText('Name at Club Championship: Yes');
  // Answered, the block folds; open it again to stop.
  await control.locator('summary').click();
  await control.getByRole('button', { name: "Stop showing my child's name" }).click();
  await expect(control.locator('summary')).toContainText('Name at Club Championship: No');
  expect(calls).toEqual([
    { p_request: 'r1', p_learner: 'l1', p_yes: true },
    { p_request: 'r1', p_learner: 'l1', p_yes: false }
  ]);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > 360);
  expect(overflow).toBe(false);
});

test('the results show a child’s name to a signed-in adult, and never keep it', async ({
  page
}) => {
  const cert: unknown[] = [];
  await page.route('**/db/**', async (route) => {
    const fn = new URL(route.request().url()).pathname.replace('/db/rest/v1/rpc/', '');
    if (fn === 'competition_leaderboard')
      return route.fulfill(
        json([
          {
            bracket: '4-6',
            no_fee: false,
            place: 1,
            kind: 'learner',
            name: 'Rocket',
            organisation: 'Sizwe Primary',
            province: 'Gauteng',
            status: 'done',
            score: null,
            time_ms: 12340,
            mine: false,
            provisional: false
          },
          {
            bracket: '4-6',
            no_fee: false,
            place: 2,
            kind: 'learner',
            name: 'Bolt',
            organisation: 'Sizwe Primary',
            province: 'Gauteng',
            status: 'done',
            score: null,
            time_ms: 15000,
            mine: false,
            provisional: false
          }
        ])
      );
    if (fn === 'competitions_list')
      return route.fulfill(
        json([
          {
            id: ID,
            official: false,
            name: 'Club Championship',
            description: null,
            format: 'sim_challenge',
            world_id: 'bump-maze',
            brackets: ['4-6'],
            opens_at: '2026-01-01T08:00:00Z',
            closes_at: '2026-01-02T17:00:00Z',
            team_min: 1,
            team_max: 3,
            entry: 'open',
            visibility: 'public',
            organiser: 'Robot Club',
            province: null,
            state: 'closed',
            groups: 0
          }
        ])
      );
    return route.fulfill(json(null));
  });
  await page.route('**/cert/event-names', async (route) => {
    cert.push(route.request().postDataJSON());
    return route.fulfill(json({ names: [{ nickname: 'Rocket', name: 'Thandi' }] }));
  });
  await page.goto(`/competitions/?c=${ID}`);
  const board = page.getByRole('region', { name: 'Leaderboard' });
  await expect(board.getByText('Thandi', { exact: true })).toBeVisible();
  await expect(board.getByText('Bolt', { exact: true })).toBeVisible();
  await expect(board.getByText('Rocket', { exact: true })).toHaveCount(0);
  expect(cert).toEqual([{ competition: ID, place: 'results' }]);
  const kept = await page.evaluate(() => JSON.stringify({ ...localStorage }));
  expect(kept).not.toContain('Thandi');
});
