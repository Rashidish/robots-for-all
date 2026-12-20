// Event builder EV-58 (EV-k3e; migration 0300): an event's hackathon. A learner picks what they
// like doing most and sees their team; a teacher sees their class's picks and makes the suggested
// teams; the organiser saves the brief and the hand-in window. The database checks every change
// (packages/db event-hackathon tests).
import AxeBuilder from '@axe-core/playwright';
import type { Page, Route } from '@playwright/test';
import { expect, test } from './fixtures';

const ID = '99999999-9999-4999-8999-999999999999';
const LEARNER = '00000000-0000-4000-8000-0000000000a1';

function mock(page: Page, as: 'learner' | 'teacher' | 'organiser') {
  const calls: { fn: string; body: Record<string, unknown> }[] = [];
  void page.route('**/db/**', async (route: Route) => {
    const fn = route.request().url().split('/').pop() ?? '';
    const body = (route.request().postDataJSON() ?? {}) as Record<string, unknown>;
    calls.push({ fn, body });
    const reply =
      fn === 'event_hackathon'
        ? {
            id: ID,
            name: 'Health Hack',
            on: true,
            can_edit: as === 'organiser',
            brief: 'Help a clinic find its supplies.',
            opens_at: '2027-03-02T07:00:00Z',
            closes_at: '2027-03-03T10:00:00Z',
            event_opens_at: '2027-03-01T00:00:00Z',
            event_closes_at: '2027-03-10T00:00:00Z',
            hand_in_open: true,
            team_min: 2,
            team_max: 3,
            is_learner: as === 'learner',
            my_strength: null,
            my_team: as === 'learner' ? { id: 'team-1', name: 'Bolts', handed_in: 1 } : null,
            handed_in_teams: as === 'organiser' ? 3 : null,
            teams: as === 'organiser' ? 5 : null,
            classes:
              as === 'teacher'
                ? [
                    {
                      id: 'class-1',
                      name: 'Grade 5A',
                      learners: [
                        { id: 'l1', nickname: 'Amo', strength: 'code', team: null },
                        { id: 'l2', nickname: 'Ben', strength: 'build', team: null },
                        { id: 'l3', nickname: 'Cas', strength: 'present', team: null },
                        { id: 'l4', nickname: 'Dee', strength: null, team: 'Nuts' }
                      ]
                    }
                  ]
                : []
          }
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
const adult = (page: Page) =>
  page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });

test('a learner picks what they like doing and sees their team', async ({ page }) => {
  const calls = mock(page, 'learner');
  await page.goto('/competitions/');
  await page.evaluate(async (id) => {
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.open('rfa-learners', 1);
      req.onupgradeneeded = () =>
        req.result.createObjectStore('sessions', { keyPath: 'learnerId' });
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        const tx = req.result.transaction('sessions', 'readwrite');
        tx.objectStore('sessions').put({
          learnerId: id,
          nickname: 'Zee',
          avatar: 'rocket',
          token: 'lt',
          expiresAt: Math.floor(Date.now() / 1000) + 86400
        });
        tx.oncomplete = () => resolve();
      };
    });
    sessionStorage.setItem('rfa-learner-now', JSON.stringify({ id, at: Date.now() }));
  }, LEARNER);
  await page.goto(`/competitions/hackathon/?c=${ID}`);
  await expect(page.getByTestId('hack-brief')).toContainText('Help a clinic find its supplies.');
  await expect(page.getByText('Hand-ins are open now.')).toBeVisible();
  await expect(page.getByRole('link', { name: "Hand in your team's project" })).toHaveAttribute(
    'href',
    '/remote-build/#t=team-1'
  );
  await check(page);
  await page
    .getByRole('group', { name: 'What do you like doing most?' })
    .getByLabel('Coding')
    .check();
  await expect(page.getByRole('status')).toContainText('Saved');
  const pick = calls.find((c) => c.fn === 'set_hackathon_strength');
  expect(pick?.body).toEqual({ p_comp: ID, p_strength: 'code' });
});

test('a teacher makes the suggested teams inside the class', async ({ page }) => {
  await adult(page);
  const calls = mock(page, 'teacher');
  await page.goto(`/competitions/hackathon/?c=${ID}`);
  const klass = page.getByTestId('hack-class');
  await expect(klass).toContainText('Dee: not picked yet (Nuts)');
  await expect(klass).toContainText('Ben (Building), Amo (Coding), Cas (Presenting)');
  await check(page);
  await page.getByLabel('Name of team 1').fill('Clinic Crew');
  await page.getByRole('button', { name: 'Make these teams' }).click();
  await expect(page.getByRole('status')).toHaveText('Teams made.');
  const made = calls.filter((c) => c.fn === 'save_competition_team');
  expect(made).toHaveLength(1);
  expect(made[0]?.body).toMatchObject({
    p_competition: ID,
    p_class: 'class-1',
    p_name: 'Clinic Crew',
    p_members: ['l2', 'l1', 'l3']
  });
});

test('the organiser saves the brief and the hand-in window', async ({ page }) => {
  await adult(page);
  const calls = mock(page, 'organiser');
  await page.goto(`/competitions/hackathon/?c=${ID}`);
  await expect(page.getByText('Teams that have handed in: 3')).toBeVisible();
  await check(page);
  await page.getByLabel('Closes on').fill('2027-03-12');
  await page.getByRole('button', { name: 'Save the brief' }).click();
  await expect(page.getByRole('alert')).toHaveText(
    "Hand-ins must open and close inside the event's dates."
  );
  await page.getByLabel('Closes on').fill('2027-03-04');
  await page.getByRole('button', { name: 'Save the brief' }).click();
  await expect(page.getByRole('status')).toHaveText('Saved.');
  const saved = calls.find((c) => c.fn === 'save_hackathon');
  expect(saved?.body).toEqual({
    p_comp: ID,
    p_brief: 'Help a clinic find its supplies.',
    p_opens: '2027-03-02T09:00:00+02:00',
    p_closes: '2027-03-04T12:00:00+02:00'
  });
});
