// How do I…? guides for event organisers on /competitions/ (guides spec GD-d4b) on a 360 px
// phone: Help in the set-up form walks through making an event, and Help on each event's card
// through getting it ready, pointing at that event's own controls.
import { expect, test } from './fixtures';

const ORG = 'o1';

test('Help walks an organiser through making an event and getting it ready', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    const reply = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    switch (url.pathname) {
      case '/db/rest/v1/organisation_staff':
        return reply([
          {
            role: 'admin',
            organisations: { id: ORG, name: 'Sizwe Primary', kind: 'school', verified_at: null }
          }
        ]);
      case '/db/rest/v1/rpc/my_competitions':
        return reply([
          {
            id: 'c1',
            organisation_id: ORG,
            class_id: null,
            name: 'Sizwe Maze Cup',
            description: null,
            format: 'sim_challenge',
            world_id: null,
            brackets: ['open'],
            opens_at: '2027-01-10T08:00:00Z',
            closes_at: '2027-01-20T08:00:00Z',
            team_min: 1,
            team_max: 3,
            entry: 'invited',
            visibility: 'participants',
            invite_code: 'BCDFGHJK',
            status: 'draft',
            needs_check: false,
            hidden_reason: null
          }
        ]);
      default:
        return reply([]);
    }
  });

  await page.goto('/competitions/');
  // On the event's card: getting it ready.
  const card = page.locator('section.card', {
    has: page.getByRole('heading', { name: 'Sizwe Maze Cup' })
  });
  await card.getByRole('button', { name: 'Help', exact: true }).click();
  await card
    .getByRole('region', { name: 'Help' })
    .getByRole('button', { name: 'Get your event ready' })
    .click();
  const bubble = page.getByTestId('guide-bubble');
  await expect(bubble).toContainText('Add your logo and colours');
  await expect(bubble).toContainText('Step 1 of 3');
  await bubble.getByRole('button', { name: 'Next' }).click();
  await expect(bubble).toContainText('extra rules');
  await bubble.getByRole('button', { name: 'Next' }).click();
  await expect(bubble).toContainText('open it so teams can enter');
  await bubble.getByRole('button', { name: 'Done' }).click();
  await expect(bubble).toBeHidden();

  // In the set-up form: making an event.
  await page.getByRole('button', { name: 'Set up a competition' }).click();
  const form = page.locator('form', { has: page.locator('#comp-format') });
  await form.getByRole('button', { name: 'Help', exact: true }).click();
  await form
    .getByRole('region', { name: 'Help' })
    .getByRole('button', { name: 'Make an event' })
    .click();
  await expect(bubble).toContainText('Choose the kind of event');
  await expect(bubble).toContainText('Step 1 of');
  await bubble.getByRole('button', { name: 'Skip' }).click();
  await expect(bubble).toBeHidden();
  const scroll = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(scroll).toBeLessThanOrEqual(360);
});
