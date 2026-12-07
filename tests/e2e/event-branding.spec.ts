// Event builder EV-26 (owner decision 2026-12-06): the organiser of an event whose template has
// the branding block sets its logo, an outside body and a colour; a colour too light to read on
// white is refused before saving. The /db/ proxy is faked here; the database checks the same
// (packages/db event-branding tests).
import { expect, test } from './fixtures';

const COMP = '33333333-3333-4333-8333-333333333333';
const ORG = '55555555-5555-4555-8555-555555555555';

test('the organiser brands an event, with a colour that reads on white', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });
  let saved: Record<string, unknown> | null = null;
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    const reply = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    switch (url.pathname) {
      case '/db/rest/v1/organisation_staff':
        return reply([
          {
            role: 'admin',
            organisations: {
              id: ORG,
              name: 'Coastal Robotics League',
              kind: 'organiser',
              verified_at: '2026-01-01'
            }
          }
        ]);
      case '/db/rest/v1/rpc/my_competitions':
        return reply([
          {
            id: COMP,
            organisation_id: ORG,
            class_id: null,
            name: 'Coastal Final',
            description: null,
            format: 'robot_missions',
            world_id: null,
            brackets: ['4-6'],
            opens_at: '2026-11-01T08:00:00Z',
            closes_at: '2026-12-20T17:00:00Z',
            team_min: 1,
            team_max: 8,
            max_attempts: 3,
            entry: 'own',
            visibility: 'public',
            status: 'draft',
            invite_code: 'BCDFGHJK',
            needs_check: false,
            hidden_reason: null,
            maze_number: null
          }
        ]);
      case '/db/rest/v1/rpc/competition_branding_of':
        return reply({
          on: ['event_page', 'certificates'],
          runs_on: true,
          organiser: 'Coastal Robotics League',
          organiser_logo: null,
          outside_name: (saved?.['p_outside_name'] as string | undefined) ?? null,
          outside_logo: null,
          colour: (saved?.['p_colour'] as string | undefined) ?? null,
          can_edit: true
        });
      case '/db/rest/v1/rpc/set_competition_branding':
        saved = route.request().postDataJSON() as Record<string, unknown>;
        return reply(null);
      default:
        return reply([]);
    }
  });
  await page.goto('/competitions/');
  await page.getByText('Event branding', { exact: true }).click();
  await page.getByLabel("Your organisation's logo (PNG or SVG)").setInputFiles({
    name: 'logo.svg',
    mimeType: 'image/svg+xml',
    buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"/>')
  });
  await page.getByLabel('Outside body (if the event runs under one)').fill('Robotics for Good');
  const colour = page.getByLabel('Your colour (like #00594f)');
  await colour.fill('#ffd700');
  await expect(page.getByText(/Too light to read on white/)).toBeVisible();
  const save = page.getByRole('button', { name: 'Save the branding' });
  await expect(save).toBeDisabled();
  await colour.fill('#00594f');
  await save.click();
  await expect(page.getByRole('status')).toHaveText('Branding saved.');
  expect(saved).toMatchObject({
    p_id: COMP,
    p_outside_name: 'Robotics for Good',
    p_outside_logo: null,
    p_colour: '#00594f'
  });
  expect(String(saved?.['p_organiser_logo'])).toMatch(/^data:image\/svg\+xml;base64,/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

test('a score sheet opened for a branded event carries the outside body at the top of each page', async ({
  page
}) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });
  await page.route('**/db/**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        on: ['sheets'],
        runs_on: true,
        organiser: 'Coastal Robotics League',
        organiser_logo: null,
        outside_name: 'Robotics for Good',
        outside_logo: null,
        colour: '#00594f',
        can_edit: false
      })
    })
  );
  await page.goto(`/competitions/sheet/mission-day/?c=${COMP}`);
  const bands = page.getByTestId('event-brand');
  await expect(bands.first()).toContainText('Robotics for Good');
  await expect(bands.first()).toContainText('Runs on Robots For All');
  expect(await bands.count()).toBe(await page.locator('section.sheet').count());
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

test('a score sheet without an event, or for a pack not on sheets, stays plain', async ({
  page
}) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });
  await page.route('**/db/**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        on: ['event_page'],
        runs_on: true,
        organiser: 'Coastal Robotics League',
        organiser_logo: null,
        outside_name: 'Robotics for Good',
        outside_logo: null,
        colour: null,
        can_edit: false
      })
    })
  );
  const asked = page.waitForResponse((r) => r.url().includes('/db/'));
  await page.goto(`/competitions/sheet/mission-day/?c=${COMP}`);
  await asked;
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByTestId('event-brand')).toHaveCount(0);
  await page.goto('/competitions/sheet/mission-day/');
  await expect(page.getByTestId('event-brand')).toHaveCount(0);
});
