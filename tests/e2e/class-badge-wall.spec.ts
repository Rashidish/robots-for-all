// The class badge wall in the teacher's console (badge wall BW-5 to BW-8, BW-11): counts per badge,
// the term total, nicknames off by default, projector mode, the class poster and the class switch.
// /db/ is faked.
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
const now = new Date().toISOString();

test('a teacher sees the class badge wall, shows it on a projector and switches it off', async ({
  page
}) => {
  await page.addInitScript((s) => localStorage.setItem('rfa-session', s), SESSION);
  const calls: unknown[] = [];
  const prints: unknown[] = [];
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    switch (url.pathname) {
      case '/db/rest/v1/organisation_staff':
        return route.fulfill(
          json([
            {
              role: 'teacher',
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
              name: 'Grade 4B',
              grade_band: '3-4',
              language: 'en',
              class_code: 'BCDFGH',
              enrol_token: 'f'.repeat(32),
              badge_wall_off: false
            }
          ])
        );
      case '/db/rest/v1/class_learners':
        return route.fulfill(
          json(
            url.searchParams.get('class_id')
              ? [
                  { learner_id: 'l1', learners: { nickname: 'Thandi R' } },
                  { learner_id: 'l2', learners: { nickname: 'Rocket' } },
                  { learner_id: 'l3', learners: { nickname: 'Ama' } }
                ]
              : [{ class_id: 'c1' }, { class_id: 'c1' }, { class_id: 'c1' }]
          )
        );
      case '/db/rest/v1/badge_awards':
        return route.fulfill(
          json([
            { id: 'a1', learner_id: 'l1', badge_id: 'first-build', awarded_at: now },
            { id: 'a2', learner_id: 'l2', badge_id: 'first-build', awarded_at: now },
            { id: 'a3', learner_id: 'l2', badge_id: 'cardboard-builder', awarded_at: now }
          ])
        );
      case '/db/rest/v1/rpc/count_prints':
        prints.push(route.request().postDataJSON());
        return route.fulfill(json(1));
      case '/db/rest/v1/rpc/set_class_badge_wall':
        calls.push(route.request().postDataJSON());
        return route.fulfill(json(null));
      default:
        return route.fulfill(json(url.pathname.includes('/rpc/') ? null : []));
    }
  });

  await page.goto('/account/');
  await page.locator('summary', { hasText: 'Grade 4B' }).click();
  await page.locator('summary', { hasText: /^Progress$/ }).click();
  const wall = page.getByRole('region', { name: 'Class badge wall' });
  await expect(wall.getByText('Badges earned by the class this term: 3')).toBeVisible();
  const items = wall.getByRole('listitem');
  await expect(items).toHaveCount(2);
  await expect(items.filter({ hasText: 'First Build' })).toContainText('Earned by 2');
  // Nicknames are off by default, and never show who has not earned a badge (Ama).
  await expect(wall.getByText('Rocket')).toHaveCount(0);
  await wall.getByLabel('Show nicknames').check();
  await expect(items.filter({ hasText: 'First Build' })).toContainText('Rocket, Thandi R');
  await expect(wall.getByText('Ama')).toHaveCount(0);

  // Projector mode: large, and closes again.
  await wall.getByRole('button', { name: 'Show on a projector' }).click();
  await expect(wall.getByRole('heading', { name: 'Grade 4B' })).toBeVisible();
  await wall.getByRole('button', { name: 'Close' }).click();
  await expect(wall.getByRole('heading', { name: 'Grade 4B' })).toHaveCount(0);

  // The class poster, A3, printed from the phone.
  await page.evaluate(() => {
    window.print = () => document.body.setAttribute('data-printed', 'yes');
  });
  await wall.getByLabel('Paper size').selectOption('A3');
  await wall.getByRole('button', { name: 'Print class poster' }).click();
  await expect(page.locator('body')).toHaveAttribute('data-printed', 'yes');
  await expect(page.locator('.class-poster.a3')).toContainText('Badges earned by Grade 4B');
  // Counted in paper use (BW-7): one anonymous badge poster, two A4 sheets for A3.
  await expect.poll(() => JSON.stringify(prints)).toContain('"kind":"badge_poster"');
  expect(JSON.stringify(prints)).toContain('"item":"class-badge-wall"');
  expect(JSON.stringify(prints)).toContain('"sheets":2');
  expect(JSON.stringify(prints)).not.toContain('Grade 4B');

  // Switched off for the class.
  await wall.getByLabel('Show the class badge wall').uncheck();
  await expect(wall.getByText(/switched off for this class/)).toBeVisible();
  await expect(wall.getByRole('listitem')).toHaveCount(0);
  expect(calls).toEqual([{ p_class: 'c1', p_off: true }]);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > 360);
  expect(overflow).toBe(false);
});

test('the class wall is hidden while its site switch is off (BW-11)', async ({ page }) => {
  await page.addInitScript((s) => localStorage.setItem('rfa-session', s), SESSION);
  await page.route('**/db/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/db/rest/v1/organisation_staff')
      return route.fulfill(
        json([
          {
            role: 'teacher',
            organisations: {
              id: 'o1',
              name: 'Sizwe Primary',
              kind: 'school',
              verified_at: '2026-11-25'
            }
          }
        ])
      );
    if (url.pathname === '/db/rest/v1/classes')
      return route.fulfill(
        json([
          {
            id: 'c1',
            organisation_id: 'o1',
            name: 'Grade 4B',
            grade_band: '3-4',
            language: 'en',
            class_code: 'BCDFGH',
            enrol_token: 'f'.repeat(32)
          }
        ])
      );
    if (url.pathname === '/db/rest/v1/class_learners')
      return route.fulfill(
        json(
          url.searchParams.get('class_id')
            ? [{ learner_id: 'l1', learners: { nickname: 'Thandi R' } }]
            : [{ class_id: 'c1' }]
        )
      );
    if (url.pathname === '/db/rest/v1/badge_awards')
      return route.fulfill(
        json([{ id: 'a1', learner_id: 'l1', badge_id: 'first-build', awarded_at: now }])
      );
    return route.fulfill(json(url.pathname.includes('/rpc/') ? null : []));
  });
  await page.goto('/account/');
  await page.evaluate(() => {
    const el = document.getElementById('account');
    if (el) el.dataset['classWall'] = 'off';
  });
  await page.locator('summary', { hasText: 'Grade 4B' }).click();
  await page.locator('summary', { hasText: /^Progress$/ }).click();
  await expect(page.getByText(/Thandi R:.*First Build/)).toBeVisible();
  await expect(page.getByRole('region', { name: 'Class badge wall' })).toHaveCount(0);
});
