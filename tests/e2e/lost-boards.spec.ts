// Lost boards (electronics lab EL-k2b1, migration 0220): a school's admin sees its boards by a
// short label and marks one lost; a lost board seen again shows the date only. Hidden while the
// board register is closed.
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
  let lost: string | null = null;
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    const reply = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    const rpc = /^\/db\/rest\/v1\/rpc\/(\w+)$/.exec(url.pathname)?.[1];
    if (rpc) calls.push({ fn: rpc, body: route.request().postDataJSON() });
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
      case '/db/rest/v1/rpc/set_board_lost':
        lost = (route.request().postDataJSON() as { p_lost: boolean }).p_lost ? '2026-12-10' : null;
        return reply(null);
      case '/db/rest/v1/rpc/org_boards':
        return reply([
          {
            id: 'b1',
            label: '3FA9C2',
            model: 'microbit',
            first_seen: '2026-11-02',
            last_seen: '2026-12-09',
            lost_at: lost,
            seen_after_lost: lost ? '2026-12-14' : null
          }
        ]);
      default:
        return reply(rpc ? null : []);
    }
  });
}

test("a school's admin marks a board lost and sees the date it was seen again", async ({
  page
}) => {
  await signedIn(page);
  const calls: Call[] = [];
  await school(page, true, calls);
  await page.goto('/account/');
  const panel = page.getByTestId('org-boards');
  await panel.locator('summary').click();
  await expect(panel.getByText('3FA9C2')).toBeVisible();
  await expect(panel.getByText('micro:bit V2')).toBeVisible();
  await panel.getByRole('button', { name: 'Mark lost or stolen' }).click();
  await expect(panel.getByText('Lost since 2026-12-10')).toBeVisible();
  await expect(panel.getByText('Seen again on 2026-12-14')).toBeVisible();
  expect(calls).toContainEqual({
    fn: 'set_board_lost',
    body: { p_org: 'o1', p_board: 'b1', p_lost: true }
  });
  await panel.getByRole('button', { name: 'Found it' }).click();
  await expect(panel.getByText(/Lost since/)).toHaveCount(0);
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
  expect(calls.some((c) => c.fn === 'org_boards')).toBe(false);
});
