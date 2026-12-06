// Competitions CPT-4b (docs/specs/competitions.md CP-14 to CP-19): an organiser checks a team in,
// inspects its robot and moves a run in the schedule; the big screen shows now, next and on deck,
// and keeps the last state when the connection drops. The /db/ proxy is faked here; the database
// checks every rule (packages/db event-day tests).
import { expect, test } from './fixtures';

const ID = '33333333-3333-4333-8333-333333333333';
const BOLTS = '44444444-4444-4444-8444-444444444444';
const NUTS = '55555555-5555-4555-8555-555555555555';
const ITEMS = ['size', 'battery', 'no_mains', 'no_coin_cells', 'safe_edges', 'own_work'];
const at = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();

test('event day: check in, inspect, move a run', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });
  const calls: { fn: string; body: unknown }[] = [];
  let checked: string | null = null;
  let inspection: string | null = null;
  await page.route('**/db/**', async (route) => {
    const fn = new URL(route.request().url()).pathname.replace('/db/rest/v1/rpc/', '');
    const reply = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    calls.push({ fn, body: route.request().postDataJSON() });
    if (fn === 'competition_event_day')
      return reply({
        id: ID,
        name: 'Robot Race',
        format: 'robot_timed',
        walk_ins: true,
        tables: 1,
        cycle_seconds: 120,
        organiser: true,
        items: ITEMS,
        teams: [
          {
            id: BOLTS,
            name: 'Bolts',
            class: 'Grade 5A',
            walk_in: false,
            members: ['Zee'],
            checked_in: checked,
            inspection,
            checks: null,
            reason: null
          },
          {
            id: NUTS,
            name: 'Nuts',
            class: 'Grade 5A',
            walk_in: false,
            members: ['Amo'],
            checked_in: null,
            inspection: null,
            checks: null,
            reason: null
          }
        ],
        schedule: [
          { arena: 1, slot: 1, starts_at: at(60), kind: 'run', team: BOLTS, run: 1 },
          { arena: 1, slot: 2, starts_at: at(62), kind: 'run', team: NUTS, run: 1 }
        ]
      });
    if (fn === 'check_in_team') checked = 'here';
    if (fn === 'inspect_robot') inspection = 'passed';
    return reply(null);
  });
  await page.goto(`/competitions/event/?c=${ID}`);
  await expect(page.getByRole('heading', { name: 'Robot Race' })).toBeVisible();
  await page
    .getByRole('listitem')
    .filter({ hasText: 'Bolts' })
    .getByRole('button', { name: 'Here' })
    .click();
  await expect(page.getByText('Bolts: Here')).toBeVisible();

  await page.getByRole('button', { name: 'Inspection' }).click();
  await page
    .getByRole('listitem')
    .filter({ hasText: 'Bolts' })
    .getByRole('button', { name: 'Inspect' })
    .click();
  const pass = page.getByRole('button', { name: 'Pass', exact: true });
  await expect(pass).toBeDisabled();
  for (const box of await page.getByRole('checkbox').all()) await box.check();
  await pass.click();
  await expect(page.getByRole('status')).toHaveText('Passed');
  expect(calls.find((c) => c.fn === 'inspect_robot')?.body).toEqual({
    p_team: BOLTS,
    p_result: 'passed',
    p_checks: Object.fromEntries(ITEMS.map((i) => [i, true])),
    p_reason: ''
  });

  await page.getByRole('button', { name: 'Schedule', exact: true }).click();
  await page
    .getByRole('button', { name: /Move later/ })
    .first()
    .click();
  await expect
    .poll(() => calls.find((c) => c.fn === 'swap_schedule_slots')?.body)
    .toEqual({
      p_id: ID,
      p_arena: 1,
      p_slot: 1,
      p_to_arena: 1,
      p_to_slot: 2
    });
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
});

test('the big screen shows now, next and on deck, and keeps the last state offline', async ({
  page
}) => {
  let offline = false;
  await page.route('**/db/**', async (route) => {
    if (offline) return route.abort('internetdisconnected');
    const fn = new URL(route.request().url()).pathname.replace('/db/rest/v1/rpc/', '');
    const reply = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (fn === 'competition_display')
      return reply({
        name: 'Robot Race',
        format: 'robot_timed',
        tables: 1,
        cycle_seconds: 120,
        confirmed: false,
        slots: [
          { arena: 1, slot: 1, starts_at: at(-1), kind: 'run', run: 1, team: 'Bolts' },
          { arena: 1, slot: 2, starts_at: at(1), kind: 'break', run: null, team: null },
          { arena: 1, slot: 3, starts_at: at(3), kind: 'run', run: 1, team: 'Nuts' }
        ]
      });
    if (fn === 'competition_leaderboard') return reply([]);
    return reply(null);
  });
  await page.goto(`/competitions/screen/?c=${ID}&table=1`);
  const table = page.getByRole('region', { name: 'Table 1' });
  await expect(table).toContainText('Now Bolts (Run 1)');
  await expect(table).toContainText('Next Break');
  await expect(table).toContainText('On deck Nuts (Run 1)');
  offline = true;
  await page.reload();
  await expect(page.getByText('No connection: the last news this screen saw.')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Table 1' })).toContainText('Bolts');
});

// Event builder EV-13 to EV-16: the template's own checklist (a measurement and a note that
// doesn't stop the robot), the practice and round plans, and the badges page.
test('event day from a template: its checklist, plans and badges', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });
  const calls: { fn: string; body: unknown }[] = [];
  const team = (id: string, name: string, member: string) => ({
    id,
    name,
    class: 'Grade 5A',
    walk_in: false,
    members: [member],
    checked_in: 'here',
    inspection: null,
    checks: null,
    reason: null,
    attempt: 0
  });
  await page.route('**/db/**', async (route) => {
    const fn = new URL(route.request().url()).pathname.replace('/db/rest/v1/rpc/', '');
    const reply = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    calls.push({ fn, body: route.request().postDataJSON() });
    if (fn === 'competition_event_day')
      return reply({
        id: ID,
        name: 'Mission Day',
        format: 'robot_missions',
        walk_ins: false,
        tables: 1,
        cycle_seconds: 120,
        organiser: true,
        items: ITEMS,
        teams: [team(BOLTS, 'Bolts', 'Zee'), team(NUTS, 'Nuts', 'Amo')],
        schedule: [],
        rules: {
          inspection: {
            attempts: 2,
            items: [
              { id: 'width', label: 'Width', kind: 'measure', unit: 'cm', max: 25, fails: true },
              { id: 'tidy', label: 'Wires tidy', kind: 'yes_no', fails: false }
            ]
          },
          accreditation: { roles: ['participant', 'referee'], per_page: 6, show_team: true },
          practice: { boards: 1, slot_minutes: 5, slots_per_team: 1 },
          boards: { boards: 1, per_board: 2, pairing: 'random_balanced', rotate: true },
          qualifying: { rounds: 2, rank_by: 'best', best_n: 2, tiebreak: [] }
        }
      });
    return reply(null);
  });
  await page.goto(`/competitions/event/?c=${ID}`);
  await expect(page.getByRole('heading', { name: 'Mission Day' })).toBeVisible();
  await page.getByRole('button', { name: 'Inspection' }).click();
  await page
    .getByRole('listitem')
    .filter({ hasText: 'Bolts' })
    .getByRole('button', { name: 'Inspect' })
    .click();
  const pass = page.getByRole('button', { name: 'Pass', exact: true });
  const width = page.getByRole('spinbutton', { name: /Width/ });
  await width.fill('30');
  await expect(page.getByText('Outside the limits.')).toBeVisible();
  await expect(pass).toBeDisabled();
  await width.fill('22');
  await expect(pass).toBeEnabled();
  await pass.click();
  await expect
    .poll(() => calls.find((c) => c.fn === 'inspect_robot')?.body)
    .toEqual({
      p_team: BOLTS,
      p_result: 'passed',
      p_checks: { width: 22, tidy: false },
      p_reason: ''
    });

  await page.getByRole('button', { name: 'Schedule', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Practice slots' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Rounds' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);

  await page.getByRole('link', { name: 'Print badges' }).click();
  await expect(page).toHaveURL(/\/competitions\/badges\/\?c=/);
  // Two participants plus four blank referee badges.
  await expect(page.getByText('6 badges')).toBeVisible();
  await expect(page.locator('.badge').filter({ hasText: 'Zee' })).toContainText('Bolts');
  await expect(page.locator('.badge').filter({ hasText: 'Referee' })).toHaveCount(4);
});
