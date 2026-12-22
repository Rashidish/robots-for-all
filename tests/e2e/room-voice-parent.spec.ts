// Build together BT-D3 on a 360 px phone: a child's Ask to talk reaches their own parent's inbox
// with Yes and No, for this session only; once they say yes, the parent may listen (they can't be
// heard). /db/ and /rooms/ are faked; the database and the rooms service check everything
// (packages/db rooms-voice tests, apps/rooms voice tests).
import { expect, test } from './fixtures';

const SESSION = JSON.stringify({
  accessToken: 'a1',
  refreshToken: 'r1',
  expiresAt: 4102444800,
  userId: 'u1'
});
const ROOM = '11111111-1111-4111-8111-111111111111';

test('a parent says yes to their child’s Ask to talk, then asks to listen', async ({ page }) => {
  await page.addInitScript((s) => localStorage.setItem('rfa-session', s), SESSION);
  let yes: boolean | null = null;
  const answers: unknown[] = [];
  let listenBody: unknown = null;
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
            kind: 'room_voice',
            nickname: 'Thandi',
            lesson_id: null,
            body: 'Build together',
            language: 'en',
            created_at: '2027-03-02T12:00:00Z',
            reply: null,
            teacher_told: false,
            can_reply: false,
            can_tell_teacher: false
          }
        ]);
      case '/db/rest/v1/rpc/my_room_voice_asks':
        return ok([
          {
            room: ROOM,
            learner_id: 'l1',
            nickname: 'Thandi',
            asked_at: new Date().toISOString(),
            expires_at: new Date(Date.now() + 30 * 60_000).toISOString(),
            yes
          }
        ]);
      case '/db/rest/v1/rpc/answer_room_voice_ask':
        answers.push(route.request().postDataJSON());
        yes = true;
        return ok(null);
      case '/db/rest/v1/adults':
        return ok([{ display_name: 'Ma Dube' }]);
    }
    if (url.pathname.startsWith('/db/rest/v1/')) return ok([]);
    return route.fulfill({ status: 404, body: '{}' });
  });
  // The rooms service says the child isn't in the room right now.
  await page.route('**/rooms/listen', async (route) => {
    listenBody = route.request().postDataJSON();
    return route.fulfill({
      status: 403,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'not_here' })
    });
  });

  await page.goto('/account/');
  const inbox = page.getByRole('region', { name: 'Messages' });
  await expect(
    inbox.getByText('Your child asked to talk by voice in Build together.')
  ).toBeVisible();
  const asks = inbox.getByRole('region', { name: 'Asking to talk in Build together' });
  await expect(asks.getByText('asks to talk by voice in Build together now.')).toBeVisible();
  await expect(asks.getByText(/Yes is for this session only/)).toBeVisible();
  await asks.getByRole('button', { name: 'Yes, for this session' }).click();
  await expect(asks.getByText('Thank you. Your child can talk in this session.')).toBeVisible();
  expect(answers).toEqual([{ p_room: ROOM, p_learner: 'l1', p_yes: true }]);
  await expect(asks.getByText('can talk by voice in this session.')).toBeVisible();

  await asks.getByRole('button', { name: "Listen (you can't be heard)" }).click();
  await expect(
    asks.getByText('You can listen only while your child is in the room and voice is available.')
  ).toBeVisible();
  expect(listenBody).toEqual({ room: ROOM });
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  );
  expect(overflow).toBeLessThanOrEqual(0);
});
