// Kit store KS-a2 (docs/specs/kit-store.md KS-1, KS-2, KS-10): an adult sees the kits with prices
// including VAT, adds them to a cart kept on the phone and sees the totals with one delivery; a
// learner signed in on the phone sees no kits and no kit links. The drafts preview builds the
// store; live, the "store" site feature decides and the server checks the kit_store legal switch.
// /db/ is faked here; the database rules are tested in packages/db (kit-store).
import { expect, test } from './fixtures';

const KITS = [
  {
    id: 'rhino-kit',
    kind: 'robot',
    name: 'Waving rhino kit',
    about: 'Everything for the crank rhino.',
    source: 'p1-crank-01',
    groups: null,
    status: 'available',
    price_cents: 10000,
    vat_cents: 1500,
    delivery_cents: 6000,
    parts: [{ part: 'hobby-motor', qty: 1 }]
  },
  {
    id: 'class-kit',
    kind: 'class',
    name: 'Crank class kit',
    about: null,
    source: 'p1-crank-01',
    groups: 8,
    status: 'available',
    price_cents: 50000,
    vat_cents: 7500,
    delivery_cents: 12000,
    parts: [{ part: 'hobby-motor', qty: 8 }]
  },
  {
    id: 'fan-kit',
    kind: 'robot',
    name: 'Fan kit',
    about: null,
    source: 'p2-fan-01',
    groups: null,
    status: 'coming_soon',
    price_cents: 9000,
    vat_cents: 1350,
    delivery_cents: 6000,
    parts: []
  }
];

test('an adult adds kits to the cart and sees the totals with one delivery', async ({ page }) => {
  let calls = 0;
  await page.route('**/db/rest/v1/rpc/store_kits', async (route) => {
    calls += 1;
    expect(route.request().headers()['authorization']).toBeUndefined();
    await route.fulfill({ json: KITS });
  });
  await page.goto('/lessons/p1-crank-01/');
  const link = page.getByRole('link', { name: 'Get the parts as a kit' });
  await expect(link).toBeVisible();
  await link.click();
  await expect(page).toHaveURL(/\/store\/#for=p1-crank-01$/);
  await expect(page.getByText('Showing the kits for this lesson.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Fan kit' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Show all kits' }).click();
  await expect(page.getByRole('heading', { name: 'Fan kit' })).toBeVisible();
  await expect(page.locator('#kit-fan-kit')).toContainText('Coming soon');

  await page.locator('#kit-rhino-kit').getByRole('button', { name: 'Add to cart' }).click();
  await page.locator('#kit-class-kit').getByRole('button', { name: 'Add to cart' }).click();
  await page.getByLabel('How many Waving rhino kit').fill('2');
  await page.getByLabel('How many Waving rhino kit').blur();
  const sums = page.locator('.sums');
  await expect(sums).toContainText(/700[.,]00/);
  await expect(sums).toContainText(/105[.,]00/);
  await expect(sums).toContainText(/120[.,]00/);
  await expect(sums).toContainText(/925[.,]00/);

  await page.reload();
  await expect(page.getByLabel('How many Waving rhino kit')).toHaveValue('2');
  await page.getByRole('button', { name: 'Remove Crank class kit' }).click();
  await expect(sums).toContainText(/290[.,]00/);
  expect(calls).toBeGreaterThan(0);
});

test('a learner on the phone sees no kits, prices or kit links', async ({ page }) => {
  let calls = 0;
  await page.route('**/db/rest/v1/rpc/store_kits', async (route) => {
    calls += 1;
    await route.fulfill({ json: KITS });
  });
  await page.addInitScript(() =>
    window.sessionStorage.setItem('rfa-learner-now', '{"id":"l1","nickname":"Sipho"}')
  );
  await page.goto('/lessons/p1-crank-01/');
  await expect(page.getByRole('link', { name: 'Get the parts as a kit' })).toBeHidden();
  await page.goto('/store/');
  await expect(page.getByText('The kit store is for adults.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add to cart' })).toHaveCount(0);
  expect(calls).toBe(0);
});

test('a signed-in adult gets a quote priced by the server and prints it', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
    localStorage.setItem('rfa-cart', '{"rhino-kit":2}');
  });
  let asked: unknown = null;
  const QUOTE = {
    reference: 'Q-2026-7KQ4MZ',
    created_at: '2026-12-08T10:00:00Z',
    valid_until: '2027-01-07',
    lines: [
      { kit: 'rhino-kit', name: 'Waving rhino kit', qty: 2, price_cents: 10000, vat_cents: 1500 }
    ],
    subtotal_cents: 20000,
    vat_cents: 3000,
    delivery_cents: 6000,
    total_cents: 29000,
    vat_percent: 15,
    seller: {
      company_name: 'Robots For All NPC',
      company_address: '1 Example Road\nDurban',
      company_email: 'shop@example.org',
      vat_number: '4123456789',
      bank_details: 'Example Bank, account 123456789',
      delivery_days: '5 to 10 working days'
    }
  };
  await page.route('**/db/rest/v1/rpc/**', async (route) => {
    const fn = new URL(route.request().url()).pathname.split('/').pop();
    if (fn === 'store_kits') return route.fulfill({ json: KITS });
    if (fn === 'my_quotes') return route.fulfill({ json: [] });
    if (fn === 'create_quote') {
      asked = route.request().postDataJSON();
      return route.fulfill({ json: QUOTE.reference });
    }
    if (fn === 'quote_view') return route.fulfill({ json: QUOTE });
    return route.fulfill({ status: 404, json: {} });
  });
  await page.goto('/store/');
  await page.getByRole('button', { name: 'Get a quote' }).click();
  await expect(page).toHaveURL(/\/store\/quote\/#Q-2026-7KQ4MZ$/);
  expect(asked).toEqual({ p_items: [{ kit: 'rhino-kit', qty: 2 }] });
  await expect(page.getByRole('heading', { name: 'Quote Q-2026-7KQ4MZ' })).toBeVisible();
  await expect(page.getByText('Robots For All NPC')).toBeVisible();
  await expect(page.locator('.sums')).toContainText(/290[.,]00/);
  await expect(page.getByText('using the reference Q-2026-7KQ4MZ')).toBeVisible();
  await page.getByLabel('For (school, club or name)').fill('Sizwe Primary');
  await page.emulateMedia({ media: 'print' });
  await expect(page.getByRole('button', { name: 'Print or save as PDF' })).toBeHidden();
});

test('signed out, the cart offers sign-in for a quote', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('rfa-cart', '{"rhino-kit":1}'));
  await page.route('**/db/rest/v1/rpc/store_kits', (route) => route.fulfill({ json: KITS }));
  await page.goto('/store/');
  await expect(
    page.getByRole('link', { name: 'Sign in to get a quote for your school or club' })
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Get a quote' })).toHaveCount(0);
});

// Kit store KS-b2 (spec KS-2, KS-3, KS-4): checkout from the cart with a delivery address and a
// card payment through the shop service, then the order page and its invoice.
const ORDER = {
  reference: 'O-2026-ABC234',
  quote_reference: null,
  created_at: '2026-12-08T10:00:00Z',
  status: 'awaiting_payment',
  pay_method: 'eft',
  po_number: null,
  lines: [
    { kit: 'rhino-kit', name: 'Waving rhino kit', qty: 1, price_cents: 10000, vat_cents: 1500 }
  ],
  subtotal_cents: 10000,
  vat_cents: 1500,
  delivery_cents: 6000,
  total_cents: 17500,
  vat_percent: 15,
  seller: {
    company_name: 'Robots For All NPC',
    company_address: null,
    company_email: null,
    vat_number: null,
    bank_details: 'Example Bank, account 123456789',
    delivery_days: null
  },
  ship_to: {
    name: 'Sizwe Primary',
    line1: '12 School Road',
    town: 'Soweto',
    province: 'GP',
    postal_code: '1804',
    phone: '082 123 4567'
  },
  paid_at: null,
  payment: null
};

test('an adult checks out the cart and pays by card on the provider’s page', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
    // Only on the first page: the cart is emptied once the order is placed.
    if (!sessionStorage.getItem('seeded')) {
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem('rfa-cart', '{"rhino-kit":1}');
    }
  });
  let placed: Record<string, unknown> | null = null;
  let shopAuth = '';
  await page.route('**/db/rest/v1/rpc/**', async (route) => {
    const fn = new URL(route.request().url()).pathname.split('/').pop();
    if (fn === 'store_kits') return route.fulfill({ json: KITS });
    if (fn === 'my_quotes' || fn === 'my_orders') return route.fulfill({ json: [] });
    if (fn === 'create_order') {
      placed = route.request().postDataJSON() as Record<string, unknown>;
      return route.fulfill({ json: ORDER.reference });
    }
    return route.fulfill({ status: 404, json: {} });
  });
  await page.route('**/shop/checkout', async (route) => {
    shopAuth = route.request().headers()['authorization'] ?? '';
    await route.fulfill({ json: { url: '/shop/test-pay?s=test_1' } });
  });
  await page.route('**/shop/test-pay**', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<h1>Test payment</h1>' })
  );
  await page.goto('/store/');
  await page.getByRole('link', { name: 'Check out' }).click();
  await expect(page.getByRole('heading', { name: 'Checkout' })).toBeVisible();
  await expect(page.locator('.sums')).toContainText(/175[.,]00/);
  await page.getByRole('button', { name: 'Place the order and pay' }).click();
  await expect(page.getByText('Choose a province.')).toBeVisible();
  expect(placed).toBeNull();
  await page.getByLabel('Name of the person or school').fill('Sizwe Primary');
  await page.getByLabel('Street address').fill('12 School Road');
  await page.getByLabel('Town or city').fill('Soweto');
  await page.getByLabel('Province').selectOption('GP');
  await page.getByLabel('Postal code').fill('1804');
  await page.getByLabel('Phone number for the courier').fill('082 123 4567');
  await page.getByRole('button', { name: 'Place the order and pay' }).click();
  await expect(page.getByRole('heading', { name: 'Test payment' })).toBeVisible();
  expect(placed).toEqual({
    p_items: [{ kit: 'rhino-kit', qty: 1 }],
    p_quote: null,
    p_ship_to: {
      name: 'Sizwe Primary',
      line1: '12 School Road',
      town: 'Soweto',
      province: 'GP',
      postal_code: '1804',
      phone: '082 123 4567'
    },
    p_method: 'card',
    p_po_number: null
  });
  expect(shopAuth).toBe('Bearer a1');
  expect(await page.evaluate(() => localStorage.getItem('rfa-cart'))).toBeNull();
});

test('an EFT order shows the bank details, cancels, and prints as an invoice once paid', async ({
  page
}) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    )
  );
  let current: Record<string, unknown> = { ...ORDER };
  await page.route('**/db/rest/v1/rpc/**', async (route) => {
    const fn = new URL(route.request().url()).pathname.split('/').pop();
    if (fn === 'order_view') return route.fulfill({ json: current });
    if (fn === 'cancel_my_order') {
      current = { ...current, status: 'cancelled' };
      return route.fulfill({ status: 204, body: '' });
    }
    return route.fulfill({ status: 404, json: {} });
  });
  await page.goto('/store/order/#O-2026-ABC234');
  await expect(page.getByRole('heading', { name: 'Order O-2026-ABC234' })).toBeVisible();
  await expect(page.getByText('Waiting for payment')).toBeVisible();
  await expect(page.getByText('using the reference O-2026-ABC234')).toBeVisible();
  await expect(page.getByText('Gauteng')).toBeVisible();
  page.once('dialog', (d) => void d.accept());
  await page.getByRole('button', { name: 'Cancel this order' }).click();
  await expect(page.getByText('Cancelled', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Cancel this order' })).toHaveCount(0);

  current = { ...ORDER, status: 'paid', paid_at: '2026-12-09T08:00:00Z' };
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Invoice O-2026-ABC234' })).toBeVisible();
  await expect(page.getByText('Paid on')).toBeVisible();

  // KS-c1: once handed to the partner and sent, the step and the tracking number show.
  current = {
    ...current,
    stage: 'on_the_way',
    carrier: 'The Courier Guy',
    tracking_number: 'TCG 123456'
  };
  await page.reload();
  await expect(page.getByText('On the way', { exact: true })).toBeVisible();
  await expect(page.getByTestId('order-tracking')).toHaveText(
    'Tracking number (The Courier Guy): TCG 123456'
  );
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await page.emulateMedia({ media: 'print' });
  await expect(page.getByRole('button', { name: 'Print or save the invoice' })).toBeHidden();
});

test('a learner on the phone sees no checkout', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('rfa-learner-now', '1'));
  await page.goto('/store/checkout/');
  await expect(page.getByText('The kit store is for adults.')).toBeVisible();
  await expect(page.getByRole('button', { name: /Place the order/ })).toHaveCount(0);
});

// Kit store KS-d1 (spec KS-6): an admin of a verified no-fee school asks sponsors for kits.
test('a no-fee school’s admin asks for kits with a reason and the school’s address', async ({
  page
}) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    )
  );
  let asked: Record<string, unknown> | null = null;
  let requests: unknown[] = [];
  await page.route('**/db/rest/v1/rpc/**', async (route) => {
    const fn = new URL(route.request().url()).pathname.split('/').pop();
    if (fn === 'store_kits') return route.fulfill({ json: KITS });
    if (fn === 'my_quotes' || fn === 'my_orders') return route.fulfill({ json: [] });
    if (fn === 'my_kit_request_schools')
      return route.fulfill({
        json: [{ organisation_id: 'org-1', name: 'Sunrise Primary', quintile: 2, requests }]
      });
    if (fn === 'request_kits') {
      asked = route.request().postDataJSON() as Record<string, unknown>;
      requests = [
        {
          id: 'r1',
          kit_name: 'Waving rhino kit',
          qty: 3,
          reason: 'For our Grade 5 robotics club',
          status: 'in_review',
          created_at: '2026-12-09T08:00:00Z',
          review_note: null
        }
      ];
      return route.fulfill({ json: 'r1' });
    }
    return route.fulfill({ status: 404, json: {} });
  });
  await page.goto('/store/');
  await expect(
    page.getByRole('heading', { name: 'Ask sponsors for kits for your school' })
  ).toBeVisible();
  const form = page.locator('.kitreq form');
  await form.getByLabel(/^Kit/).selectOption('rhino-kit');
  await form.getByLabel('How many').fill('3');
  await form.getByLabel('What the kits are for').fill('For our Grade 5 robotics club');
  await form.getByLabel('Name of the person or school').fill('Sunrise Primary');
  await form.getByLabel('Street address').fill('4 Main Road');
  await form.getByLabel('Town or city').fill('Soweto');
  await form.getByLabel('Province').selectOption('GP');
  await form.getByLabel('Postal code').fill('1804');
  await form.getByLabel('Phone number for the courier').fill('011 123 4567');
  await form.getByRole('button', { name: 'Send the request' }).click();
  await expect(page.getByText('Your request is sent.')).toBeVisible();
  expect(asked).toMatchObject({ p_org: 'org-1', p_kit: 'rhino-kit', p_qty: 3 });
  await expect(page.getByText('Being checked')).toBeVisible();
});

// Kit store KS-d3 (spec KS-6): the school confirms sponsored kits arrived.
test('a school confirms sponsored kits arrived with the learners who will use them', async ({
  page
}) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    )
  );
  let confirmed: Record<string, unknown> | null = null;
  const request = {
    id: 'r1',
    kit_name: 'Waving rhino kit',
    qty: 3,
    reason: 'For our Grade 5 robotics club',
    status: 'sponsored',
    created_at: '2026-12-09T08:00:00Z',
    review_note: null,
    learners: null as number | null
  };
  await page.route('**/db/rest/v1/rpc/**', async (route) => {
    const fn = new URL(route.request().url()).pathname.split('/').pop();
    if (fn === 'store_kits') return route.fulfill({ json: KITS });
    if (fn === 'my_quotes' || fn === 'my_orders') return route.fulfill({ json: [] });
    if (fn === 'my_kit_request_schools')
      return route.fulfill({
        json: [
          { organisation_id: 'org-1', name: 'Sunrise Primary', quintile: 2, requests: [request] }
        ]
      });
    if (fn === 'confirm_kit_delivery') {
      confirmed = route.request().postDataJSON() as Record<string, unknown>;
      request.status = 'delivered';
      request.learners = 90;
      return route.fulfill({ json: null });
    }
    return route.fulfill({ status: 404, json: {} });
  });
  await page.goto('/store/');
  await expect(page.getByText(/Sponsored/)).toBeVisible();
  await page.getByRole('button', { name: 'The kits arrived' }).click();
  await expect(page.getByText('Give the number of learners')).toBeVisible();
  await page.getByLabel('Learners who will use the kits').fill('90');
  await page.getByRole('button', { name: 'The kits arrived' }).click();
  await expect(page.getByText('We have let the sponsor know.')).toBeVisible();
  expect(confirmed).toEqual({ p_id: 'r1', p_learners: 90 });
  await expect(page.getByText('90 learners use these kits.')).toBeVisible();
});

// Kit store KS-d2 (spec KS-6): a sponsor chooses a school's request and pays for it.
test('a sponsor picks a school’s request by province and pays by EFT, staying anonymous', async ({
  page
}) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    )
  );
  const REQUESTS = [
    {
      id: 'req-1',
      school: 'Sunrise Primary',
      province: 'Gauteng',
      quintile: 2,
      kit: 'rhino-kit',
      kit_name: 'Waving rhino kit',
      qty: 3,
      each_cents: 11500,
      reason: 'For our Grade 5 robotics club',
      created_at: '2026-12-09T08:00:00Z'
    },
    {
      id: 'req-2',
      school: 'Ocean View Primary',
      province: 'Western Cape',
      quintile: 1,
      kit: 'rhino-kit',
      kit_name: 'Waving rhino kit',
      qty: 1,
      each_cents: 11500,
      reason: 'For the Grade 4 class',
      created_at: '2026-12-09T09:00:00Z'
    }
  ];
  let sponsored: Record<string, unknown> | null = null;
  await page.route('**/db/rest/v1/rpc/**', async (route) => {
    const fn = new URL(route.request().url()).pathname.split('/').pop();
    if (fn === 'open_kit_requests') {
      expect(route.request().headers()['authorization']).toBeUndefined();
      return route.fulfill({ json: REQUESTS });
    }
    if (fn === 'create_sponsor_order') {
      sponsored = route.request().postDataJSON() as Record<string, unknown>;
      return route.fulfill({ json: 'O-2026-ABC234' });
    }
    if (fn === 'order_view')
      return route.fulfill({
        json: { ...ORDER, ship_to: null, sponsored_school: 'Sunrise Primary' }
      });
    return route.fulfill({ status: 404, json: {} });
  });
  await page.goto('/sponsor/kits/');
  await expect(page.getByRole('heading', { name: 'Sunrise Primary' })).toBeVisible();
  await page.getByLabel('Province').selectOption('Gauteng');
  await expect(page.getByRole('heading', { name: 'Ocean View Primary' })).toHaveCount(0);
  await expect(page.getByText('No-fee school (quintile 2)')).toBeVisible();
  await page.getByRole('button', { name: 'Sponsor these kits' }).click();
  await page.getByLabel('EFT (bank transfer)').check();
  await page.getByLabel("Don't show my name when we thank sponsors").check();
  await page.getByRole('button', { name: 'Place the order', exact: true }).click();
  await expect(page).toHaveURL(/\/store\/order\/#O-2026-ABC234$/);
  expect(sponsored).toEqual({
    p_request: 'req-1',
    p_method: 'eft',
    p_po_number: null,
    p_anonymous: true
  });
  await expect(page.getByText('Kits sponsored for Sunrise Primary. Thank you!')).toBeVisible();
});
