import { expect, test } from '@playwright/test';

// The district's agreement (assessment spec §5.11 step 4, ASM-3b): the principal asks a district
// official; the official answers on the emailed link for every school that asked them.
test.describe('district agreement', () => {
  test('the principal asks the district; the email waits for the provider', async ({ page }) => {
    const org = { id: 'o1', name: 'Sizwe Primary', kind: 'school', verified_at: '2026-11-01' };
    const asked: Record<string, unknown>[] = [];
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
    });
    await page.route('**/db/**', async (route) => {
      const url = new URL(route.request().url());
      const reply = (body: unknown) =>
        route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
      switch (url.pathname) {
        case '/db/rest/v1/adults':
          return reply([{ display_name: 'Mr Nkosi' }]);
        case '/db/rest/v1/organisation_staff':
          return reply([{ role: 'principal', organisations: org }]);
        case '/db/rest/v1/rpc/formal_status':
          return reply([
            {
              active: true,
              formal: true,
              statement_version: '0.3',
              current_version: '0.3',
              needs_acceptance: false,
              accepted_at: '2026-12-05T08:00:00Z',
              accepted_by_code: 'RFS-AAAA-BBBB-C',
              admission_numbers: false,
              ai_moderation: false,
              scans: false,
              withdrawn_at: null,
              i_am_principal: true
            }
          ]);
        case '/db/rest/v1/rpc/district_status':
          return reply(
            asked.length
              ? [
                  {
                    email: 'adviser@district.gov.za',
                    scans: true,
                    created_at: '2026-12-05T08:00:00Z',
                    expires_at: '2099-01-04T08:00:00Z',
                    mailed: false,
                    decision: null,
                    decided_at: null,
                    decided_name: null,
                    ended_at: null,
                    ended_by: null
                  }
                ]
              : []
          );
        case '/db/rest/v1/rpc/request_district_agreement':
          asked.push(route.request().postDataJSON() as Record<string, unknown>);
          return reply('r1');
        default:
          return reply(url.pathname.includes('/rpc/') ? null : []);
      }
    });

    await page.goto('/account/');
    await page.locator('summary', { hasText: 'Formal assessment' }).click();
    await page.getByLabel("The district official's work email").fill('Adviser@district.gov.za');
    await page.getByLabel('Also ask for scanned paper scripts').check();
    const send = page.getByRole('button', { name: 'Send the request' });
    await expect(send).toBeDisabled();
    await page.getByLabel(/Parents are told in the school assessment plan/).check();
    await send.click();
    await expect.poll(() => asked.length).toBe(1);
    expect(asked[0]).toEqual({
      p_org: 'o1',
      p_email: 'Adviser@district.gov.za',
      p_scans: true,
      p_parents_told: true
    });
    await expect(page.getByText(/Asked adviser@district\.gov\.za on 2026-12-05/)).toBeVisible();
    await expect(page.getByText(/The email hasn't gone yet/)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth > 360)).toBe(false);
  });

  test('the official agrees for one school and declines another', async ({ page }) => {
    const decided: Record<string, unknown>[] = [];
    await page.route('**/db/**', async (route) => {
      const url = new URL(route.request().url());
      const reply = (body: unknown) =>
        route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
      const body = route.request().postDataJSON() as Record<string, unknown>;
      if (url.pathname === '/db/rest/v1/rpc/district_view') {
        expect(body).toEqual({ p_token: 'tok123' });
        const agreed = decided.some((d) => d['p_decision'] === 'agree');
        return reply([
          {
            id: 'r2',
            school: 'Mopani Primary',
            emis: '500123457',
            province: 'Limpopo',
            scans: false,
            created_at: '2026-12-05T08:00:00Z',
            expires_at: '2027-01-04T08:00:00Z',
            decision: null,
            decided_at: null,
            decided_name: null
          },
          {
            id: 'r1',
            school: 'Sizwe Primary',
            emis: '500123456',
            province: 'Limpopo',
            scans: true,
            created_at: '2026-12-05T08:00:00Z',
            expires_at: '2027-01-04T08:00:00Z',
            decision: agreed ? 'agreed' : null,
            decided_at: agreed ? '2026-12-06T08:00:00Z' : null,
            decided_name: agreed ? 'N. Mthembu, Subject Adviser' : null
          }
        ]);
      }
      if (url.pathname === '/db/rest/v1/rpc/district_decide') {
        decided.push(body);
        return reply(null);
      }
      return reply(null);
    });

    await page.goto('/district/#tok123');
    await expect(page).toHaveURL(/\/district\/$/);
    await expect(
      page.getByRole('heading', { name: 'Sizwe Primary (EMIS 500123456, Limpopo)' })
    ).toBeVisible();
    await expect(page.getByText(/Also scanned paper scripts/)).toHaveCount(1);
    const agree = page.getByRole('button', { name: 'Agree' });
    await expect(agree.first()).toBeDisabled();
    await page.getByLabel('Your name and title').fill('N. Mthembu, Subject Adviser');
    await agree.nth(1).click();
    await expect.poll(() => decided.length).toBe(1);
    expect(decided[0]).toEqual({
      p_token: 'tok123',
      p_request: 'r1',
      p_decision: 'agree',
      p_name: 'N. Mthembu, Subject Adviser'
    });
    await expect(page.getByText(/Agreed on 2026-12-06 by N\. Mthembu/)).toBeVisible();
    await page.getByRole('button', { name: 'Decline' }).click();
    await expect.poll(() => decided.length).toBe(2);
    expect(decided[1]).toMatchObject({ p_request: 'r2', p_decision: 'decline' });
    expect(await page.evaluate(() => document.documentElement.scrollWidth > 360)).toBe(false);
  });

  test('an expired link says so', async ({ page }) => {
    await page.route('**/db/**', (route) =>
      route.fulfill({ status: 400, contentType: 'application/json', body: '{}' })
    );
    await page.goto('/district/#old');
    await expect(page.getByText(/This link has expired or was replaced/)).toBeVisible();
  });
});
