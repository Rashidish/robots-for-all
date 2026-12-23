// Event builder EV-58 (EV-k3a; migration 0296): an event's exhibition. Signed out, anyone who can
// see the event sees its stands and, once published, the marks and the people's choice; a pass
// holder votes; the organiser (a judge too) scores a stand, adds a stand and a criterion and opens
// the vote. The database checks every change (packages/db event-exhibition tests).
import AxeBuilder from '@axe-core/playwright';
import type { Page, Route } from '@playwright/test';
import { expect, test } from './fixtures';

const ID = '55555555-5555-4555-8555-555555555555';

interface Over {
  can_edit?: boolean;
  can_judge?: boolean;
  voting_open?: boolean;
  published?: boolean;
  /** Medal bands on (EV-SF-a), or on with bands only. */
  medals?: 'on' | 'only';
}
function mock(page: Page, over: Over, passes: unknown[] = []) {
  const calls: { fn: string; body: Record<string, unknown> }[] = [];
  const { medals, ...flags } = over;
  const shown = over.published || over.can_edit;
  const marks = shown && (medals !== 'only' || over.can_edit);
  const bandsOf = (percent: number, band: number) =>
    medals ? { percent: marks ? percent : null, band: shown ? band : null } : {};
  void page.route('**/db/**', async (route: Route) => {
    const fn = route.request().url().split('/').pop() ?? '';
    const body = (route.request().postDataJSON() ?? {}) as Record<string, unknown>;
    calls.push({ fn, body });
    const reply =
      fn === 'exhibition'
        ? {
            id: ID,
            name: 'Robot Expo',
            on: true,
            can_edit: false,
            can_judge: false,
            voting_open: false,
            published: false,
            ...flags,
            medals: medals
              ? {
                  bands: [
                    { kind: 'gold', name: null, min: 80 },
                    { kind: 'silver', name: null, min: 70 },
                    { kind: 'own', name: 'Merit', min: 50 }
                  ],
                  bands_only: medals === 'only',
                  custom: true
                }
              : null,
            criteria: [
              { id: 'c1', name: 'The idea', max_points: 10 },
              { id: 'c2', name: 'How well it is built', max_points: 5 }
            ],
            stands: [
              {
                id: 's1',
                name: 'Solar car',
                place: 'Stand 1',
                about: 'It runs on sunlight.',
                team_id: 't1',
                team: 'Rhino Rangers',
                mark: marks ? 11.5 : null,
                ...bandsOf(76.7, 1),
                judges: shown ? 2 : null,
                votes: shown ? 4 : null,
                my_scores: over.can_judge ? { c1: 8 } : null
              },
              {
                id: 's2',
                name: 'Water pump',
                place: 'Stand 2',
                about: null,
                team_id: null,
                team: null,
                mark: marks ? 9 : null,
                ...bandsOf(60, 2),
                judges: shown ? 1 : null,
                votes: shown ? 6 : null,
                my_scores: over.can_judge ? {} : null
              }
            ],
            teams: over.can_edit ? [{ id: 't1', name: 'Rhino Rangers' }] : []
          }
        : fn === 'my_stand_votes'
          ? passes
          : fn === 'save_event_stand' || fn === 'save_stand_criterion'
            ? 'new-id'
            : null;
    await route.fulfill({ json: reply });
  });
  return calls;
}

const check = async (page: Page) => {
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
};
const signIn = (page: Page) =>
  page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });

test('anyone sees the stands, and the results once published', async ({ page }) => {
  mock(page, { published: true });
  await page.goto(`/competitions/exhibition/?c=${ID}`);
  await expect(page.getByRole('heading', { name: 'Robot Expo' })).toBeVisible();
  const stands = page.getByTestId('stands');
  await expect(stands).toContainText('Solar car');
  await expect(stands).toContainText('Stand 1 · Rhino Rangers');
  const results = page.getByTestId('exh-results');
  await expect(results).toContainText('1. Solar car · 11.5 / 15');
  await expect(results).toContainText("People's choice: Water pump (6)");
  await expect(page.getByRole('button', { name: /Vote/ })).toHaveCount(0);
  await check(page);
});

test("a pass holder votes for the people's choice, never their own team's stand", async ({
  page
}) => {
  await signIn(page);
  const calls = mock(page, { voting_open: true }, [
    { pass: 'p1', label: 'Rhino Rangers', team_id: 't1', stand: null }
  ]);
  await page.goto(`/competitions/exhibition/?c=${ID}`);
  await expect(page.getByText("People's choice voting is open")).toBeVisible();
  // The team's own stand has no vote button.
  const vote = page.getByRole('button', { name: 'Vote for this stand (Rhino Rangers)' });
  await expect(vote).toHaveCount(1);
  await check(page);
  await vote.click();
  await expect(page.getByText('Vote saved.')).toBeVisible();
  expect(calls.find((c) => c.fn === 'vote_stand')?.body).toEqual({ p_stand: 's2', p_pass: 'p1' });
});

test('the organiser scores a stand, adds a stand and a criterion and opens the vote', async ({
  page
}) => {
  await signIn(page);
  const calls = mock(page, { can_edit: true, can_judge: true });
  await page.goto(`/competitions/exhibition/?c=${ID}`);
  await expect(page.getByRole('heading', { name: 'Add a stand' })).toBeVisible();
  await expect(page.getByText('Only you see these until you publish them.')).toBeVisible();
  await check(page);

  // Scores are checked on the phone first: more than a criterion's points isn't sent.
  const first = page.getByTestId('stands').getByRole('listitem').first();
  const built = first.getByLabel('How well it is built (0–5)');
  await built.fill('7');
  await first.getByRole('button', { name: 'Save my scores' }).click();
  expect(await built.evaluate((el) => (el as HTMLInputElement).validity.valid)).toBe(false);
  expect(calls.some((c) => c.fn === 'score_stand')).toBe(false);
  await built.fill('4');
  await first.getByRole('button', { name: 'Save my scores' }).click();
  await expect(page.getByText('Scores saved.')).toBeVisible();
  expect(calls.find((c) => c.fn === 'score_stand')?.body).toEqual({
    p_stand: 's1',
    p_scores: { c1: 8, c2: 4 }
  });

  await page.getByLabel("Stand's name").fill('Robot arm');
  await page.getByLabel('Where it is (optional, like Stand 4)').fill('Stand 3');
  await page.getByRole('combobox', { name: /^Team/ }).selectOption({ label: 'Rhino Rangers' });
  await page.getByRole('button', { name: 'Add the stand' }).click();
  await expect(page.getByText('Stand added.')).toBeVisible();
  expect(calls.find((c) => c.fn === 'save_event_stand')?.body).toMatchObject({
    p_comp: ID,
    p: { name: 'Robot arm', place: 'Stand 3', team: 't1' }
  });

  await page.getByLabel('What the judges look at').fill('How it helps people');
  await page.getByLabel('Most points (1 to 20)').fill('10');
  await page.getByRole('button', { name: 'Add the criterion' }).click();
  await expect(page.getByText('Criterion added.')).toBeVisible();
  expect(calls.find((c) => c.fn === 'save_stand_criterion')?.body).toMatchObject({
    p_name: 'How it helps people',
    p_max: 10
  });

  await page.getByRole('button', { name: "Open people's choice voting" }).click();
  await expect(page.getByText('Voting is open.')).toBeVisible();
  expect(calls.find((c) => c.fn === 'set_peoples_choice')?.body).toEqual({
    p_comp: ID,
    p_open: true
  });
});

test('with bands only, everyone sees each stand’s medal band and no marks (EV-SF-a)', async ({
  page
}) => {
  mock(page, { published: true, medals: 'only' });
  await page.goto(`/competitions/exhibition/?c=${ID}`);
  const bands = page.getByTestId('exh-bands');
  await expect(bands).toContainText('Silver: Solar car');
  await expect(bands).toContainText('Merit: Water pump');
  await expect(page.getByTestId('exh-results')).not.toContainText('/ 15');
  await check(page);
});

test('the organiser sees marks with bands and changes the bands (EV-SF-a)', async ({ page }) => {
  await signIn(page);
  const calls = mock(page, { can_edit: true, medals: 'on' });
  await page.goto(`/competitions/exhibition/?c=${ID}`);
  const results = page.getByTestId('exh-results');
  await expect(results).toContainText('1. Solar car · 11.5 / 15 (76.7%) · Silver');
  await expect(page.getByRole('heading', { name: 'Medal bands' })).toBeVisible();
  await check(page);

  // Checked on the phone first: bands go from the highest mark down.
  const lowest = page.getByLabel('Lowest mark in this band (%)');
  await lowest.nth(2).fill('75');
  await page.getByRole('button', { name: 'Save the bands' }).click();
  await expect(page.getByRole('alert')).toContainText('highest mark down');
  expect(calls.some((c) => c.fn === 'set_medal_bands')).toBe(false);

  await lowest.nth(2).fill('55');
  await page.getByLabel('Show bands only: no marks or places for anyone but you').check();
  await page.getByRole('button', { name: 'Save the bands' }).click();
  await expect(page.getByText('Medal bands saved.')).toBeVisible();
  expect(calls.find((c) => c.fn === 'set_medal_bands')?.body).toEqual({
    p_comp: ID,
    p_bands: [
      { kind: 'gold', name: null, min: 80 },
      { kind: 'silver', name: null, min: 70 },
      { kind: 'own', name: 'Merit', min: 55 }
    ],
    p_bands_only: true
  });
});
