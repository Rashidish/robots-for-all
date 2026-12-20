// Community project library PL-a3b on a 360 px phone: a child's share waiting for a parent shows
// in the parent's inbox with only the project's title, and links to the account page, where the
// parent says yes or not yet. /db/ is faked; the database writes the message and sends it on the
// parent's channel (packages/db library-parent-message tests).
import { expect, test } from './fixtures';

const SESSION = JSON.stringify({
  accessToken: 'a1',
  refreshToken: 'r1',
  expiresAt: 4102444800,
  userId: 'u1'
});

test('a parent sees that a project share waits for them', async ({ page }) => {
  await page.addInitScript((s) => localStorage.setItem('rfa-session', s), SESSION);
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    const ok = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    switch (url.pathname) {
      case '/db/rest/v1/rpc/my_parent_settings':
        return ok({
          is_parent: true,
          saved: true,
          channels: ['inbox'],
          send_day: 6,
          show_nickname: false,
          phone: null,
          consents: {}
        });
      case '/db/rest/v1/rpc/my_parent_messages':
        return ok([
          {
            id: 'm1',
            kind: 'library_share',
            nickname: null,
            lesson_id: null,
            body: 'Waving rhino',
            language: 'en',
            created_at: '2027-03-02T12:00:00Z',
            reply: null,
            teacher_told: false,
            can_reply: false,
            can_tell_teacher: false
          }
        ]);
      case '/db/rest/v1/adults':
        return ok([{ display_name: 'Ma Dube' }]);
    }
    if (url.pathname.startsWith('/db/rest/v1/')) return ok([]);
    return route.fulfill({ status: 404, body: '{}' });
  });

  await page.goto('/account/');
  const inbox = page.getByRole('region', { name: 'Messages' });
  await expect(
    inbox.getByText('Your child wants to share a project in the community library: Waving rhino')
  ).toBeVisible();
  await expect(
    inbox.getByRole('link', { name: 'Say yes or not yet on your account page' })
  ).toHaveAttribute('href', '/account/');
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  );
  expect(overflow).toBeLessThanOrEqual(0);
});
