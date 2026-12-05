// Parent badges (parent engagement PE-18, PE-18a) on a 360 px phone: the parent's badges with
// what each needs, the Showcase questions, sharing with a typed name and stopping, the Home
// builder tick on a Try at home page, and the public shared page. /db/ is faked.
import { expect, test } from './fixtures';

const SESSION = JSON.stringify({
  accessToken: 'a1',
  refreshToken: 'r1',
  expiresAt: 4102444800,
  userId: 'u1'
});
const CODE = '0123456789abcdef';

test.describe('parent badges (PE-f)', () => {
  test('a parent sees their badges, answers the Showcase questions and shares one', async ({
    page
  }) => {
    const calls: [string, Record<string, unknown>][] = [];
    let showcase = false;
    let shared: string | null | undefined;
    await page.addInitScript((s) => localStorage.setItem('rfa-session', s), SESSION);
    await page.route('**/db/**', async (route) => {
      const url = new URL(route.request().url());
      const ok = (body: unknown) =>
        route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
      const fn = url.pathname.replace('/db/rest/v1/rpc/', '');
      const args = (route.request().postDataJSON() ?? {}) as Record<string, unknown>;
      switch (fn) {
        case 'my_parent_settings':
          return ok({ is_parent: true, saved: true, channels: ['inbox'], consents: {} });
        case 'my_parent_messages':
          return ok([
            {
              id: 'b1',
              kind: 'badge',
              nickname: null,
              lesson_id: null,
              body: 'home-builder',
              language: 'en',
              created_at: '2027-01-16T08:00:00Z',
              reply: null,
              teacher_told: false,
              can_reply: false,
              can_tell_teacher: false
            }
          ]);
        case 'my_parent_badges':
          return ok({
            is_parent: true,
            did_it: 2,
            home_builds: 1,
            showcase: showcase ? { went: true, enjoyed: true } : null,
            badges: [
              {
                badge_id: 'home-builder',
                awarded_at: '2027-01-16T08:00:00Z',
                share_code: shared === undefined ? null : CODE,
                share_name: shared ?? null
              },
              ...(showcase
                ? [
                    {
                      badge_id: 'showcase-supporter',
                      awarded_at: '2027-01-20T08:00:00Z',
                      share_code: null,
                      share_name: null
                    }
                  ]
                : [])
            ]
          });
        case 'parent_showcase':
          calls.push([fn, args]);
          showcase = true;
          return ok(['showcase-supporter']);
        case 'parent_badge_share':
          calls.push([fn, args]);
          shared = (args['p_name'] as string | null) ?? null;
          return ok(CODE);
        case 'parent_badge_unshare':
          calls.push([fn, args]);
          shared = undefined;
          return ok(null);
        default:
          return ok(url.pathname.startsWith('/db/rest/v1/rpc/') ? null : []);
      }
    });

    await page.goto('/account/');
    // The badge note in the inbox, in words.
    await expect(page.getByText('Well done! You earned a badge: Home Builder')).toBeVisible();
    const badges = page.locator('section.badges');
    await expect(badges.getByRole('heading', { name: 'Your badges' })).toBeVisible();
    await expect(badges.getByText('So far: 2 / 4')).toBeVisible();

    // Showcase supporter, on trust.
    await badges.getByRole('button', { name: 'Yes' }).click();
    await expect(badges.getByText('Did you enjoy it?')).toBeVisible();
    await badges.getByRole('button', { name: 'Yes' }).nth(1).click();
    await expect(badges.getByRole('heading', { name: 'Showcase Supporter' })).toBeVisible();

    // Share Home builder with a typed name, then stop sharing.
    await badges.getByRole('button', { name: 'Share this badge' }).first().click();
    await badges.getByLabel('Name to show on the shared page').fill('Thandi');
    await badges.getByRole('button', { name: 'Share this badge' }).first().click();
    await expect(badges.getByRole('link', { name: `/badge/?c=${CODE}` })).toBeVisible();
    await badges.getByRole('button', { name: 'Stop sharing' }).click();
    await expect(badges.getByRole('link', { name: /\/badge\/\?c=/ })).toHaveCount(0);
    expect(calls).toEqual([
      ['parent_showcase', { p_went: true, p_enjoyed: true }],
      ['parent_badge_share', { p_badge: 'home-builder', p_name: 'Thandi' }],
      ['parent_badge_unshare', { p_badge: 'home-builder' }]
    ]);
  });

  test('a parent prints a certificate with the name they type (PE-19)', async ({ page }) => {
    const asked: unknown[] = [];
    await page.addInitScript((s) => localStorage.setItem('rfa-session', s), SESSION);
    await page.route('**/db/**', async (route) => {
      const url = new URL(route.request().url());
      const ok = (body: unknown) =>
        route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
      if (url.pathname.endsWith('/my_parent_settings'))
        return ok({ is_parent: true, channels: [] });
      if (url.pathname.endsWith('/my_parent_badges')) {
        return ok({
          is_parent: true,
          did_it: 4,
          badges: [
            {
              badge_id: 'curious-parent',
              awarded_at: '2027-02-06T08:00:00Z',
              share_code: null,
              share_name: null
            }
          ]
        });
      }
      return ok(url.pathname.includes('/rpc/') ? null : []);
    });
    await page.route('**/cert/parent-badge', async (route) => {
      asked.push(route.request().postDataJSON());
      await route.fulfill({ status: 200, contentType: 'application/pdf', body: '%PDF-1.7' });
    });
    await page.goto('/account/');
    const badges = page.locator('section.badges');
    await badges.getByRole('button', { name: 'Print a certificate' }).click();
    await badges.getByLabel('Your name, as it should appear').fill('Thandi Mokoena');
    const download = page.waitForEvent('download');
    await badges.getByRole('button', { name: 'Make the certificate' }).click();
    expect((await download).suggestedFilename()).toBe('certificate-curious-parent.pdf');
    await expect(badges.getByText('Your certificate is saved on this phone.')).toBeVisible();
    expect(asked).toEqual([{ badge: 'curious-parent', name: 'Thandi Mokoena', language: 'en' }]);
  });

  test('a signed-in parent ticks “We built it together” on a Try at home page', async ({
    page
  }) => {
    const ticked: unknown[] = [];
    await page.addInitScript((s) => localStorage.setItem('rfa-session', s), SESSION);
    await page.route('**/db/**', async (route) => {
      const url = new URL(route.request().url());
      const ok = (body: unknown) =>
        route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
      if (url.pathname.endsWith('/my_parent_badges')) return ok({ is_parent: true });
      if (url.pathname.endsWith('/my_home_builds')) return ok([]);
      if (url.pathname.endsWith('/parent_home_built')) {
        ticked.push(route.request().postDataJSON());
        return ok(['home-builder']);
      }
      return ok(null);
    });
    await page.goto('/home/p1-crank-01/');
    await page.getByRole('button', { name: 'We built it together' }).click();
    await expect(page.getByText('You built this together.')).toBeVisible();
    expect(ticked).toEqual([{ p_lesson: 'p1-crank-01' }]);
  });

  test('signed out, the Try at home page has no tick', async ({ page }) => {
    await page.goto('/home/p1-crank-01/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByRole('button', { name: 'We built it together' })).toBeHidden();
  });

  test('the shared page shows the badge and the typed name, or says it is gone', async ({
    page
  }) => {
    await page.route('**/db/rest/v1/rpc/shared_parent_badge', async (route) => {
      const { p_code } = route.request().postDataJSON() as { p_code: string };
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(
          p_code === CODE
            ? [{ badge_id: 'home-builder', awarded_at: '2027-01-16', share_name: 'Thandi' }]
            : []
        )
      });
    });
    await page.goto(`/badge/?c=${CODE}`);
    await expect(page.getByRole('heading', { name: 'Home Builder' })).toBeVisible();
    await expect(page.getByText(/Earned by Thandi on 16 January 2027/)).toBeVisible();
    await page.goto('/badge/?c=ffffffffffffffff');
    await expect(page.getByText('This badge isn’t shared any more.')).toBeVisible();
  });
});
