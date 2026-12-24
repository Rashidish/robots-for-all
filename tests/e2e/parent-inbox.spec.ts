// Parent engagement PE-b on a 360 px phone: the in-app inbox with We did it / Not yet / Help, the
// how-to-help guide, and the parent's choices of channel (consent per channel). /db/ is faked.
import { expect, test } from './fixtures';

const SESSION = JSON.stringify({
  accessToken: 'a1',
  refreshToken: 'r1',
  expiresAt: 4102444800,
  userId: 'u1'
});

test.describe('parent inbox and weekly question (PE-b)', () => {
  test('a parent answers the weekly question, asks for help and chooses channels', async ({
    page
  }) => {
    const saved: Record<string, unknown>[] = [];
    let reply: string | null = null;
    let told = false;
    await page.addInitScript((s) => localStorage.setItem('rfa-session', s), SESSION);
    await page.route('**/db/**', async (route) => {
      const url = new URL(route.request().url());
      const ok = (body: unknown) =>
        route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
      const body = () => route.request().postDataJSON() as Record<string, unknown>;
      switch (url.pathname) {
        case '/db/rest/v1/rpc/my_parent_settings':
          return ok({
            is_parent: true,
            saved: false,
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
              kind: 'question',
              nickname: 'Bee',
              lesson_id: 'p1-crank-01',
              body: "What did the crank do to make the rhino's head nod?",
              language: 'en',
              created_at: '2027-01-16T08:00:00Z',
              reply,
              teacher_told: told,
              can_reply: true,
              can_tell_teacher: reply === 'help' && !told
            }
          ]);
        case '/db/rest/v1/rpc/reply_parent_message':
          reply = body()['p_reply'] as string;
          return ok(null);
        case '/db/rest/v1/rpc/tell_teacher_help':
          told = true;
          return ok(null);
        case '/db/rest/v1/rpc/save_parent_settings':
          saved.push(body());
          return ok(null);
        case '/db/rest/v1/adults':
          return ok([{ display_name: 'Ma Dube' }]);
      }
      if (url.pathname.startsWith('/db/rest/v1/')) return ok([]);
      return route.fulfill({ status: 404, body: '{}' });
    });

    await page.goto('/account/');
    const inbox = page.getByRole('region', { name: 'Messages' });
    await expect(
      inbox.getByText("What did the crank do to make the rhino's head nod?")
    ).toBeVisible();
    await expect(inbox.getByText(/Bee/)).toBeVisible();
    await expect(inbox.getByRole('link', { name: 'Try it at home' })).toHaveAttribute(
      'href',
      '/home/p1-crank-01/'
    );

    const answer = inbox.getByRole('group', { name: 'Your answer' });
    await answer.getByRole('button', { name: 'We did it' }).click();
    await expect(answer.getByRole('button', { name: 'We did it' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    await answer.getByRole('button', { name: 'Help' }).click();
    await expect(answer.getByRole('button', { name: 'Help' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    await inbox.getByRole('button', { name: 'Tell the teacher we’d like help' }).click();
    await expect(inbox.getByText('We’ve told your child’s teacher.')).toBeVisible();

    // Choose WhatsApp then email, with a local number; email first.
    const choices = page.getByRole('region', { name: 'Weekly question about your child' });
    await choices.getByLabel('WhatsApp').check();
    await choices.getByLabel('Email').check();
    await choices.getByLabel('Your phone number').fill('082 123 4567');
    await choices.getByRole('button', { name: 'Move up: Email' }).click();
    await choices.getByLabel('Day to send it').selectOption({ label: 'Sunday' });
    await choices.getByRole('button', { name: 'Save my choices' }).click();
    await expect(choices.getByRole('status')).toHaveText('Saved.');
    expect(saved).toEqual([
      {
        p_channels: ['email', 'whatsapp', 'inbox'],
        p_send_day: 7,
        p_show_nickname: false,
        p_phone: '+27821234567',
        p_notice: '1.0'
      }
    ]);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    expect(overflow).toBeLessThanOrEqual(0);

    // Help opens the guide.
    await inbox
      .getByRole('link', { name: 'How to help your child without knowing coding' })
      .click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'How to help your child without knowing coding'
    );
  });

  test('a parent resets the pictures of a child who tapped I forgot (AP-c4)', async ({ page }) => {
    let open = true;
    const resets: unknown[] = [];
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
              id: 'm2',
              kind: 'pin_forgotten',
              nickname: 'Bee',
              lesson_id: null,
              body: 'Bee can’t remember their picture PIN.',
              language: 'en',
              created_at: '2027-01-16T08:00:00Z',
              reply: null,
              teacher_told: false,
              can_reply: false,
              can_tell_teacher: false,
              pin_ask: open ? 5 : null
            }
          ]);
        case '/db/rest/v1/rpc/reset_pin_for_ask':
          resets.push(route.request().postDataJSON());
          open = false;
          return ok(true);
        case '/db/rest/v1/adults':
          return ok([{ display_name: 'Ma Dube' }]);
      }
      if (url.pathname.startsWith('/db/rest/v1/')) return ok([]);
      return route.fulfill({ status: 404, body: '{}' });
    });
    await page.goto('/account/');
    const inbox = page.getByRole('region', { name: 'Messages' });
    await expect(inbox.getByText(/Bee can’t remember their secret pictures/)).toBeVisible();
    await inbox.getByRole('button', { name: 'Reset their pictures' }).click();
    await expect.poll(() => resets).toEqual([{ p_ask: 5 }]);
    await expect(inbox.getByText(/Nothing more to do/)).toBeVisible();
  });

  test('a wrong number is caught before saving', async ({ page }) => {
    await page.addInitScript((s) => localStorage.setItem('rfa-session', s), SESSION);
    let calls = 0;
    await page.route('**/db/**', async (route) => {
      const url = new URL(route.request().url());
      const ok = (b: unknown) =>
        route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b) });
      if (url.pathname.endsWith('/my_parent_settings'))
        return ok({
          is_parent: true,
          saved: true,
          channels: ['inbox'],
          send_day: 6,
          show_nickname: false,
          phone: null,
          consents: {}
        });
      if (url.pathname.endsWith('/save_parent_settings')) calls += 1;
      return ok([]);
    });
    await page.goto('/account/');
    const choices = page.getByRole('region', { name: 'Weekly question about your child' });
    await choices.getByLabel('SMS').check();
    await choices.getByLabel('Your phone number').fill('12345');
    await choices.getByRole('button', { name: 'Save my choices' }).click();
    await expect(choices.getByRole('alert')).toContainText('doesn’t look right');
    expect(calls).toBe(0);
    await expect(page.getByRole('region', { name: 'Messages' })).toContainText('No messages yet');
  });

  test('teachers who are not parents see neither', async ({ page }) => {
    await page.addInitScript((s) => localStorage.setItem('rfa-session', s), SESSION);
    await page.route('**/db/**', async (route) => {
      const url = new URL(route.request().url());
      const ok = (b: unknown) =>
        route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b) });
      if (url.pathname.endsWith('/my_parent_settings'))
        return ok({
          is_parent: false,
          saved: false,
          channels: ['inbox'],
          send_day: 6,
          show_nickname: false,
          phone: null,
          consents: {}
        });
      return ok([]);
    });
    await page.goto('/account/');
    await expect(page.getByText('You’re signed in.')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Messages' })).toHaveCount(0);
    await expect(
      page.getByRole('region', { name: 'Weekly question about your child' })
    ).toHaveCount(0);
  });
});
