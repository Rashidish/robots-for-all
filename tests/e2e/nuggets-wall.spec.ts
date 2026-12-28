// The wall of fame's parent choices (nuggets NG-e2a: NG-36, NG-37) on a 360 px phone: a parent
// picks their child's wall name from the word list, takes it away, and keeps the child off class
// boards. /db/ is faked.
import { expect, test } from './fixtures';

const LEARNER = '00000000-0000-4000-8000-0000000000b2';
const SESSION = JSON.stringify({
  accessToken: 'a1',
  refreshToken: 'r1',
  expiresAt: 4102444800,
  userId: 'u1'
});

test("a parent picks their child's wall name and keeps them off class boards", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  const names: Record<string, unknown>[] = [];
  const hidden: Record<string, unknown>[] = [];
  await page.addInitScript((s) => localStorage.setItem('rfa-session', s), SESSION);
  await page.route('**/db/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    const ok = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (path.endsWith('/rpc/my_parent_settings'))
      return ok({
        is_parent: true,
        saved: true,
        channels: ['inbox'],
        send_day: 6,
        show_nickname: false,
        phone: null,
        consents: {}
      });
    if (path.endsWith('/rpc/my_children_nuggets_wall'))
      return ok([
        {
          learner: LEARNER,
          nickname: 'Bee',
          adjective: null,
          animal: null,
          number: null,
          hidden: false
        }
      ]);
    if (path.endsWith('/rpc/set_nuggets_wall_name')) {
      names.push(route.request().postDataJSON() as Record<string, unknown>);
      return ok(null);
    }
    if (path.endsWith('/rpc/set_nuggets_wall_hidden')) {
      hidden.push(route.request().postDataJSON() as Record<string, unknown>);
      return ok(null);
    }
    if (path.endsWith('/adults')) return ok([{ display_name: 'Ma Dube' }]);
    return ok(path.includes('/rpc/') ? null : []);
  });
  await page.goto('/account/');
  const box = page.getByRole('region', { name: 'Wall of fame' });
  await expect(box.getByText('No wall name yet, so Bee is on no board.')).toBeVisible();
  const name = box.getByRole('group', { name: 'Wall name for Bee' });
  await name.getByLabel('Word').selectOption('swift');
  await name.getByLabel('Animal').selectOption('rhino');
  await name.getByLabel('Number').selectOption('42');
  await name.getByRole('button', { name: 'Save name' }).click();
  await expect(name.getByRole('status')).toHaveText('Saved: Swift Rhino 42');
  await name.getByRole('button', { name: 'Take the name away' }).click();
  await expect(box.getByText('No wall name yet, so Bee is on no board.')).toBeVisible();
  await box.getByRole('checkbox', { name: 'Show Bee on class boards' }).uncheck();
  await expect.poll(() => hidden).toEqual([{ p_learner: LEARNER, p_hidden: true }]);
  expect(names).toEqual([
    { p_learner: LEARNER, p_adjective: 'swift', p_animal: 'rhino', p_number: 42 },
    { p_learner: LEARNER, p_adjective: null, p_animal: null, p_number: null }
  ]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth > 360)).toBe(false);
});
