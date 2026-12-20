// Inventory (IN-a2; docs/specs/inventory.md IN-1, IN-3, IN-4, IN-10, IN-11): an admin adds and
// counts items, a count made offline waits on the phone and is sent with when the phone last saw
// the item, a teacher changes only their class's items. The /db/ proxy is faked; the database
// checks every rule (packages/db inventory tests).
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

const json = (body: unknown) => ({
  status: 200,
  contentType: 'application/json',
  body: JSON.stringify(body)
});

interface FakeItem {
  id: string;
  class_id: string | null;
  kind: string;
  part: string | null;
  name: string | null;
  quantity: number;
  place: string | null;
  condition: string;
  source: string | null;
  reorder_level: number | null;
  flagged: boolean;
  updated_at: string;
  kit_parts: unknown[];
}

const base = (over: Partial<FakeItem>): FakeItem => ({
  id: 'i1',
  class_id: null,
  kind: 'part',
  part: null,
  name: 'Straws',
  quantity: 50,
  place: 'Lab cupboard',
  condition: 'good',
  source: null,
  reorder_level: null,
  flagged: false,
  updated_at: '2026-12-16T08:00:00Z',
  kit_parts: [],
  ...over
});

/** Set to true to make every faked call fail as if the phone were offline. */
const net = { offline: false };

async function fake(page: Page, calls: { fn: string; body: unknown }[], admin = true) {
  net.offline = false;
  const items: FakeItem[] = admin
    ? []
    : [
        base({ id: 'shared' }),
        base({
          id: 'mine',
          name: 'Glue sticks',
          class_id: 'c1',
          kind: 'consumable',
          quantity: 20,
          reorder_level: 5
        })
      ];
  let n = 0;
  let spare = false;
  await page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });
  await page.route('**/db/rest/v1/organisation_staff?*', (route) =>
    route.fulfill(json([{ organisations: { id: 'o1', name: 'Sizwe Primary' } }]))
  );
  await page.route('**/db/rest/v1/classes?*', (route) =>
    route.fulfill(json([{ id: 'c1', name: 'Grade 5', organisation_id: 'o1' }]))
  );
  await page.route('**/db/rest/v1/rpc/inventory_*', async (route) => {
    if (net.offline) return route.abort('internetdisconnected');
    const fn = route.request().url().split('/').pop() ?? '';
    const body = route.request().postDataJSON() as Record<string, unknown>;
    calls.push({ fn, body });
    if (fn === 'inventory_list') {
      return route.fulfill(
        json({
          admin,
          items: items.map((i) => ({ ...i, may_change: admin || i.class_id === 'c1' })),
          alerts: [],
          stocktake: null
        })
      );
    }
    if (fn === 'inventory_save') {
      const p = body['p_item'] as Record<string, unknown>;
      n += 1;
      items.push(
        base({
          id: `new${n}`,
          kind: String(p['kind']),
          part: (p['part'] as string | null) ?? null,
          name: (p['name'] as string | null) ?? null,
          quantity: Number(p['quantity']),
          place: (p['place'] as string | null) ?? null,
          reorder_level: (p['reorder_level'] as number | null) ?? null,
          class_id: (p['class_id'] as string | null) ?? null
        })
      );
      return route.fulfill(json(`new${n}`));
    }
    if (fn === 'inventory_boards') {
      return route.fulfill(
        json([
          {
            id: 'b1',
            code: 'B-3FA9C2',
            model: 'microbit',
            first_seen: '2026-11-02',
            last_seen: '2026-12-15',
            class_name: 'Grade 5',
            status: spare ? 'spare' : 'in_use',
            may_change: admin
          },
          {
            id: 'b2',
            code: 'B-7KQ2MX',
            model: 'pico',
            first_seen: '2026-11-04',
            last_seen: '2026-12-01',
            class_name: null,
            status: 'stolen',
            may_change: admin
          }
        ])
      );
    }
    if (fn === 'inventory_board_spare') {
      spare = body['p_spare'] === true;
      return route.fulfill(json(null));
    }
    if (fn === 'inventory_count') {
      const it = items.find((i) => i.id === body['p_item']);
      if (it) {
        it.quantity = Number(body['p_quantity']);
        it.updated_at = '2026-12-16T09:00:00Z';
      }
      return route.fulfill(json({ quantity: it?.quantity, flagged: false }));
    }
    return route.fulfill(json(null));
  });
}

test('an admin adds a consumable and counts it down to running low', async ({ page }) => {
  const calls: { fn: string; body: unknown }[] = [];
  await fake(page, calls);
  await page.goto('/inventory/');
  await expect(page.getByText('Nothing here yet.')).toBeVisible();
  await page.getByRole('button', { name: 'Add an item' }).click();
  await page.getByLabel('Something that gets used up').check();
  await page.getByLabel('Name', { exact: true }).fill('Glue sticks');
  await page.getByLabel('How many').fill('10');
  await page.getByLabel('Where it is kept').fill('Lab cupboard');
  await page.getByLabel('Reorder when it falls to').fill('5');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('heading', { name: 'Consumables' })).toBeVisible();
  expect(calls.find((c) => c.fn === 'inventory_save')?.body).toEqual({
    p_org: 'o1',
    p_id: null,
    p_item: {
      kind: 'consumable',
      part: null,
      name: 'Glue sticks',
      quantity: 10,
      place: 'Lab cupboard',
      condition: 'good',
      source: null,
      reorder_level: 5,
      class_id: null,
      broken_reason: null,
      care_bag: null,
      care_case: null,
      care_battery: null,
      kit_parts: []
    }
  });
  await page.getByRole('button', { name: 'Count' }).click();
  await page.getByLabel('How many now?').fill('3');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('heading', { name: 'Running low' })).toBeVisible();
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
});

test('the stock take checks a kit’s bag, case and battery and asks why it broke (BC-7)', async ({
  page
}) => {
  const calls: { fn: string; body: unknown }[] = [];
  await fake(page, calls);
  await page.goto('/inventory/');
  await page.getByRole('button', { name: 'Add an item' }).click();
  await page.getByLabel('A kit', { exact: true }).check();
  await page.getByLabel('Name', { exact: true }).fill('Sakha kit');
  await page.getByLabel('How many').fill('4');
  await expect(page.getByTestId('inventory-care')).toBeVisible();
  await page.getByLabel('Condition').selectOption('broken');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText("Choose why it broke (or Don't know).")).toBeVisible();
  await page.getByLabel('Condition').selectOption('good');
  await page.getByTestId('inventory-care').getByLabel('Anti-static bag').selectOption('ok');
  await page.getByRole('button', { name: 'Save' }).click();
  expect(calls.find((c) => c.fn === 'inventory_save')?.body).toMatchObject({
    p_item: { kind: 'kit', care_bag: 'ok', care_case: null, broken_reason: null }
  });

  await page.getByRole('button', { name: 'Start a stock take' }).click();
  await page.getByLabel('Condition').selectOption('broken');
  await page.getByLabel('Why did it break?').selectOption('static');
  await page.getByTestId('inventory-care').getByLabel('Battery holder').selectOption('damaged');
  await page.getByRole('button', { name: 'Save and next' }).click();
  await expect
    .poll(() => calls.find((c) => c.fn === 'inventory_care')?.body)
    .toEqual({
      p_item: 'new1',
      p_care: {
        condition: 'broken',
        broken_reason: 'static',
        care_bag: null,
        care_case: null,
        care_battery: 'damaged'
      },
      p_stocktake: null
    });
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
});

test('a count made offline waits on the phone and is sent when back online', async ({
  page,
  context
}) => {
  const calls: { fn: string; body: unknown }[] = [];
  await fake(page, calls, false);
  await page.goto('/inventory/');
  await expect(page.getByText('Glue sticks')).toBeVisible();
  await context.setOffline(true);
  net.offline = true;
  const glue = page.getByRole('listitem').filter({ hasText: 'Glue sticks' });
  await glue.getByRole('button', { name: 'Count' }).click();
  await page.getByLabel('How many now?').fill('12');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Counts waiting to be sent: 1')).toBeVisible();
  expect(calls.filter((c) => c.fn === 'inventory_count')).toEqual([]);
  // Back online: the page's online listener sends the waiting count itself.
  net.offline = false;
  await context.setOffline(false);
  await expect(page.getByText('Counts waiting to be sent')).toHaveCount(0);
  expect(calls.find((c) => c.fn === 'inventory_count')?.body).toEqual({
    p_item: 'mine',
    p_quantity: 12,
    p_seen: '2026-12-16T08:00:00Z',
    p_stocktake: null
  });
});

test('a teacher changes only their own class’s items', async ({ page }) => {
  await fake(page, [], false);
  await page.goto('/inventory/');
  const shared = page.getByRole('listitem').filter({ hasText: 'Straws' });
  const mine = page.getByRole('listitem').filter({ hasText: 'Glue sticks' });
  await expect(shared.getByRole('button', { name: 'Count' })).toBeVisible();
  await expect(shared.getByRole('button', { name: 'Change' })).toHaveCount(0);
  await expect(mine.getByRole('button', { name: 'Change' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Remove' })).toHaveCount(0);
});

test('boards by code with their last class and status; the admin marks one spare (IN-b1)', async ({
  page
}) => {
  const calls: { fn: string; body: unknown }[] = [];
  await fake(page, calls);
  await page.goto('/inventory/');
  const boards = page.getByTestId('inventory-boards');
  await expect(boards.getByText('B-3FA9C2')).toBeVisible();
  await expect(boards).toContainText('last used in Grade 5');
  await expect(boards.getByTestId('inventory-boards-counts')).toHaveText('In use: 1 · Stolen: 1');
  await boards.getByRole('button', { name: 'Mark as spare' }).click();
  await expect(boards.getByTestId('inventory-boards-counts')).toHaveText('Spare: 1 · Stolen: 1');
  expect(calls.find((c) => c.fn === 'inventory_board_spare')?.body).toEqual({
    p_org: 'o1',
    p_board: 'b1',
    p_spare: true
  });
  // A stolen board has no button here: reports live on Your account.
  await expect(boards.getByRole('button')).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth > 360)).toBe(false);
});

test('signed out, the page asks an adult to sign in', async ({ page }) => {
  await page.goto('/inventory/');
  await expect(page.getByText('Sign in as an adult to see your inventory.')).toBeVisible();
});

test('my own inventory stays on the phone and survives export and import (IN-c1)', async ({
  page
}) => {
  const sent: string[] = [];
  await page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });
  // Asking where the list is kept (IN-c2) is the only call; it says "on this phone".
  await page.route('**/db/rest/v1/rpc/my_inventory_get', (route) =>
    route.fulfill(json({ choice: 'phone', can_store: true, items: [] }))
  );
  page.on('request', (r) => {
    if (r.url().includes('/db/') && !r.url().endsWith('/rpc/my_inventory_get')) sent.push(r.url());
  });
  await page.goto('/inventory/mine/');
  await expect(page.getByText('Kept only on this phone')).toBeVisible();
  await page.getByRole('button', { name: 'Add an item' }).click();
  await page.getByLabel('A board (micro:bit or another controller)').check();
  await page.getByLabel('Board code (on its sticker)').fill('mb-7q2k');
  await page.getByRole('button', { name: 'Save' }).click();
  await page.getByRole('button', { name: 'Add an item' }).click();
  await page.getByLabel('Something that gets used up').check();
  await page.getByLabel('Name', { exact: true }).fill('AA batteries');
  await page.getByLabel('How many').fill('2');
  await page.getByLabel('Reorder when it falls to').fill('4');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('MB-7Q2K')).toBeVisible();
  await expect(page.getByText('Running low')).toBeVisible();

  await page.reload();
  await expect(page.getByText('AA batteries')).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export to a file' }).click();
  const file = await (await download).path();
  expect(file).toBeTruthy();

  // A new phone: empty, then the file brings everything back.
  await page.evaluate(
    () =>
      new Promise<void>((ok) => {
        const req = indexedDB.deleteDatabase('rfa-my-inventory');
        req.onsuccess = () => ok();
        req.onerror = () => ok();
        req.onblocked = () => ok();
      })
  );
  await page.reload();
  await expect(page.getByText('Nothing here yet.')).toBeVisible();
  await page.getByLabel('Import from a file').setInputFiles(file ?? '');
  await expect(page.getByText('Imported. Items added or updated: 2')).toBeVisible();
  await expect(page.getByText('MB-7Q2K')).toBeVisible();
  expect(sent).toEqual([]);
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
});

test('my inventory stored by Robots For All: chosen once, moved either way (IN-c2)', async ({
  page
}) => {
  const server = {
    choice: null as string | null,
    can_store: true,
    items: [] as Record<string, unknown>[]
  };
  const calls: string[] = [];
  await page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });
  await page.route('**/db/rest/v1/rpc/my_inventory_*', (route) => {
    const fn = route.request().url().split('/').pop() ?? '';
    const body = (route.request().postDataJSON() ?? {}) as Record<string, unknown>;
    calls.push(fn);
    if (fn === 'my_inventory_get') return route.fulfill(json(server));
    if (fn === 'my_inventory_store') {
      if (!server.can_store) return route.fulfill({ status: 403, body: '{}' });
      server.items = body['p_items'] as Record<string, unknown>[];
      server.choice = 'stored';
      return route.fulfill(json(server.items.length));
    }
    if (fn === 'my_inventory_keep_on_phone') {
      server.items = [];
      server.choice = 'phone';
    }
    return route.fulfill(json(null));
  });
  const onPhone = () =>
    page.evaluate(
      () =>
        new Promise<number>((ok) => {
          const req = indexedDB.open('rfa-my-inventory', 1);
          req.onupgradeneeded = () => req.result.createObjectStore('items', { keyPath: 'id' });
          req.onsuccess = () => {
            const count = req.result.transaction('items').objectStore('items').count();
            count.onsuccess = () => ok(count.result);
          };
        })
    );

  // Asked once: on this phone first.
  await page.goto('/inventory/mine/');
  await expect(
    page.getByRole('heading', { name: 'Where should we keep your inventory?' })
  ).toBeVisible();
  await page.getByRole('button', { name: 'Keep it there' }).click();
  await expect(page.getByText('Kept only on this phone')).toBeVisible();
  expect(server.choice).toBe('phone');
  await page.getByRole('button', { name: 'Add an item' }).click();
  await page.getByLabel('Something that gets used up').check();
  await page.getByLabel('Name', { exact: true }).fill('Glue sticks');
  await page.getByLabel('How many').fill('12');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Glue sticks')).toBeVisible();

  // To the account: copied there, then deleted from the phone.
  await page.getByRole('button', { name: 'Store it on my account instead' }).click();
  await expect(page.getByText('Stored on your account and deleted from this phone.')).toBeVisible();
  expect(server.items.map((i) => i['name'])).toEqual(['Glue sticks']);
  expect(await onPhone()).toBe(0);
  await page.reload();
  await expect(page.getByText('Glue sticks')).toBeVisible();
  await expect(page.getByText('Your inventory is stored by Robots For All')).toBeVisible();

  // Storing switched off: still readable and movable, but nothing new.
  server.can_store = false;
  await page.reload();
  await expect(page.getByText('Storing is switched off for now.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add an item' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Move it to this phone' }).click();
  await expect(page.getByText('Moved to this phone and deleted from your account.')).toBeVisible();
  expect(server.items).toEqual([]);
  expect(await onPhone()).toBe(1);
  await expect(page.getByText('Glue sticks')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add an item' })).toBeVisible();
  expect(calls).not.toContain('my_inventory_put');
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
});
