// Event builder EV-45, EV-49 (migration 0287): refunds and transfers on the buyer's ticket page,
// the transferred ticket's own link, and the organiser's refund rule, dashboard and payout
// statement. The database checks every rule again (packages/db event-refunds tests).
import AxeBuilder from '@axe-core/playwright';
import type { Page, Route } from '@playwright/test';
import { expect, test } from './fixtures';

const ID = '33333333-3333-4333-8333-333333333333';
const XFER = '99999999-9999-4999-8999-999999999999';
const TOKEN = 'b'.repeat(32);
const XTOKEN = 'd'.repeat(32);

const pass = (seat: number) => ({
  pass: `8888888${seat}-8888-4888-8888-888888888888`,
  competition: ID,
  kind: 'ticket',
  team: null,
  team_name: null,
  roles: null,
  ticket: 'Seat',
  secret: 'c'.repeat(43),
  title: 'Rhino Run',
  seat,
  holder: null,
  used: false
});
const order = (refunded: boolean) => ({
  reference: 'T-2026-ABC234',
  competition: ID,
  event: 'Rhino Run',
  ticket: 'Seat',
  kind: 'paid',
  seats: 3,
  unit_cents: 1000,
  fee_cents: 0,
  total_cents: 3000,
  pay_method: 'card',
  sponsor: false,
  status: 'paid',
  created_at: '2026-12-19T08:00:00Z',
  expires_at: null,
  paid_at: '2026-12-19T08:00:00Z',
  buyer_name: 'Sam Parent',
  seats_held: refunded ? 2 : 3,
  refund_block: null,
  refund_rule: 'until_days',
  refund_days: 3,
  refunds: refunded
    ? [
        {
          seats: 1,
          amount_cents: 1000,
          reason: 'change_of_mind',
          method: 'provider',
          status: 'pending',
          created_at: '2026-12-19T09:00:00Z'
        }
      ]
    : [],
  passes: refunded ? [pass(1), pass(2)] : [pass(1), pass(2), pass(3)]
});

function mock(page: Page) {
  const calls: { fn: string; body: Record<string, unknown> }[] = [];
  let refunded = false;
  void page.route('**/db/**', async (route: Route) => {
    const fn = route.request().url().split('/').pop() ?? '';
    const body = (route.request().postDataJSON() ?? {}) as Record<string, unknown>;
    calls.push({ fn, body });
    if (fn === 'request_ticket_refund') refunded = true;
    const reply =
      fn === 'ticket_order_by_link'
        ? order(refunded)
        : fn === 'request_ticket_refund'
          ? 1000
          : fn === 'transfer_ticket'
            ? { id: XFER, token: XTOKEN }
            : fn === 'ticket_transfer_view'
              ? {
                  event: 'Rhino Run',
                  ticket: 'Seat',
                  holder: 'Thandi',
                  competition: ID,
                  opens_at: '2027-02-01T08:00:00Z',
                  pass: pass(2)
                }
              : null;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(reply)
    });
  });
  return calls;
}

const check = async (page: Page) => {
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
};

test('a buyer asks for a refund under the rule and transfers a seat', async ({ page }) => {
  const calls = mock(page);
  page.on('dialog', (d) => void d.accept());
  await page.goto(`/competitions/ticket/#T-2026-ABC234.${TOKEN}`);
  const refunds = page.getByTestId('ticket-refunds');
  await expect(refunds).toContainText('until 3 days before the event');
  await expect(page.getByTestId('ticket-passes').getByRole('listitem')).toHaveCount(3);
  await check(page);
  await refunds.getByRole('button', { name: 'Ask for a refund' }).click();
  await expect(page.getByRole('status')).toContainText(/Refund asked for: R 10[.,]00/);
  expect(calls.find((c) => c.fn === 'request_ticket_refund')?.body).toEqual({
    p_reference: 'T-2026-ABC234',
    p_token: TOKEN,
    p_seats: 1
  });
  await expect(page.getByTestId('ticket-refund-list')).toContainText('On its way');
  await expect(page.getByTestId('ticket-passes').getByRole('listitem')).toHaveCount(2);

  await page.getByRole('button', { name: 'Transfer Ticket 2' }).click();
  await page.getByLabel("The new holder's name").fill('Thandi');
  await page.getByRole('button', { name: 'Make their ticket' }).click();
  const sent = page.getByTestId('ticket-transfer-link');
  await expect(sent.getByRole('textbox')).toHaveValue(
    new RegExp(`/competitions/ticket/#transfer\\.${XFER}\\.${XTOKEN}$`)
  );
  expect(calls.find((c) => c.fn === 'transfer_ticket')?.body).toEqual({
    p_reference: 'T-2026-ABC234',
    p_token: TOKEN,
    p_seat: 2,
    p_name: 'Thandi'
  });
  await check(page);
});

test("a transferred ticket opens by its own link with the new holder's pass", async ({ page }) => {
  const calls = mock(page);
  await page.goto(`/competitions/ticket/#transfer.${XFER}.${XTOKEN}`);
  const view = page.getByTestId('ticket-transfer');
  await expect(view).toContainText('Thandi');
  await expect(view.getByTestId('pass-code').getByRole('img')).toBeVisible();
  expect(calls.find((c) => c.fn === 'ticket_transfer_view')?.body).toEqual({
    p_id: XFER,
    p_token: XTOKEN
  });
  await check(page);
});

test('the organiser sets the refund rule and sees the dashboard', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });
  const calls: { fn: string; body: Record<string, unknown> }[] = [];
  let marked = false;
  void page.route('**/db/**', async (route: Route) => {
    const fn = route.request().url().split('/').pop() ?? '';
    const body = (route.request().postDataJSON() ?? {}) as Record<string, unknown>;
    calls.push({ fn, body });
    if (fn === 'mark_ticket_refund_done') marked = true;
    const reply =
      fn === 'event_ticket_setup'
        ? {
            name: 'Rhino Run',
            official: true,
            types: [],
            charge_block: null,
            fee_paid_by: 'buyer',
            waiting: 0
          }
        : fn === 'event_ticket_orders'
          ? []
          : fn === 'event_refund_rule'
            ? { rule: 'none', days: null }
            : fn === 'event_ticket_dashboard'
              ? {
                  name: 'Rhino Run',
                  refund_rule: 'until_days',
                  refund_days: 5,
                  types: [
                    {
                      name: 'Seat',
                      kind: 'paid',
                      capacity: 100,
                      sold: 40,
                      refunded: 2,
                      sponsored: 0
                    }
                  ],
                  money: {
                    card: 40000,
                    link: 0,
                    invoice: 0,
                    cash: 3000,
                    card_machine: 0,
                    refunded: 1000,
                    refunds_pending: 1000,
                    booking_fees: 2000,
                    fees_by_buyer: 2000
                  },
                  door_sales: 1,
                  door_seats: 3,
                  passes: 41,
                  arrived: 30,
                  // EV-PAY-c3: a co-host's totals, never its buyers.
                  cohosts: [
                    {
                      organisation: '66666666-6666-4666-8666-666666666666',
                      name: 'Maker Trust',
                      joined: true,
                      seats: 12,
                      money_in: 36000,
                      refunded: 0,
                      refunds_pending: 3000
                    }
                  ],
                  host: 'Rhino League',
                  refunds: [
                    {
                      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
                      reference: 'T-2026-ZZZ234',
                      seats: 1,
                      amount_cents: 1000,
                      reason: 'organiser',
                      method: 'eft',
                      status: marked ? 'done' : 'pending',
                      created_at: '2026-12-19T09:00:00Z'
                    }
                  ]
                }
              : null;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(reply)
    });
  });
  await page.goto(`/competitions/tickets/?c=${ID}`);
  await expect(page.getByRole('heading', { name: 'Rhino Run' })).toBeVisible();
  await page.getByLabel('Refunds until a number of days before the event').check();
  await page.getByRole('spinbutton', { name: 'Days before the event' }).fill('5');
  await page.getByRole('button', { name: 'Save the refund rule' }).click();
  await expect(page.getByText('Refund rule saved.')).toBeVisible();
  expect(calls.find((c) => c.fn === 'set_refund_rule')?.body).toEqual({
    p_comp: ID,
    p_rule: 'until_days',
    p_days: 5
  });
  await page.getByRole('button', { name: 'Show the dashboard' }).click();
  await expect(page.getByTestId('ticket-dashboard')).toContainText('40');
  await expect(page.getByTestId('ticket-arrived')).toContainText('30 / 41');
  await expect(page.getByTestId('ticket-cohost-totals')).toContainText('Maker Trust');
  await expect(page.getByTestId('ticket-cohost-totals')).toContainText('R 360');
  await expect(page.getByTestId('ticket-dashboard-host')).toContainText('Rhino League');
  await check(page);
  const refunds = page.getByTestId('ticket-refunds-organiser');
  await refunds.getByRole('button', { name: 'Mark as paid back' }).click();
  await expect(refunds).toContainText('Refunded');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download the payout statement (CSV)' }).click();
  expect((await download).suggestedFilename()).toBe('payout-statement.csv');
});
