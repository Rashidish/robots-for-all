// Event builder EV-47 (migrations 0288 to 0290): the organiser chooses event services and a
// package, sees the total, orders by invoice or card, and pays by card through the shop service.
// The database works out every total again (packages/db event-services tests). EV-56: the
// preview of event day and its dry run; EV-59: the cart saved as the organisation's template;
// EV-60: a template offered to other organisers, and a listed one used to fill the cart;
// EV-63: a foundation's cart shows only what its licence lists; EV-65: its monthly invoice.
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

function mock(
  page: Page,
  ordered: { method: string } | null = null,
  templates: { id: string; name: string; items: string[] }[] | null = null,
  listed: unknown[] = [],
  menuItems: unknown[] = items,
  extra: Record<string, unknown> = {}
) {
  const calls: { fn: string; body: Record<string, unknown> }[] = [];
  let order = ordered;
  let mine = templates;
  let offers: {
    id: string;
    template: string;
    name: string;
    status: string;
    note: null;
    uses: number;
  }[] = [];
  void page.route('**/db/**', async (route: Route) => {
    const fn = route.request().url().split('/').pop() ?? '';
    const body = (route.request().postDataJSON() ?? {}) as Record<string, unknown>;
    calls.push({ fn, body });
    if (fn === 'place_event_services_order') order = { method: String(body['p_method']) };
    if (fn === 'cancel_event_services_order') order = null;
    if (fn === 'save_my_event_template' && mine)
      mine = [
        ...mine,
        { id: 't2', name: String(body['p_name']), items: body['p_items'] as string[] }
      ];
    if (fn === 'offer_event_template')
      offers = [
        {
          id: 'o1',
          template: String(body['p_template']),
          name: 'League Day 2026',
          status: 'in_review',
          note: null,
          uses: 0
        }
      ];
    if (fn === 'take_down_my_shared_template')
      offers = offers.map((o) => ({ ...o, status: 'taken_down' }));
    if (fn === 'delete_my_event_template' && mine) mine = mine.filter((m) => m.id !== body['p_id']);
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
      paid_at: null,
      // EV-79: our invoice for an order by invoice, due after the host's payment terms.
      invoice:
        order.method === 'invoice'
          ? {
              number: 'INV-2026-ABC234',
              issued_on: '2026-12-19',
              due_on: '2027-01-02',
              status: 'open',
              overdue: false
            }
          : null
    };
    const reply =
      fn === 'event_services_menu'
        ? {
            priced: true,
            organiser: 'organiser',
            discount_bp: 1000,
            sponsor: null,
            ...extra,
            items: menuItems,
            packages: [{ id: 'starter', name: 'Starter', price_cents: 6000, items: ['timed_run'] }],
            order: placed
          }
        : fn === 'place_event_services_order'
          ? placed
          : fn === 'event_services_order_place'
            ? { competition: ID, host: null }
            : fn === 'my_event_templates'
              ? mine
              : fn === 'my_shared_templates'
                ? offers
                : fn === 'listed_event_templates'
                  ? listed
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
  await expect(page.getByText('INV-2026-ABC234')).toBeVisible();
  await expect(page.getByText(/Pay by: 2027-01-02/)).toBeVisible();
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
  expect(calls[0]).toEqual({ fn: 'event_services_order_place', body: { p_reference: REF } });
  await page.getByRole('button', { name: 'Pay by card' }).click();
  await expect.poll(() => asked).toEqual({ reference: REF });
  await check(page);
});

test('an open invoice is paid by card through our payment page (EV-PAY-d3)', async ({ page }) => {
  await signIn(page);
  mock(page, { method: 'invoice' });
  let asked: unknown = null;
  await page.route('**/shop/services/checkout', async (route) => {
    asked = route.request().postDataJSON();
    await route.fulfill({ json: { url: `/competitions/services/#${REF}` } });
  });
  await page.goto(`/competitions/services/#${REF}`);
  await expect(page.getByText('INV-2026-ABC234')).toBeVisible();
  await expect(page.getByText(/Or pay the invoice now by card/)).toBeVisible();
  await page.getByTestId('invoice-card').click();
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

test('the preview shows the day, the screens each role uses and a dry run', async ({ page }) => {
  await signIn(page);
  mock(page);
  await page.goto(`/competitions/services/?c=${ID}`);
  await page.getByLabel('Registration').check();
  await page.getByLabel('Timed runs').check();
  const day = page.getByTestId('day-preview');
  await expect(day.getByRole('listitem').first()).toContainText('Before the day: Registration');
  await expect(day).toContainText('Judges and referees: Timed runs');
  await expect(day).toContainText('Desk: ');
  await day.getByRole('button', { name: 'Try a dry run' }).click();
  const dry = page.getByTestId('dry-run');
  await expect(dry).toBeVisible();
  await expect(dry).toContainText('Made-up teams');
  await check(page);
  // A change to the cart clears the dry run it played.
  await page.getByLabel('Certificates').check();
  await expect(dry).toBeHidden();
});

test('the organiser saves the cart as a template and fills the cart from it', async ({ page }) => {
  await signIn(page);
  const calls = mock(page, null, [
    { id: 't1', name: 'League Day 2026', items: ['registration', 'timed_run'] }
  ]);
  await page.goto(`/competitions/services/?c=${ID}`);
  const mine = page.getByTestId('my-templates');
  await expect(mine).toContainText('League Day 2026');
  await mine.getByRole('button', { name: 'Use this template' }).click();
  await expect(page.getByLabel('Registration')).toBeChecked();
  await expect(page.getByLabel('Timed runs')).toBeChecked();
  await page.getByLabel('Certificates').check();
  await mine.getByLabel('Template name').fill('League Day 2027');
  await mine.getByRole('button', { name: 'Save as my template' }).click();
  await expect(page.getByRole('status')).toContainText('Saved in your organisation');
  expect(calls.find((c) => c.fn === 'save_my_event_template')?.body).toEqual({
    p_comp: ID,
    p_name: 'League Day 2027',
    p_items: ['registration', 'timed_run', 'certificates', 'inspection', 'check_in']
  });
  await expect(mine).toContainText('League Day 2027');
  await check(page);
  await mine.getByRole('button', { name: 'Delete' }).first().click();
  await expect(page.getByRole('status')).toContainText('Template deleted.');
  await expect(mine).not.toContainText('League Day 2026');
});

test('the organiser offers a template to others and fills the cart from a shared one', async ({
  page
}) => {
  await signIn(page);
  const calls = mock(
    page,
    null,
    [{ id: 't1', name: 'League Day 2026', items: ['registration'] }],
    [
      {
        id: 's1',
        name: 'Club sumo night',
        about: 'A short evening of timed runs for a club.',
        items: ['registration', 'timed_run'],
        by: 'Riverside Robotics Club',
        uses: 4
      }
    ]
  );
  await page.goto(`/competitions/services/?c=${ID}`);
  const shared = page.getByTestId('shared-templates');
  await expect(shared).toContainText('by Riverside Robotics Club');
  await shared.getByRole('button', { name: 'Use this template' }).click();
  await expect(page.getByLabel('Timed runs')).toBeChecked();
  expect(calls.find((c) => c.fn === 'count_shared_template_use')?.body).toEqual({
    p_comp: ID,
    p_id: 's1'
  });
  const mine = page.getByTestId('my-templates');
  await mine.getByRole('button', { name: 'Offer to other organisers' }).click();
  await mine.getByLabel('What is this template for?').fill('Too short');
  await mine.getByRole('button', { name: 'Send for review' }).click();
  await expect(page.getByRole('alert')).toContainText('10 to 300');
  await mine.getByLabel('What is this template for?').fill('A league day for six schools.');
  await mine.getByRole('button', { name: 'Send for review' }).click();
  await expect(page.getByRole('status')).toContainText('Sent for review');
  expect(calls.find((c) => c.fn === 'offer_event_template')?.body).toEqual({
    p_comp: ID,
    p_template: 't1',
    p_about: 'A league day for six schools.'
  });
  const offers = page.getByTestId('my-offers');
  await expect(offers).toContainText('Waiting for review');
  await expect(mine.getByRole('button', { name: 'Offer to other organisers' })).toHaveCount(0);
  await check(page);
  await offers.getByRole('button', { name: 'Take down' }).click();
  await expect(offers).toContainText('Taken down');
});

test("a foundation's cart shows only what its licence lists", async ({ page }) => {
  await signIn(page);
  mock(
    page,
    null,
    null,
    [],
    [
      { ...items[0], allowed: false, licence: 'none' },
      { ...items[2], basis: 'free', price_cents: null, allowed: true, licence: 'included' },
      { ...items[3], allowed: true, licence: 'per_event' }
    ]
  );
  await page.goto(`/competitions/services/?c=${ID}`);
  await expect(page.getByLabel('Registration')).toBeVisible();
  await expect(page.getByText('In your licence')).toBeVisible();
  await expect(page.getByLabel('Timed runs')).toBeEnabled();
  await expect(page.getByText('QR check-in')).toHaveCount(0);
  await check(page);
});

test("a foundation's organiser puts the services on its monthly invoice", async ({ page }) => {
  await signIn(page);
  const calls = mock(page, null, null, [], items, { organiser: 'foundation', monthly: true });
  await page.goto(`/competitions/services/?c=${ID}`);
  await page.getByLabel('Timed runs').check();
  await page.getByLabel("On the foundation's monthly invoice").check();
  await page.getByRole('button', { name: 'Order the services' }).click();
  expect(calls.find((c) => c.fn === 'place_event_services_order')?.body['p_method']).toBe(
    'monthly'
  );
  await expect(page.getByText(/on your foundation's monthly invoice/)).toBeVisible();
  await check(page);
});

// EV-74 (migration 0482): a co-host's organiser orders the services it adds, on its own bill.
test("a co-host's organiser orders the services it adds, on its own bill", async ({ page }) => {
  const HOST = '44444444-4444-4444-8444-444444444444';
  await signIn(page);
  const calls: { fn: string; body: Record<string, unknown> }[] = [];
  let placed: Record<string, unknown> | null = null;
  await page.route('**/db/**', async (route: Route) => {
    const fn = route.request().url().split('/').pop() ?? '';
    const body = (route.request().postDataJSON() ?? {}) as Record<string, unknown>;
    calls.push({ fn, body });
    if (fn === 'place_cohost_services_order')
      placed = {
        reference: REF,
        package: null,
        lines: [{ id: 'qr_check_in', cents: 2000, included: false }],
        participants: 0,
        tickets: 0,
        total_cents: 2000,
        method: String(body['p_method']),
        status: 'awaiting_payment',
        sponsor: null,
        created_at: '2026-12-26T08:00:00Z',
        paid_at: null
      };
    const reply =
      fn === 'cohost_services_menu'
        ? {
            priced: true,
            organiser: 'organiser',
            discount_bp: 0,
            sponsor: null,
            items: [items[0], { ...items[3], allowed: false, taken: true }, ...items.slice(4)],
            packages: [],
            order: placed,
            host: { organisation: HOST, name: 'Maker Trust', joined: true }
          }
        : fn === 'place_cohost_services_order'
          ? placed
          : null;
    await route.fulfill({ json: reply });
  });
  await page.goto(`/competitions/services/?c=${ID}&host=${HOST}`);
  await expect(page.getByTestId('services-host')).toContainText('Maker Trust');
  await expect(page.getByLabel('Timed runs')).toBeDisabled();
  await expect(page.getByText('Switched on by another host')).toBeVisible();
  await page.getByLabel('QR check-in').check();
  await check(page);
  await page.getByRole('button', { name: 'Order the services' }).click();
  await expect(page.getByRole('status')).toContainText('Ordered.');
  const asked = calls.find((c) => c.fn === 'place_cohost_services_order')?.body;
  expect(asked).toMatchObject({ p_comp: ID, p_org: HOST, p_method: 'invoice' });
  // What QR check-in needs is added with it; the other host's timed runs never are.
  const chosen = (asked?.['p'] as { items: string[] }).items;
  expect(chosen).toContain('qr_check_in');
  expect(chosen).not.toContain('timed_run');
  expect(calls.some((c) => c.fn === 'event_services_menu')).toBe(false);
  expect(calls.some((c) => c.fn === 'my_event_templates')).toBe(false);
});
