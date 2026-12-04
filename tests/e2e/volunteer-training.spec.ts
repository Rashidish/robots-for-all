// Competitions CPT-4d part 2 (docs/specs/competitions.md CP-28): a judge who hasn't trained sees
// the judge training instead of the scoring screen, gets an answer wrong, tries again and passes;
// then the screen opens. The /db/ proxy is faked here; the database checks the answers and every
// rule (packages/db volunteer-training tests).
import { expect, test } from './fixtures';

const ID = '99999999-9999-4999-8999-999999999999';
const ANT = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const at = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();

test('volunteer training: train as a judge, then the scoring screen opens', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });
  let trained = false;
  const tries: unknown[] = [];
  await page.route('**/db/**', async (route) => {
    const fn = new URL(route.request().url()).pathname.replace('/db/rest/v1/rpc/', '');
    const reply = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (fn === 'judge_competition')
      return reply([
        {
          id: ID,
          name: 'Show Day',
          format: 'robot_showcase',
          opens_at: at(-60),
          closes_at: at(60),
          two_judges: false,
          head: false,
          event_day: false,
          teams: [{ id: ANT, name: 'Ant', class: 'Grade 6B', members: null, inspection: null }]
        }
      ]);
    if (fn === 'my_volunteer_roles') return reply([{ role: 'judge', allowed: trained, trained }]);
    if (fn === 'pass_volunteer_training') {
      const body = route.request().postDataJSON() as { p_role: string; p_answers: number[] };
      tries.push(body);
      trained = JSON.stringify(body.p_answers) === '[1,0,2,1]';
      return reply(trained);
    }
    return reply(null);
  });
  await page.goto(`/competitions/judge/?c=${ID}`);
  await expect(page.getByRole('heading', { name: 'Training: Judge' })).toBeVisible();
  const pick = (q: RegExp, choice: RegExp) =>
    page.getByRole('group', { name: q }).getByRole('radio', { name: choice }).check();
  await pick(/shy explaining/, /0, because they were shy/);
  await pick(/no signal/, /wait on the phone/);
  await pick(/Which feedback/, /crank turns smoothly/);
  await pick(/private notes/, /Only the head judges/);
  await page.getByRole('button', { name: 'Check my answers' }).click();
  await expect(page.getByRole('alert')).toContainText('Not every answer is right yet');
  await pick(/shy explaining/, /ask gentle questions/);
  await page.getByRole('button', { name: 'Check my answers' }).click();
  await expect(page.getByRole('heading', { name: 'Training: Judge' })).toHaveCount(0);
  expect(tries).toHaveLength(2);
  expect(tries[1]).toEqual({ p_role: 'judge', p_answers: [1, 0, 2, 1] });
  await expect(page.getByRole('button', { name: /Save/ }).first()).toBeVisible();
});
