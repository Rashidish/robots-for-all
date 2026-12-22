import { expect, test } from '@playwright/test';

// Partners and funders register FR-b3a (funders register FR-16a): a foundation that signs up may
// tick, unticked by default, to be in Robots For All's partners register, and untick it later in
// its settings. The database is faked; migration 0385's tests cover its rules.
const token = `h.${Buffer.from(JSON.stringify({ aal: 'aal2' })).toString('base64url')}.s`;

test('a foundation ticks to join the partners register at sign-up and unticks it later', async ({
  page
}) => {
  let registered = false;
  let inRegister = false;
  const ticks: unknown[] = [];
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
      case '/db/rest/v1/rpc/my_foundations':
        return reply(
          registered
            ? [
                {
                  id: 'f9',
                  name: 'Ubuntu Robotics Trust',
                  role: 'admin',
                  verified: true,
                  mfa_needed: false,
                  centres: 0,
                  classes: 0,
                  staff: 1
                }
              ]
            : []
        );
      case '/db/rest/v1/rpc/legal_switch_on':
        return reply((body as { p_key: string }).p_key === 'partner_register_signups');
      case '/db/rest/v1/rpc/register_organisation':
        registered = true;
        return reply('f9');
      case '/db/rest/v1/rpc/set_partner_register':
        ticks.push(body);
        inRegister = (body as { p_on: boolean }).p_on;
        return reply(null);
      case '/db/rest/v1/rpc/partner_register_state':
        return reply({ open: true, on: inRegister });
      default:
        return reply(url.pathname.includes('/rpc/') ? null : []);
    }
  });
  await page.goto('/foundation/');

  const tick = page.getByRole('checkbox', { name: /partners register/ });
  await expect(tick).not.toBeChecked();
  await page.getByLabel(/name/i).first().fill('Ubuntu Robotics Trust');
  await expect(tick).toHaveAccessibleName(/^Add Ubuntu Robotics Trust to Robots For All/);
  await expect(page.getByText('Optional: signing up works without it.')).toBeVisible();
  await tick.check();
  await page
    .getByRole('button', { name: /register|send/i })
    .first()
    .click();
  await expect.poll(() => ticks).toEqual([{ p_org: 'f9', p_on: true, p_wording: '0.1' }]);

  // In the settings, the admin unticks and saves: the entry is deleted from the register.
  const setting = page.locator('.partner-register');
  await expect(setting.getByRole('checkbox')).toBeChecked();
  await expect(setting).toContainText('the entry is then deleted from the register');
  await setting.getByRole('checkbox').uncheck();
  await setting.getByRole('button', { name: 'Save' }).click();
  await expect(setting.getByRole('status')).toHaveText('Saved.');
  expect(ticks[1]).toEqual({ p_org: 'f9', p_on: false, p_wording: '0.1' });
});
