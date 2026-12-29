// Term moves (allowances AL-8, step AL-b3, migration 0563): a school teacher moves a class to its
// new grade from the class console; outside a term's first days the database's plain words show.
import { expect, type Page, test } from './fixtures';

type Call = { fn: string; body: unknown };

async function adultSignedIn(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });
}

test('a school class moves to another grade; a refusal says when the next term starts', async ({
  page
}) => {
  await adultSignedIn(page);
  const calls: Call[] = [];
  let refuse = true;
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    const reply = (body: unknown, status = 200) =>
      route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    const rpc = /^\/db\/rest\/v1\/rpc\/(\w+)$/.exec(url.pathname)?.[1];
    if (rpc) calls.push({ fn: rpc, body: route.request().postDataJSON() });
    if (rpc === 'move_class_grade' && refuse) {
      refuse = false;
      return reply(
        {
          code: '54000',
          message:
            'your class can move to another grade at the start of a term: the next term starts on 13 January 2027'
        },
        400
      );
    }
    switch (url.pathname) {
      case '/db/rest/v1/adults':
        return reply([{ display_name: 'Ms Dlamini' }]);
      case '/db/rest/v1/organisation_staff':
        return reply([
          {
            role: 'admin',
            organisations: {
              id: 'o2',
              name: 'Sizwe Primary',
              kind: 'school',
              verified_at: '2026-11-25'
            }
          }
        ]);
      case '/db/rest/v1/classes':
        return reply([
          {
            id: 'c2',
            organisation_id: 'o2',
            name: 'Grade 4A',
            grade_band: '3-4',
            language: 'en',
            class_code: 'BCDFGJ',
            enrol_token: 'e'.repeat(32)
          }
        ]);
      default:
        return reply(rpc ? null : []);
    }
  });

  await page.goto('/account/');
  await page.locator('summary', { hasText: 'Grade 4A' }).click();
  const panel = page.getByTestId('class-move');
  await expect(panel).toHaveCount(1);
  await panel.locator('summary').click();
  await panel.getByLabel('New grade').selectOption('5-6');
  await panel.getByRole('button', { name: 'Move the class' }).click();
  await expect(panel.getByText(/the next term starts on 13 January 2027/)).toBeVisible();
  await panel.getByRole('button', { name: 'Move the class' }).click();
  await expect(panel.getByText('The class has moved to its new grade.')).toBeVisible();
  expect(calls.filter((c) => c.fn === 'move_class_grade')).toEqual([
    { fn: 'move_class_grade', body: { p_class: 'c2', p_band: '5-6' } },
    { fn: 'move_class_grade', body: { p_class: 'c2', p_band: '5-6' } }
  ]);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > 360);
  expect(overflow).toBe(false);
});
