// A team's slot notices to its adults (EV-ME-c1; migration 0404) on a 360 px phone: a teacher who
// isn't a parent reads the day-before notice (arrival and inspection worked out from the slot) and
// *You're next* in the inbox on Your account, nicknames only, keeps them out of email (EV-ME-c2)
// and can turn the notices off.
// /db/ is faked; the database writes the notices (packages/db event-adult-notices tests).
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures';

const SESSION = JSON.stringify({
  accessToken: 'a1',
  refreshToken: 'r1',
  expiresAt: 4102444800,
  userId: 'u1'
});
const C = '44444444-4444-4444-8444-444444444444';
const message = (id: string, note: object) => ({
  id,
  kind: 'event_slot',
  nickname: null,
  lesson_id: null,
  body: JSON.stringify({ c: C, name: 'Rhino Rangers', school: 'Sunrise Primary', ...note }),
  language: 'en',
  created_at: '2027-03-05T14:00:00Z',
  reply: null,
  teacher_told: false,
  can_reply: false,
  can_tell_teacher: false
});

test("a teacher reads the team's slot notices and can turn them off", async ({ page }) => {
  await page.addInitScript((s) => localStorage.setItem('rfa-session', s), SESSION);
  const saved: unknown[] = [];
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    const ok = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    switch (url.pathname) {
      case '/db/rest/v1/rpc/my_parent_settings':
        return ok({
          is_parent: false,
          saved: false,
          channels: ['inbox'],
          send_day: 6,
          show_nickname: false,
          phone: null,
          consents: {}
        });
      case '/db/rest/v1/rpc/my_event_team_follows':
        return ok(0);
      case '/db/rest/v1/rpc/my_event_slot_notices':
        return ok({ off: false, email: true, count: 2, teams: true });
      case '/db/rest/v1/rpc/set_event_slot_notices':
        saved.push(route.request().postDataJSON());
        return ok(null);
      case '/db/rest/v1/rpc/my_parent_messages':
        return ok([
          message('m1', { n: 'next', staff: true, run: 1, table: 3, at: '2027-03-06T08:40:00Z' }),
          message('m2', {
            n: 'day_before',
            staff: true,
            table: 3,
            at: '2027-03-06T08:40:00Z',
            arrive: 45,
            inspect: 20
          })
        ]);
      case '/db/rest/v1/adults':
        return ok([{ display_name: 'Sam' }]);
    }
    if (url.pathname.startsWith('/db/rest/v1/')) return ok([]);
    return route.fulfill({ status: 404, body: '{}' });
  });

  await page.goto('/account/');
  const inbox = page.getByRole('region', { name: 'Messages' });
  await expect(
    inbox.getByText('Rhino Rangers is next: run 1 at table 3, planned for 10:40.')
  ).toBeVisible();
  await expect(inbox.getByText(/^Tomorrow, .*Rhino Rangers runs first at table 3/)).toBeVisible();
  await expect(inbox.getByText('Please arrive by 09:55.')).toBeVisible();
  await expect(inbox.getByText('Robot inspection is at 10:20.')).toBeVisible();
  await expect(inbox.getByRole('link', { name: 'Open the event passes' })).toHaveAttribute(
    'href',
    '/competitions/passes/'
  );
  const notices = page.getByRole('region', { name: 'Event slot notices' });
  const box = notices.getByRole('checkbox', { name: 'Send me event slot notices' });
  const email = notices.getByRole('checkbox', { name: 'Email them to me too' });
  await expect(box).toBeChecked();
  await expect(email).toBeChecked();
  await email.uncheck();
  await expect(notices.getByRole('status')).toHaveText(
    'Event slot notices come to this inbox only.'
  );
  await box.uncheck();
  await expect(notices.getByRole('status')).toHaveText('Event slot notices are off.');
  await expect(email).toBeDisabled();
  expect(saved).toEqual([{ p_on: true, p_email: false }, { p_on: false }]);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  );
  expect(overflow).toBeLessThanOrEqual(0);
  expect((await new AxeBuilder({ page }).include('section').analyze()).violations).toEqual([]);
});
