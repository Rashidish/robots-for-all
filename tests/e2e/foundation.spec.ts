import { expect, test } from '@playwright/test';

// The Foundation console (foundations FO-a2): an admin sets up an authenticator app, then adds a
// centre, makes a class in it, invites a facilitator by link and is told a light colour can't be
// read on white. The database is faked; migration 0161's tests cover its rules.
const UUID = '0b5c1f7e-1111-4222-8333-944455556666';
const token = (aal: string) => `h.${Buffer.from(JSON.stringify({ aal })).toString('base64url')}.s`;

test('a foundation admin signs in with an authenticator app and sets up a centre', async ({
  page
}) => {
  let aal = 'aal1';
  const centres: { id: string; name: string; province: string | null; area: string | null }[] = [];
  const classes: { id: string; name: string; grade_band: string; centre_id: string }[] = [];
  const calls: { path: string; body: unknown }[] = [];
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
  }, token('aal1'));
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    const body = route.request().postData() ? route.request().postDataJSON() : null;
    calls.push({ path: url.pathname, body });
    const reply = (b: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b) });
    switch (url.pathname) {
      case '/db/rest/v1/rpc/my_foundations':
        return reply([
          {
            id: 'f1',
            name: 'Ubuntu Robotics Trust',
            role: 'admin',
            verified: true,
            mfa_needed: aal !== 'aal2',
            centres: centres.length,
            classes: classes.length,
            staff: 1
          }
        ]);
      case '/db/auth/v1/user':
        return reply({ factors: [] });
      case '/db/auth/v1/factors':
        return reply({
          id: UUID,
          totp: {
            qr_code: 'data:image/svg+xml;utf-8,<svg xmlns="http://www.w3.org/2000/svg"/>',
            secret: 'JBSWY3DP'
          }
        });
      case `/db/auth/v1/factors/${UUID}/challenge`:
        return reply({ id: 'c1' });
      case `/db/auth/v1/factors/${UUID}/verify`:
        aal = 'aal2';
        return reply({
          access_token: token('aal2'),
          refresh_token: 'r2',
          expires_in: 3600,
          user: { id: 'u1' }
        });
      case '/db/rest/v1/foundation_centres':
        return reply(centres);
      case '/db/rest/v1/classes':
        return reply(classes);
      case '/db/rest/v1/rpc/organisation_staff_list':
        return reply([{ user_id: 'u1', display_name: 'Ms Dlamini', role: 'admin' }]);
      case '/db/rest/v1/rpc/foundation_audit':
        return reply(
          centres.length
            ? [
                {
                  at: '2026-12-11T09:00:00Z',
                  action: 'foundation.centre_saved',
                  by_name: 'Ms Dlamini'
                }
              ]
            : []
        );
      case '/db/rest/v1/rpc/foundation_brand':
        return reply([]);
      case '/db/rest/v1/rpc/save_foundation_centre':
        centres.push({ id: 'c1', name: 'Soweto Centre', province: 'Gauteng', area: 'township' });
        return reply('c1');
      case '/db/rest/v1/rpc/create_centre_class':
        classes.push({ id: 'k1', name: 'Saturday robots', grade_band: '5-6', centre_id: 'c1' });
        return reply('k1');
      case '/db/rest/v1/rpc/create_staff_invitation':
        return reply('a'.repeat(64));
      default:
        return reply(url.pathname.includes('/rpc/') ? null : []);
    }
  });

  await page.goto('/foundation/');
  await expect(
    page.getByRole('heading', { name: 'Sign in with an authenticator app' })
  ).toBeVisible();
  await page.getByRole('button', { name: 'Set up my authenticator app' }).click();
  await expect(page.getByAltText('QR code for your authenticator app')).toBeVisible();
  await expect(page.getByText('JBSWY3DP')).toBeVisible();
  await page.getByLabel('6-digit code').fill('123 456');
  await page.getByRole('button', { name: 'Check the code' }).click();
  await expect(page.getByRole('heading', { name: 'Centres' })).toBeVisible();
  expect(calls.find((c) => c.path.endsWith('/verify'))?.body).toEqual({
    challenge_id: 'c1',
    code: '123456'
  });

  await page.getByLabel('Centre name').fill('Soweto Centre');
  await page.getByLabel('Province').first().selectOption('Gauteng');
  await page.getByLabel('Area').selectOption('township');
  await page.getByRole('button', { name: 'Save the centre' }).click();
  await expect(page.getByRole('heading', { name: 'Soweto Centre' })).toBeVisible();
  expect(calls.find((c) => c.path.endsWith('/save_foundation_centre'))?.body).toMatchObject({
    p_org: 'f1',
    p_name: 'Soweto Centre',
    p_province: 'Gauteng',
    p_area: 'township'
  });
  await expect(page.getByText('Centre saved · Ms Dlamini')).toBeVisible();

  await page.getByLabel('New class name').fill('Saturday robots');
  await page.getByLabel('Grades').selectOption('5-6');
  await page.getByRole('button', { name: 'Make the class' }).click();
  await expect(page.getByText('Saturday robots (5-6)')).toBeVisible();

  await page.getByLabel('Invite someone as').selectOption('facilitator');
  await page.getByRole('button', { name: 'Make an invitation link' }).click();
  await expect(page.getByText(`/account/#invite=${'a'.repeat(64)}`)).toBeVisible();

  await page.getByLabel('Main colour (like #005f73)').fill('#ffd166');
  await expect(
    page.getByText('That colour is too light to read on white.', { exact: false })
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save the branding' })).toBeDisabled();
  await page.getByLabel('Main colour (like #005f73)').fill('#005f73');
  await expect(page.getByRole('button', { name: 'Save the branding' })).toBeEnabled();
  // Fits a 360 px phone: no sideways scrolling, even with the long invitation link.
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});
