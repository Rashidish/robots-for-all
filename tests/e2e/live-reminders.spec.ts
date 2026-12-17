// Live help session reminders (LS-7c2; docs/specs/live-sessions.md FR-16) on a 360 px phone: the
// reminder in the parent's inbox shows only the start time and links to /live/, and the parent
// switches reminders by WhatsApp on. /db/ is faked; the database writes and sends the reminders
// (packages/db live-reminders tests).
import { expect, test } from './fixtures';

const SESSION = JSON.stringify({
  accessToken: 'a1',
  refreshToken: 'r1',
  expiresAt: 4102444800,
  userId: 'u1'
});

test('a parent sees a live reminder and switches WhatsApp reminders on', async ({ page }) => {
  const saved: unknown[] = [];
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
          channels: ['whatsapp', 'inbox'],
          send_day: 6,
          show_nickname: false,
          phone: '+27821234567',
          consents: {}
        });
      case '/db/rest/v1/rpc/my_parent_messages':
        return ok([
          {
            id: 'm1',
            kind: 'live',
            nickname: null,
            lesson_id: null,
            body: '2027-03-02 15:00',
            language: 'en',
            created_at: '2027-03-02T12:00:00Z',
            reply: null,
            teacher_told: false,
            can_reply: false,
            can_tell_teacher: false
          }
        ]);
      case '/db/rest/v1/rpc/my_live_reminders':
        return ok(false);
      case '/db/rest/v1/rpc/save_live_reminders':
        saved.push(route.request().postDataJSON());
        return ok(null);
      case '/db/rest/v1/adults':
        return ok([{ display_name: 'Ma Dube' }]);
    }
    if (url.pathname.startsWith('/db/rest/v1/')) return ok([]);
    return route.fulfill({ status: 404, body: '{}' });
  });

  await page.goto('/account/');
  const inbox = page.getByRole('region', { name: 'Messages' });
  await expect(inbox.getByText('A live help session starts at 2027-03-02 15:00')).toBeVisible();
  await expect(inbox.getByRole('link', { name: 'Go to live help sessions' })).toHaveAttribute(
    'href',
    '/live/'
  );
  const reminders = page.getByRole('region', { name: 'Live help session reminders' });
  await reminders.getByLabel('Also send me the reminder by WhatsApp').check();
  await expect(reminders.getByRole('status')).toHaveText(
    "You'll get live session reminders by WhatsApp."
  );
  expect(saved).toEqual([{ p_on: true }]);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  );
  expect(overflow).toBeLessThanOrEqual(0);
});
