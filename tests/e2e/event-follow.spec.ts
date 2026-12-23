// Event builder EV-71 (EV-FO; migration 0356): follow this event remotely on a phone. Signed out,
// anyone who can see the event follows now and next, the leaderboard and the stream link (marked
// as leaving our site); the results once confirmed; the last news kept with "as at" when the
// connection drops; and a plain message when following is switched off for the event. EV-FO-b1
// (migration 0357): the organiser's announcements for everyone, the organiser's form checked
// on the page, and one anonymous count of the opening. EV-FO-b2 (migration 0379): a signed-in
// adult follows a team by its nickname; signed out, the page says to sign in. EV-FO-b3c
// (migration 0388): when following needs a Follow ticket, the page offers only the event's Follow
// tickets until the visitor holds one.
import AxeBuilder from '@axe-core/playwright';
import type { Page, Route } from '@playwright/test';
import { expect, test } from './fixtures';

const ID = '44444444-4444-4444-8444-444444444444';
const start = Date.parse('2027-03-06T08:00:00Z');
const at = (min: number) => new Date(start + min * 60_000).toISOString();
const row = (place: number, name: string) => ({
  bracket: '4-6',
  place,
  kind: 'team',
  name,
  organisation: null,
  status: 'done',
  score: null,
  time_ms: 12470 + place * 1000
});

function serve(
  page: Page,
  opts: {
    on?: boolean;
    confirmed?: boolean;
    down?: { now: boolean };
    organiser?: boolean;
    ticket?: boolean;
  }
) {
  const calls: string[] = [];
  const followed = new Set<string>();
  void page.route('**/db/**', async (route: Route) => {
    const fn = new URL(route.request().url()).pathname.replace('/db/rest/v1/rpc/', '');
    calls.push(fn);
    if (opts.down?.now) return route.abort('internetdisconnected');
    const reply = (body: unknown) => route.fulfill({ json: body });
    if (fn === 'event_follow')
      return reply({
        id: ID,
        name: 'Robot Day',
        on: opts.on ?? true,
        stream_url: 'https://stream.example.org/live',
        announcements: [
          { id: 'a2', body: 'Table 1 starts 10 minutes late', at: at(-2) },
          { id: 'a1', body: 'Lunch until 13:00', at: at(-30) }
        ],
        can_post: opts.organiser ?? false,
        ticket: opts.ticket ?? false,
        may_follow: !opts.ticket
      });
    if (fn === 'event_tickets') {
      const type = (id: string, name: string, follow: boolean) => ({
        id,
        name,
        kind: 'free',
        price_cents: 0,
        early_price_cents: null,
        early_until: null,
        sales_end: null,
        capacity: 500,
        max_per_order: 10,
        allow_invoice: false,
        sponsorable: false,
        price_now: 0,
        fee_now: 0,
        left: 500,
        sponsored_left: 0,
        on_sale: true,
        follow
      });
      return reply([type('k1', 'Follow from home', true), type('k2', 'Spectator', false)]);
    }
    if (fn === 'count_event_follow') {
      expect(route.request().headers()['authorization']).toBeUndefined();
      return reply(true);
    }
    if (fn === 'competition_display')
      return reply({
        name: 'Robot Day',
        venue: 'Hall B',
        format: 'robot_timed',
        tables: 1,
        cycle_seconds: 120,
        confirmed: opts.confirmed ?? false,
        slots: [
          { arena: 1, slot: 1, starts_at: at(-1), kind: 'run', run: 1, team: 'Rhino Rangers' },
          { arena: 1, slot: 2, starts_at: at(1), kind: 'run', run: 1, team: 'Thunder Hooves' }
        ]
      });
    if (fn === 'event_follow_teams')
      return reply([
        {
          id: 't1',
          name: 'Rhino Rangers',
          school: 'Sunrise Primary',
          following: followed.has('t1')
        },
        { id: 't2', name: null, school: 'Hill School', following: followed.has('t2') }
      ]);
    if (fn === 'follow_event_team') {
      const b = route.request().postDataJSON() as { p_team: string; p_follow: boolean };
      if (b.p_follow) followed.add(b.p_team);
      else followed.delete(b.p_team);
      return reply(null);
    }
    if (fn === 'competition_leaderboard')
      return reply([row(1, 'Bush Patrol'), row(2, 'Dust Devils'), row(3, 'Horn Heroes')]);
    return reply(null);
  });
  return calls;
}

const check = async (page: Page) => {
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
};

test('anyone follows now and next, the leaderboard and the stream link, signed out', async ({
  page
}) => {
  await page.clock.install({ time: start });
  const calls = serve(page, {});
  await page.goto(`/competitions/follow/?c=${ID}`);
  const tables = page.getByTestId('follow-tables');
  await expect(tables).toContainText('Rhino Rangers');
  await expect(tables).toContainText('Thunder Hooves');
  await expect(page.getByTestId('follow-board')).toContainText('Bush Patrol');
  await expect(page.getByTestId('follow-results')).toHaveCount(0);
  const stream = page.getByTestId('follow-stream');
  await expect(stream.getByRole('link', { name: 'Watch the live stream' })).toHaveAttribute(
    'href',
    'https://stream.example.org/live'
  );
  await expect(stream).toContainText('another site');
  const news = page.getByTestId('follow-news');
  await expect(news.getByRole('listitem').first()).toContainText('Table 1 starts 10 minutes late');
  await expect(news).toContainText('Lunch until 13:00');
  await expect(news.getByRole('button')).toHaveCount(0);
  await expect(page.getByTestId('follow-post')).toHaveCount(0);
  await check(page);
  // No chat, comments or video: only the big screen's own calls and the follow check.
  expect(new Set(calls)).toEqual(
    new Set([
      'event_follow',
      'count_event_follow',
      'competition_display',
      'competition_leaderboard',
      'competition_bracket',
      'event_now_next'
    ])
  );
});

test('the results show once confirmed', async ({ page }) => {
  await page.clock.install({ time: start });
  serve(page, { confirmed: true });
  await page.goto(`/competitions/follow/?c=${ID}`);
  const results = page.getByTestId('follow-results');
  await expect(results).toContainText('First place');
  await expect(results).toContainText('Bush Patrol');
  await check(page);
});

test('keeps the last news with "as at" when the connection drops', async ({ page }) => {
  await page.clock.install({ time: start });
  const down = { now: false };
  serve(page, { down });
  await page.goto(`/competitions/follow/?c=${ID}`);
  await expect(page.getByTestId('follow-tables')).toContainText('Rhino Rangers');
  down.now = true;
  await page.clock.fastForward(31_000);
  await expect(page.getByTestId('follow-status')).toContainText('Not live: results as at');
  await expect(page.getByTestId('follow-board')).toContainText('Bush Patrol');
});

test('says so when following is switched off for the event', async ({ page }) => {
  const calls = serve(page, { on: false });
  await page.goto(`/competitions/follow/?c=${ID}`);
  await expect(page.getByTestId('follow-off')).toContainText("Following isn't switched on");
  expect(calls).not.toContain('competition_display');
  await check(page);
});

test('the organiser sees the announcement form, checked on the page', async ({ page }) => {
  await page.clock.install({ time: start });
  serve(page, { organiser: true });
  await page.goto(`/competitions/follow/?c=${ID}`);
  const form = page.getByTestId('follow-post');
  await expect(form).toBeVisible();
  await expect(page.getByTestId('follow-news').getByRole('button', { name: 'Remove' })).toHaveCount(
    2
  );
  await form.getByLabel('Post an announcement').fill('Watch at https://example.org');
  await form.getByRole('button', { name: 'Post' }).click();
  await expect(form.getByRole('status')).toContainText("can't have links");
  await check(page);
});

test('signed out, Follow a team asks to sign in', async ({ page }) => {
  await page.clock.install({ time: start });
  serve(page, {});
  await page.goto(`/competitions/follow/?c=${ID}`);
  const box = page.getByTestId('follow-team');
  await expect(box).toContainText('Sign in as an adult to follow a team.');
  await expect(box.getByRole('button')).toHaveCount(0);
});

test('a signed-in adult follows a team by its nickname', async ({ page }) => {
  await page.clock.install({ time: start });
  await page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });
  const calls = serve(page, {});
  await page.goto(`/competitions/follow/?c=${ID}`);
  const box = page.getByTestId('follow-team');
  await expect(box).toContainText('Rhino Rangers');
  // A name waiting for a moderator shows as its school.
  await expect(box).toContainText('Team from Hill School');
  const row = box.getByRole('listitem').filter({ hasText: 'Rhino Rangers' });
  await row.getByRole('button', { name: 'Follow' }).click();
  await expect(row.getByRole('button', { name: 'Stop following' })).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  await expect(box).toContainText('You follow 1 of at most 10 teams.');
  expect(calls).toContain('follow_event_team');
  await check(page);
});

test('when following needs a Follow ticket, only the Follow tickets are offered', async ({
  page
}) => {
  const calls = serve(page, { ticket: true });
  await page.goto(`/competitions/follow/?c=${ID}`);
  const card = page.getByTestId('follow-ticket');
  await expect(card).toContainText('needs a Follow ticket');
  await expect(card.getByTestId('buy-tickets')).toContainText('Follow from home');
  await expect(card.getByTestId('follow-ticket-note')).toContainText('not entry');
  await expect(card).not.toContainText('Spectator');
  await expect(page.getByTestId('follow-news')).toHaveCount(0);
  await expect(page.getByTestId('follow-team')).toHaveCount(0);
  expect(calls).not.toContain('competition_display');
  await check(page);
});
