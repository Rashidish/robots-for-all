// Projects from different schools (event builder EV-93, EV-SF-g2c; migration 0460): the team's
// teacher gets a one-time partner code under Teams; a teacher at another school checks it, sees
// the event and team, and adds one of their own learners. Each sees only nicknames and grades.
// /db/ is faked; the rules are tested in packages/db (team-partner-schools).
import AxeBuilder from '@axe-core/playwright';
import type { Page, Route } from '@playwright/test';
import { expect, test } from './fixtures';

const FAIR = '99999999-9999-4999-8999-999999999999';
const TEAM = '88888888-8888-4888-8888-888888888888';
const CLASS = '77777777-7777-4777-8777-777777777777';
const AMO = '00000000-0000-4000-8000-0000000000a2';

function mock(page: Page, as: 'team' | 'partner') {
  const calls: { fn: string; body: Record<string, unknown> }[] = [];
  let joined = false;
  let coded = false;
  void page.route('**/db/**', async (route: Route) => {
    const url = new URL(route.request().url());
    const fn = url.pathname.split('/').pop() ?? '';
    const body = (route.request().postDataJSON() ?? {}) as Record<string, unknown>;
    calls.push({ fn, body });
    if (fn === 'make_team_partner_code') coded = true;
    if (fn === 'join_team_partner') joined = true;
    const members = [
      { learner: 'z', nickname: 'Zee', grade: 5, partner: false, yours: as === 'team' },
      ...(joined || as === 'team'
        ? [{ learner: AMO, nickname: 'Amo', grade: 6, partner: true, yours: as === 'partner' }]
        : [])
    ];
    const reply =
      fn === 'classes'
        ? [{ id: CLASS, name: as === 'team' ? 'Grade 5A' : 'Grade 6C', organisation_id: 'o1' }]
        : fn === 'team_competitions'
          ? [
              {
                id: FAIR,
                name: 'Science fair',
                format: 'robot_showcase',
                team_min: 1,
                team_max: 2,
                closes_at: '2027-03-10T00:00:00Z',
                class_id: CLASS,
                class_name: as === 'team' ? 'Grade 5A' : 'Grade 6C'
              }
            ]
          : fn === 'competition_teams_list'
            ? as === 'team'
              ? [
                  {
                    id: TEAM,
                    class_id: CLASS,
                    name: 'Solar car',
                    needs_check: false,
                    members: ['z'],
                    nicknames: ['Zee'],
                    entered: false
                  }
                ]
              : []
            : fn === 'my_team_partners'
              ? (as === 'team' && coded) || (as === 'partner' && joined)
                ? [
                    {
                      team: TEAM,
                      name: 'Solar car',
                      event: 'Science fair',
                      made_here: as === 'team',
                      code: as === 'team' && !joined ? 'BCDFGH23' : null,
                      full: joined,
                      entered: false,
                      members: as === 'team' ? members.slice(0, 1) : members
                    }
                  ]
                : []
              : fn === 'team_partner_event'
                ? { competition: FAIR, event: 'Science fair', team: 'Solar car' }
                : fn === 'class_learners'
                  ? [{ learner_id: AMO, learners: { nickname: 'Amo' } }]
                  : fn === 'event_terms_for'
                    ? null
                    : [];
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(reply)
    });
  });
  return calls;
}

const adult = (page: Page) =>
  page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });
const fits = async (page: Page) => {
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
  expect(
    (await new AxeBuilder({ page }).include('[data-testid="team-partners"]').analyze()).violations
  ).toEqual([]);
};

test('the team’s teacher gets a code for a learner from another school', async ({ page }) => {
  await adult(page);
  const calls = mock(page, 'team');
  await page.goto('/competitions/');
  await page.getByRole('button', { name: 'Invite a learner from another school' }).click();
  await expect(page.getByRole('status')).toContainText('Code made');
  await expect(page.getByTestId('partner-code')).toHaveText('BCDFGH23');
  expect(calls.find((c) => c.fn === 'make_team_partner_code')?.body).toEqual({ p_team: TEAM });
  await fits(page);
});

test('a teacher at another school checks the code and adds a learner', async ({ page }) => {
  await adult(page);
  const calls = mock(page, 'partner');
  await page.goto('/competitions/');
  await page.getByLabel("Code from the other school's teacher").fill('bcdfgh23');
  await page.getByRole('button', { name: 'Check the code' }).click();
  await expect(page.getByTestId('partner-found')).toHaveText('Science fair · Solar car');
  await page.getByLabel('Your learner').selectOption(AMO);
  await page.getByRole('button', { name: 'Add my learner to the team' }).click();
  await expect(page.getByRole('status')).toHaveText('Your learner is on the team.');
  expect(calls.find((c) => c.fn === 'join_team_partner')?.body).toEqual({
    p_code: 'bcdfgh23',
    p_class: CLASS,
    p_learner: AMO
  });
  const team = page.getByTestId('partner-team');
  await expect(team).toContainText('Zee · Grade 5 · from the other school');
  await expect(team).toContainText('Amo · Grade 6');
  await expect(team.getByRole('button', { name: 'Take off the team' })).toBeVisible();
  await fits(page);
});
