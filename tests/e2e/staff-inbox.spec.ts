import { expect, test } from '@playwright/test';

// Inventory IN-a3a (IN-4a): an organisation's admin sees running-low alerts in the staff inbox on
// Your account, separate from the parents' inbox, marks one read, and still sees the inbox with no
// signal; it ticks *Running low: also email me* (IN-a3b). The database is faked; migrations 0389
// and 0391's tests cover their rules.
const token = `h.${Buffer.from(JSON.stringify({ aal: 'aal2' })).toString('base64url')}.s`;

test('an admin sees what is running low, marks it read and keeps the inbox offline', async ({
  page
}) => {
  let read = false;
  let down = false;
  const reads: unknown[] = [];
  const emails: unknown[] = [];
  let emailOn = false;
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
      case '/db/rest/v1/rpc/my_staff_notice_email':
        return reply({ running_low: emailOn });
      case '/db/rest/v1/rpc/set_staff_notice_email':
        emails.push(body);
        emailOn = (body as { p_on: boolean }).p_on;
        return reply(emailOn);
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

  // IN-a3b: email by opt-in, off until ticked.
  const tick = inbox.getByRole('checkbox', { name: 'Running low: also email me' });
  await expect(tick).not.toBeChecked();
  await tick.check();
  await expect.poll(() => emails).toEqual([{ p_kind: 'running_low', p_on: true }]);
  await expect(inbox.getByRole('status')).toContainText('Saved.');

  // No signal for the inbox: the inbox as it was last seen still shows.
  down = true;
  await page.reload();
  await expect(inbox).toContainText('Glue sticks (Cupboard 2)');
  await expect(inbox.getByRole('status')).toContainText("You're offline");
});

// Access and profile AP-c4: a learner tapped *I forgot*; their teacher resets with one tap.
test('a teacher resets a learner’s forgotten pictures with one tap', async ({ page }) => {
  let open = true;
  const resets: unknown[] = [];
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
        return reply({
          staff: true,
          messages: [
            {
              id: 9,
              kind: 'pin_forgotten',
              at: '2026-12-24T08:00:00Z',
              read: false,
              done: !open,
              organisation: 'Sizwe Primary',
              organisation_id: 'o1',
              nickname: 'Thandi R',
              class: 'Grade 4B',
              pin_ask: open ? 3 : null
            }
          ]
        });
      case '/db/rest/v1/rpc/my_staff_notice_email':
        return reply({ running_low: false });
      case '/db/rest/v1/rpc/reset_pin_for_ask':
        resets.push(body);
        open = false;
        return reply(true);
      default:
        return reply(url.pathname.includes('/rpc/') ? null : []);
    }
  });
  await page.goto('/account/');
  const inbox = page.getByTestId('staff-inbox');
  await expect(inbox).toContainText('Forgot their pictures');
  await expect(inbox).toContainText('Thandi R (Grade 4B) can’t remember their picture PIN.');
  await inbox.getByRole('button', { name: 'Reset their pictures' }).click();
  await expect.poll(() => resets).toEqual([{ p_ask: 3 }]);
  await expect(inbox).toContainText('Done: their pictures were reset, or they remembered them.');
  await expect(inbox.getByRole('button', { name: 'Reset their pictures' })).toHaveCount(0);
});
