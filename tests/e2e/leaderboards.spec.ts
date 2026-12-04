// Competitions CPT-3 (docs/specs/competitions.md §3): an official competition's public leaderboard
// shows nicknames and schools only; a parent-hidden nickname shows as "Learner from <school>"; the
// board is kept on the phone for looking at offline. The /db/ proxy is faked here; the database
// decides who sees a board and which names show (packages/db tests).
import { expect, test } from './fixtures';

const ID = '22222222-2222-4222-8222-222222222222';
const official = {
  id: ID,
  official: true,
  name: 'National Maze Day',
  description: null,
  format: 'maze_day',
  world_id: 'bump-maze',
  brackets: ['R-3', '4-6'],
  opens_at: '2026-01-01T08:00:00Z',
  closes_at: '2026-01-02T17:00:00Z',
  team_min: 1,
  team_max: 1,
  entry: 'open',
  visibility: 'public',
  organiser: 'Robots For All',
  province: null,
  state: 'closed',
  groups: 0
};
const row = (o: Record<string, unknown>) => ({
  bracket: '4-6',
  no_fee: false,
  place: 1,
  kind: 'learner',
  name: 'Zee',
  organisation: 'Sizwe Primary',
  province: 'Gauteng',
  status: 'done',
  score: null,
  time_ms: 12340,
  mine: false,
  provisional: true,
  ...o
});

test('a public leaderboard shows nicknames and schools; a hidden nickname shows the school', async ({
  page
}) => {
  let offline = false;
  const auth: (string | null)[] = [];
  await page.route('**/db/**', async (route) => {
    if (offline) return route.abort('internetdisconnected');
    const url = new URL(route.request().url());
    const reply = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.pathname === '/db/rest/v1/rpc/competitions_list') return reply([official]);
    if (url.pathname === '/db/rest/v1/rpc/competition_leaderboard') {
      auth.push(route.request().headers()['authorization'] ?? null);
      return reply([
        row({}),
        row({ place: 2, name: null, time_ms: 15000, no_fee: true }),
        row({ bracket: 'R-3', name: 'Amo', time_ms: 30000 })
      ]);
    }
    return route.fulfill({ status: 404, body: '{}' });
  });
  await page.goto(`/competitions/?c=${ID}`);
  const board = page.getByRole('region', { name: 'Leaderboard' });
  await expect(board.getByText('Zee', { exact: true })).toBeVisible();
  await expect(board.getByText('Learner from Sizwe Primary')).toBeVisible();
  await expect(board.getByText('Provisional', { exact: false })).toBeVisible();
  await expect(board.getByRole('heading', { name: 'Grades R to 3' })).toBeVisible();
  await expect(board.getByText('12.3 s')).toBeVisible();
  // Signed out: asked for without a session.
  expect(auth).toEqual([null]);
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);

  // Offline later: the board kept on the phone still shows.
  offline = true;
  await page.getByRole('button', { name: 'Leaderboard' }).click(); // close
  await page.getByRole('button', { name: 'Leaderboard' }).click(); // open again
  await expect(board.getByText('Saved on this phone', { exact: false })).toBeVisible();
  await expect(board.getByText('Zee', { exact: true })).toBeVisible();
});
