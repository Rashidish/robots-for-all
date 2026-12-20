// Event builder EV-41 (migration 0284): buying tickets on the public event card and the buyer's
// ticket page. Signed out, an adult gives a name and email address and says they are 18 or older;
// free tickets are made at once and the order's link opens its passes, whose code changes. A
// sold-out ticket has a waiting list. The shop service and the database check everything again
// (apps/shop and packages/db tests).
import AxeBuilder from '@axe-core/playwright';
import type { Page, Route } from '@playwright/test';
import { expect, test } from './fixtures';

const ID = '33333333-3333-4333-8333-333333333333';
const FREE = '55555555-5555-4555-8555-555555555555';
const FULL = '66666666-6666-4666-8666-666666666666';
const PLACE = '77777777-7777-4777-8777-777777777777';
const TOKEN = 'b'.repeat(32);

const listed = {
  id: ID,
  official: true,
  name: 'Rhino Run',
  description: null,
  format: 'robot_timed',
  world_id: null,
  brackets: ['4-6'],
  opens_at: '2027-02-01T08:00:00Z',
  closes_at: '2027-02-01T16:00:00Z',
  team_min: 2,
  team_max: 4,
  entry: 'open',
  visibility: 'public',
  organiser: 'Robots For All',
  province: null,
  state: 'upcoming',
  groups: 0
};
const ticket = (id: string, name: string, left: number) => ({
  id,
  name,
  kind: 'free',
  price_cents: 0,
  early_price_cents: null,
  early_until: null,
  sales_end: null,
  capacity: 50,
  max_per_order: 6,
  allow_invoice: false,
  sponsorable: false,
  price_now: 0,
  fee_now: 0,
  left,
  sponsored_left: 0,
  on_sale: true
});
const order = {
  reference: 'T-2026-ABC234',
  competition: ID,
  event: 'Rhino Run',
  ticket: 'Spectator',
  kind: 'free',
  seats: 2,
  unit_cents: 0,
  fee_cents: 0,
  total_cents: 0,
  pay_method: 'free',
  sponsor: false,
  status: 'paid',
  created_at: '2026-12-19T08:00:00Z',
  expires_at: null,
  paid_at: '2026-12-19T08:00:00Z',
  buyer_name: 'Sam Parent',
  passes: [1, 2].map((seat) => ({
    pass: `8888888${seat}-8888-4888-8888-888888888888`,
    competition: ID,
    kind: 'ticket',
    team: null,
    team_name: null,
    roles: null,
    ticket: 'Spectator',
    secret: 'c'.repeat(43),
    title: 'Rhino Run',
    seat
  }))
};

function mock(page: Page) {
  const calls: { path: string; body: Record<string, unknown> }[] = [];
  const reply = (route: Route, body: unknown, status = 200) =>
    route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
  void page.route('**/db/**', async (route: Route) => {
    const fn = route.request().url().split('/').pop() ?? '';
    calls.push({
      path: fn,
      body: (route.request().postDataJSON() ?? {}) as Record<string, unknown>
    });
    if (fn === 'competitions_list') return reply(route, [listed]);
    if (fn === 'event_tickets')
      return reply(route, [ticket(FREE, 'Spectator', 20), ticket(FULL, 'Pit pass', 0)]);
    if (fn === 'ticket_order_by_link') return reply(route, order);
    if (fn === 'my_waitlist_place')
      return reply(route, {
        type: FULL,
        competition: ID,
        event: 'Rhino Run',
        ticket: 'Pit pass',
        seats: 1,
        ahead: 2,
        offer_until: null,
        done: false
      });
    return reply(route, null);
  });
  void page.route('**/shop/tickets**', async (route: Route) => {
    const path = new URL(route.request().url()).pathname;
    calls.push({ path, body: (route.request().postDataJSON() ?? {}) as Record<string, unknown> });
    if (path === '/shop/tickets/waitlist') return reply(route, { id: PLACE, token: TOKEN });
    return reply(route, {
      reference: order.reference,
      token: TOKEN,
      status: 'paid',
      total_cents: 0
    });
  });
  return calls;
}

test('an adult gets free tickets signed out and the link shows the passes', async ({ page }) => {
  const calls = mock(page);
  await page.goto(`/competitions/?c=${ID}`);
  const panel = page.getByTestId('buy-tickets');
  await expect(panel).toContainText('Spectator');
  await expect(panel).toContainText('Sold out.');
  await panel.getByRole('button', { name: 'Get tickets' }).click();
  await panel.getByLabel('Seats').fill('2');
  await panel.getByLabel('Your name (on the order)').fill('Sam Parent');
  await panel.getByLabel('Email address').fill('sam@example.org');
  const get = panel.getByRole('button', { name: 'Get free tickets' });
  await expect(get).toBeDisabled();
  await panel.getByLabel('I am 18 or older').check();
  let width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await get.click();

  await expect(page).toHaveURL(/\/competitions\/ticket\/#T-2026-ABC234\./);
  expect(calls.find((c) => c.path === '/shop/tickets')?.body).toMatchObject({
    type: FREE,
    seats: 2,
    name: 'Sam Parent',
    email: 'sam@example.org',
    adult: true,
    method: 'free'
  });
  await expect(page.getByTestId('ticket-status')).toContainText('paid');
  const passes = page.getByTestId('ticket-passes');
  await expect(passes.getByRole('listitem')).toHaveCount(2);
  await passes.getByRole('button', { name: 'Show' }).first().click();
  await expect(page.getByTestId('pass-code').getByRole('img')).toBeVisible();
  expect(calls.find((c) => c.path === 'ticket_order_by_link')?.body).toEqual({
    p_reference: 'T-2026-ABC234',
    p_token: TOKEN
  });
  width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  // The link is kept on this phone: the page without it lists the order.
  await page.goto('/competitions/ticket/');
  await expect(page.getByTestId('ticket-kept')).toContainText('T-2026-ABC234');
});

test('a sold-out ticket has a waiting list', async ({ page }) => {
  const calls = mock(page);
  await page.goto(`/competitions/?c=${ID}`);
  const panel = page.getByTestId('buy-tickets');
  await panel.getByRole('button', { name: 'Join the waiting list' }).click();
  await panel.getByLabel('Your name (on the order)').fill('Sam Parent');
  await panel.getByLabel('Email address').fill('sam@example.org');
  await panel.getByLabel('I am 18 or older').check();
  await panel.getByRole('button', { name: 'Join the waiting list' }).last().click();
  await expect(panel.getByRole('status')).toContainText('You are on the waiting list');
  await expect(panel.getByTestId('waitlist-place')).toContainText('2');
  expect(calls.find((c) => c.path === '/shop/tickets/waitlist')?.body).toMatchObject({
    type: FULL,
    seats: 1,
    adult: true
  });
});
