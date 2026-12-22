// Follow a team (EV-FO-b2; migration 0378) on a 360 px phone: an adult who isn't a parent but
// follows a team sees its notes in the inbox on Your account, in words, nicknames only (a name
// waiting for a moderator as "Team from <school>"), each linking back to the event's Follow page.
// /db/ is faked; the database writes the notes (packages/db event-follow-teams tests).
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
  kind: 'event_team',
  nickname: null,
  lesson_id: null,
  body: JSON.stringify({ c: C, ...note }),
  language: 'en',
  created_at: '2027-03-06T08:00:00Z',
  reply: null,
  teacher_told: false,
  can_reply: false,
  can_tell_teacher: false
});

test('a fan who follows a team reads its notes in the inbox', async ({ page }) => {
  await page.addInitScript((s) => localStorage.setItem('rfa-session', s), SESSION);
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
        return ok(2);
      case '/db/rest/v1/rpc/my_parent_messages':
        return ok([
          message('m1', {
            n: 'run',
            name: 'Rhino Rangers',
            school: 'Sunrise Primary',
            run: 2,
            table: 3,
            at: '2027-03-06T08:40:00Z'
          }),
          message('m2', {
            n: 'result',
            name: null,
            school: 'Hill School',
            run: 1,
            ms: 41234,
            penalties: 0,
            dnf: false,
            points: null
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
    inbox.getByText('Rhino Rangers: run 2 at table 3, starting at 10:40.')
  ).toBeVisible();
  await expect(inbox.getByText('Team from Hill School: run 1 scored, 41.2 s.')).toBeVisible();
  await expect(inbox.getByRole('link', { name: 'Follow the event' }).first()).toHaveAttribute(
    'href',
    `/competitions/follow/?c=${C}`
  );
  // Not a parent: none of the parent's other parts.
  await expect(page.getByRole('region', { name: 'Live help session reminders' })).toHaveCount(0);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  );
  expect(overflow).toBeLessThanOrEqual(0);
  expect((await new AxeBuilder({ page }).include('section').analyze()).violations).toEqual([]);
});
