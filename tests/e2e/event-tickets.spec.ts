// Event builder EV-39, EV-46, EV-48 (migration 0284): the organiser's ticket page. Paid tickets
// wait for the database's say-so (the reason shows and Paid can't be chosen); a ticket type is
// checked on the phone before it is saved; an invoice booking is marked paid. The database checks
// every rule again (packages/db tests). EV-FO-b3c (migration 0388): a free ticket type saved as a
// Follow ticket, and following the event switched to need one. EV-PAY-a (migration 0470): an outside
// organiser's event has the host's own booking fee instead of who pays ours.
import AxeBuilder from '@axe-core/playwright';
import type { Page, Route } from '@playwright/test';
import { expect, test } from './fixtures';

const ID = '33333333-3333-4333-8333-333333333333';
const TYPE = '55555555-5555-4555-8555-555555555555';

const signedIn = (page: Page) =>
  page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });

const type = {
  id: TYPE,
  name: 'School group',
  kind: 'paid',
  price_cents: 2000,
  early_price_cents: null,
  early_until: null,
  sales_end: null,
  capacity: 40,
  max_per_order: 30,
  allow_invoice: true,
  sponsorable: false,
  offer_hours: 24,
  open: true,
  price_now: 2000,
  fee_now: 0,
  left: 20,
  sponsored_left: 0,
  on_sale: true
};
const order = {
  reference: 'T-2026-ABC234',
  competition: ID,
  event: 'Rhino Run',
  ticket: 'School group',
  kind: 'paid',
  seats: 20,
  unit_cents: 2000,
  fee_cents: 0,
  total_cents: 40000,
  pay_method: 'invoice',
  sponsor: false,
  status: 'awaiting_payment',
  created_at: '2026-12-19T08:00:00Z',
  expires_at: null,
  paid_at: null,
  buyer_name: 'Ms Teacher',
  email: 'teacher@example.org',
  expired: false
};

function mock(page: Page, block: string | null, follow = false, official = true) {
  const calls: { fn: string; body: Record<string, unknown> }[] = [];
  let paid = false;
  void page.route('**/db/**', async (route: Route) => {
    const fn = route.request().url().split('/').pop() ?? '';
    const body = (route.request().postDataJSON() ?? {}) as Record<string, unknown>;
    calls.push({ fn, body });
    if (fn === 'mark_ticket_invoice_paid') paid = true;
    const reply =
      fn === 'event_ticket_setup'
        ? {
            name: 'Rhino Run',
            official,
            host_fee_cents: 0,
            types: block ? [] : [type],
            charge_block: block,
            fee_paid_by: 'buyer',
            waiting: 0,
            follow_on: follow,
            follow_ticket: false
          }
        : fn === 'save_ticket_type'
          ? TYPE
          : fn === 'event_ticket_orders'
            ? block
              ? []
              : [{ ...order, status: paid ? 'paid' : 'awaiting_payment' }]
            : null;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(reply)
    });
  });
  return calls;
}

test('paid tickets wait for the database; a free ticket type is checked, then saved', async ({
  page
}) => {
  await signedIn(page);
  const calls = mock(page, 'paid tickets are not open yet');
  await page.goto(`/competitions/tickets/?c=${ID}`);
  await expect(page.getByRole('heading', { name: 'Rhino Run' })).toBeVisible();
  await expect(page.getByTestId('charge-block')).toContainText('paid tickets are not open yet');
  await expect(page.getByRole('option', { name: 'Paid' })).toBeDisabled();
  await page.getByLabel('Name (for example Spectator or Team entry)').fill('S');
  await page.getByLabel('Seats', { exact: true }).fill('0');
  await page.getByRole('button', { name: 'Save the ticket type' }).click();
  await expect(page.getByRole('alert')).toContainText('Give the number of seats');
  await page.getByLabel('Name (for example Spectator or Team entry)').fill('Spectator');
  await page.getByLabel('Seats', { exact: true }).fill('80');
  await page.getByRole('button', { name: 'Save the ticket type' }).click();
  await expect(page.getByRole('status')).toContainText('Saved.');
  const save = calls.find((c) => c.fn === 'save_ticket_type');
  expect(save?.body).toMatchObject({
    p_comp: ID,
    p: { name: 'Spectator', kind: 'free', capacity: 80, price_cents: 0 }
  });
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
  const axe = await new AxeBuilder({ page }).analyze();
  expect(axe.violations).toEqual([]);
});

test('an invoice booking is marked paid', async ({ page }) => {
  await signedIn(page);
  const calls = mock(page, null);
  await page.goto(`/competitions/tickets/?c=${ID}`);
  await expect(page.getByText('Seats left: 20 / 40')).toBeVisible();
  const row = page.getByTestId('ticket-orders').getByRole('row', { name: /T-2026-ABC234/ });
  await expect(row).toContainText('waiting for payment');
  await row.getByRole('button', { name: 'Money received' }).click();
  await expect(page.getByRole('status')).toContainText('Marked paid');
  await expect(row).toContainText('paid');
  expect(calls.find((c) => c.fn === 'mark_ticket_invoice_paid')?.body).toEqual({
    p_reference: 'T-2026-ABC234'
  });
  const axe = await new AxeBuilder({ page }).analyze();
  expect(axe.violations).toEqual([]);
});

test('a Follow ticket is saved and following is switched to need one', async ({ page }) => {
  await signedIn(page);
  const calls = mock(page, 'paid tickets are not open yet', true);
  await page.goto(`/competitions/tickets/?c=${ID}`);
  const access = page.getByTestId('follow-access');
  await expect(access).toContainText('Following from home');
  await expect(access.getByLabel('Anyone who can see the event follows it free')).toBeChecked();
  await page.getByLabel('Name (for example Spectator or Team entry)').fill('Follow from home');
  await page.getByLabel('Seats', { exact: true }).fill('500');
  await page.getByTestId('tkt-follow').check();
  await page.getByRole('button', { name: 'Save the ticket type' }).click();
  await expect(page.getByRole('status')).toContainText('Saved.');
  expect(calls.find((c) => c.fn === 'set_follow_ticket')?.body).toEqual({
    p_type: TYPE,
    p_follow: true
  });
  await access.getByLabel('Following needs a Follow ticket').check();
  await expect.poll(() => calls.some((c) => c.fn === 'set_event_follow_access')).toBe(true);
  expect(calls.find((c) => c.fn === 'set_event_follow_access')?.body).toEqual({
    p_comp: ID,
    p_ticket: true
  });
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test('an outside organiser adds its own booking fee; ours is never asked for', async ({ page }) => {
  await signedIn(page);
  const calls = mock(page, null, false, false);
  await page.goto(`/competitions/tickets/?c=${ID}`);
  await expect(page.getByRole('heading', { name: 'Rhino Run' })).toBeVisible();
  await expect(page.getByLabel('Who pays the booking fee')).toHaveCount(0);
  await page.getByLabel('Your own booking fee per paid ticket (R)').fill('900');
  await page.getByRole('button', { name: 'Save the booking fee' }).click();
  await expect(page.getByRole('alert')).toContainText('R0 to R500');
  await page.getByLabel('Your own booking fee per paid ticket (R)').fill('7.50');
  await page.getByRole('button', { name: 'Save the booking fee' }).click();
  await expect(page.getByRole('status')).toContainText('Saved.');
  expect(calls.find((c) => c.fn === 'set_host_booking_fee')?.body).toEqual({
    p_comp: ID,
    p_cents: 750
  });
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
  const axe = await new AxeBuilder({ page }).analyze();
  expect(axe.violations).toEqual([]);
});

test('a co-hosted event: a new ticket type is chosen for one host, whose own account decides', async ({
  page
}) => {
  await signedIn(page);
  const calls: { fn: string; body: Record<string, unknown> }[] = [];
  await page.route('**/db/**', async (route: Route) => {
    const fn = route.request().url().split('/').pop() ?? '';
    const body = (route.request().postDataJSON() ?? {}) as Record<string, unknown>;
    calls.push({ fn, body });
    const reply =
      fn === 'event_ticket_setup'
        ? {
            name: 'League Day',
            official: false,
            host_fee_cents: 0,
            types: [{ ...type, host: 'co-1' }],
            charge_block: 'link your payment account first',
            hosts: [
              {
                id: 'lead-1',
                name: 'Robot League SA',
                lead: true,
                charge_block: 'link your payment account first'
              },
              { id: 'co-1', name: 'Maker Trust', lead: false, charge_block: null }
            ],
            fee_paid_by: 'buyer',
            waiting: 0,
            follow_on: false,
            follow_ticket: false
          }
        : fn === 'save_ticket_type'
          ? TYPE
          : fn === 'event_ticket_orders'
            ? []
            : null;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(reply)
    });
  });
  await page.goto(`/competitions/tickets/?c=${ID}`);
  await expect(page.getByRole('heading', { name: 'League Day' })).toBeVisible();
  // Each type names its host.
  await expect(page.locator('.types')).toContainText('Maker Trust');
  const host = page.getByLabel('Whose tickets');
  await expect(host).toHaveValue('');
  // The lead host has no account: paid is off for its tickets, on for the co-host's.
  await expect(page.getByRole('option', { name: 'Paid' })).toBeDisabled();
  await host.selectOption({ label: 'Maker Trust' });
  await expect(page.getByRole('option', { name: 'Paid' })).toBeEnabled();
  await page.getByLabel('Name (for example Spectator or Team entry)').fill('Partner seat');
  await page.getByLabel('Seats', { exact: true }).fill('20');
  await page.getByRole('button', { name: 'Save the ticket type' }).click();
  await expect(page.getByRole('status')).toContainText('Saved.');
  expect(calls.find((c) => c.fn === 'save_ticket_type')?.body).toMatchObject({
    p_id: null,
    p: { name: 'Partner seat', host: 'co-1' }
  });
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
  const axe = await new AxeBuilder({ page }).analyze();
  expect(axe.violations).toEqual([]);
});
