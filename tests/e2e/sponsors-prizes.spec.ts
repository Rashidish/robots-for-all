// Competitions CPT-7 (docs/specs/competitions.md §4.6, CP-32, CP-33): an official competition's
// sponsor and prizes beside its leaderboard (the drafts preview shows them; live, the site
// switches decide), and a winner's teacher confirms a prize was handed over. The /db/ proxy is
// faked here; the database checks who may confirm (packages/db sponsors-prizes tests).
import { expect, test } from './fixtures';

const ID = '55555555-5555-4555-8555-555555555555';
const PRIZE = '66666666-6666-4666-8666-666666666666';
const official = {
  id: ID,
  official: true,
  name: 'National Robot Race',
  description: null,
  format: 'sim_challenge',
  world_id: 'bump-maze',
  brackets: ['4-6'],
  opens_at: '2026-01-01T08:00:00Z',
  closes_at: '2026-01-02T17:00:00Z',
  team_min: 1,
  team_max: 3,
  entry: 'open',
  visibility: 'public',
  organiser: 'Robots For All',
  province: null,
  state: 'closed',
  groups: 0
};
const LOGO =
  'data:image/svg+xml;base64,' +
  Buffer.from(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2 1"><rect width="2" height="1"/></svg>'
  ).toString('base64');

test('sponsor and prizes beside the leaderboard; the teacher confirms a hand-over', async ({
  page
}) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });
  let handed: string | null = null;
  const confirmed: unknown[] = [];
  await page.route('**/db/**', async (route) => {
    const fn = new URL(route.request().url()).pathname.replace('/db/rest/v1/rpc/', '');
    const reply = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (fn === 'competitions_list') return reply([official]);
    if (fn === 'competition_leaderboard')
      return reply([
        {
          bracket: '4-6',
          no_fee: false,
          place: 1,
          kind: 'team',
          name: 'Bolts',
          organisation: 'Sizwe Primary',
          province: 'Gauteng',
          status: 'done',
          score: null,
          time_ms: 12340,
          mine: false,
          provisional: false
        }
      ]);
    if (fn === 'competition_sponsor')
      return reply([
        {
          name: 'Acme Tools',
          message: 'Proud to back young builders',
          link: 'https://example.org/',
          logo: LOGO
        }
      ]);
    if (fn === 'prizes_for')
      return reply([
        {
          prize: PRIZE,
          place: 1,
          award_kind: null,
          award_name: null,
          what: 'A robot kit for the class',
          value: '500_to_2000',
          provided_by: 'Acme Tools',
          bracket: '4-6',
          winner: 'Bolts',
          handed_over_at: handed,
          mine: true
        }
      ]);
    if (fn === 'confirm_prize_handover') {
      confirmed.push(route.request().postDataJSON());
      handed = '2026-12-04T10:00:00Z';
      return reply(null);
    }
    return route.fulfill({ status: 404, body: '{}' });
  });
  await page.goto(`/competitions/?c=${ID}`);
  const board = page.getByRole('region', { name: 'Leaderboard' });
  const sponsor = board.getByRole('complementary', { name: 'Sponsor' });
  await expect(sponsor).toContainText('Sponsored by');
  await expect(sponsor.getByRole('link', { name: 'Acme Tools' })).toHaveAttribute(
    'rel',
    'sponsored noopener noreferrer'
  );
  await expect(sponsor.locator('img')).toHaveAttribute('src', /^data:image\/svg\+xml;base64,/);
  const prizes = board.getByRole('region', { name: 'Prizes' });
  await expect(prizes).toContainText('1st place: A robot kit for the class');
  await expect(prizes).toContainText('R500 to R2 000');
  await expect(prizes).toContainText('Bolts (Grades 4 to 6): waiting to be handed over');
  await prizes.getByRole('button', { name: 'Confirm it was handed over' }).click();
  await expect(prizes).toContainText('Bolts (Grades 4 to 6): handed over');
  expect(confirmed).toEqual([{ p_prize: PRIZE, p_bracket: '4-6', p_winner: 'Bolts' }]);
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
});
