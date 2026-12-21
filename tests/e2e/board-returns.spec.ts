// Returning a lost board (electronics lab EL-l2, migration 0338): the finder's admin sees only that
// a board is listed as lost and may ask to return it; the owner answers yes or no without a reason;
// email addresses show only once both shared them, otherwise Robots For All arranges it.
import { expect, type Page, test } from './fixtures';

type Call = { fn: string; body: Record<string, unknown> };

async function signedIn(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });
}

/** One organisation whose admin both found a board (b1) and lost one (b2). */
async function club(page: Page, calls: Call[]) {
  let finding: string | null = null;
  let returnStatus: string | null = 'asked';
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    const reply = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    const rpc = /^\/db\/rest\/v1\/rpc\/(\w+)$/.exec(url.pathname)?.[1];
    const body = rpc ? (route.request().postDataJSON() as Record<string, unknown>) : {};
    if (rpc) calls.push({ fn: rpc, body });
    switch (url.pathname) {
      case '/db/rest/v1/adults':
        return reply([{ display_name: 'Mr Nkosi' }]);
      case '/db/rest/v1/organisation_staff':
        return reply([
          {
            role: 'admin',
            organisations: {
              id: 'o2',
              name: 'Bright Sparks',
              kind: 'club',
              verified_at: '2026-11-25'
            }
          }
        ]);
      case '/db/rest/v1/rpc/board_register_open':
        return reply(true);
      case '/db/rest/v1/rpc/ask_board_return':
        finding = 'asked';
        return reply(null);
      case '/db/rest/v1/rpc/withdraw_board_return':
        finding = null;
        return reply(null);
      case '/db/rest/v1/rpc/answer_board_return':
        returnStatus = body.p_yes ? (body.p_share ? 'contacts' : 'courier') : 'declined';
        return reply(returnStatus);
      case '/db/rest/v1/rpc/board_return_contact':
        return reply([{ name: 'Mrs Dlamini', email: 'office@example.org' }]);
      case '/db/rest/v1/rpc/org_boards':
        return reply([
          {
            id: 'b1',
            code: 'B-3FA9C2',
            model: 'microbit',
            first_seen: '2026-12-15',
            last_seen: '2026-12-18',
            reason: null,
            reported_on: null,
            expires_on: null,
            held: null,
            seen_again: null,
            lost_elsewhere: true,
            finding,
            return_id: null,
            return_status: null
          },
          {
            id: 'b2',
            code: 'B-7KQ2MX',
            model: 'pico',
            first_seen: '2026-10-01',
            last_seen: '2026-11-20',
            reason: 'lost',
            reported_on: '2026-11-21',
            expires_on: '2027-11-21',
            held: false,
            seen_again: '2026-12',
            lost_elsewhere: false,
            finding: null,
            return_id: 'x1',
            return_status: returnStatus
          }
        ]);
      default:
        return reply(rpc ? null : []);
    }
  });
}

test('the finder sees only that a board is lost, asks to return it, and can withdraw', async ({
  page
}) => {
  await signedIn(page);
  const calls: Call[] = [];
  await club(page, calls);
  await page.goto('/account/');
  // Shown once: the list opens by itself for a newly found board.
  const finder = page.getByTestId('board-return-finder');
  await expect(finder).toBeVisible();
  await expect(finder).toContainText('This board is listed as lost by its owner.');
  // Someone else's lost board can't be reported again from here.
  await expect(
    page.getByTestId('org-boards').getByRole('button', { name: 'Mark lost or stolen' })
  ).toHaveCount(0);
  await finder.getByLabel(/Share my email address/).uncheck();
  await finder.getByRole('button', { name: 'Return it' }).click();
  await expect
    .poll(() => calls)
    .toContainEqual({
      fn: 'ask_board_return',
      body: { p_org: 'o2', p_board: 'b1', p_share: false }
    });
  await expect(finder).toContainText("We've asked the owner.");
  await finder.getByRole('button', { name: 'Withdraw' }).click();
  await expect(finder.getByRole('button', { name: 'Return it' })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > 360);
  expect(overflow).toBe(false);

  // Seen once: the next visit leaves the list closed.
  await page.reload();
  await expect(page.getByTestId('org-boards').locator('summary')).toBeVisible();
  await expect(page.getByTestId('board-return-finder')).toBeHidden();
});

test('the owner says yes and shares, and sees the other email address', async ({ page }) => {
  await signedIn(page);
  const calls: Call[] = [];
  await club(page, calls);
  await page.goto('/account/');
  const owner = page.getByTestId('board-return-owner');
  await expect(owner).toContainText('Someone has this board');
  await owner.getByRole('button', { name: "Yes, I'd like it back" }).click();
  await expect
    .poll(() => calls)
    .toContainEqual({
      fn: 'answer_board_return',
      body: { p_return: 'x1', p_yes: true, p_share: true }
    });
  await owner.getByRole('button', { name: 'Show their email address' }).click();
  await expect(owner.getByTestId('board-return-contact')).toHaveText(
    'Mrs Dlamini: office@example.org'
  );
});

test('the owner says no without a reason', async ({ page }) => {
  await signedIn(page);
  const calls: Call[] = [];
  await club(page, calls);
  await page.goto('/account/');
  const owner = page.getByTestId('board-return-owner');
  await owner.getByRole('button', { name: 'No, thanks' }).click();
  await expect
    .poll(() => calls)
    .toContainEqual({
      fn: 'answer_board_return',
      body: { p_return: 'x1', p_yes: false, p_share: false }
    });
  await expect(owner).toContainText('You said no to this return.');
});
