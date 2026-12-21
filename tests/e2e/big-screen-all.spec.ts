// Big screen CI v1.1 §2a: several events on one screen. One panel per event, the next runs
// across all events, rotation, and a "Reconnecting…" chip on only the panel whose news stopped.
// EV-BS3: the day's name and each event's hall, the round, a run's score items, the Last run strip
// and the special awards.
import { expect, test } from './fixtures';

const A = '44444444-4444-4444-8444-444444444444';
const B = '55555555-5555-4555-8555-555555555555';
const start = new Date('2026-12-20T09:00:00Z').getTime();
const at = (minutes: number) => new Date(start + minutes * 60_000).toISOString();

const C = '66666666-6666-4666-8666-666666666666';
const scored = {
  team: 'Bolts',
  run: 1,
  arena: 1,
  slot: 1,
  time_ms: null,
  penalties: 0,
  did_not_finish: false,
  points: 45,
  items: [{ label: 'Rhinos found', count: 2, max: 3 }],
  at: at(0)
};
const display = (name: string, team: string, slots = true) => ({
  name,
  day_name: 'Regional Robotics Day',
  venue: slots ? 'Hall B' : 'Hall C',
  tables_last: slots ? [scored] : [],
  last_run: slots ? scored : null,
  special_awards: [{ kind: 'teamwork', name: null, team: 'Gears' }],
  format: slots ? 'robot_timed' : 'robot_showcase',
  tables: 1,
  cycle_seconds: 120,
  confirmed: false,
  slots: slots
    ? [
        { arena: 1, slot: 1, starts_at: at(-1), kind: 'run', run: 1, team },
        { arena: 1, slot: 2, starts_at: at(5), kind: 'run', run: 1, team: `${team} Two` }
      ]
    : []
});

async function serve(page: import('@playwright/test').Page, down: { b: boolean }) {
  await page.route('**/db/**', async (route) => {
    const fn = new URL(route.request().url()).pathname.replace('/db/rest/v1/rpc/', '');
    const id = (route.request().postDataJSON() as { p_id?: string } | null)?.p_id;
    if (id === B && down.b) return route.abort('internetdisconnected');
    const reply = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (fn === 'competition_display')
      return reply(
        id === A
          ? display('Rhino Patrol', 'Bolts')
          : id === C
            ? { ...display('Rhino Final', 'Bolts'), confirmed: true }
            : display('Showcase', 'Nuts', false)
      );
    if (fn === 'competition_leaderboard')
      return reply(
        id !== B
          ? [
              {
                bracket: '',
                place: 1,
                kind: 'team',
                name: 'Bolts',
                organisation: null,
                status: 'done',
                score: null,
                time_ms: 12470
              },
              {
                bracket: '',
                place: 2,
                kind: 'team',
                name: 'Gears',
                organisation: null,
                status: 'done',
                score: null,
                time_ms: 14010
              }
            ]
          : [
              {
                bracket: '',
                place: 1,
                kind: 'team',
                name: 'Nuts',
                organisation: null,
                status: 'done',
                score: 40,
                time_ms: null
              },
              {
                bracket: '',
                place: 2,
                kind: 'team',
                name: 'Cogs',
                organisation: null,
                status: 'entered',
                score: null,
                time_ms: null
              }
            ]
      );
    return reply(null);
  });
}

test('the All events view shows a panel per event and marks only the one that dropped', async ({
  page
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.clock.install({ time: start });
  const down = { b: false };
  await serve(page, down);
  await page.goto(`/competitions/screen/?events=${A},${B}&full=1`);
  const all = page.getByTestId('all-events');
  // Both events give the same day: its name leads the header (EV-BS3).
  await expect(all.getByTestId('screen-day-name')).toHaveText('Regional Robotics Day');
  await expect(all).toContainText('All events');
  await expect(all).toContainText('2 events live');
  const panels = all.getByTestId('event-panel');
  await expect(panels).toHaveCount(2);
  const rhino = all.getByRole('region', { name: 'Rhino Patrol' });
  const show = all.getByRole('region', { name: 'Showcase' });
  await expect(rhino).toContainText('Now Bolts (Run 1)');
  await expect(rhino).toContainText('Hall B');
  await expect(rhino).toContainText('Round 1 running');
  await expect(rhino).toContainText('0:12.47');
  // A judged event without a timer: how many teams are judged.
  await expect(show).toContainText('1 of 2 teams judged');
  await expect(show).toContainText('40 pts');
  await expect(all.getByRole('region', { name: 'Coming up' })).toContainText(
    'Rhino Patrol · Bolts Two'
  );

  down.b = true;
  await page.clock.fastForward(21_000);
  await expect(show.getByTestId('panel-reconnecting')).toContainText(
    /Reconnecting… results as at \d\d:\d\d/
  );
  await expect(rhino.getByTestId('panel-reconnecting')).toHaveCount(0);
  await expect(all).toContainText('1 events live');
});

test('the All events view rotates through each event full screen', async ({ page }) => {
  await page.clock.install({ time: start });
  await serve(page, { b: false });
  await page.goto(`/competitions/screen/?events=${A},${B}&rotate=20`);
  const all = page.getByTestId('all-events');
  await expect(all.getByTestId('event-panel')).toHaveCount(2);
  await expect(all).toContainText('Rotating');
  await page.clock.fastForward(20_500);
  await expect(all.getByTestId('event-panel')).toHaveCount(1);
  await expect(all.getByRole('region', { name: 'Rhino Patrol' })).toBeVisible();
  await page.clock.fastForward(20_000);
  await expect(all.getByRole('region', { name: 'Showcase' })).toBeVisible();
  await page.clock.fastForward(20_000);
  await expect(all.getByTestId('event-panel')).toHaveCount(2);
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(await page.evaluate(() => window.innerWidth));
});

test('without an event the screen asks which events to show', async ({ page }) => {
  await page.goto('/competitions/screen/');
  await expect(page.getByTestId('screen-picker')).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Choose what the big screen shows' })
  ).toBeVisible();
});

test("one event's screen shows its hall, the run's items, the last run and the special awards", async ({
  page
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.clock.install({ time: start });
  await serve(page, { b: false });
  await page.goto(`/competitions/screen/?c=${C}&full=1`);
  const screen = page.getByTestId('big-screen');
  await expect(screen.getByTestId('screen-venue')).toHaveText('Hall B');
  await expect(screen).toContainText('Round 1 running');
  const progress = screen.getByTestId('table-progress');
  await expect(progress).toContainText('Bolts · Run 1');
  await expect(progress).toContainText('Rhinos found');
  await expect(progress).toContainText('●●○');
  await expect(progress).toContainText('2 of 3');
  await expect(screen.getByTestId('screen-last-run')).toContainText(
    /Last run\s*Bolts\s*Run 1\s*Table 1\s*45 pts/
  );
  // The views turn every 15 seconds until the awards come round.
  const awards = screen.getByTestId('screen-special-awards');
  for (let i = 0; i < 6 && !(await awards.isVisible()); i++) {
    await page.clock.fastForward(15_000);
    await page.waitForTimeout(200);
  }
  await expect(awards).toContainText('Teamwork award');
  await expect(screen.getByTestId('screen-special-awards')).toContainText('Gears');
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(await page.evaluate(() => window.innerWidth));
});
