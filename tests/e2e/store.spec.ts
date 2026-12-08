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
