// Event builder EV-80, EV-83 to EV-85 (EV-ME-a; migration 0392): My event for a learner in a
// registered team, on a 360 px phone. The learner's home shows the team's next slot counted in
// teams before it; My event shows it with the planned time, the whole programme with a filter and
// Watch on another event, which opens the Follow page with the slot pinned at the top; when the
// connection drops, the last copy with "as at". The learner's session is put on the phone
// directly; /db/ is faked.
import AxeBuilder from '@axe-core/playwright';
import type { Page, Route } from '@playwright/test';
import { expect, test } from './fixtures';

const LEARNER = '22222222-2222-4222-8222-222222222222';
const TOKEN = 'learner.token.sig';
const ID = '55555555-5555-4555-8555-555555555555';
const OTHER = '66666666-6666-4666-8666-666666666666';
const at = (min: number) =>
  new Date(Date.parse('2027-03-06T08:00:00Z') + min * 60_000).toISOString();

const slot = (arena: number, n: number, team: string | null, mine = false, done = false) => ({
  arena,
  slot: n,
  kind: team === null ? 'break' : 'run',
  run: team === null ? null : 1,
  planned: at(n * 5),
  mine,
  team,
  category: '4-6',
  done
});
const myEvent = (before: number) => ({
  id: ID,
  name: 'Robot Day',
  venue: 'Hall A',
  day_name: null,
  on_deck: 3,
  confirmed: false,
  team: { id: 't1', name: 'Ants', category: '4-6' },
  next: { arena: 1, slot: 3, run: 1, planned: at(15), before, runs_left: 2 },
  programme: false,
  slots: [
    slot(1, 1, 'Bees', false, true),
    slot(1, 2, 'Wasps'),
    slot(1, 3, 'Ants', true),
    slot(2, 1, null),
    slot(2, 2, 'Moths')
  ],
  watch: [{ id: OTHER, name: 'Sumo Day', venue: 'Hall B' }]
});

function serve(page: Page, opts: { before?: number; down?: { now: boolean } } = {}) {
  const calls: string[] = [];
  void page.route('**/db/**', async (route: Route) => {
    const url = new URL(route.request().url());
    const fn = url.pathname.replace('/db/rest/v1/rpc/', '');
    calls.push(fn);
    if (opts.down?.now) return route.abort('internetdisconnected');
    const reply = (body: unknown) => route.fulfill({ json: body });
    if (fn === 'my_event') {
      expect(route.request().headers()['authorization']).toBe(`Bearer ${TOKEN}`);
      return reply(myEvent(opts.before ?? 2));
    }
    if (fn === 'my_events')
      return reply([
        {
          id: ID,
          name: 'Robot Day',
          venue: 'Hall A',
          on_deck: 3,
          team: 'Ants',
          next: myEvent(opts.before ?? 2).next
        }
      ]);
    if (fn === 'event_follow')
      return reply({
        id: OTHER,
        name: 'Sumo Day',
        on: true,
        stream_url: null,
        announcements: [],
        can_post: false,
        ticket: false,
        may_follow: true
      });
    if (fn === 'competition_display')
      return reply({
        name: 'Sumo Day',
        format: 'robot_timed',
        tables: 1,
        cycle_seconds: 300,
        confirmed: false,
        slots: []
      });
    if (fn === 'competition_leaderboard') return reply([]);
    if (url.pathname.includes('/learners')) return reply([{ grade: 5 }]);
    return reply(fn.includes('rpc') || url.pathname.includes('/rpc/') ? null : []);
  });
  return calls;
}

async function signIn(page: Page) {
  await page.goto('/class/');
  await page.evaluate(
    async ({ id, token }) => {
      await new Promise<void>((resolve, reject) => {
        const req = indexedDB.open('rfa-learners', 1);
        req.onupgradeneeded = () =>
          req.result.createObjectStore('sessions', { keyPath: 'learnerId' });
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const tx = req.result.transaction('sessions', 'readwrite');
          tx.objectStore('sessions').put({
            learnerId: id,
            nickname: 'Sipho',
            avatar: 'rocket',
            token,
            expiresAt: Math.floor(Date.now() / 1000) + 86400
          });
          tx.oncomplete = () => resolve();
        };
      });
      sessionStorage.setItem('rfa-learner-now', JSON.stringify({ id, at: Date.now() }));
    },
    { id: LEARNER, token: TOKEN }
  );
}

test.describe('My event (EV-ME-a)', () => {
  test("the learner's home shows the next slot counted in teams", async ({ page }) => {
    serve(page);
    await signIn(page);
    await page.goto('/me/');
    const card = page.getByTestId('next-slot');
    await expect(card).toContainText('Robot Day');
    await expect(card.getByTestId('next-slot-standing')).toHaveText('On deck: 2 teams before you');
    await expect(card.getByRole('link', { name: 'Open My event' })).toHaveAttribute(
      'href',
      `/competitions/my-event/?c=${ID}`
    );
  });

  test('My event: the slot, the programme with a filter, and Watch with the pin', async ({
    page
  }) => {
    serve(page, { before: 1 });
    await signIn(page);
    await page.goto(`/competitions/my-event/?c=${ID}`);
    await expect(page.getByTestId('next-slot-standing')).toHaveText(
      "You're next: one team before you"
    );
    await expect(page.getByTestId('next-slot')).toContainText('Table 1, run 1');
    await expect(page.getByTestId('next-slot')).toContainText('planned');
    const slots = page.getByTestId('my-event-slots').getByRole('listitem');
    await expect(slots).toHaveCount(5);
    await page.getByTestId('filter-table').selectOption('2');
    await expect(slots).toHaveCount(2);
    await page.getByTestId('filter-table').selectOption('');
    await page.getByTestId('filter-mine').check();
    await expect(slots).toHaveCount(1);
    await expect(slots.first()).toContainText('Ants');
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(results.violations).toEqual([]);

    await page.getByRole('link', { name: 'Sumo Day' }).click();
    await expect(page).toHaveURL(new RegExp(`follow/\\?c=${OTHER}&pin=${ID}`));
    const pin = page.getByTestId('my-event-pin');
    await expect(pin.getByTestId('next-slot-standing')).toHaveText(
      "You're next: one team before you"
    );
    await expect(pin.getByRole('link', { name: 'Back to My event' })).toBeVisible();
  });

  test('offline: the last copy with "as at"', async ({ page }) => {
    const down = { now: false };
    serve(page, { down });
    await signIn(page);
    await page.goto(`/competitions/my-event/?c=${ID}`);
    await expect(page.getByTestId('next-slot-standing')).toHaveText('On deck: 2 teams before you');
    down.now = true;
    await page.reload();
    await expect(page.getByTestId('next-slot-standing')).toHaveText('On deck: 2 teams before you');
    await expect(page.getByTestId('next-slot')).toContainText('Not live: as at');
  });

  test('signed out, My event says to sign in on Me', async ({ page }) => {
    serve(page);
    await page.goto(`/competitions/my-event/?c=${ID}`);
    await expect(page.getByRole('alert')).toHaveText(
      "Sign in on Me first to see your team's slot."
    );
    await expect(page.getByRole('link', { name: 'Go to Me' })).toBeVisible();
  });
});
