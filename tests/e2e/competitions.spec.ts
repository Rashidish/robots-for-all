// Competitions CPT-1 (docs/specs/competitions.md CP-1 to CP-3): the list anyone may see, and a
// teacher setting one up. The /db/ proxy is faked here; the database checks every rule itself.
import { expect, test } from './fixtures';

const ORG = '11111111-1111-4111-8111-111111111111';
const listed = {
  id: 'c0',
  official: false,
  name: 'Sizwe Maze Cup',
  description: null,
  format: 'sim_challenge',
  world_id: 'simple-maze',
  brackets: ['4-6'],
  opens_at: '2027-03-01T08:00:00Z',
  closes_at: '2027-03-14T17:00:00Z',
  team_min: 1,
  team_max: 3,
  entry: 'own',
  visibility: 'public',
  organiser: 'Sizwe Primary',
  province: 'Gauteng',
  state: 'upcoming',
  groups: 1
};

test('anyone sees public competitions without signing in', async ({ page }) => {
  const auth: (string | null)[] = [];
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/db/rest/v1/rpc/competitions_list') {
      auth.push(route.request().headers()['authorization'] ?? null);
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([listed])
      });
    }
    return route.fulfill({ status: 404, body: '{}' });
  });
  await page.goto('/competitions/');
  await expect(page.getByRole('heading', { level: 1, name: 'Competitions' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Sizwe Maze Cup' })).toBeVisible();
  await expect(page.getByText('Opens soon')).toBeVisible();
  // Taking part needs registering, in the same words as Register free to keep going (AP-a2c2b).
  const ways = page.getByTestId('register-ways');
  await expect(
    ways.getByText('Registered learners and adults take part in competitions and events')
  ).toBeVisible();
  await expect(ways.getByRole('link', { name: "I'm registered: sign in" })).toHaveAttribute(
    'href',
    '../me/'
  );
  await expect(ways.getByRole('link', { name: 'Register free' })).toHaveAttribute(
    'href',
    '../account/'
  );
  expect(auth).toEqual([null]);
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
});

test('a teacher sets up a competition, opens it and shares the invitation code', async ({
  page
}) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });
  const mine: Record<string, unknown>[] = [];
  const saved: Record<string, unknown>[] = [];
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    const reply = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    const body = (route.request().postDataJSON() ?? {}) as Record<string, unknown>;
    switch (url.pathname) {
      case '/db/rest/v1/organisation_staff':
        return reply([
          {
            role: 'admin',
            organisations: { id: ORG, name: 'Sizwe Primary', kind: 'school', verified_at: null }
          }
        ]);
      case '/db/rest/v1/rpc/my_competitions':
        return reply(mine);
      case '/db/rest/v1/rpc/save_competition':
        saved.push(body);
        mine.push({
          id: 'c1',
          organisation_id: ORG,
          class_id: null,
          name: body['p_name'],
          description: null,
          format: body['p_format'],
          world_id: body['p_world'],
          brackets: body['p_brackets'],
          opens_at: body['p_opens'],
          closes_at: body['p_closes'],
          team_min: 1,
          team_max: 3,
          entry: body['p_entry'],
          visibility: body['p_visibility'],
          invite_code: 'BCDFGHJK',
          status: 'draft',
          needs_check: false,
          hidden_reason: null
        });
        return reply('c1');
      case '/db/rest/v1/rpc/set_competition_status':
        if (mine[0]) mine[0]['status'] = body['p_status'];
        return reply(null);
      case '/db/rest/v1/rpc/organisation_staff_list':
        return reply([{ user_id: 'u2', display_name: 'Mr Nkosi', role: 'teacher' }]);
      default:
        return reply([]);
    }
  });

  await page.goto('/competitions/');
  await page.getByRole('button', { name: 'Set up a competition' }).click();
  await page.getByLabel(/^Name/).fill('Grade 5 Maze Cup');
  await page.getByLabel('Robot world').selectOption('simple-maze');
  await page.getByLabel('Opens').fill('2027-03-01T08:00');
  await page.getByLabel('Closes').fill('2027-03-14T17:00');
  await page.getByLabel('Who may take part').selectOption('invited');
  // Public needs a verified school; this one isn't yet.
  await page.getByLabel('Who sees the leaderboard').selectOption('public');
  await expect(
    page.getByText('Everyone signed in or public needs a verified school or club.').last()
  ).toBeVisible();
  await page.getByLabel('Who sees the leaderboard').selectOption('invited');
  await page.getByRole('button', { name: 'Save as draft' }).click();
  await expect(page.getByRole('status')).toHaveText('Saved.');
  expect(saved[0]).toMatchObject({
    p_org: ORG,
    p_class: null,
    p_world: 'simple-maze',
    p_entry: 'invited'
  });

  await page.getByRole('button', { name: 'Open it' }).click();
  await expect(page.getByText('BCDF GHJK')).toBeVisible();
  await expect(page.getByRole('heading', { name: /Who may organise/ })).toBeVisible();
  await expect(page.getByLabel('Mr Nkosi')).not.toBeChecked();
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
});
