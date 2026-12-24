// Event builder EV-90 (EV-SF-d1; migration 0436): levels that feed the next one. The next round's
// organiser links an earlier round with its code, chooses who goes through and invites; the
// class's teacher accepts. The database checks every step (packages/db event-next-round tests).
import AxeBuilder from '@axe-core/playwright';
import type { Page, Route } from '@playwright/test';
import { expect, test } from './fixtures';

const ID = '77777777-7777-4777-8777-777777777779';

function mock(page: Page, replies: Record<string, unknown>) {
  const calls: { fn: string; body: Record<string, unknown> }[] = [];
  void page.route('**/db/**', async (route: Route) => {
    const fn = route.request().url().split('/').pop() ?? '';
    const body = (route.request().postDataJSON() ?? {}) as Record<string, unknown>;
    calls.push({ fn, body });
    await route.fulfill({ json: fn in replies ? replies[fn] : null });
  });
  return calls;
}

const signIn = (page: Page) =>
  page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });

const check = async (page: Page) => {
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
};

const rounds = {
  on: true,
  verified: true,
  rule: null,
  code: null,
  next: null,
  from: [
    { link: 'l1', name: 'Sunrise school fair', organisation: 'Sunrise Primary', published: true }
  ],
  invites: [
    {
      id: 'i1',
      name: 'Solar car',
      category: '4-6',
      band: 'gold',
      place: 1,
      status: 'invited',
      from: 'Sunrise school fair',
      school: 'Sunrise Primary'
    }
  ]
};

test('the next round links with a code, chooses who goes through and invites', async ({ page }) => {
  await signIn(page);
  const calls = mock(page, { event_rounds: rounds, invite_next_round: 1 });
  await page.goto(`/competitions/next-round/?c=${ID}`);
  await expect(page.getByTestId('nr-invites')).toContainText('Solar car');
  await expect(page.getByTestId('nr-invites')).toContainText('Gold');
  await page.getByLabel("Next-round code from an earlier round's organiser").fill('bcdf ghjk');
  await page.getByRole('button', { name: 'Link', exact: true }).click();
  await expect(page.getByText('Linked. That event now feeds this one.')).toBeVisible();
  expect(calls.find((c) => c.fn === 'link_next_round')?.body).toEqual({
    p_comp: ID,
    p_code: 'BCDFGHJK'
  });
  await page.getByLabel('The top projects in each category').check();
  await page.getByLabel('How many per category (1 to 20)').fill('2');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Saved.')).toBeVisible();
  expect(calls.find((c) => c.fn === 'save_next_round_rule')?.body).toEqual({
    p_comp: ID,
    p_rule: { by: 'top', n: 2 }
  });
  await check(page);
});

test('the earlier round makes a code for the next round', async ({ page }) => {
  await signIn(page);
  const calls = mock(page, {
    event_rounds: { ...rounds, from: [], invites: [] },
    make_next_round_code: 'BCDFGHJK'
  });
  await page.goto(`/competitions/next-round/?c=${ID}`);
  await page.getByRole('button', { name: 'Make a next-round code' }).click();
  await expect(page.getByText('Code made.')).toBeVisible();
  expect(calls.some((c) => c.fn === 'make_next_round_code')).toBe(true);
  await check(page);
});

test('a teacher accepts an invitation to the next round', async ({ page }) => {
  await signIn(page);
  const calls = mock(page, {
    my_next_round_invites: [
      {
        id: 'i1',
        name: 'Solar car',
        category: '4-6',
        band: 'gold',
        place: 1,
        status: 'invited',
        class: 'Grade 5A',
        from: 'Sunrise school fair',
        event: ID,
        event_name: 'District expo',
        closes_at: '2027-03-01T10:00:00Z',
        organisation: 'District Science Club',
        team: 'Sun Racers',
        members: 2
      }
    ],
    answer_next_round: 't1'
  });
  await page.goto('/competitions/next-round/');
  const mine = page.getByTestId('nr-mine');
  await expect(mine).toContainText('District expo');
  await mine.getByRole('button', { name: 'Accept' }).click();
  await expect(page.getByText('Accepted. The team and its project are entered')).toBeVisible();
  expect(calls.find((c) => c.fn === 'answer_next_round')?.body).toEqual({
    p_invite: 'i1',
    p_yes: true,
    p_name: null
  });
  await check(page);
});
