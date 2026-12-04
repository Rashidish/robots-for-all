// Competitions CPT-4d (docs/specs/competitions.md CP-24 to CP-27): a head judge scores an
// interview with feedback in the judge app, sees the deliberation with judges far apart flagged,
// and chooses an award's winner. The /db/ proxy is faked here; the database checks every rule
// (packages/db judging-awards tests).
import { expect, test } from './fixtures';

const ID = '88888888-8888-4888-8888-888888888888';
const ANT = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const BEE = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const AWARD = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const PANEL = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const at = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();
const row = (team: string, team_id: string, judge: string, n: number, spread: number) => ({
  team_id,
  team,
  judge,
  panel: 'Panel A',
  works: n,
  design: n,
  explain: n,
  teamwork: n,
  total: 4 * n,
  spread,
  notes: null,
  strengths: null,
  next_step: null
});

test('judging: score an interview, deliberate, choose an award winner', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });
  const notes: unknown[] = [];
  const decided: unknown[] = [];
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
          head: true,
          event_day: false,
          teams: [
            { id: ANT, name: 'Ant', class: 'Grade 6B', members: null, inspection: null },
            { id: BEE, name: 'Bee', class: 'Grade 6B', members: null, inspection: null }
          ]
        }
      ]);
    if (fn === 'competition_judging')
      return reply({
        minutes: 10,
        head: true,
        organiser: true,
        confirmed: false,
        my_panel: PANEL,
        panels: [{ id: PANEL, name: 'Panel A', room: 'Library', judges: [] }],
        judges: [],
        interviews: [
          { panel: PANEL, slot: 1, team: ANT, name: 'Ant', starts_at: at(30) },
          { panel: PANEL, slot: 2, team: BEE, name: 'Bee', starts_at: at(40) }
        ],
        teams: [
          { id: ANT, name: 'Ant' },
          { id: BEE, name: 'Bee' }
        ],
        awards: [{ id: AWARD, kind: 'teamwork', name: null, criteria: ['teamwork'], team: null }],
        mine: []
      });
    if (fn === 'save_judge_note') {
      notes.push(route.request().postDataJSON());
      return reply(null);
    }
    if (fn === 'competition_deliberation')
      return reply([
        row('Ant', ANT, 'Sam', 5, 8),
        row('Ant', ANT, 'Lee', 3, 8),
        row('Bee', BEE, 'Sam', 2, 0)
      ]);
    if (fn === 'decide_special_award') {
      decided.push(route.request().postDataJSON());
      return reply(null);
    }
    return reply(null);
  });
  await page.goto(`/competitions/judge/?c=${ID}`);
  await expect(page.getByRole('heading', { name: 'Interviews' })).toBeVisible();
  await page
    .getByRole('listitem')
    .filter({ hasText: 'Ant' })
    .getByRole('button', { name: 'Score' })
    .click();
  await page.locator('input[name="note-works"][value="4"]').check();
  await page.getByLabel('What the team did well').fill('A strong, steady base');
  await page.getByLabel('One next step').fill('Test it on a slope');
  await page.getByRole('button', { name: 'Save the interview' }).click();
  await expect.poll(() => notes.length).toBe(1);
  expect(notes[0]).toMatchObject({
    p_team: ANT,
    p_rubric: { works: 4, design: 0, explain: 0, teamwork: 0 },
    p_strengths: 'A strong, steady base',
    p_next: 'Test it on a slope'
  });

  await page.getByRole('button', { name: "Show every judge's scores" }).click();
  const table = page.getByRole('region', { name: 'Deliberation' });
  await expect(table.getByRole('row', { name: /Ant/ })).toContainText('Judges far apart');
  await page.getByLabel('Rank the teams for').selectOption({ label: 'Teamwork award' });
  await expect(table.getByRole('row').nth(1)).toContainText('Ant');
  await page.getByLabel('Teamwork award').selectOption({ label: 'Bee' });
  await expect.poll(() => decided).toEqual([{ p_award: AWARD, p_team: BEE }]);
});
