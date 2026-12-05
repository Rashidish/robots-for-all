// The weekly question for parents in the teacher's class panel (parent engagement PE-6): the
// teacher sees this week's question before it goes, switches the week off, sees counts and Help.
import { expect, test } from './fixtures';

test('a teacher sees the week’s question, switches the week off and sees who asked for help', async ({
  page
}) => {
  const saved: Record<string, unknown>[] = [];
  let off = false;
  await page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    const reply = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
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
      case '/db/rest/v1/rpc/class_home_week':
        return reply({
          week: '2027-W02',
          lesson: null,
          off,
          school_off: false,
          recent_lesson: 'p1-crank-01',
          last_lesson: 'p1-crank-01',
          sent: 4,
          replies: { did_it: 2, not_yet: 1, help: 1 },
          help: [{ nickname: 'Bee', lesson: 'p1-crank-01', at: '2027-01-16T16:00:00Z' }]
        });
      case '/db/rest/v1/rpc/set_class_home_week':
        saved.push(route.request().postDataJSON() as Record<string, unknown>);
        off = true;
        return reply(null);
      default:
        return reply(url.pathname.startsWith('/db/rest/v1/rpc/') ? null : []);
    }
  });

  await page.goto('/account/');
  await page.locator('summary', { hasText: 'Grade 4B' }).click();
  await page.locator('summary', { hasText: 'Weekly question for parents' }).click();
  const panel = page.locator('details.home-week');
  await expect(panel.locator('blockquote')).not.toBeEmpty();
  await expect(panel.getByText('We did it: 2')).toBeVisible();
  await expect(panel.getByText(/^Bee · /)).toBeVisible();
  await panel.getByLabel('Change this week').selectOption('off');
  await panel.getByRole('button', { name: 'Save' }).click();
  await expect(panel.getByText('Switched off this week')).toBeVisible();
  expect(saved).toEqual([{ p_class: 'c1', p_lesson: null, p_off: true }]);
  // The school's admin can switch it off for every class.
  await expect(page.getByLabel('Weekly question for parents in every class')).toBeChecked();
  // …and agree to notices from Robots For All for its parents (PE-16); off until they do.
  await expect(page.getByLabel(/may send notices/)).not.toBeChecked();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > 360);
  expect(overflow).toBe(false);
});
