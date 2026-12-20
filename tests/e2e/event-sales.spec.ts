// Event builder EV-58 (EV-k3g; migration 0302): an event's merchandise and donations. An adult
// picks items and a donation, orders and goes to the card page; the organiser adds an item,
// switches donations on and marks an order collected. The database prices every order and checks
// every change (packages/db event-sales tests); the shop service takes the card payment.
import AxeBuilder from '@axe-core/playwright';
import type { Page, Route } from '@playwright/test';
import { expect, test } from './fixtures';

const ID = '99999999-9999-4999-8999-999999999999';

function mock(page: Page, as: 'adult' | 'organiser', block: string | null = null) {
  const calls: { fn: string; body: Record<string, unknown> }[] = [];
  void page.route('**/db/**', async (route: Route) => {
    const fn = route.request().url().split('/').pop() ?? '';
    const body = (route.request().postDataJSON() ?? {}) as Record<string, unknown>;
    calls.push({ fn, body });
    const edit = as === 'organiser';
    const reply =
      fn === 'event_sales'
        ? {
            id: ID,
            name: 'Rhino Run',
            can_edit: edit,
            merch_on: true,
            donations_on: true,
            donations_set: true,
            donation_note: 'Kits for our school club',
            charge_block: block,
            items: [
              {
                id: 'i1',
                name: 'Rhino T-shirt',
                about: 'Petrol, cotton',
                price_cents: 12000,
                sizes: ['S', 'M'],
                on_sale: true,
                stock: 10,
                left: 3
              },
              {
                id: 'i2',
                name: 'Club cap',
                about: null,
                price_cents: 6000,
                sizes: [],
                on_sale: true,
                stock: null,
                left: null
              }
            ],
            mine: edit
              ? []
              : [
                  {
                    reference: 'M-2027-ABC234',
                    lines: [{ item: 'i2', name: 'Club cap', size: null, qty: 1, unit_cents: 6000 }],
                    donation_cents: 0,
                    total_cents: 6000,
                    status: 'awaiting_payment',
                    collected: false,
                    created_at: '2027-03-01T08:00:00Z'
                  }
                ],
            orders: edit
              ? [
                  {
                    reference: 'M-2027-XYZ789',
                    buyer: 'Sam',
                    lines: [
                      { item: 'i1', name: 'Rhino T-shirt', size: 'M', qty: 2, unit_cents: 12000 }
                    ],
                    donation_cents: 5000,
                    total_cents: 29000,
                    collected: false
                  }
                ]
              : null,
            totals: edit ? { orders: 1, merch_cents: 24000, donation_cents: 5000 } : null
          }
        : fn === 'sale_order_create'
          ? { reference: 'M-2027-NEW234', total_cents: 29000, status: 'awaiting_payment' }
          : fn === 'save_merch_item'
            ? 'new-id'
            : null;
    await route.fulfill({ json: reply });
  });
  return calls;
}

const check = async (page: Page) => {
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
};
test.beforeEach(({ page }) =>
  page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  })
);

test('an adult picks items and a donation, orders and goes to the card page', async ({ page }) => {
  const calls = mock(page, 'adult');
  let shop: Record<string, unknown> | null = null;
  await page.route('**/shop/sales/checkout', async (route) => {
    shop = (route.request().postDataJSON() ?? {}) as Record<string, unknown>;
    await route.fulfill({ json: { url: '/shop/test-pay?s=test_abcdefgh' } });
  });
  await page.route('**/shop/test-pay**', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<p>Test payment</p>' })
  );
  await page.goto(`/competitions/sales/?c=${ID}`);
  await expect(page.getByRole('heading', { name: 'Rhino Run' })).toBeVisible();
  await expect(page.getByText('Kits for our school club')).toBeVisible();
  await expect(page.getByTestId('sale-mine')).toContainText('1 × Club cap');
  await expect(page.getByTestId('sale-orders')).toHaveCount(0);
  await check(page);

  await page.getByTestId('sale-qty').first().fill('2');
  await page.getByRole('button', { name: 'Order and pay by card' }).click();
  await expect(page.getByText('Pick a size for each item that has sizes.')).toBeVisible();
  await page.getByTestId('sale-size').selectOption('M');
  await page.getByTestId('sale-give').fill('5');
  await page.getByRole('button', { name: 'Order and pay by card' }).click();
  await expect(page.getByText('A donation is R10 to R10 000.')).toBeVisible();
  await page.getByTestId('sale-give').fill('50');
  await expect(page.getByText(/^Total: R 290[.,]00$/)).toBeVisible();
  await page.getByRole('button', { name: 'Order and pay by card' }).click();
  await page.waitForURL('**/shop/test-pay**');
  expect(calls.find((c) => c.fn === 'sale_order_create')?.body).toEqual({
    p_comp: ID,
    p_lines: [{ item: 'i1', size: 'M', qty: 2 }],
    p_donation_cents: 5000
  });
  expect(shop).toEqual({ reference: 'M-2027-NEW234' });
});

test('an adult cancels an order waiting for payment', async ({ page }) => {
  const calls = mock(page, 'adult');
  await page.goto(`/competitions/sales/?c=${ID}`);
  await page.getByRole('button', { name: 'Cancel order' }).click();
  await expect(page.getByRole('status')).toHaveText('Order cancelled.');
  expect(calls.find((c) => c.fn === 'cancel_sale_order')?.body).toEqual({
    p_reference: 'M-2027-ABC234'
  });
});

test('nothing can be paid while the shop cannot take payments', async ({ page }) => {
  mock(page, 'adult', 'the payments legal switch is off');
  await page.goto(`/competitions/sales/?c=${ID}`);
  await expect(page.getByTestId('sale-closed')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Order and pay by card' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Pay by card', exact: true })).toBeDisabled();
});

test('the card page comes back to the order by its reference', async ({ page }) => {
  const calls = mock(page, 'adult');
  await page.route('**/db/rest/v1/rpc/sale_order_event', (route) => route.fulfill({ json: ID }));
  await page.goto('/competitions/sales/#M-2027-ABC234');
  await expect(page.getByRole('heading', { name: 'Rhino Run' })).toBeVisible();
  expect(calls.find((c) => c.fn === 'event_sales')?.body).toEqual({ p_comp: ID });
});

test('the organiser sees totals, marks an order collected, adds an item and sets donations', async ({
  page
}) => {
  const calls = mock(page, 'organiser');
  await page.goto(`/competitions/sales/?c=${ID}`);
  await expect(page.getByTestId('sale-totals')).toContainText(/R 240[.,]00/);
  await expect(page.getByTestId('sale-orders')).toContainText('2 × Rhino T-shirt (M)');
  await check(page);
  await page.getByRole('button', { name: 'Mark collected' }).click();
  await expect(page.getByRole('status')).toHaveText('Marked collected.');
  expect(calls.find((c) => c.fn === 'mark_sale_collected')?.body).toEqual({
    p_reference: 'M-2027-XYZ789',
    p_collected: true
  });

  const form = page.getByTestId('sale-item-form');
  await form.getByLabel('Name').fill('Sticker');
  await form.getByRole('button', { name: 'Save item' }).click();
  await expect(form.getByText('A price is R1 to R10 000.')).toBeVisible();
  await form.getByLabel('Price in rand').fill('15');
  await form.getByLabel('Sizes, with commas between them (optional)').fill('A5, A4');
  await form.getByRole('button', { name: 'Save item' }).click();
  await expect(page.getByRole('status')).toHaveText('Item saved.');
  expect(calls.find((c) => c.fn === 'save_merch_item')?.body).toEqual({
    p_comp: ID,
    p_id: null,
    p: {
      name: 'Sticker',
      about: '',
      price_cents: 1500,
      stock: null,
      sizes: ['A5', 'A4'],
      on_sale: true
    }
  });

  const give = page.getByTestId('sale-give-form');
  await give.getByLabel('What the donations are for').fill('Prizes for the winners');
  await give.getByRole('button', { name: 'Save donations' }).click();
  await expect(page.getByRole('status')).toHaveText('Donations saved.');
  expect(calls.find((c) => c.fn === 'set_event_donations')?.body).toEqual({
    p_comp: ID,
    p_on: true,
    p_note: 'Prizes for the winners'
  });
});
