// Learner IDs and Staff IDs (assessment ASM-1, FR-L1, FR-L2): the teacher sees their Staff ID and
// prints the class's Learner IDs with QR codes, nicknames only; a school admin can invite a
// principal or a DH. /db/ is faked.
import { expect, test } from './fixtures';

const SESSION = JSON.stringify({
  accessToken: 'a1',
  refreshToken: 'r1',
  expiresAt: 4102444800,
  userId: 'u1'
});
const json = (body: unknown) => ({
  status: 200,
  contentType: 'application/json',
  body: JSON.stringify(body)
});

test('a teacher sees their Staff ID and prints the class’s Learner IDs', async ({ page }) => {
  await page.addInitScript((s) => localStorage.setItem('rfa-session', s), SESSION);
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    switch (url.pathname) {
      case '/db/rest/v1/organisation_staff':
        return route.fulfill(
          json([
            {
              role: 'admin',
              organisations: {
                id: 'o1',
                name: 'Sizwe Primary',
                kind: 'school',
                verified_at: '2026-11-25'
              }
            }
          ])
        );
      case '/db/rest/v1/classes':
        return route.fulfill(
          json([
            {
              id: 'c1',
              organisation_id: 'o1',
              name: 'Grade 6A',
              grade_band: '5-6',
              language: 'en',
              class_code: 'BCDFGH',
              enrol_token: 'f'.repeat(32)
            }
          ])
        );
      case '/db/rest/v1/class_learners':
        return route.fulfill(json([{ class_id: 'c1' }]));
      case '/db/rest/v1/rpc/my_staff_code':
        return route.fulfill(json('RFS-7K3M-9Q2X-H'));
      case '/db/rest/v1/rpc/class_learner_ids':
        return route.fulfill(
          json([
            {
              learner_id: 'l1',
              nickname: 'Thandi R',
              avatar: 'rocket',
              learner_code: 'RFA-AB12-CD34-E'
            },
            {
              learner_id: 'l2',
              nickname: 'Rocket',
              avatar: 'robot',
              learner_code: 'RFA-ZZ99-XY88-Q'
            }
          ])
        );
      default:
        return route.fulfill(json(url.pathname.includes('/rpc/') ? null : []));
    }
  });

  await page.goto('/account/');
  await expect(page.getByText('Your Staff ID: RFS-7K3M-9Q2X-H')).toBeVisible();
  const role = page.getByLabel('Their role');
  await expect(role.locator('option', { hasText: 'principal' })).toHaveCount(1);
  await expect(role.locator('option', { hasText: 'departmental head' })).toHaveCount(1);

  await page.locator('summary', { hasText: 'Grade 6A' }).click();
  await page.locator('summary', { hasText: 'Learner IDs' }).click();
  const list = page.getByLabel('Learner IDs: Grade 6A');
  await expect(list.getByText('RFA-AB12-CD34-E')).toBeVisible();
  await expect(list.getByText('Thandi R')).toBeVisible();
  await expect(
    list.getByRole('img', { name: 'QR code of the Learner ID of Rocket' })
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Print the Learner IDs' })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > 360);
  expect(overflow).toBe(false);
});
