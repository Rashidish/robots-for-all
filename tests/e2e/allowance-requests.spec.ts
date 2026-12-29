// Allowances AL-c (docs/specs/allowances.md AL-10): a teacher whose school's free class is in
// use sees it in plain words under the form, with Ask a sponsor (and Upgrade for the admin), and
// each records a request. No price is shown.
import { expect, type Page, test } from './fixtures';

type Call = { fn: string; body: unknown };
const FULL =
  "your school or club's allowance is 1 teacher: ask your admin about more, or ask a sponsor";

async function school(page: Page, role: 'admin' | 'teacher', already = false) {
  await page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });
  const calls: Call[] = [];
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    const reply = (body: unknown, status = 200) =>
      route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    const rpc = /^\/db\/rest\/v1\/rpc\/(\w+)$/.exec(url.pathname)?.[1];
    if (rpc) calls.push({ fn: rpc, body: route.request().postDataJSON() });
    if (rpc === 'create_class') return reply({ code: '54000', message: FULL }, 400);
    if (rpc === 'request_allowance')
      return reply([{ id: 'r1', asked_at: '2026-12-29T08:00:00Z', already }]);
    switch (url.pathname) {
      case '/db/rest/v1/adults':
        return reply([{ display_name: 'Ms Dlamini' }]);
      case '/db/rest/v1/organisation_staff':
        return reply([
          {
            role,
            organisations: {
              id: 'o1',
              name: 'Sizwe Primary',
              kind: 'school',
              verified_at: '2026-11-25'
            }
          }
        ]);
      default:
        return reply(rpc ? null : []);
    }
  });
  return calls;
}

async function makeClass(page: Page) {
  await page.goto('/account/');
  await page.getByLabel('Class name (for example Grade 4B Robotics)').fill('Grade 4B');
  await page.getByRole('button', { name: 'Make the class' }).click();
}

test('a teacher at the allowance asks a sponsor; only the admin can upgrade', async ({ page }) => {
  const calls = await school(page, 'teacher');
  await makeClass(page);
  const box = page.locator('[data-allowance="accounts.teachers_per_organisation"]');
  await expect(box).toContainText("Teachers your school or club's free allowance covers: 1");
  await expect(box).not.toContainText('ask your admin about more');
  await expect(box.getByRole('button', { name: 'Upgrade' })).toHaveCount(0);
  await expect(box).toContainText('Your admin can upgrade.');
  await expect(box).not.toContainText(/R\s?\d/);
  await box.getByRole('button', { name: 'Ask a sponsor' }).click();
  await expect(box).toContainText('Robots For All will look for a sponsor');
  expect(calls).toContainEqual({
    fn: 'request_allowance',
    body: { p_org: 'o1', p_kind: 'sponsor', p_allowance: 'accounts.teachers_per_organisation' }
  });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > 360);
  expect(overflow).toBe(false);
});

test('the admin upgrades; asked already, the page says when', async ({ page }) => {
  const calls = await school(page, 'admin', true);
  await makeClass(page);
  const box = page.locator('[data-allowance="accounts.teachers_per_organisation"]');
  await box.getByRole('button', { name: 'Upgrade' }).click();
  await expect(box).toContainText(/Already asked on (29 December|December 29)/);
  expect(calls.filter((c) => c.fn === 'request_allowance')).toEqual([
    {
      fn: 'request_allowance',
      body: { p_org: 'o1', p_kind: 'upgrade', p_allowance: 'accounts.teachers_per_organisation' }
    }
  ]);
});
