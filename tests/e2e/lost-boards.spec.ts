// Lost boards (electronics lab EL-l1, migration 0337): a school's admin sees its boards by code and
// reports one lost, stolen or broken; a reported board seen again shows the month only. A person
// reports a board of their own by its code. Hidden while the board register is closed.
import { expect, type Page, test } from './fixtures';

async function signedIn(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });
}

type Call = { fn: string; body: unknown };

async function school(page: Page, open: boolean, calls: Call[]) {
  let report: { reason: string; on: string } | null = null;
  let mine: unknown[] = [];
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    const reply = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    const rpc = /^\/db\/rest\/v1\/rpc\/(\w+)$/.exec(url.pathname)?.[1];
    const body = rpc ? (route.request().postDataJSON() as Record<string, unknown>) : {};
    if (rpc) calls.push({ fn: rpc, body });
    switch (url.pathname) {
      case '/db/rest/v1/adults':
        return reply([{ display_name: 'Mrs Dlamini' }]);
      case '/db/rest/v1/organisation_staff':
        return reply([
          {
            role: 'admin',
            organisations: {
              id: 'o1',
              name: 'Sizwe Primary',
              kind: 'school',
              verified_at: '2026-11-25'
            }
          }
        ]);
      case '/db/rest/v1/rpc/board_register_open':
        return reply(open);
      case '/db/rest/v1/rpc/report_org_board':
        report = { reason: String(body.p_reason), on: '2026-12-10' };
        return reply(false);
      case '/db/rest/v1/rpc/update_org_board_report':
        if (body.p_back === true) report = null;
        return reply(null);
      case '/db/rest/v1/rpc/report_board_by_code':
        if (body.p_code !== 'B-7KQ2MX') {
          return route.fulfill({
            status: 400,
            contentType: 'application/json',
            body: JSON.stringify({ message: 'no board with that code' })
          });
        }
        mine = [
          {
            id: 'r9',
            code: 'B-7KQ2MX',
            model: 'pico',
            reason: body.p_reason,
            reported_on: '2026-12-10',
            expires_on: '2027-12-10',
            held: false,
            seen_again: '2026-12'
          }
        ];
        return reply(false);
      case '/db/rest/v1/rpc/my_board_reports':
        return reply(mine);
      case '/db/rest/v1/rpc/org_boards':
        return reply([
          {
            id: 'b1',
            code: 'B-3FA9C2',
            model: 'microbit',
            first_seen: '2026-11-02',
            last_seen: '2026-12-09',
            reason: report?.reason ?? null,
            reported_on: report?.on ?? null,
            expires_on: report ? '2027-12-10' : null,
            held: false,
            seen_again: report ? '2026-12' : null
          }
        ]);
      default:
        return reply(rpc ? null : []);
    }
  });
}

test("a school's admin reports a board stolen and sees the month it was seen again", async ({
  page
}) => {
  await signedIn(page);
  const calls: Call[] = [];
  await school(page, true, calls);
  await page.goto('/account/');
  const panel = page.getByTestId('org-boards');
  await panel.locator('summary').click();
  await expect(panel.getByText('B-3FA9C2')).toBeVisible();
  await expect(panel.getByText('micro:bit V2')).toBeVisible();
  await panel.getByRole('button', { name: 'Mark lost or stolen' }).click();
  await panel.getByRole('button', { name: 'Stolen' }).click();
  await expect(panel.getByText('Reported stolen on 2026-12-10')).toBeVisible();
  await expect(panel.getByText('The report ends on 2027-12-10')).toBeVisible();
  await expect(panel.getByText('Seen again in 2026-12')).toBeVisible();
  expect(calls).toContainEqual({
    fn: 'report_org_board',
    body: { p_org: 'o1', p_board: 'b1', p_reason: 'stolen' }
  });
  await panel.getByRole('button', { name: 'Keep the report for 12 more months' }).click();
  expect(calls).toContainEqual({
    fn: 'update_org_board_report',
    body: { p_org: 'o1', p_board: 'b1', p_back: false }
  });
  await panel.getByRole('button', { name: "It's back" }).click();
  await expect(panel.getByText(/Reported stolen/)).toHaveCount(0);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > 360);
  expect(overflow).toBe(false);
});

test('a person reports a board of their own by its code', async ({ page }) => {
  await signedIn(page);
  const calls: Call[] = [];
  await school(page, true, calls);
  await page.goto('/account/');
  const panel = page.getByTestId('my-boards');
  await panel.locator('summary').click();
  await expect(panel.getByText("You haven't reported a board.")).toBeVisible();
  await panel.getByLabel('Board code').fill('B-222222');
  await panel.getByRole('button', { name: 'Report it' }).click();
  await expect(panel.getByRole('alert')).toHaveText(
    "There's no board of yours with that code. Check the code and try again."
  );
  await panel.getByLabel('Board code').fill('B-7KQ2MX');
  await panel.getByLabel('What happened to it?').selectOption('lost');
  await panel.getByRole('button', { name: 'Report it' }).click();
  await expect(panel.getByText('Reported lost on 2026-12-10')).toBeVisible();
  await expect(panel.getByText('Seen again in 2026-12')).toBeVisible();
  await expect(panel.getByText('Raspberry Pi Pico')).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > 360);
  expect(overflow).toBe(false);
});

test('the panel is hidden while the board register is closed', async ({ page }) => {
  await signedIn(page);
  const calls: Call[] = [];
  await school(page, false, calls);
  await page.goto('/account/');
  await expect(page.getByText('Sizwe Primary').first()).toBeVisible();
  await expect.poll(() => calls.some((c) => c.fn === 'board_register_open')).toBe(true);
  await expect(page.getByTestId('org-boards')).toHaveCount(0);
  await expect(page.getByTestId('my-boards')).toHaveCount(0);
  expect(calls.some((c) => c.fn === 'org_boards' || c.fn === 'my_board_reports')).toBe(false);
});
