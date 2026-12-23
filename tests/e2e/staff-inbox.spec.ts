import { expect, test } from '@playwright/test';

// Inventory IN-a3a (IN-4a): an organisation's admin sees running-low alerts in the staff inbox on
// Your account, separate from the parents' inbox, marks one read, and still sees the inbox with no
// signal. The database is faked; migration 0389's tests cover its rules.
const token = `h.${Buffer.from(JSON.stringify({ aal: 'aal2' })).toString('base64url')}.s`;

test('an admin sees what is running low, marks it read and keeps the inbox offline', async ({
  page
}) => {
  let read = false;
  let down = false;
  const reads: unknown[] = [];
  await page.addInitScript((access) => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({
        accessToken: access,
        refreshToken: 'r1',
        expiresAt: 4102444800,
        userId: 'u1'
      })
    );
  }, token);
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    const body = route.request().postData() ? route.request().postDataJSON() : null;
    const reply = (b: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b) });
    switch (url.pathname) {
      case '/db/auth/v1/user':
        return reply({ id: 'u1', factors: [] });
      case '/db/rest/v1/rpc/my_staff_messages':
        if (down) return route.abort();
        return reply({
          staff: true,
          messages: [
            {
              id: 7,
              kind: 'running_low',
              at: '2026-12-23T08:00:00Z',
              read,
              done: false,
              organisation: 'Sizwe Primary',
              organisation_id: 'o1',
              item: {
                kind: 'consumable',
                part: null,
                name: 'Glue sticks',
                place: 'Cupboard 2',
                quantity: 4
              },
              reorder_level: 5
            }
          ]
        });
      case '/db/rest/v1/rpc/staff_messages_read':
        reads.push(body);
        read = true;
        return reply(1);
      default:
        return reply(url.pathname.includes('/rpc/') ? null : []);
    }
  });
  await page.goto('/account/');

  const inbox = page.getByTestId('staff-inbox');
  await expect(inbox.getByRole('heading', { name: /Staff inbox/ })).toContainText('1 new');
  await expect(inbox).toContainText('Glue sticks (Cupboard 2): 4 left, reorder at 5.');
  await expect(inbox).toContainText('Sizwe Primary');
  await expect(inbox.getByRole('link', { name: 'Open the inventory' })).toHaveAttribute(
    'href',
    '/inventory/'
  );
  await inbox.getByRole('button', { name: 'Mark as read' }).click();
  await expect.poll(() => reads).toEqual([{ p_id: 7 }]);
  await expect(inbox.getByRole('heading', { name: /Staff inbox/ })).not.toContainText('new');

  // No signal for the inbox: the inbox as it was last seen still shows.
  down = true;
  await page.reload();
  await expect(inbox).toContainText('Glue sticks (Cupboard 2)');
  await expect(inbox.getByRole('status')).toContainText("You're offline");
});
