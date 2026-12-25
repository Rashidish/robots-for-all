import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures';

// Event builder EV-PAY-b (EV-72, EV-77): a verified foundation's admin links its own payment
// account in the foundation console; the keys go to the shop service only, never to the database
// calls, and the admin removes the account. The database and the shop service are faked; migration
// 0471's tests and the shop service's tests cover their rules.
const token = `h.${Buffer.from(JSON.stringify({ aal: 'aal2' })).toString('base64url')}.s`;

test('a foundation admin links its own payment account, then removes it', async ({ page }) => {
  let account: Record<string, unknown> | null = null;
  const dbBodies: string[] = [];
  const shopBodies: Record<string, unknown>[] = [];
  page.on('dialog', (d) => void d.accept());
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
    dbBodies.push(route.request().postData() ?? '');
    const reply = (b: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b) });
    switch (url.pathname) {
      case '/db/auth/v1/user':
        return reply({ id: 'u1', factors: [] });
      case '/db/rest/v1/rpc/my_foundations':
        return reply([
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
        ]);
      case '/db/rest/v1/rpc/my_pay_account':
        return reply({
          may_link: true,
          account,
          providers: [
            { id: 'payfast', name: 'PayFast' },
            { id: 'paystack', name: 'Paystack' }
          ]
        });
      case '/db/rest/v1/rpc/unlink_my_pay_account':
        account = null;
        return reply(null);
      default:
        return reply([]);
    }
  });
  await page.route('**/shop/accounts/link', async (route) => {
    shopBodies.push(route.request().postDataJSON() as Record<string, unknown>);
    account = {
      provider: 'payfast',
      name: 'PayFast',
      hint: '0100',
      linked_at: '2026-12-25T10:00:00Z',
      keys: true,
      on: true
    };
    return route.fulfill({ status: 200, contentType: 'application/json', body: '{"linked":true}' });
  });
  await page.goto('/foundation/');

  const panel = page.locator('.pay-account');
  await panel.getByText('Payment account for your events').click();
  await expect(panel).toContainText('No payment account linked.');
  await panel.getByLabel('PayFast').check();
  await panel.getByLabel('Merchant ID').fill('10000100');
  await panel.getByLabel('Merchant key').fill('46f0cd694581a');
  await expect(panel.getByLabel('Merchant key')).toHaveAttribute('type', 'password');
  await panel.getByRole('button', { name: 'Save the account' }).click();
  await expect(panel.getByRole('status')).toHaveText('Payment account linked.');
  expect(shopBodies).toEqual([
    {
      organisation: 'f9',
      provider: 'payfast',
      merchant_id: '10000100',
      merchant_key: '46f0cd694581a'
    }
  ]);
  // The keys never go to the database's calls.
  expect(dbBodies.join('\n')).not.toContain('46f0cd694581a');
  await expect(panel).toContainText('PayFast account ending 0100');
  await expect(panel.getByLabel('Merchant key')).toHaveValue('');

  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
  const axe = await new AxeBuilder({ page }).include('.pay-account').analyze();
  expect(axe.violations).toEqual([]);

  await panel.getByRole('button', { name: 'Remove the account' }).click();
  await expect(panel.getByRole('status')).toHaveText('Payment account removed.');
  await expect(panel).toContainText('No payment account linked.');
});
