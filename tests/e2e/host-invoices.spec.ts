// Event builder EV-PAY-d2 (EV-79): an event organiser's admin sees our invoices to it on its
// organisation's settings (fixed services, the monthly invoice of our sales-based fees, a
// deposit), its payment terms and credit limit, and is told while it can't start a new paid
// event. The /db/ proxy is faked; migration 0491's tests cover the rules.
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures';

const ORG = '55555555-5555-4555-8555-555555555555';

test('an organiser sees its invoices, terms and credit limit at 360 px', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });
  const asked: string[] = [];
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    const reply = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    switch (url.pathname) {
      case '/db/auth/v1/user':
        return reply({ id: 'u1', factors: [] });
      case '/db/rest/v1/organisation_staff':
        return reply([
          {
            role: 'admin',
            organisations: {
              id: ORG,
              name: 'Coastal Robotics League',
              kind: 'organiser',
              verified_at: '2026-01-01'
            }
          }
        ]);
      case '/db/rest/v1/rpc/my_host_invoices':
        asked.push(route.request().postData() ?? '');
        return reply({
          invoices: [
            {
              number: 'INV-2026-ABCDEF',
              kind: 'sales',
              period: '2026-11-01',
              event: null,
              total_cents: 2900,
              issued_on: '2026-12-01',
              due_on: '2026-12-15',
              status: 'open',
              overdue: true
            },
            {
              number: 'INV-2026-BCDEFG',
              kind: 'deposit',
              period: null,
              event: 'Coastal Final',
              total_cents: 80000,
              issued_on: '2026-11-20',
              due_on: '2026-12-04',
              status: 'paid',
              overdue: false
            }
          ],
          terms_days: 14,
          credit_limit_cents: 500000,
          open_cents: 2900,
          blocked: true
        });
      default:
        return reply(url.pathname.includes('/rpc/') ? null : []);
    }
  });
  await page.goto('/account/');

  const panel = page.locator('.host-invoices');
  await panel.getByText('Invoices from Robots For All').click();
  await expect(panel).toContainText('Days to pay each invoice: 14.');
  await expect(panel).toContainText(/Your credit limit: R\s5\s000[.,]00 \(open now R\s29[.,]00\)/);
  await expect(panel).toContainText('INV-2026-ABCDEF: Our fees on your ticket sales for 2026-11');
  await expect(panel).toContainText(/pay by 2026-12-15\s*· Overdue/);
  await expect(panel).toContainText('Deposit for Coastal Final');
  await expect(panel.getByRole('alert')).toContainText("can't start selling paid tickets");
  expect(asked.some((b) => b.includes(ORG))).toBe(true);

  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
  const axe = await new AxeBuilder({ page }).include('.host-invoices').analyze();
  expect(axe.violations).toEqual([]);
});
