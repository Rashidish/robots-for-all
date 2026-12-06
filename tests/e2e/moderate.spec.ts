import { expect, test } from '@playwright/test';

// Moderators outside the school (assessment ASM-6c2; FR-Q3, FR-Q5): the school's DH makes an
// expiring link; the district moderator opens it, sees learners by Learner ID only with their
// work, marks a sample in their own layer and signs a report.
// The link's secret part in these tests (not a real secret).
const LINK = 'tok-0123456789abcdefghij';

test.describe('moderator links', () => {
  test('the DH makes a link for signed-off tasks, shown once', async ({ page }) => {
    const org = { id: 'o1', name: 'Sizwe Primary', kind: 'school', verified_at: '2026-11-01' };
    const made: Record<string, unknown>[] = [];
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
        case '/db/rest/v1/organisation_staff':
          return reply([{ role: 'dh', organisations: org }]);
        case '/db/rest/v1/rpc/formal_status':
          return reply([{ active: true, current_version: '0.3', i_am_principal: false }]);
        case '/db/rest/v1/rpc/school_signoffs':
          return reply([
            {
              allocation_id: 'a1',
              class_name: 'Grade 5A',
              title: 'Crank rhino build',
              given: 2,
              marked: 2,
              signed_at: '2027-02-12T08:00:00Z',
              signed_staff: 'RFS-AB12-CD34-E',
              moderation: 'done',
              may_moderate: true
            }
          ]);
        case '/db/rest/v1/rpc/legal_switch_on':
          return reply(true);
        case '/db/rest/v1/rpc/school_moderator_links':
          return reply(
            made.length
              ? [
                  {
                    id: 'k1',
                    layer: 'district',
                    tasks: 1,
                    note: 'Cluster B',
                    staff_code: 'RFS-AB12-CD34-E',
                    created_at: '2027-02-13T08:00:00Z',
                    expires_at: '2027-02-27T08:00:00Z',
                    revoked_at: null,
                    last_opened_at: null,
                    signed: 0
                  }
                ]
              : []
          );
        case '/db/rest/v1/rpc/create_moderator_link':
          made.push(route.request().postDataJSON() as Record<string, unknown>);
          return reply('secret-token-0123456789abcdef');
        default:
          return reply(url.pathname.includes('/rpc/') ? null : []);
      }
    });
    await page.goto('/account/');
    await page.locator('summary', { hasText: 'Sign off marks' }).click();
    await page.locator('summary', { hasText: 'Moderators outside the school' }).click();
    await page.getByLabel('Who moderates').selectOption({ label: 'District moderation' });
    await page.getByLabel('Grade 5A · Crank rhino build').check();
    await page.getByLabel('Note for your records (optional)').fill('Cluster B');
    await page.getByRole('button', { name: 'Make the link' }).click();
    await expect.poll(() => made.length).toBe(1);
    expect(made[0]).toEqual({
      p_org: 'o1',
      p_layer: 'district',
      p_allocations: ['a1'],
      p_days: 14,
      p_note: 'Cluster B'
    });
    await expect(page.getByText(/\/moderate\/#secret-token-0123456789abcdef/)).toBeVisible();
    await expect(
      page.getByText(/1 task\(s\) · until 2027-02-27 · 0 report\(s\) signed/)
    ).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth > 360)).toBe(false);
  });

  test('the moderator sees Learner IDs and work, marks a sample and signs', async ({ page }) => {
    const calls: { fn: string; body: Record<string, unknown> }[] = [];
    const filesAsked: unknown[] = [];
    await page.route('**/files/moderation-links', async (route) => {
      filesAsked.push(route.request().postDataJSON());
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ links: {}, expires: 0 })
      });
    });
    await page.route('**/db/**', async (route) => {
      const url = new URL(route.request().url());
      const fn = url.pathname.replace('/db/rest/v1/rpc/', '');
      const body = route.request().postDataJSON() as Record<string, unknown>;
      const reply = (b: unknown) =>
        route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b) });
      if (fn !== 'moderation_pack') calls.push({ fn, body });
      const signed = calls.some((c) => c.fn === 'link_sign_moderation');
      const mark = calls.find((c) => c.fn === 'link_moderation_mark')?.body;
      if (fn === 'moderation_pack')
        return reply({
          school: 'Sizwe Primary',
          emis: '500123456',
          layer: 'district',
          expires_at: '2027-02-27T08:00:00Z',
          tasks: [
            {
              allocation_id: 'a1',
              title: 'Crank rhino build',
              marks: 20,
              grade: 5,
              learners: [
                {
                  learner_code: 'RFA-AB12-CD30-E',
                  status: 'marked',
                  percent: 80,
                  feedback: 'Good build.',
                  items: [
                    {
                      type: 'notes',
                      body: 'The head nods when I turn it.',
                      sheet_code: null,
                      runs: null,
                      object_key: null,
                      description: null
                    },
                    {
                      type: 'photo',
                      body: null,
                      sheet_code: null,
                      runs: null,
                      object_key: 'sub/x/y',
                      description: 'The rhino'
                    }
                  ]
                }
              ],
              school_moderation: {
                outcome: 'accept',
                report: 'Well marked against the memo.',
                staff_code: 'RFS-AB12-CD34-E',
                signed_at: '2027-02-11T08:00:00Z',
                sample: [{ learner_code: 'RFA-AB12-CD30-E', moderated: 78, note: null }]
              },
              this_layer: mark
                ? {
                    outcome: signed ? 'accept' : null,
                    report: signed ? 'Marking is consistent.' : null,
                    signed_at: signed ? '2027-02-14T08:00:00Z' : null,
                    signer_name: signed ? 'Z Nkosi' : null,
                    marks: { 'RFA-AB12-CD30-E': { moderated: mark['p_percent'], note: null } }
                  }
                : null
            }
          ]
        });
      return reply(null);
    });

    await page.goto(`/moderate/#${LINK}`);
    await expect(page).toHaveURL(/\/moderate\/$/);
    await expect(page.getByText('Sizwe Primary · 500123456 · District moderation')).toBeVisible();
    await expect(page.getByText('The head nods when I turn it.')).toBeVisible();
    await expect(page.locator('.rows li').first()).toContainText(
      'RFA-AB12-CD30-E · School: 80% · school moderator: 78%'
    );
    expect(filesAsked).toEqual([{ link: LINK, keys: ['sub/x/y'] }]);
    await page.getByLabel('Your mark (%)').fill('75');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Your mark: 75%')).toBeVisible();
    expect(calls[0]).toEqual({
      fn: 'link_moderation_mark',
      body: {
        p_token: LINK,
        p_allocation: 'a1',
        p_learner_code: 'RFA-AB12-CD30-E',
        p_percent: 75,
        p_note: ''
      }
    });
    await page
      .getByLabel('Report with developmental feedback for the school')
      .fill('Marking is consistent.');
    await page.getByLabel('Your name').fill('Z Nkosi');
    await page.getByLabel(/Your title/).fill('Subject adviser');
    await page.getByRole('button', { name: 'Sign the report' }).click();
    await expect(page.getByText('Signed on 2027-02-14 by Z Nkosi')).toBeVisible();
    expect(calls[1]?.body).toMatchObject({
      p_outcome: 'accept',
      p_name: 'Z Nkosi',
      p_title: 'Subject adviser'
    });
    await expect(page.getByRole('button', { name: 'Print the pack' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth > 360)).toBe(false);
    // Paper use PU-1: the pack's print is counted anonymously, with its estimated sheets.
    await page.evaluate(() => {
      window.print = () => undefined;
    });
    await page.getByRole('button', { name: 'Print the pack' }).click();
    await expect.poll(() => calls.filter((c) => c.fn === 'count_prints').length).toBe(1);
    const counted = calls.find((c) => c.fn === 'count_prints')?.body;
    expect(counted).toMatchObject({
      p_events: [{ item: 'moderation-pack', kind: 'moderation_pack', copies: 1 }]
    });
    expect(JSON.stringify(counted)).not.toMatch(/Nkosi|Sizwe/);
  });

  test('an expired link says so', async ({ page }) => {
    await page.route('**/db/**', (route) =>
      route.fulfill({ status: 400, contentType: 'application/json', body: '{}' })
    );
    await page.goto('/moderate/#old-0123456789abcdefghij');
    await expect(page.getByText(/This link has expired, was revoked/)).toBeVisible();
  });
});
