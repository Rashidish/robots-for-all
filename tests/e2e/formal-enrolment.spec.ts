import { expect, test } from '@playwright/test';

// Formal assessment enrolment (assessment spec §5.11, ASM-3a): the principal reads the statement,
// accepts it and chooses admission numbers; the opt-in record shows who did what.
test.describe('formal assessment enrolment', () => {
  test('the statement page shows its version and the four choices', async ({ page }) => {
    await page.goto('/school-statement/');
    await expect(
      page.getByRole('heading', { name: 'How Robots For All supports DBE assessment requirements' })
    ).toBeVisible();
    await expect(page.getByText(/Statement version 0\.3/)).toBeVisible();
    await expect(page.getByRole('heading', { name: '7. Your choices at enrolment' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth > 360)).toBe(false);
  });

  test('a principal accepts the statement, then withdraws', async ({ page }) => {
    const org = { id: 'o1', name: 'Sizwe Primary', kind: 'school', verified_at: '2026-11-01' };
    const calls: { fn: string; body: Record<string, unknown> }[] = [];
    let status: Record<string, unknown> = {
      active: false,
      formal: false,
      statement_version: null,
      current_version: '0.3',
      needs_acceptance: false,
      accepted_at: null,
      accepted_by_code: null,
      admission_numbers: false,
      withdrawn_at: null,
      i_am_principal: true
    };
    const log: Record<string, unknown>[] = [];
    await page.addInitScript(() => {
      localStorage.setItem(
        'rfa-session',
        JSON.stringify({
          accessToken: 'a1',
          refreshToken: 'r1',
          expiresAt: 4102444800,
          userId: 'u1'
        })
      );
      window.confirm = () => true;
    });
    await page.route('**/db/**', async (route) => {
      const url = new URL(route.request().url());
      const reply = (body: unknown) =>
        route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
      const fn = url.pathname.replace('/db/rest/v1/rpc/', '');
      switch (url.pathname) {
        case '/db/rest/v1/adults':
          return reply([{ display_name: 'Mr Nkosi' }]);
        case '/db/rest/v1/organisation_staff':
          return reply([{ role: 'principal', organisations: org }]);
        case '/db/rest/v1/rpc/formal_status':
          return reply([status]);
        case '/db/rest/v1/rpc/formal_log':
          return reply(log);
        case '/db/rest/v1/rpc/accept_formal':
        case '/db/rest/v1/rpc/withdraw_formal': {
          const body = route.request().postDataJSON() as Record<string, unknown>;
          calls.push({ fn, body });
          if (fn === 'accept_formal') {
            status = {
              ...status,
              active: true,
              formal: true,
              statement_version: '0.3',
              accepted_at: '2026-12-05T08:00:00Z',
              accepted_by_code: 'ST-ABCD-EFGH',
              admission_numbers: body['p_admission_numbers'],
              withdrawn_at: null
            };
            log.unshift({
              at: '2026-12-05T08:00:00Z',
              staff_code: 'ST-ABCD-EFGH',
              change: 'accepted',
              statement_version: '0.3'
            });
          } else {
            status = {
              ...status,
              active: false,
              formal: false,
              admission_numbers: false,
              withdrawn_at: '2026-12-06T08:00:00Z'
            };
            log.unshift({
              at: '2026-12-06T08:00:00Z',
              staff_code: 'ST-ABCD-EFGH',
              change: 'withdrawn',
              statement_version: '0.3'
            });
          }
          return reply(null);
        }
        default:
          return reply(url.pathname.includes('/rpc/') ? null : []);
      }
    });

    await page.goto('/account/');
    await page.locator('summary', { hasText: 'Formal assessment' }).click();
    await expect(page.getByText('Not enrolled for formal assessment.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Read the statement' })).toHaveAttribute(
      'href',
      '/school-statement/'
    );
    const accept = page.getByRole('button', { name: 'Accept and enrol' });
    await expect(accept).toBeDisabled();
    await page.getByLabel(/I have read the statement \(version 0\.3\)/).check();
    await page.getByLabel('Store admission numbers for the SA-SAMS capture sheet').check();
    await accept.click();
    await expect.poll(() => calls.length).toBe(1);
    expect(calls[0]).toEqual({
      fn: 'accept_formal',
      body: { p_org: 'o1', p_version: '0.3', p_admission_numbers: true }
    });
    await expect(
      page.getByText(
        /Enrolled for formal assessment \(statement 0\.3, accepted 2026-12-05 by ST-ABCD-EFGH\)/
      )
    ).toBeVisible();
    await expect(
      page.getByText('Admission numbers are stored for the SA-SAMS sheet.')
    ).toBeVisible();
    await expect(page.getByText(/Accepted statement 0\.3/)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth > 360)).toBe(false);

    await page.getByRole('button', { name: 'Withdraw from formal assessment' }).click();
    await expect.poll(() => calls.length).toBe(2);
    expect(calls[1]).toEqual({ fn: 'withdraw_formal', body: { p_org: 'o1' } });
    await expect(page.getByText('Withdrawn on 2026-12-06.')).toBeVisible();
  });
});
