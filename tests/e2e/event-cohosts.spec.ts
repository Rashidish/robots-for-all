// Event builder EV-62 (EV-l2a; migration 0305): co-hosted events. The lead host makes a one-time
// code and chooses whose branding leads; a partner's organiser joins with the code; each host sees
// only its own teams. The database checks every step (packages/db event-cohosts tests). EV-PAY-c3
// (migration 0479): a co-host's organiser sees its own ticket dashboard and payout statement.
// EV-PAY-c4 (migration 0480): and orders the services it adds, billed to its own organisation.
import AxeBuilder from '@axe-core/playwright';
import type { Page, Route } from '@playwright/test';
import { expect, test } from './fixtures';

const ID = '44444444-4444-4444-8444-444444444444';
const LEAD_ORG = '55555555-5555-4555-8555-555555555555';
const PARTNER_ORG = '66666666-6666-4666-8666-666666666666';

function mock(page: Page, partner = false) {
  const calls: { fn: string; body: Record<string, unknown> }[] = [];
  const cohosts: Record<string, unknown>[] = [
    {
      id: 'h1',
      organisation: PARTNER_ORG,
      name: 'Bolt Club',
      kind: 'club',
      status: 'joined',
      code: null
    }
  ];
  let brand: string | null = null;
  let svcOrder: Record<string, unknown> | null = null;
  void page.route('**/db/**', async (route: Route) => {
    const fn = (route.request().url().split('/').pop() ?? '').split('?')[0] ?? '';
    const body = (route.request().postDataJSON() ?? {}) as Record<string, unknown>;
    calls.push({ fn, body });
    if (fn === 'invite_cohost')
      cohosts.push({
        id: 'h2',
        organisation: null,
        name: null,
        kind: null,
        status: 'invited',
        code: 'BCDFGHJK'
      });
    if (fn === 'set_brand_lead') brand = (body['p_org'] as string | null) ?? null;
    if (fn === 'place_cohost_services_order')
      svcOrder = {
        reference: 'S-2026-BCDFGH',
        package: null,
        lines: [{ id: 'big_screen', cents: 2000, included: false }],
        participants: 0,
        tickets: 0,
        total_cents: 2000,
        method: 'invoice',
        status: 'awaiting_payment',
        sponsor: null,
        host: PARTNER_ORG,
        created_at: '2026-12-26T08:00:00Z',
        paid_at: null
      };
    if (fn === 'cohost_services_menu' || fn === 'place_cohost_services_order') {
      await route.fulfill({
        json:
          fn === 'place_cohost_services_order'
            ? svcOrder
            : {
                priced: true,
                organiser: 'club',
                host: PARTNER_ORG,
                host_name: 'Bolt Club',
                discount_bp: 0,
                sponsor: null,
                monthly: false,
                items: [
                  {
                    id: 'timed_run',
                    kind: 'block',
                    module: null,
                    basis: 'per_event',
                    price_cents: 5000,
                    allowed: false,
                    taken_by: 'Hillside Primary'
                  },
                  {
                    id: 'big_screen',
                    kind: 'service',
                    module: null,
                    basis: 'per_event',
                    price_cents: 2000,
                    allowed: true,
                    taken_by: null
                  }
                ],
                packages: [],
                order: svcOrder
              }
      });
      return;
    }
    const reply =
      fn === 'my_competitions'
        ? [{ id: ID, organisation_id: LEAD_ORG }]
        : fn === 'event_cohosts'
          ? {
              can_edit: !partner,
              lead: 'Hillside Primary',
              brand_lead: brand,
              mine: partner ? [PARTNER_ORG] : [],
              cohosts
            }
          : fn === 'cohost_report'
            ? {
                organisation: 'Hillside Primary',
                teams: [{ name: 'Hillside Hawks', members: 3, entries: 2 }]
              }
            : fn === 'organisation_staff'
              ? [{ organisations: { id: PARTNER_ORG, name: 'Bolt Club', kind: 'club' } }]
              : fn === 'my_cohosted_events'
                ? calls.some((c) => c.fn === 'join_as_cohost')
                  ? [
                      {
                        id: ID,
                        name: 'League Day',
                        organisation: PARTNER_ORG,
                        as: 'Bolt Club',
                        lead: 'Hillside Primary'
                      }
                    ]
                  : []
                : fn === 'join_as_cohost'
                  ? ID
                  : fn === 'cohost_ticket_dashboard'
                    ? {
                        name: 'League Day',
                        host: 'Bolt Club',
                        refund_rule: 'none',
                        refund_days: null,
                        types: [
                          {
                            name: 'Partner walk-in',
                            kind: 'paid',
                            capacity: 50,
                            sold: 12,
                            refunded: 0,
                            sponsored: 0
                          }
                        ],
                        money: {
                          card: 0,
                          link: 0,
                          invoice: 0,
                          cash: 36000,
                          card_machine: 0,
                          refunded: 0,
                          refunds_pending: 0,
                          booking_fees: 0,
                          fees_by_buyer: 0
                        },
                        door_sales: 4,
                        door_seats: 12,
                        passes: 12,
                        arrived: 9,
                        refunds: []
                      }
                    : null;
    await route.fulfill({ json: reply });
  });
  return calls;
}

const signIn = (page: Page) =>
  page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });

const check = async (page: Page) => {
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
};

test('the lead host makes a co-host code, chooses whose branding leads and sees its own teams', async ({
  page
}) => {
  await signIn(page);
  const calls = mock(page);
  await page.goto(`/competitions/cohosts/?c=${ID}`);
  const list = page.getByTestId('cohosts');
  await expect(list).toContainText('Bolt Club');
  await expect(page.getByTestId('host-report')).toContainText('Hillside Hawks');
  expect(calls.find((c) => c.fn === 'cohost_report')?.body).toEqual({
    p_comp: ID,
    p_org: LEAD_ORG
  });
  await page.getByRole('button', { name: 'Make a co-host code' }).click();
  await expect(page.getByRole('status')).toContainText('Code made');
  await expect(list).toContainText('BCDFGHJK');
  await page.getByLabel('Host shown first').selectOption({ label: 'Bolt Club' });
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('status')).toContainText('Branding saved');
  expect(calls.find((c) => c.fn === 'set_brand_lead')?.body).toEqual({
    p_comp: ID,
    p_org: PARTNER_ORG
  });
  await check(page);
});

test("a partner's organiser joins with the code and sees the event listed", async ({ page }) => {
  await signIn(page);
  const calls = mock(page);
  await page.goto('/competitions/cohosts/');
  await page.getByLabel('Co-host code').fill('short');
  await page.getByRole('button', { name: 'Join', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('8-letter code');
  await page.getByLabel('Co-host code').fill('bcdfghjk');
  await page.getByRole('button', { name: 'Join', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Joined');
  expect(calls.find((c) => c.fn === 'join_as_cohost')?.body).toEqual({
    p_code: 'BCDFGHJK',
    p_org: PARTNER_ORG
  });
  await expect(page.getByTestId('cohosted')).toContainText('League Day');
  await check(page);
});

test("a co-host's organiser sees only its own ticket sales", async ({ page }) => {
  await signIn(page);
  const calls = mock(page, true);
  await page.goto(`/competitions/cohosts/?c=${ID}`);
  const sales = page.getByTestId('host-sales');
  await expect(sales).toContainText('Your ticket sales: Bolt Club');
  // The refund rule is the lead host's: not offered here.
  await expect(sales.getByRole('button', { name: 'Save the refund rule' })).toHaveCount(0);
  await sales.getByRole('button', { name: 'Show the dashboard' }).click();
  await expect(sales.getByTestId('ticket-dashboard')).toContainText('Partner walk-in');
  await expect(sales.getByTestId('ticket-dashboard-host')).toContainText('Bolt Club');
  expect(calls.find((c) => c.fn === 'cohost_ticket_dashboard')?.body).toEqual({
    p_comp: ID,
    p_org: PARTNER_ORG
  });
  expect(calls.some((c) => c.fn === 'event_ticket_dashboard')).toBe(false);
  await check(page);
});

test("a co-host's organiser orders the services it adds, on its own invoice", async ({ page }) => {
  await signIn(page);
  const calls = mock(page, true);
  await page.goto(`/competitions/cohosts/?c=${ID}`);
  const svc = page.getByTestId('cohost-services');
  // The lead host's item is shown as theirs and can't be chosen.
  await expect(svc).toContainText('Ordered by Hillside Primary');
  await expect(svc.getByRole('checkbox', { name: /Timed runs/ })).toBeDisabled();
  await svc.getByRole('checkbox', { name: /Big screen/ }).check();
  await expect(svc).toContainText(/R\s?20[.,]00/);
  await svc.getByRole('button', { name: 'Order the services' }).click();
  await expect(svc.getByRole('status')).toBeVisible();
  await expect(svc).toContainText('S-2026-BCDFGH');
  expect(calls.find((c) => c.fn === 'place_cohost_services_order')?.body).toEqual({
    p_comp: ID,
    p_org: PARTNER_ORG,
    p: { items: ['big_screen'], package: null, participants: 0, tickets: 0 },
    p_method: 'invoice'
  });
  await check(page);
});
