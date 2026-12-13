// Modules inside the organisation (modules spec MOD-10 to MOD-13, MOD-d2): the school's admin sees
// its modules, switches one back on for a class, and asks for one that isn't included; a teacher
// switches a module off for their own class.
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

test('the admin manages modules and a teacher switches one off for the class', async ({ page }) => {
  await signedIn(page);
  const calls: Call[] = [];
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
              verified_at: '2026-11-25',
              build_together_off: false
            }
          }
        ]);
      case '/db/rest/v1/classes':
        return reply([
          {
            id: 'c1',
            organisation_id: 'o1',
            name: 'Grade 4B',
            grade_band: '3-4',
            language: 'en',
            class_code: 'BCDFGH',
            enrol_token: 'f'.repeat(32)
          }
        ]);
      case '/db/rest/v1/rpc/org_modules':
        return reply([
          {
            id: 'build_together',
            grp: 'together',
            kind: 'addon',
            granted: true,
            stopped_by: null,
            teachers_may: true,
            units: [{ kind: 'class', id: 'c1', by_teacher: false }],
            request: null
          },
          {
            id: 'price_list',
            grp: 'parts',
            kind: 'addon',
            granted: false,
            stopped_by: 'kind',
            teachers_may: true,
            units: [],
            request: null
          }
        ]);
      case '/db/rest/v1/rpc/org_module_units':
        return reply([{ unit_kind: 'class', id: 'c1', name: 'Grade 4B' }]);
      case '/db/rest/v1/rpc/class_modules':
        return reply([
          {
            id: 'submissions',
            grp: 'teaching',
            kind: 'addon',
            on_here: true,
            off_by: null,
            may_switch: true
          },
          {
            id: 'price_list',
            grp: 'parts',
            kind: 'addon',
            on_here: false,
            off_by: 'organisation',
            may_switch: false
          }
        ]);
      default:
        return reply(rpc ? null : []);
    }
  });

  await page.goto('/account/');
  await page.locator('details.modules summary').click();
  const panel = page.locator('details.modules');
  await expect(panel.getByText('Off for the class Grade 4B')).toBeVisible();
  await panel.getByRole('button', { name: 'Switch back on' }).click();
  await expect
    .poll(() => calls.find((c) => c.fn === 'set_module_unit'))
    .toEqual({
      fn: 'set_module_unit',
      body: { p_org: 'o1', p_module: 'build_together', p_kind: 'class', p_unit: 'c1', p_off: false }
    });

  await expect(panel.getByText('Not included')).toBeVisible();
  await panel.getByRole('button', { name: 'Ask for it' }).click();
  await panel.getByLabel('What would you use it for? (optional)').fill('Our kit evening');
  await panel.getByRole('button', { name: 'Send the request' }).click();
  await expect(panel.getByText('Your request is sent.')).toBeVisible();
  expect(calls).toContainEqual({
    fn: 'request_module',
    body: { p_org: 'o1', p_module: 'price_list', p_note: 'Our kit evening' }
  });

  await page.locator('summary', { hasText: 'Grade 4B' }).click();
  await page.locator('details.class-modules summary').click();
  const cls = page.locator('details.class-modules');
  await expect(cls.getByText('Handing in work')).toBeVisible();
  await expect(cls.getByText('Price list')).toHaveCount(0);
  await cls.getByRole('button', { name: 'Switch off for this class' }).click();
  await expect
    .poll(() => calls.find((c) => c.fn === 'set_class_module'))
    .toEqual({
      fn: 'set_class_module',
      body: { p_class: 'c1', p_module: 'submissions', p_off: true }
    });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > 360);
  expect(overflow).toBe(false);
});
