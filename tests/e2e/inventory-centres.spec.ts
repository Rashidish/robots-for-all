// Inventory IN-a3c1 (docs/specs/inventory.md IN-4a): a foundation's admin sees each centre's
// totals, opens one centre's items, and adds a shared item at a centre. The /db/ proxy is faked;
// the database checks every rule (packages/db inventory-centres tests).
import { expect, test } from './fixtures';

const json = (body: unknown) => ({
  status: 200,
  contentType: 'application/json',
  body: JSON.stringify(body)
});

const item = (id: string, name: string, centre: string | null, over = {}) => ({
  id,
  class_id: null,
  centre_id: centre,
  kind: 'consumable',
  part: null,
  name,
  quantity: 20,
  place: null,
  condition: 'good',
  source: null,
  reorder_level: 5,
  flagged: false,
  updated_at: '2026-12-22T08:00:00Z',
  kit_parts: [],
  may_change: true,
  ...over
});

test('a foundation admin sees each centre’s totals and adds an item at a centre', async ({
  page
}) => {
  const saved: Record<string, unknown>[] = [];
  await page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });
  await page.route('**/db/rest/v1/organisation_staff?*', (route) =>
    route.fulfill(json([{ organisations: { id: 'o1', name: 'Ubuntu Robotics Trust' } }]))
  );
  await page.route('**/db/rest/v1/classes?*', (route) => route.fulfill(json([])));
  await page.route('**/db/rest/v1/rpc/*', async (route) => {
    const fn = route.request().url().split('/').pop() ?? '';
    if (fn === 'inventory_list') {
      return route.fulfill(
        json({
          admin: true,
          tools: false,
          centres: [
            { id: 's', name: 'Soweto Centre' },
            { id: 't', name: 'Tembisa Centre' }
          ],
          items: [
            item('a', 'Glue sticks', 's', { quantity: 3 }),
            item('b', 'Straws', 's'),
            item('c', 'Skewers', 't')
          ],
          overdue: [],
          alerts: [],
          stocktake: null
        })
      );
    }
    if (fn === 'inventory_save') {
      saved.push(route.request().postDataJSON() as Record<string, unknown>);
      return route.fulfill(json('new1'));
    }
    if (fn === 'inventory_boards') return route.fulfill(json([]));
    return route.fulfill(json(null));
  });

  await page.goto('/inventory/');
  const totals = page.getByTestId('inventory-centre-totals');
  await expect(totals.getByRole('row', { name: /Soweto Centre 2 1/ })).toBeVisible();
  await expect(totals.getByRole('row', { name: /Tembisa Centre 1 0/ })).toBeVisible();
  await expect(totals.getByRole('row', { name: /All centres together 3 1/ })).toBeVisible();
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);

  // One centre's items only.
  await totals.getByRole('button', { name: 'Tembisa Centre' }).click();
  await expect(page.getByText('Skewers')).toBeVisible();
  await expect(page.getByText('Straws')).toHaveCount(0);
  await expect(totals).toHaveCount(0);

  // A new shared item starts at the centre being looked at.
  await page.getByRole('button', { name: 'Add an item' }).click();
  await expect(page.getByTestId('inventory-centre')).toHaveValue('t');
  await page.getByLabel('Name', { exact: true }).fill('Cardboard');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect.poll(() => saved.length).toBe(1);
  expect((saved[0]?.['p_item'] as Record<string, unknown>)['centre_id']).toBe('t');
});
