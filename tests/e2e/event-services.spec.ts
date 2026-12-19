// Event builder EV-47 (migrations 0288 to 0290): the organiser chooses event services and a
// package, sees the total, orders by invoice or card, and pays by card through the shop service.
// The database works out every total again (packages/db event-services tests).
import AxeBuilder from '@axe-core/playwright';
import type { Page, Route } from '@playwright/test';
import { expect, test } from './fixtures';

const ID = '33333333-3333-4333-8333-333333333333';
const REF = 'S-2026-ABC234';

const items = [
  {
    id: 'qr_check_in',
    kind: 'service',
    module: 'event_checkin_qr',
    basis: 'per_event',
    price_cents: 2000,
    allowed: true
  },
  {
    id: 'big_screen',
    kind: 'service',
    module: null,
    basis: 'per_event',
    price_cents: 9900,
    allowed: false
  },
  {
    id: 'registration',
    kind: 'block',
    module: null,
    basis: 'per_participant',
    price_cents: 200,
    allowed: true
  },
  {
    id: 'timed_run',
    kind: 'block',
    module: null,
    basis: 'per_event',
    price_cents: 5000,
    allowed: true
  },
  ...['check_in', 'inspection', 'certificates'].map((id) => ({
    id,
    kind: 'block',
    module: null,
    basis: 'free',
    price_cents: null,
    allowed: true
  }))
];

function mock(page: Page, ordered: { method: string } | null = null) {
  const calls: { fn: string; body: Record<string, unknown> }[] = [];
  let order = ordered;
  void page.route('**/db/**', async (route: Route) => {
    const fn = route.request().url().split('/').pop() ?? '';
    const body = (route.request().postDataJSON() ?? {}) as Record<string, unknown>;
    calls.push({ fn, body });
    if (fn === 'place_event_services_order') order = { method: String(body['p_method']) };
    if (fn === 'cancel_event_services_order') order = null;
    const placed = order && {
      reference: REF,
      package: null,
      lines: [
        { id: 'registration', cents: 4000, included: false },
        { id: 'timed_run', cents: 5000, included: false }
      ],
      participants: 20,
      tickets: 0,
      total_cents: 8100,
      method: order.method,
      status: 'awaiting_payment',
      sponsor: null,
      created_at: '2026-12-19T08:00:00Z',
      paid_at: null
    };
    const reply =
      fn === 'event_services_menu'
        ? {
            priced: true,
            organiser: 'organiser',
            discount_bp: 1000,
            sponsor: null,
            items,
            packages: [{ id: 'starter', name: 'Starter', price_cents: 6000, items: ['timed_run'] }],
            order: placed
          }
        : fn === 'place_event_services_order'
          ? placed
          : fn === 'event_services_order_event'
            ? ID
            : null;
    await route.fulfill({ json: reply });
  });
  return calls;
}

const signIn = (page: Page) =>
  page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });

const check = async (page: Page) => {
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
};

test('the organiser chooses services, sees the total and orders by invoice', async ({ page }) => {
  await signIn(page);
  const calls = mock(page);
  await page.goto(`/competitions/services/?c=${ID}`);
  await expect(page.getByLabel('Big screen (live results for a projector)')).toBeDisabled();
  await expect(page.getByText('Not included for this event')).toBeVisible();
  await page.getByLabel('Registration').check();
  await page.getByLabel('Timed runs').check();
  await page.getByLabel('Participants expected').fill('20');
  // 5000 + 20 × 200 = 9000, 10% off.
  await expect(page.getByText(/R 81[.,]00/)).toBeVisible();
  await page.getByLabel('Package').selectOption('starter');
  await expect(page.getByText('In the package')).toBeVisible();
  await page.getByLabel('Package').selectOption('');
  await check(page);
  await page.getByRole('button', { name: 'Order the services' }).click();
  await expect(page.getByRole('status')).toContainText('Ordered.');
  expect(calls.find((c) => c.fn === 'place_event_services_order')?.body).toEqual({
    p_comp: ID,
    p: {
      items: ['registration', 'timed_run', 'inspection', 'check_in'],
      package: null,
      participants: 20,
      tickets: 0
    },
    p_method: 'invoice'
  });
  await expect(page.getByText(REF)).toBeVisible();
  await expect(page.getByText(/Pay by EFT with the reference/)).toBeVisible();
  await check(page);
  await page.getByRole('button', { name: 'Cancel the order' }).click();
  await expect(page.getByRole('status')).toContainText('The order is cancelled.');
});

test('a card order goes to the shop service checkout and comes back by reference', async ({
  page
}) => {
  await signIn(page);
  const calls = mock(page, { method: 'card' });
  let asked: unknown = null;
  await page.route('**/shop/services/checkout', async (route) => {
    asked = route.request().postDataJSON();
    await route.fulfill({ json: { url: `/competitions/services/#${REF}` } });
  });
  await page.goto(`/competitions/services/#${REF}`);
  await expect(page.getByText(REF)).toBeVisible();
  expect(calls[0]).toEqual({ fn: 'event_services_order_event', body: { p_reference: REF } });
  await page.getByRole('button', { name: 'Pay by card' }).click();
  await expect.poll(() => asked).toEqual({ reference: REF });
  await check(page);
});

test('a starter fills the cart and what a block needs is added with a note', async ({ page }) => {
  await signIn(page);
  mock(page);
  await page.goto(`/competitions/services/?c=${ID}`);
  await page.getByLabel('Kind of event').selectOption({ label: 'Workshop or training day' });
  await page.getByRole('button', { name: 'Fill the cart' }).click();
  await expect(page.getByLabel('Registration')).toBeChecked();
  const checks = page.getByTestId('cart-checks');
  await expect(checks).toContainText('Children’s data: fixed rules');
  await expect(checks).toContainText('teams use nicknames');
  // Timed runs need inspection, which is added with a note.
  await page.getByLabel('Timed runs').check();
  await expect(checks).toContainText('Robot inspection (needed by Timed runs)');
  await check(page);
  await expect(page.getByRole('button', { name: 'Order the services' })).toBeEnabled();
});
