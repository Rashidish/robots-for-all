// Competitions CPT-4b (docs/specs/competitions.md CP-14 to CP-19): an organiser checks a team in,
// inspects its robot and moves a run in the schedule; the big screen shows now, next and on deck,
// and keeps the last state when the connection drops. The /db/ proxy is faked here; the database
// checks every rule (packages/db event-day tests).
import { expect, test } from './fixtures';

const ID = '33333333-3333-4333-8333-333333333333';
const BOLTS = '44444444-4444-4444-8444-444444444444';
const NUTS = '55555555-5555-4555-8555-555555555555';
const ITEMS = ['size', 'battery', 'no_mains', 'no_coin_cells', 'safe_edges', 'own_work'];
const at = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();

test('event day: check in, inspect, move a run', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });
  const calls: { fn: string; body: unknown }[] = [];
  let checked: string | null = null;
  let inspection: string | null = null;
  await page.route('**/db/**', async (route) => {
    const fn = new URL(route.request().url()).pathname.replace('/db/rest/v1/rpc/', '');
    const reply = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    calls.push({ fn, body: route.request().postDataJSON() });
    if (fn === 'competition_event_day')
      return reply({
        id: ID,
        name: 'Robot Race',
        format: 'robot_timed',
        walk_ins: true,
        tables: 1,
        cycle_seconds: 120,
        organiser: true,
        items: ITEMS,
        teams: [
          {
            id: BOLTS,
            name: 'Bolts',
            class: 'Grade 5A',
            walk_in: false,
            members: ['Zee'],
            checked_in: checked,
            inspection,
            checks: null,
            reason: null
          },
          {
            id: NUTS,
            name: 'Nuts',
            class: 'Grade 5A',
            walk_in: false,
            members: ['Amo'],
            checked_in: null,
            inspection: null,
            checks: null,
            reason: null
          },
          {
            id: '00000000-0000-4000-8000-0000000000e3',
            name: 'Rhinos',
            class: null,
            walk_in: false,
            guest: true,
            school: 'Sunrise Primary',
            seats: 3,
            members: [],
            checked_in: null,
            inspection: null,
            checks: null,
            reason: null
          }
        ],
        schedule: [
          { arena: 1, slot: 1, starts_at: at(60), kind: 'run', team: BOLTS, run: 1 },
          { arena: 1, slot: 2, starts_at: at(62), kind: 'run', team: NUTS, run: 1 }
        ]
      });
    if (fn === 'check_in_team') checked = 'here';
    if (fn === 'inspect_robot') inspection = 'passed';
    return reply(null);
  });
  await page.goto(`/competitions/event/?c=${ID}`);
  await expect(page.getByRole('heading', { name: 'Robot Race' })).toBeVisible();
  // An approved guest team (EV-f part 3b): its school, no names.
  await expect(
    page
      .getByRole('listitem')
      .filter({ hasText: 'Rhinos' })
      .getByText('Guest team, Sunrise Primary')
  ).toBeVisible();
  await page
    .getByRole('listitem')
    .filter({ hasText: 'Bolts' })
    .getByRole('button', { name: 'Here' })
    .click();
  await expect(page.getByText('Bolts: Here')).toBeVisible();

  await page.getByRole('button', { name: 'Inspection' }).click();
  await page
    .getByRole('listitem')
    .filter({ hasText: 'Bolts' })
    .getByRole('button', { name: 'Inspect' })
    .click();
  const pass = page.getByRole('button', { name: 'Pass', exact: true });
  await expect(pass).toBeDisabled();
  for (const box of await page.getByRole('checkbox').all()) await box.check();
  await pass.click();
  await expect(page.getByRole('status')).toHaveText('Passed');
  expect(calls.find((c) => c.fn === 'inspect_robot')?.body).toEqual({
    p_team: BOLTS,
    p_result: 'passed',
    p_checks: Object.fromEntries(ITEMS.map((i) => [i, true])),
    p_reason: ''
  });

  await page.getByRole('button', { name: 'Schedule', exact: true }).click();
  await page
    .getByRole('button', { name: /Move later/ })
    .first()
    .click();
  await expect
    .poll(() => calls.find((c) => c.fn === 'swap_schedule_slots')?.body)
    .toEqual({
      p_id: ID,
      p_arena: 1,
      p_slot: 1,
      p_to_arena: 1,
      p_to_slot: 2
    });
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
});

test('the big screen shows now, next and on deck, and keeps the last state offline', async ({
  page
}) => {
  let offline = false;
  await page.route('**/db/**', async (route) => {
    if (offline) return route.abort('internetdisconnected');
    const fn = new URL(route.request().url()).pathname.replace('/db/rest/v1/rpc/', '');
    const reply = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (fn === 'competition_display')
      return reply({
        name: 'Robot Race',
        format: 'robot_timed',
        tables: 1,
        cycle_seconds: 120,
        confirmed: false,
        slots: [
          { arena: 1, slot: 1, starts_at: at(-1), kind: 'run', run: 1, team: 'Bolts' },
          { arena: 1, slot: 2, starts_at: at(1), kind: 'break', run: null, team: null },
          { arena: 1, slot: 3, starts_at: at(3), kind: 'run', run: 1, team: 'Nuts' }
        ]
      });
    if (fn === 'competition_leaderboard') return reply([]);
    return reply(null);
  });
  await page.goto(`/competitions/screen/?c=${ID}&table=1`);
  const table = page.getByRole('region', { name: 'Table 1' });
  await expect(table).toContainText('Now Bolts (Run 1)');
  await expect(table).toContainText('Next Break');
  await expect(table).toContainText('On deck Nuts (Run 1)');
  offline = true;
  await page.reload();
  // Big screen CI §3: a gold "Reconnecting…" chip with the time of the news on screen.
  await expect(
    page.getByRole('status').filter({ hasText: /Reconnecting… results as at \d\d:\d\d/ })
  ).toBeVisible();
  await expect(page.getByRole('region', { name: 'Table 1' })).toContainText('Bolts');
});

// Projector mode (event builder EV-51): ?full=1 opens the big screen over the whole window, with
// no site header or menu, text sized to the screen, the screen kept awake, and a way back.
for (const size of [
  { width: 1280, height: 720 },
  { width: 1024, height: 768 }
]) {
  test(`the big screen in projector mode at ${size.width}x${size.height}`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.addInitScript(() => {
      const w = window as unknown as { wakeAsks: number };
      w.wakeAsks = 0;
      Object.defineProperty(navigator, 'wakeLock', {
        value: {
          request: () => {
            w.wakeAsks += 1;
            return Promise.resolve({ release: () => Promise.resolve() });
          }
        }
      });
    });
    await page.route('**/db/**', async (route) => {
      const fn = new URL(route.request().url()).pathname.replace('/db/rest/v1/rpc/', '');
      const reply = (body: unknown) =>
        route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
      if (fn === 'competition_display')
        return reply({
          name: 'Rhino Patrol Challenge',
          format: 'robot_timed',
          tables: 2,
          cycle_seconds: 120,
          confirmed: false,
          slots: [
            { arena: 1, slot: 1, starts_at: at(-1), kind: 'run', run: 1, team: 'Bolts' },
            { arena: 2, slot: 1, starts_at: at(-1), kind: 'run', run: 1, team: 'Nuts' }
          ]
        });
      if (fn === 'competition_leaderboard') return reply([]);
      return reply(null);
    });
    await page.goto(`/competitions/screen/?c=${ID}&full=1`);
    const screen = page.getByTestId('big-screen');
    await expect(screen.getByRole('region', { name: 'Table 2' })).toContainText('Nuts');
    // It covers the window: the top-left corner and the bottom are the big screen, not the site.
    const covers = () =>
      page.evaluate(() => {
        const el = document.querySelector('[data-testid="big-screen"]');
        const corners = [
          [5, 5],
          [window.innerWidth - 5, window.innerHeight - 5]
        ];
        return corners.every(([x, y]) => el?.contains(document.elementFromPoint(x ?? 0, y ?? 0)));
      });
    expect(await covers()).toBe(true);
    // Large text: the timer is at least a tenth of the screen's height.
    const timer = await screen.locator('.timer').first().boundingBox();
    expect(timer?.height ?? 0).toBeGreaterThan(size.height / 10);
    // Both tables fit on the screen without scrolling.
    expect(
      await screen.evaluate(
        (el) => el.scrollHeight <= el.clientHeight && el.scrollWidth <= el.clientWidth
      )
    ).toBe(true);
    expect(await page.evaluate(() => (window as unknown as { wakeAsks: number }).wakeAsks)).toBe(1);

    // Escape leaves projector mode (in the browser's own full-screen view, its Escape does).
    await page.keyboard.press('Escape');
    await expect(page).not.toHaveURL(/full=1/);
    expect(await covers()).toBe(false);
    await page.getByTestId('screen-full').click();
    await expect(page).toHaveURL(/full=1/);
    expect(await covers()).toBe(true);
    await page.getByTestId('screen-full-exit').click();
    await expect(page).not.toHaveURL(/full=1/);
    expect(await covers()).toBe(false);
  });
}

// Voice VO-d5: the big screen says the countdown once someone turns Sound on (and only then).
test('the big screen says "One minute left" once Sound is on', async ({ page }) => {
  await page.addInitScript(() => {
    const said: string[] = [];
    (window as unknown as { said: string[] }).said = said;
    Object.defineProperty(window, 'speechSynthesis', {
      value: {
        speaking: false,
        pending: false,
        speak: (u: { text: string }) => said.push(u.text),
        cancel: () => {}
      }
    });
  });
  // The run started 57 seconds ago in a two-minute cycle: one minute left in about 3 seconds.
  const started = new Date(Date.now() - 57_000).toISOString();
  await page.route('**/db/**', async (route) => {
    const fn = new URL(route.request().url()).pathname.replace('/db/rest/v1/rpc/', '');
    const reply = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (fn === 'competition_display')
      return reply({
        name: 'Robot Race',
        format: 'robot_timed',
        tables: 1,
        cycle_seconds: 120,
        confirmed: false,
        slots: [{ arena: 1, slot: 1, starts_at: started, kind: 'run', run: 1, team: 'Bolts' }]
      });
    if (fn === 'competition_leaderboard') return reply([]);
    return reply(null);
  });
  await page.goto(`/competitions/screen/?c=${ID}&table=1`);
  const sound = page.getByTestId('screen-sound');
  await expect(sound).toHaveAttribute('aria-pressed', 'false');
  await sound.click();
  await expect(sound).toHaveAttribute('aria-pressed', 'true');
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { said: string[] }).said), {
      timeout: 10_000
    })
    .toEqual(['One minute left.']);
});

// Event builder EV-94 (EV-VA-a): with voice announcements on, the big screen calls each team as it
// becomes next or on deck, once; the teams already waiting when Sound goes on aren't called.
test('the big screen calls teams to their table once Sound is on', async ({ page }) => {
  await page.addInitScript(() => {
    const said: string[] = [];
    (window as unknown as { said: string[] }).said = said;
    Object.defineProperty(window, 'speechSynthesis', {
      value: {
        speaking: false,
        pending: false,
        speak: (u: { text: string }) => said.push(u.text),
        cancel: () => {}
      }
    });
  });
  // The first run ends in about 3 seconds in a one-minute cycle.
  const first = Date.now() - 57_000;
  const at = (n: number) => new Date(first + n * 60_000).toISOString();
  const slot = (n: number, team: string) => ({
    arena: 1,
    slot: n + 1,
    starts_at: at(n),
    kind: 'run',
    run: 1,
    team
  });
  await page.route('**/db/**', async (route) => {
    const fn = new URL(route.request().url()).pathname.replace('/db/rest/v1/rpc/', '');
    const reply = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (fn === 'competition_display')
      return reply({
        name: 'Robot Race',
        format: 'robot_timed',
        tables: 1,
        cycle_seconds: 60,
        confirmed: false,
        slots: [slot(0, 'Bolts'), slot(1, 'Owls'), slot(2, 'Bees'), slot(3, 'Cobras')]
      });
    if (fn === 'event_voice')
      return reply({ on: true, can_edit: false, muted: false, moments: ['on_deck', 'next'] });
    if (fn === 'competition_leaderboard') return reply([]);
    return reply(null);
  });
  await page.goto(`/competitions/screen/?c=${ID}&table=1`);
  await page.getByTestId('screen-sound').click();
  const said = () => page.evaluate(() => (window as unknown as { said: string[] }).said);
  await expect
    .poll(said, { timeout: 10_000 })
    .toContain("Bees to Table 1, you're next. Cobras to Table 1, you're on deck.");
  expect((await said()).some((x) => x.includes('Owls'))).toBe(false);
});

// Event builder EV-95 (EV-VA-b1): the big screen says an announcement at its time or after the
// organiser's tap, once, and never one whose time is long past.
test('the big screen says programme announcements once Sound is on', async ({ page }) => {
  await page.addInitScript(() => {
    const said: string[] = [];
    (window as unknown as { said: string[] }).said = said;
    Object.defineProperty(window, 'speechSynthesis', {
      value: {
        speaking: false,
        pending: false,
        speak: (u: { text: string }) => said.push(u.text),
        cancel: () => {}
      }
    });
  });
  const soon = new Date(Date.now() + 3_000).toISOString();
  const tapped = new Date(Date.now() - 5_000).toISOString();
  const old = new Date(Date.now() - 3_600_000).toISOString();
  await page.route('**/db/**', async (route) => {
    const fn = new URL(route.request().url()).pathname.replace('/db/rest/v1/rpc/', '');
    const reply = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (fn === 'competition_display')
      return reply({
        name: 'Science Expo',
        format: 'robot_timed',
        tables: 1,
        cycle_seconds: 600,
        confirmed: false,
        slots: []
      });
    if (fn === 'event_voice')
      return reply({ on: true, can_edit: false, muted: false, moments: ['on_deck', 'next'] });
    if (fn === 'spoken_announcements')
      return reply([
        { id: 'a', text: 'Judging closes in 10 minutes.', at: soon, tapped_at: null },
        { id: 'b', text: 'Lunch is ready.', at: old, tapped_at: null },
        { id: 'c', text: 'Please go back to your tables.', at: null, tapped_at: tapped }
      ]);
    if (fn === 'competition_leaderboard') return reply([]);
    return reply(null);
  });
  await page.goto(`/competitions/screen/?c=${ID}`);
  await page.getByTestId('screen-sound').click();
  const said = () => page.evaluate(() => (window as unknown as { said: string[] }).said);
  await expect.poll(said, { timeout: 10_000 }).toContain('Please go back to your tables.');
  await expect.poll(said, { timeout: 10_000 }).toContain('Judging closes in 10 minutes.');
  const all = await said();
  expect(all.filter((x) => x.includes('Judging closes')).length).toBe(1);
  expect(all.some((x) => x.includes('Lunch'))).toBe(false);
});

// Event builder EV-13 to EV-16: the template's own checklist (a measurement and a note that
// doesn't stop the robot), the practice and round plans, and the badges page.
test('event day from a template: its checklist, plans and badges', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });
  const calls: { fn: string; body: unknown }[] = [];
  const team = (id: string, name: string, member: string) => ({
    id,
    name,
    class: 'Grade 5A',
    walk_in: false,
    members: [member],
    checked_in: 'here',
    inspection: null,
    checks: null,
    reason: null,
    attempt: 0
  });
  await page.route('**/db/**', async (route) => {
    const fn = new URL(route.request().url()).pathname.replace('/db/rest/v1/rpc/', '');
    const reply = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    calls.push({ fn, body: route.request().postDataJSON() });
    if (fn === 'competition_event_day')
      return reply({
        id: ID,
        name: 'Mission Day',
        format: 'robot_missions',
        walk_ins: false,
        tables: 1,
        cycle_seconds: 120,
        organiser: true,
        items: ITEMS,
        teams: [team(BOLTS, 'Bolts', 'Zee'), team(NUTS, 'Nuts', 'Amo')],
        schedule: [],
        rules: {
          inspection: {
            attempts: 2,
            items: [
              { id: 'width', label: 'Width', kind: 'measure', unit: 'cm', max: 25, fails: true },
              { id: 'tidy', label: 'Wires tidy', kind: 'yes_no', fails: false }
            ]
          },
          accreditation: { roles: ['participant', 'referee'], per_page: 6, show_team: true },
          practice: { boards: 1, slot_minutes: 5, slots_per_team: 1 },
          boards: { boards: 1, per_board: 2, pairing: 'random_balanced', rotate: true },
          qualifying: { rounds: 2, rank_by: 'best', best_n: 2, tiebreak: [] }
        }
      });
    return reply(null);
  });
  await page.goto(`/competitions/event/?c=${ID}`);
  await expect(page.getByRole('heading', { name: 'Mission Day' })).toBeVisible();
  await page.getByRole('button', { name: 'Inspection' }).click();
  await page
    .getByRole('listitem')
    .filter({ hasText: 'Bolts' })
    .getByRole('button', { name: 'Inspect' })
    .click();
  const pass = page.getByRole('button', { name: 'Pass', exact: true });
  const width = page.getByRole('spinbutton', { name: /Width/ });
  await width.fill('30');
  await expect(page.getByText('Outside the limits.')).toBeVisible();
  await expect(pass).toBeDisabled();
  await width.fill('22');
  await expect(pass).toBeEnabled();
  await pass.click();
  await expect
    .poll(() => calls.find((c) => c.fn === 'inspect_robot')?.body)
    .toEqual({
      p_team: BOLTS,
      p_result: 'passed',
      p_checks: { width: 22, tidy: false },
      p_reason: ''
    });

  await page.getByRole('button', { name: 'Schedule', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Practice slots' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Rounds' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);

  await page.getByRole('link', { name: 'Print badges' }).click();
  await expect(page).toHaveURL(/\/competitions\/badges\/\?c=/);
  // Two participants plus four blank referee badges.
  await expect(page.getByText('6 badges')).toBeVisible();
  await expect(page.locator('.badge').filter({ hasText: 'Zee' })).toContainText('Bolts');
  await expect(page.locator('.badge').filter({ hasText: 'Referee' })).toHaveCount(4);
});

// Event builder EV-21, EV-22: the results tab shows the database's ranking and knockout; the
// organiser records a tied heat and its replay.
test('results: the qualifying ranking and a knockout heat with its replay', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });
  const calls: { fn: string; body: unknown }[] = [];
  const heat = (
    stage: number,
    a: string | null,
    b: string | null,
    names: [string, string] | null
  ) => ({
    stage,
    slot: 1,
    a,
    b,
    a_name: names?.[0] ?? null,
    b_name: names?.[1] ?? null,
    score_a: null,
    score_b: null,
    replay_a: null,
    replay_b: null,
    winner: null,
    decided_by: null
  });
  await page.route('**/db/**', async (route) => {
    const fn = new URL(route.request().url()).pathname.replace('/db/rest/v1/rpc/', '');
    const reply = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    calls.push({ fn, body: route.request().postDataJSON() });
    if (fn === 'competition_event_day')
      return reply({
        id: ID,
        name: 'Mission Day',
        format: 'robot_missions',
        walk_ins: false,
        tables: 1,
        cycle_seconds: 120,
        organiser: true,
        items: ITEMS,
        teams: [],
        schedule: [],
        rules: { qualifying: { rounds: 2, rank_by: 'best', best_n: 1, tiebreak: ['total'] } }
      });
    if (fn === 'competition_event_results')
      return reply({
        qualifying: { rounds: 2, rank_by: 'best' },
        knockout: { advance: 2, third_place: false },
        records: true,
        ranking: [
          {
            team: BOLTS,
            name: 'Bolts',
            rounds: [60, 35],
            penalties: 0,
            value: 60,
            place: 1,
            decided_by: null,
            category: 'junior'
          },
          {
            team: NUTS,
            name: 'Nuts',
            rounds: [60, 20],
            penalties: 0,
            value: 60,
            place: 2,
            decided_by: 'total',
            category: 'junior'
          },
          // Each category is ranked on its own (EV-11): Senior's places start at 1 again.
          {
            team: 'gears',
            name: 'Gears',
            rounds: [45, 50],
            penalties: 0,
            value: 50,
            place: 1,
            decided_by: null,
            category: 'senior'
          }
        ],
        heats: [{ ...heat(2, BOLTS, NUTS, ['Bolts', 'Nuts']), category: 'junior' }]
      });
    return reply(null);
  });
  await page.goto(`/competitions/event/?c=${ID}`);
  await page.getByRole('button', { name: 'Results' }).click();
  await expect(page.getByRole('heading', { name: 'Qualifying ranking' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Junior' })).toHaveCount(1);
  await expect(page.getByRole('heading', { name: 'Senior' })).toBeVisible();
  await expect(page.getByRole('row').filter({ hasText: 'Nuts' })).toContainText(
    'tie decided by the total'
  );
  await page.getByRole('button', { name: 'Record the scores' }).click();
  await page.getByRole('spinbutton', { name: 'Bolts', exact: true }).fill('40');
  await page.getByRole('spinbutton', { name: 'Nuts', exact: true }).fill('40');
  await expect(page.getByText('The scores are level')).toBeVisible();
  await page.getByRole('spinbutton', { name: 'Replay: Bolts' }).fill('30');
  await page.getByRole('spinbutton', { name: 'Replay: Nuts' }).fill('35');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect
    .poll(() => calls.find((c) => c.fn === 'record_knockout_heat')?.body)
    .toEqual({
      p_id: ID,
      p_category: 'junior',
      p_stage: 2,
      p_slot: 1,
      p_score_a: 40,
      p_score_b: 40,
      p_replay_a: 30,
      p_replay_b: 35
    });
  await expect(page.getByRole('status')).toHaveText('Heat saved.');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

// Event builder EV-26: an outside organisation's branding leads on its event's screens, with
// Robots For All smaller as the service provider.
test("an outside organisation's branding on event day and its badges", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });
  const logo = `data:image/svg+xml;base64,${Buffer.from(
    '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"><rect width="40" height="20" fill="#00594f"/></svg>'
  ).toString('base64')}`;
  await page.route('**/db/**', async (route) => {
    const fn = new URL(route.request().url()).pathname.replace('/db/rest/v1/rpc/', '');
    const reply = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (fn === 'competition_branding_of')
      return reply({
        on: ['event_page', 'badges'],
        runs_on: true,
        organiser: 'Coastal Robotics League',
        organiser_logo: logo,
        outside_name: 'Robotics for Good',
        outside_logo: null,
        colour: '#00594f',
        can_edit: false
      });
    if (fn === 'competition_event_day')
      return reply({
        id: ID,
        name: 'Coastal Final',
        format: 'robot_missions',
        walk_ins: false,
        tables: 1,
        cycle_seconds: 120,
        organiser: true,
        items: ITEMS,
        teams: [
          {
            id: BOLTS,
            name: 'Bolts',
            class: 'Grade 5A',
            walk_in: false,
            members: ['Zee'],
            checked_in: 'here',
            inspection: null,
            checks: null,
            reason: null
          }
        ],
        schedule: [],
        rules: { accreditation: { roles: ['participant'], per_page: 6, show_team: true } }
      });
    return reply(null);
  });
  await page.goto(`/competitions/event/?c=${ID}`);
  const brand = page.getByTestId('event-brand');
  await expect(brand.getByRole('img', { name: 'Coastal Robotics League' })).toBeVisible();
  await expect(brand).toContainText('Robotics for Good');
  await expect(brand).toContainText('Runs on Robots For All');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);

  await page.goto(`/competitions/badges/?c=${ID}`);
  await expect(page.locator('.badge').first().getByTestId('event-brand')).toBeVisible();
});
