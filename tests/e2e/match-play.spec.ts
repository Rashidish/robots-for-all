// Competitions CPT-4c (docs/specs/competitions.md CP-20 to CP-22): a referee scores a match in the
// judge app while the venue has no internet; the result waits on the phone and is sent when the
// connection returns. The /db/ proxy is faked here; the database checks every rule (packages/db
// match-play tests).
import { expect, test } from './fixtures';

const ID = '66666666-6666-4666-8666-666666666666';
const FINAL = '77777777-7777-4777-8777-777777777777';
const team = (id: string, name: string) => ({
  id,
  name,
  class: 'Grade 6B',
  members: null,
  inspection: null
});
const bracket = (scored: boolean) => ({
  groups: 0,
  third_place: false,
  tiebreak: ['points'],
  tables: [],
  matches: [
    {
      id: FINAL,
      stage: 'knockout',
      group: null,
      round: 1,
      position: 1,
      a: 'Bolts',
      b: 'Nuts',
      has_a: true,
      has_b: true,
      score_a: scored ? 3 : null,
      score_b: scored ? 1 : null,
      penalties_a: 0,
      penalties_b: 0,
      result: scored ? 'a' : null,
      dq: null
    }
  ]
});

test('match play: a referee scores offline, the result is sent later', async ({
  page,
  context
}) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });
  let online = true;
  const saved: unknown[] = [];
  await page.route('**/db/**', async (route) => {
    const fn = new URL(route.request().url()).pathname.replace('/db/rest/v1/rpc/', '');
    if (!online) return route.abort('internetdisconnected');
    const reply = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (fn === 'judge_competition')
      return reply([
        {
          id: ID,
          name: 'Cardboard Sumo',
          format: 'robot_match',
          opens_at: new Date(Date.now() - 3600_000).toISOString(),
          closes_at: new Date(Date.now() + 3600_000).toISOString(),
          two_judges: false,
          head: false,
          event_day: false,
          teams: [team('b', 'Bolts'), team('n', 'Nuts')]
        }
      ]);
    if (fn === 'competition_bracket') return reply(bracket(saved.length > 0));
    if (fn === 'save_match_results') {
      saved.push(route.request().postDataJSON());
      return reply(1);
    }
    return reply(null);
  });
  await page.goto(`/competitions/judge/?c=${ID}`);
  await expect(page.getByRole('heading', { name: 'Referee a match' })).toBeVisible();
  await expect(page.getByLabel('Match')).toBeVisible();

  online = false;
  await context.setOffline(true);
  await page.getByLabel('Match').selectOption({ label: 'Bolts – Nuts' });
  await page.getByLabel('Score').first().fill('3');
  await page.getByLabel('Score').nth(1).fill('1');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Waiting to send: 1')).toBeVisible();
  expect(saved).toHaveLength(0);

  online = true;
  await context.setOffline(false); // the phone sends by itself when the connection returns
  await expect(page.getByText('Waiting to send: 0')).toBeVisible();
  expect(saved).toEqual([
    {
      p_results: [
        expect.objectContaining({ match: FINAL, score_a: 3, score_b: 1, result: 'a', dq: null })
      ]
    }
  ]);
});

test('match play: a draw in a knockout needs a winner', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });
  await page.route('**/db/**', async (route) => {
    const fn = new URL(route.request().url()).pathname.replace('/db/rest/v1/rpc/', '');
    const reply = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (fn === 'judge_competition')
      return reply([
        {
          id: ID,
          name: 'Cardboard Sumo',
          format: 'robot_match',
          opens_at: new Date(Date.now() - 3600_000).toISOString(),
          closes_at: new Date(Date.now() + 3600_000).toISOString(),
          two_judges: false,
          head: false,
          event_day: false,
          teams: []
        }
      ]);
    if (fn === 'competition_bracket') return reply(bracket(false));
    return reply(null);
  });
  await page.goto(`/competitions/judge/?c=${ID}`);
  await page.getByLabel('Match').selectOption({ label: 'Bolts – Nuts' });
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('A knockout match needs a winner.')).toBeVisible();
});
