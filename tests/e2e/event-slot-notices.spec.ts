// Notices to the team's adults (EV-ME-c, EV-82; migration 0395) on a 360 px phone: a teacher who
// isn't a parent sees the team's day-before notice and On deck in the inbox on Your account, in
// words, nicknames only, with the pass for the teacher; and can turn the notices off. /db/ is
// faked; the database writes the notes (packages/db event-slot-notices tests).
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
  created_at: '2027-03-06T08:00:00Z',
  reply: null,
  teacher_told: false,
  can_reply: false,
  can_tell_teacher: false
});

test("a teacher reads the team's event notices and can turn them off", async ({ page }) => {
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
        return ok({ on: true, notes: 2 });
      case '/db/rest/v1/rpc/set_event_slot_notices':
        saved.push(route.request().postDataJSON());
        return ok(null);
      case '/db/rest/v1/rpc/my_parent_messages':
        return ok([
          message('m1', { n: 'on_deck', table: 3, run: 1, before: 2 }),
          message('m2', {
            n: 'day_before',
            table: 3,
            at: '2027-03-06T08:40:00Z',
            arrive: '2027-03-06T07:30:00Z',
            inspection: null,
            venue: 'Main hall',
            pass: true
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
    inbox.getByText('Rhino Rangers is on deck at table 3: 2 teams before it.')
  ).toBeVisible();
  await expect(inbox.getByText(/First run for Rhino Rangers: table 3, planned for/)).toBeVisible();
  await expect(inbox.getByText('Venue: Main hall.')).toBeVisible();
  await expect(inbox.getByText(/Please arrive by/)).toBeVisible();
  await expect(inbox.getByRole('link', { name: 'Open your passes' })).toHaveAttribute(
    'href',
    '/competitions/passes/'
  );
  const notices = page.getByRole('region', { name: 'Event notices' });
  const box = notices.getByRole('checkbox', { name: 'Send me event notices' });
  await expect(box).toBeChecked();
  await box.uncheck();
  await expect(notices.getByText('Saved.')).toBeVisible();
  expect(saved).toEqual([{ p_on: false }]);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  );
  expect(overflow).toBeLessThanOrEqual(0);
  expect((await new AxeBuilder({ page }).include('section').analyze()).violations).toEqual([]);
});
