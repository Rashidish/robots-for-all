// Event builder EV-43, EV-44 (migration 0286): the door phone. A cash sale with signal shows the
// passes; without signal it waits on the phone and is sent later, marked as made offline; the
// cash-up shows what the box should hold and asks for an explanation of a difference. The
// database checks every rule again (packages/db tests).
import AxeBuilder from '@axe-core/playwright';
import type { Page, Route } from '@playwright/test';
import { expect, test } from './fixtures';

const ID = '33333333-3333-4333-8333-333333333333';
const PAID = '55555555-5555-4555-8555-555555555555';

const signedIn = (page: Page) =>
  page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });

const setup = {
  name: 'Rhino Run',
  charge_block: null,
  types: [
    {
      id: PAID,
      name: 'Walk-in',
      kind: 'paid',
      price_cents: 3000,
      early_price_cents: null,
      early_until: null,
      sales_end: null,
      capacity: 100,
      max_per_order: 10,
      allow_invoice: false,
      sponsorable: false,
      price_now: 3000,
      fee_now: 0,
      left: 90,
      sponsored_left: 0,
      on_sale: true,
      door_price: 3000,
      door_fee: 0
    }
  ]
};
const figures = {
  tickets: 2,
  free_tickets: 0,
  cash_cents: 6000,
  cash_sales: 1,
  card_machine_cents: 0,
  card_machine_sales: 0,
  link_cents: 0,
  link_sales: 0,
  float_cents: 20000,
  in_cents: 0,
  out_cents: 0,
  expected_cash_cents: 26000
};

function mock(page: Page, door: unknown = setup) {
  const calls: { fn: string; body: Record<string, unknown> }[] = [];
  const state = { offline: false };
  void page.route('**/db/**', async (route: Route) => {
    const fn = route.request().url().split('/').pop() ?? '';
    const body = (route.request().postDataJSON() ?? {}) as Record<string, unknown>;
    if (state.offline && (fn === 'record_door_sales' || fn === 'record_cash_entry'))
      return route.abort('internetdisconnected');
    calls.push({ fn, body });
    let reply: unknown = null;
    if (fn === 'my_volunteer_roles') reply = [];
    else if (fn === 'door_sales_setup') reply = door;
    else if (fn === 'record_door_sales')
      reply = (body.p_sales as { client_id: string; seats: number }[]).map((s, i) => ({
        client_id: s.client_id,
        reference: `T-2026-ABC23${i + 2}`,
        token: 't'.repeat(32),
        ticket: 'Walk-in',
        seats: s.seats,
        total_cents: 3000 * s.seats,
        pay_method: 'cash',
        passes: Array.from({ length: s.seats }, (_, n) => ({
          pass: `8888888${n}-8888-4888-8888-888888888888`,
          secret: 'c'.repeat(43),
          seat: n + 1
        }))
      }));
    else if (fn === 'my_door_cashup')
      reply = { desk: 'Gate 1', day: '2026-12-19', figures, cashup: null };
    else if (fn === 'close_door_cashup') reply = (body.p_counted as number) - 26000;
    else if (fn === 'door_refund') reply = 3000;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(reply)
    });
  });
  return { calls, state };
}

test('a cash sale shows its passes; without signal it waits and is sent later', async ({
  page
}) => {
  await signedIn(page);
  const { calls, state } = mock(page);
  await page.goto(`/competitions/door/?c=${ID}`);
  await expect(page.getByRole('heading', { name: 'Rhino Run' })).toBeVisible();
  await page.getByLabel('Your desk (its name on the cash-up)').fill('Gate 1');
  await page.getByLabel('Seats').fill('2');
  await expect(page.getByTestId('door-total')).toContainText('60');
  await page.getByRole('button', { name: 'Record the sale' }).click();
  await expect(page.getByRole('status')).toContainText('Sold');
  await expect(page.getByTestId('door-sold').getByRole('img')).toHaveCount(2);
  const first = calls.find((c) => c.fn === 'record_door_sales');
  expect(first?.body).toMatchObject({
    p_id: ID,
    p_sales: [{ type: PAID, seats: 2, method: 'cash', desk: 'Gate 1' }]
  });
  expect((first?.body.p_sales as { offline?: boolean }[])[0]?.offline).toBeUndefined();
  let width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  state.offline = true;
  await page.getByRole('button', { name: 'Record the sale' }).click();
  await expect(page.getByRole('status')).toContainText('No signal');
  await expect(page.getByTestId('door-waiting')).toContainText('1');
  state.offline = false;
  await page.getByRole('button', { name: 'Send now' }).click();
  await expect(page.getByTestId('door-waiting')).toHaveCount(0);
  const sent = calls.filter((c) => c.fn === 'record_door_sales').at(-1);
  expect((sent?.body.p_sales as { offline?: boolean }[])[0]?.offline).toBe(true);
  width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
});

test('the cash-up asks for an explanation of a difference', async ({ page }) => {
  await signedIn(page);
  const { calls } = mock(page);
  await page.goto(`/competitions/door/?c=${ID}`);
  await page.getByLabel('Your desk (its name on the cash-up)').fill('Gate 1');
  await page.getByRole('button', { name: 'Cash box' }).click();
  await page.getByLabel('Amount in rand').fill('200');
  await page.getByRole('button', { name: 'Record it' }).click();
  await expect(page.getByRole('status')).toContainText('Recorded');
  expect(calls.find((c) => c.fn === 'record_cash_entry')?.body).toMatchObject({
    p_id: ID,
    p: { desk: 'Gate 1', kind: 'float', amount_cents: 20000 }
  });
  await page.getByRole('button', { name: 'Cash-up' }).click();
  await expect(page.getByTestId('door-expected')).toContainText('260');
  await page.getByLabel('Cash counted').fill('250');
  await expect(page.getByLabel('Explain the difference')).toBeVisible();
  await page.getByLabel('Explain the difference').fill('Gave R10 change twice');
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.getByRole('button', { name: 'Cash up', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Difference');
  expect(calls.find((c) => c.fn === 'close_door_cashup')?.body).toMatchObject({
    p_counted: 25000,
    p_explanation: 'Gave R10 change twice'
  });
});

test('a door sale is refunded at the desk (EV-45)', async ({ page }) => {
  await signedIn(page);
  const { calls } = mock(page);
  page.on('dialog', (d) => void d.accept());
  await page.goto(`/competitions/door/?c=${ID}`);
  await page.getByLabel('Your desk (its name on the cash-up)').fill('Gate 1');
  await page.getByRole('button', { name: 'Refund', exact: true }).click();
  await page.getByLabel('Reference').fill('t-2026-abc234');
  await page.getByLabel('Seats to refund').fill('1');
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.getByRole('button', { name: 'Refund these seats' }).click();
  await expect(page.getByRole('status')).toContainText(/Give back: R 30[.,]00/);
  expect(calls.find((c) => c.fn === 'door_refund')?.body).toEqual({
    p_id: ID,
    p_reference: 'T-2026-ABC234',
    p_seats: 1,
    p_desk: 'Gate 1',
    p_note: null
  });
});

// EV-PAY-c2 (migration 0475): on a co-hosted event a new desk is made for the host chosen on the
// phone and offers only that host's tickets; a desk already made keeps its host.
test('a co-host’s desk sells only the co-host’s tickets', async ({ page }) => {
  const CO = '66666666-6666-4666-8666-666666666666';
  const PARTNER = '77777777-7777-4777-8777-777777777777';
  const [walkIn] = setup.types;
  await signedIn(page);
  const { calls } = mock(page, {
    ...setup,
    types: [
      { ...walkIn, host: null, charge_block: null },
      { ...walkIn, id: PARTNER, name: 'Partner walk-in', host: CO, charge_block: null }
    ],
    hosts: [
      { id: '44444444-4444-4444-8444-444444444444', name: 'Robot League SA', lead: true },
      { id: CO, name: 'Maker Trust', lead: false }
    ],
    desks: [{ desk: 'Gate 1', host: null }]
  });
  await page.goto(`/competitions/door/?c=${ID}`);
  await expect(page.getByRole('heading', { name: 'Rhino Run' })).toBeVisible();
  await page.getByLabel('Your desk (its name on the cash-up)').fill('Gate 1');
  await expect(page.getByTestId('door-host')).toContainText('Robot League SA');
  await page.getByLabel('Your desk (its name on the cash-up)').fill('Partner desk');
  await page.getByLabel('Whose desk').selectOption({ label: 'Maker Trust' });
  const choose = page.getByRole('combobox', { name: 'Choose', exact: true });
  await expect(choose.locator('option')).toHaveCount(1);
  await expect(choose.locator('option')).toContainText('Partner walk-in');
  await page.getByRole('button', { name: 'Record the sale' }).click();
  await expect(page.getByRole('status')).toContainText('Sold');
  const sent = calls.find((c) => c.fn === 'record_door_sales');
  expect(sent?.body).toMatchObject({
    p_sales: [{ type: PARTNER, desk: 'Partner desk', host: CO }]
  });
  // Now made: the desk keeps its host.
  await expect(page.getByTestId('door-host')).toContainText('Maker Trust');
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});
