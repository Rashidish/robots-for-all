// Nuggets NG-a (docs/specs/nuggets.md NG-1 to NG-5) on a 360 px phone: the list and a Nugget's page
// (goal, Bona's tip, the three goals), the stars kept on this phone, nothing ever locked, the
// Nugget opened in the code editor with its three goals, and the pages working with no signal.
import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, waitForServiceWorker, openMore, runProgram } from './fixtures';

const NUGGET = '/nuggets/fix-the-turn/';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('rfa-board-care-done', '1'));
});

async function fits(page: import('@playwright/test').Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  const axe = await new AxeBuilder({ page }).include('main').analyze();
  expect(axe.violations).toEqual([]);
}

test('the list: every Nugget opens, none is locked (NG-5)', async ({ page }) => {
  await page.goto('/nuggets/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Nuggets');
  await expect(page.getByRole('heading', { level: 2, name: 'Grades 3–4' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Grades 5–6' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Grades 7–9' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Adults' })).toBeVisible();
  const links = page.getByTestId('nuggets-list').getByRole('link');
  await expect(links).toHaveCount(71);
  for (const link of await links.all()) {
    await expect(link).toBeEnabled();
    await expect(link).not.toHaveAttribute('aria-disabled', 'true');
  }
  await fits(page);
});

test('a Nugget: its goal, Bona’s tip and three goals, with the stars from this phone', async ({
  page
}) => {
  await page.goto(NUGGET);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Fix the turn');
  await expect(page.getByTestId('nugget-goal')).toContainText('turns the wrong way');
  await expect(page.getByRole('heading', { name: "Bona's tip" })).toBeVisible();
  await expect(page.getByTestId('nugget-goals').getByRole('listitem')).toHaveCount(3);
  await fits(page);
  await page.screenshot({ path: 'test-results/nugget-360.png' });

  // Two goals reached on this phone: two stars, and those two goals ticked.
  await page.evaluate(() =>
    localStorage.setItem(
      'rfa-nuggets',
      JSON.stringify({
        'fix-the-turn': {
          tries: 2,
          works: true,
          short: true,
          maps: ['follow-the-line'],
          best: 17
        }
      })
    )
  );
  await page.reload();
  await expect(page.locator('[data-stars]')).toContainText('2 of 3 stars');
  await expect(page.locator('[data-goal="works"]')).toHaveAttribute('data-done', 'true');
  await expect(page.locator('[data-goal="everyMap"]')).toHaveAttribute('data-done', 'false');
  // No Ask Bona on a child's Nugget page: it is not a lesson page (NG-4).
  await expect(page.locator('.helper-panel')).toHaveCount(0);
});

test('Start opens the code editor with the Nugget’s three goals and its maps', async ({ page }) => {
  await page.goto(NUGGET);
  await page.getByTestId('nugget-start').click();
  await expect(page).toHaveURL(/\/code\//);
  const panel = page.getByTestId('nugget-panel');
  await expect(panel).toBeVisible();
  await expect(panel.getByRole('heading', { name: 'Nugget: three goals' })).toBeVisible();
  await expect(panel.locator('[data-goal]')).toHaveCount(3);
  await expect(panel.getByText("It's short: 18 blocks or fewer")).toBeVisible();
  await expect(panel.getByTestId('nugget-stars')).toContainText('0 of 3 stars');
  await expect(panel.getByTestId('nugget-map')).toHaveCount(3);
  await expect(panel.getByRole('link', { name: 'Back to the Nugget' })).toHaveAttribute(
    'href',
    NUGGET
  );
});

test('the Advanced chapter: six levels, a maze with and without a map, posts given, the maze solver to build (NG-11, NG-14)', async ({
  page
}) => {
  await page.goto('/nuggets/');
  await page.getByTestId('chapters-list').getByRole('link', { name: 'From dawn to dusk' }).click();
  await expect(page).toHaveURL(/\/nuggets\/adventure\/dawn-to-dusk\/$/);
  const path = page.getByTestId('chapter-path');
  await expect(path.locator('[data-nugget]')).toHaveCount(6);
  await expect(path.getByRole('link', { name: 'Find the way' })).toBeVisible();
  await expect(path.getByRole('link', { name: 'Feel the way' })).toBeVisible();
  // The chapter's badge (NG-g2b4b).
  await expect(page.getByRole('heading', { name: 'Dawn to Dusk Pathfinder' })).toBeVisible();
  await expect(path.getByRole('link', { name: 'Six posts before dark' })).toBeVisible();
  await expect(path.getByRole('link', { name: 'Fewer looks' })).toBeVisible();
  await expect(path.getByRole('link', { name: 'Torch or moonlight' })).toBeVisible();
  await expect(page.getByTestId('chapter-build-it').getByRole('link')).toHaveAttribute(
    'href',
    /\/lessons\/p3-python-01\/$/
  );
  await fits(page);
});

test('the night patrol (Grades 7–9): fifteen levels in typed Python, blocks one tap away, a badge (NG-11, NG-12)', async ({
  page
}) => {
  await page.goto('/nuggets/');
  await page.getByTestId('chapters-list').getByRole('link', { name: 'The night patrol' }).click();
  await expect(page).toHaveURL(/\/nuggets\/adventure\/night\/$/);
  const path = page.getByTestId('chapter-path');
  await expect(path.locator('[data-nugget]')).toHaveCount(15);
  await expect(page.getByRole('region', { name: 'Night Ranger' })).toContainText(
    'Get every level working'
  );
  await expect(page.getByTestId('chapter-build-it').getByRole('link')).toHaveAttribute(
    'href',
    /\/lessons\/p2-python-04\/$/
  );
  await fits(page);
  await path.getByRole('link', { name: 'Fix the patrol' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Fix the patrol');
  // Start opens the editor in typed Python, with the broken patrol already typed in.
  await page.getByTestId('nugget-start').click();
  await expect(page).toHaveURL(/world=night-patrol&/);
  await expect(page.getByTestId('nugget-panel')).toBeVisible();
  const code = page.getByLabel('Your MicroPython program');
  await expect(code).toBeVisible();
  await expect(code).toHaveValue(/for corner in range\(3\):/);
  // Blocks are still there for a learner who wants them (NG-12).
  await expect(page.getByRole('button', { name: 'Back to blocks' }).first()).toBeAttached();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test('Bona’s tip in the Nugget panel: the editor’s plain words, with the line (NG-13)', async ({
  page
}) => {
  page.on('dialog', (dialog) => void dialog.accept());
  await page.goto(NUGGET);
  await page.getByTestId('nugget-start').click();
  const panel = page.getByTestId('nugget-panel');
  await expect(panel).toBeVisible();
  await expect(panel.getByTestId('nugget-bona')).toHaveCount(0);
  await page.getByRole('tab', { name: 'Python' }).click();
  await page.getByRole('button', { name: 'Edit as Python' }).click();
  const code = page.getByLabel('Your MicroPython program');
  // A mistake that stops the program before it runs: shown as Bona's tip, with its line.
  await code.fill(['from microbit import *', 'while True', '    sleep(20)', ''].join('\n'));
  await expect(panel.getByTestId('nugget-bona')).toHaveText(
    "Bona's tip: Line 2: Lines starting with if, else, while, for or def end with a colon (:)."
  );
  // Put right, the tip goes.
  await code.fill(['from microbit import *', 'while True:', '    sleep(20)', ''].join('\n'));
  await expect(panel.getByTestId('nugget-bona')).toHaveCount(0);
  // An error the run stops on, from the on-screen micro:bit, becomes Bona's tip too.
  await code.fill(['from microbit import *', 'x = 0', 'print(10 / x)', ''].join('\n'));
  await runProgram(page);
  await expect(panel.getByTestId('nugget-bona')).toContainText('Line 3:', { timeout: 15_000 });
});

test('an adults’ Nugget shows done ticks, not stars (NG-3)', async ({ page }) => {
  await page.goto('/nuggets/twisty-line/');
  await expect(page.locator('[data-stars]')).toHaveCount(0);
  await page.getByTestId('nugget-start').click();
  await expect(page.getByTestId('nugget-panel')).toBeVisible();
  await expect(page.getByTestId('nugget-stars')).toHaveCount(0);
});

test('the Nugget pages work with no signal after the first visit (NG-2)', async ({
  page,
  context
}) => {
  await page.goto('/nuggets/');
  await waitForServiceWorker(page);
  await page.goto(NUGGET);
  await page.goto('/nuggets/');
  await context.setOffline(true);
  await page.goto(NUGGET);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Fix the turn');
  await page.goto('/nuggets/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Nuggets');
});

test('a chapter: its levels as a path, the next one marked, nothing locked (NG-10, NG-5)', async ({
  page
}) => {
  await page.goto('/nuggets/');
  await page.getByTestId('chapters-list').getByRole('link', { name: 'The waterhole' }).click();
  await expect(page).toHaveURL(/\/nuggets\/adventure\/waterhole\/$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('The waterhole');
  const path = page.getByTestId('chapter-path');
  await expect(path.locator('[data-nugget]')).toHaveCount(15);
  // With no stars yet, the first level is next.
  await expect(path.locator('[data-nugget="drive-to-the-gate"]')).toHaveAttribute(
    'aria-current',
    'step'
  );
  await expect(page.getByTestId('chapter-build-it').getByRole('link')).toHaveAttribute(
    'href',
    /\/lessons\/p1-crank-01\/$/
  );
  await fits(page);
  await page.screenshot({ path: 'test-results/nugget-chapter-360.png' });

  // Three stars on the first level: the second is next, and the first still opens.
  await page.evaluate(() =>
    localStorage.setItem(
      'rfa-nuggets',
      JSON.stringify({
        'drive-to-the-gate': {
          tries: 1,
          works: true,
          short: true,
          maps: ['waterhole-gate', 'waterhole-gate-wide'],
          best: 9
        }
      })
    )
  );
  await page.reload();
  await expect(path.locator('[data-nugget="back-to-the-nest"]')).toHaveAttribute(
    'aria-current',
    'step'
  );
  await expect(path.locator('[data-nugget="drive-to-the-gate"] [data-stars]')).toContainText('★★★');
  // A later level opens without the ones before it.
  await path.getByRole('link', { name: 'Square dance' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Square dance');
});

test('the chapter badge lights up on this phone once every level works (NG-10, NG-2)', async ({
  page
}) => {
  await page.goto('/nuggets/adventure/waterhole/');
  const badge = page.getByRole('region', { name: 'Waterhole Explorer' });
  await expect(badge).toContainText('Get every level working');
  await expect(badge).not.toHaveAttribute('data-earned', 'true');
  // One star on every level (it works on its own world): the badge is earned, on this phone only.
  const ids = await page
    .locator('[data-nugget]')
    .evaluateAll((els) => els.map((el) => (el as HTMLElement).dataset['nugget'] ?? ''));
  await page.evaluate((list) => {
    const one = { tries: 1, works: true, short: false, maps: [], best: 30 };
    localStorage.setItem(
      'rfa-nuggets',
      JSON.stringify(Object.fromEntries(list.map((id) => [id, one])))
    );
  }, ids);
  await page.reload();
  await expect(badge).toHaveAttribute('data-earned', 'true');
  await expect(badge).toContainText('You earned this badge on this phone!');
  await expect(badge.getByText('Get every level working')).toBeHidden();
});

test('the reserve (Grades 5–6): fifteen levels with sensors, fix-it levels that start from code, a badge (NG-11, NG-12)', async ({
  page
}) => {
  await page.goto('/nuggets/');
  await page.getByTestId('chapters-list').getByRole('link', { name: 'The reserve' }).click();
  await expect(page).toHaveURL(/\/nuggets\/adventure\/reserve\/$/);
  const path = page.getByTestId('chapter-path');
  await expect(path.locator('[data-nugget]')).toHaveCount(15);
  await expect(page.getByRole('region', { name: 'Reserve Ranger' })).toContainText(
    'Get every level working'
  );
  await expect(path.locator('[data-nugget="stop-at-the-fence"]')).toHaveAttribute(
    'aria-current',
    'step'
  );
  await expect(page.getByTestId('chapter-build-it').getByRole('link')).toHaveAttribute(
    'href',
    /\/lessons\/p2-maze-01\/$/
  );
  await fits(page);
  await path.getByRole('link', { name: 'Fix the tracker' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Fix the tracker');
  // Start opens the editor with the broken tracker already in it, in the level's world.
  await page.getByTestId('nugget-start').click();
  await expect(page).toHaveURL(/world=reserve-tracker&/);
  await expect(page.getByTestId('nugget-panel')).toBeVisible();
});

test('this week’s Nugget: one level for everyone this week, shown on the list (NG-16)', async ({
  page
}) => {
  await page.goto('/nuggets/');
  const weekly = page.getByTestId('weekly');
  await expect(weekly).toBeVisible();
  await expect(weekly.getByRole('heading', { name: "This week's Nugget" })).toBeVisible();
  // One of the levels shows; the rest of the list stays hidden.
  await expect(weekly.locator('li:visible')).toHaveCount(1);
  const href = await weekly.locator('li:visible a').getAttribute('href');
  expect(href).toMatch(/^\/nuggets\/[a-z-]+\/$/);
  // A reload in the same week shows the same one.
  await page.reload();
  await expect(weekly.locator('li:visible a')).toHaveAttribute('href', href ?? '');
  await fits(page);
});

test('timed mode: the clock stops when the program works and the best time stays (NG-16)', async ({
  page
}) => {
  page.on('dialog', (dialog) => void dialog.accept());
  await page.goto('/nuggets/night-to-the-fence/');
  await page.getByTestId('nugget-start').click();
  const panel = page.getByTestId('nugget-panel');
  const clock = panel.getByTestId('nugget-clock');
  await expect(clock).toBeVisible();
  await expect(clock.getByTestId('nugget-clock-best')).toHaveCount(0);
  await clock.getByTestId('nugget-clock-start').click();
  await expect(clock.getByRole('status')).toHaveText('The clock is running.');
  await page
    .getByLabel('Your MicroPython program')
    .fill(
      [
        'from microbit import *',
        'import rfa_robot',
        '',
        'rfa_robot.motor("left", 100)',
        'rfa_robot.motor("right", 100)',
        'while not rfa_robot.whisker("left"):',
        '    sleep(20)',
        'rfa_robot.stop()',
        ''
      ].join('\n')
    );
  await runProgram(page);
  await expect(clock.getByRole('status')).toContainText('Your time:', { timeout: 30_000 });
  await expect(clock.getByTestId('nugget-clock-best')).toContainText('Your best:');
  // Back again later: the best time is still on this phone.
  await page.goto('/nuggets/night-to-the-fence/');
  await page.getByTestId('nugget-start').click();
  await expect(page.getByTestId('nugget-clock-best')).toContainText('Your best:');
});

test('a team level: for two, a driver and a navigator, started in Build together (NG-17)', async ({
  page
}) => {
  await page.goto('/nuggets/');
  const boss = page.locator('[data-nugget="night-boss"]');
  await expect(boss.getByTestId('team-chip')).toHaveText('For two');
  await expect(page.locator('[data-nugget="fix-the-turn"]').getByTestId('team-chip')).toHaveCount(
    0
  );
  await page.goto('/nuggets/night-boss/');
  await expect(page.getByTestId('nugget-team')).toContainText('one of you drives');
  const team = page.getByTestId('nugget-team-start');
  await expect(team).toHaveAttribute('href', /^\/code\/\?together#open=.*&nugget=/);
  await fits(page);
  await team.click();
  // The editor opens with the level's three goals and the Build together panel.
  await expect(page.getByTestId('nugget-panel')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Build together' })).toBeVisible();
  // A level not marked for two has only the one start.
  await page.goto('/nuggets/fix-the-turn/');
  await expect(page.getByTestId('nugget-team')).toHaveCount(0);
  await expect(page.getByTestId('nugget-team-start')).toHaveCount(0);
});

test('a lab Nugget: the lab on the page, three stars once the circuit meets its goal (NG-i1)', async ({
  page
}) => {
  await page.addInitScript(() => localStorage.setItem('rfa-guide-tour:lab', '1'));
  await page.goto('/nuggets/');
  const item = page.locator('[data-nugget="light-it-safely"]');
  await expect(item.getByTestId('lab-chip')).toHaveText('In the electronics lab');
  await item.getByRole('link', { name: 'Light it safely' }).click();
  await expect(page.getByTestId('nugget-goal')).toHaveText('Light the LED without burning it out.');
  await expect(page.getByTestId('nugget-goals').getByRole('listitem')).toHaveText([
    /It works/,
    /It's short: 2 wires or fewer/,
    /The lab shows no warnings/
  ]);
  // No editor start: the lab is on the page.
  await expect(page.getByTestId('nugget-start')).toHaveCount(0);
  await fits(page);
  const section = page.getByRole('region', { name: 'Try it in the lab' });
  await section.getByRole('button', { name: 'Open the lab here' }).click();
  const challenge = section.getByRole('region', { name: 'Challenge' });
  await expect(challenge).toContainText('An LED is lit (not yet)');

  // The fix, on the breadboard: the wire from the + rail out, a 220 Ω resistor and a wire to it.
  await section.getByRole('button', { name: 'Show everything' }).click();
  await section.getByRole('button', { name: 'Breadboard' }).click();
  await section
    .getByRole('list')
    .getByRole('button', { name: /^wire from \+t6/ })
    .click();
  await section.getByRole('button', { name: 'Remove' }).click();
  await section.getByText('Place by hole name').click();
  await section
    .getByRole('toolbar', { name: 'Parts' })
    .getByRole('button', { name: 'Resistor', exact: true })
    .click();
  await section.getByRole('textbox', { name: 'Hole' }).fill('c3');
  await section.getByRole('button', { name: 'Place', exact: true }).click();
  await section.getByRole('textbox', { name: 'From' }).fill('+t3');
  await section.getByRole('textbox', { name: 'To', exact: true }).fill('a3');
  await section.getByRole('button', { name: 'Add wire' }).click();
  await expect(challenge).toContainText('Challenge done!');

  // Three stars, kept on this phone and shown in the list too.
  await expect(page.locator('[data-stars]')).toContainText('★★★');
  await page.goto('/nuggets/');
  await expect(item.locator('[data-stars]')).toContainText('★★★');
});

test("a Machines Nugget: its Try it challenge on the topic page, the Try it's stars (NG-i2)", async ({
  page
}) => {
  await page.goto('/nuggets/');
  const item = page.locator('[data-nugget="gears-the-same-way"]');
  await expect(item.getByTestId('machines-chip')).toHaveText('In Machines');
  await item.getByRole('link', { name: 'Gears the same way' }).click();
  await expect(page.getByTestId('nugget-goals').getByRole('listitem')).toHaveText([
    /It works/,
    /In 2 slider changes or fewer/,
    /Your prediction was right/
  ]);
  const start = page.getByTestId('nugget-start');
  await expect(start).toHaveText('Start in Machines');
  await expect(start).toHaveAttribute(
    'href',
    '/machines/gear-train/?tryit=same_way_round&target=1#tryit-title'
  );
  await fits(page);

  // Two stars kept by the Try it on this phone: two goals reached here and on the list.
  await page.evaluate(() =>
    localStorage.setItem('rfa-tryit-stars', JSON.stringify({ same_way_round: 2 }))
  );
  await page.reload();
  await expect(page.locator('[data-stars]')).toContainText('★★☆');
  await expect(page.locator('[data-goal="short"]')).toHaveAttribute('data-done', 'true');
  await expect(page.locator('[data-goal="everyMap"]')).toHaveAttribute('data-done', 'false');
  await page.goto('/nuggets/');
  await expect(item.locator('[data-stars]')).toContainText('★★☆');

  // The start opens the topic's Try it.
  await page.goto('/nuggets/gears-the-same-way/');
  await start.click();
  await expect(page).toHaveURL(/\/machines\/gear-train\/\?tryit=same_way_round/);
  await expect(page.locator('#tryit-title')).toBeVisible();
});

// The pathfinding level's reference search (as in firmware.test.ts), typed by the learner.
const FIND_THE_WAY =
  'from microbit import *\nimport rfa_robot\n\nMAZE = []\n\ndef forward():\n    rfa_robot.motor("left", 100)\n    rfa_robot.motor("right", 100)\n    sleep(1000)\n    rfa_robot.stop()\n\ndef turn_right():\n    rfa_robot.motor("left", 70)\n    rfa_robot.motor("right", -70)\n    sleep(560)\n    rfa_robot.stop()\n\ndef turn_left():\n    rfa_robot.motor("left", -70)\n    rfa_robot.motor("right", 70)\n    sleep(560)\n    rfa_robot.stop()\n\nSTEPS = [(0, 1), (1, 0), (0, -1), (-1, 0)]\n\ndef find_path():\n    came = {(1, 1): None}\n    queue = [(1, 1)]\n    while queue:\n        r, c = queue.pop(0)\n        if MAZE[r][c] == "F":\n            break\n        for d in range(4):\n            dr, dc = STEPS[d]\n            nxt = (r + 2 * dr, c + 2 * dc)\n            if MAZE[r + dr][c + dc] != "#" and nxt not in came:\n                came[nxt] = ((r, c), d)\n                queue.append(nxt)\n    path = []\n    here = (r, c)\n    while came[here]:\n        here, d = came[here]\n        path.insert(0, d)\n    return path\n\nfacing = 0 if MAZE[1][2] != "#" else 1\nfor d in find_path():\n    while facing != d:\n        if (d - facing) % 4 == 3:\n            turn_left()\n            facing = (facing + 3) % 4\n        else:\n            turn_right()\n            facing = (facing + 1) % 4\n    forward()\n';

test('the pathfinding level: the map is given in the program and the search finds the way (NG-14)', async ({
  page
}) => {
  page.on('dialog', (dialog) => void dialog.accept());
  await page.goto('/nuggets/find-the-way/');
  await expect(page.getByTestId('nugget-band')).toContainText('Advanced');
  await fits(page);
  await page.getByTestId('nugget-start').click();
  // The starting program leaves the map empty: it is filled in when it runs.
  const code = page.getByLabel('Your MicroPython program');
  await expect(code).toHaveValue(/^MAZE = \[\]$/m);
  // The maze opens at its own number and size.
  await expect(page.locator('.simulator').getByLabel('Maze number')).toHaveValue('7');
  // No sideways scroll at 360 px (the Nugget page above had the full check).
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  ).toBeLessThanOrEqual(0);
  await code.fill(FIND_THE_WAY);
  await runProgram(page);
  await expect(page.getByTestId('nugget-map').first()).toContainText('✓', { timeout: 60_000 });
  // What the learner typed is kept as typed: the map isn't written into their program.
  await expect(code).toHaveValue(/^MAZE = \[\]$/m);
});

// The maze felt with the whiskers (as in firmware.test.ts): a hand on the right-hand wall.
const FEEL_THE_WAY =
  'from microbit import *\nimport rfa_robot\n\ndef bumped():\n    return rfa_robot.whisker("left") or rfa_robot.whisker("right")\n\ndef drive(speed, ms):\n    rfa_robot.motor("left", speed)\n    rfa_robot.motor("right", speed)\n    sleep(ms)\n    rfa_robot.stop()\n\ndef try_forward():\n    # One square ahead, feeling for a wall with the whiskers.\n    # True if Mpho got there; False if a wall was in the way: then he squares up\n    # against it (both whiskers touching) and backs up to the middle of his square.\n    start = running_time()\n    rfa_robot.motor("left", 100)\n    rfa_robot.motor("right", 100)\n    while running_time() - start < 1000:\n        if bumped():\n            square_up()\n            drive(-100, 125)\n            return False\n        sleep(10)\n    rfa_robot.stop()\n    return True\n\ndef square_up():\n    # Turn the side that isn\'t touching yet until both whiskers touch the wall.\n    start = running_time()\n    while running_time() - start < 600:\n        left = rfa_robot.whisker("left")\n        right = rfa_robot.whisker("right")\n        if left and right:\n            break\n        rfa_robot.motor("left", 0 if left else 30)\n        rfa_robot.motor("right", 0 if right else 30)\n        sleep(10)\n    rfa_robot.stop()\n\ndef turn_right():\n    rfa_robot.motor("left", 70)\n    rfa_robot.motor("right", -70)\n    sleep(560)\n    rfa_robot.stop()\n\ndef turn_left():\n    rfa_robot.motor("left", -70)\n    rfa_robot.motor("right", 70)\n    sleep(560)\n    rfa_robot.stop()\n\nwhile True:\n    turn_right()\n    while not try_forward():\n        turn_left()\n';

test('the maze with no map: following a wall with the whiskers finds the way (NG-g2c)', async ({
  page
}) => {
  // Mpho feels his way square by square: about 30 s of driving on the first maze.
  test.setTimeout(150_000);
  page.on('dialog', (dialog) => void dialog.accept());
  await page.goto('/nuggets/feel-the-way/');
  await expect(page.getByTestId('nugget-band')).toContainText('Advanced');
  await fits(page);
  await page.getByTestId('nugget-start').click();
  // No map this time: the starting program gives only the whiskers and the moves.
  const code = page.getByLabel('Your MicroPython program');
  await expect(code).toHaveValue(/def try_forward\(\):/);
  await expect(code).not.toHaveValue(/MAZE/);
  await expect(page.locator('.simulator').getByLabel('Maze number')).toHaveValue('31');
  await code.fill(FEEL_THE_WAY);
  await runProgram(page);
  await expect(page.getByTestId('nugget-map').first()).toContainText('✓', { timeout: 120_000 });
});

// The sorting level's reference (as in firmware.test.ts), typed by the learner.
const SORT_POSTS =
  'from microbit import *\nimport rfa_robot\n\nPOSTS = []\n\nhere = -1\n\ndef go_to(post):\n    global here\n    speed = 100 if post > here else -100\n    rfa_robot.motor("left", speed)\n    rfa_robot.motor("right", speed)\n    sleep(1500 * abs(post - here))\n    rfa_robot.stop()\n    here = post\n\nfor p in sorted(range(len(POSTS)), key=lambda i: POSTS[i]):\n    go_to(p)\n';

test('a sorting level: the posts are given in the program and sorting them gets there (NG-14)', async ({
  page
}) => {
  page.on('dialog', (dialog) => void dialog.accept());
  await page.goto('/nuggets/line-up-the-posts/');
  await expect(page.getByTestId('nugget-band')).toContainText('Advanced');
  await fits(page);
  await page.getByTestId('nugget-start').click();
  // The starting program leaves the numbers empty: they are filled in when it runs.
  const code = page.getByLabel('Your MicroPython program');
  await expect(code).toHaveValue(/^POSTS = \[\]$/m);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  ).toBeLessThanOrEqual(0);
  await code.fill(SORT_POSTS);
  await runProgram(page);
  await expect(page.getByTestId('nugget-map').first()).toContainText('✓', { timeout: 60_000 });
  await expect(code).toHaveValue(/^POSTS = \[\]$/m);

  // The bonus on a real Mpho (NG-g2b4a): the program sent has the posts on screen in it.
  const board = page.getByTestId('nugget-board');
  await expect(board).toContainText('Bonus: on a real Mpho');
  await expect(board).toContainText("program's POSTS line");
  await page.getByLabel('Board').selectOption({ label: 'ESP32 development board' });
  // Mpho on an ESP32 (NG-g2b4b): where its motors go, by the board's own pin names.
  await expect(board.getByTestId('nugget-board-wiring')).toContainText(
    'GPIO25, GPIO26, GPIO32, GPIO33'
  );
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    (await openMore(page)).getByRole('button', { name: 'Download main.py' }).click()
  ]);
  await page.keyboard.press('Escape');
  const sent = readFileSync(await file.path(), 'utf8');
  expect(sent).toMatch(/^POSTS = \[\d+, \d+, \d+, \d+\]$/m);
  expect(sent.replace(/^POSTS = .*$/m, 'POSTS = []')).toBe(SORT_POSTS);
  // Mpho did it: the learner's own say, kept on this phone; it never gates anything (NG-5).
  await board.getByTestId('nugget-board-mark').click();
  await expect(board.getByTestId('nugget-board-done')).toHaveText(/Done on a real Mpho/);
  expect(await page.evaluate(() => localStorage.getItem('rfa-nugget-board'))).toBe(
    '["line-up-the-posts"]'
  );
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  ).toBeLessThanOrEqual(0);
});

// The AI Lab level's reference (as in firmware.test.ts): it learns from the two examples each night.
const TORCH_OR_MOONLIGHT =
  'from microbit import *\nimport rfa_robot\n\ndef drive():\n    # Mpho drives on along the patrol, without stopping.\n    rfa_robot.motor("left", 100)\n    rfa_robot.motor("right", 100)\n\ndef next_spot():\n    # Keep driving to the middle of the next spot: each spot takes 1.5 seconds.\n    sleep(1500)\n\ndef look():\n    # The light level where Mpho is now, 0 (dark) to 255 (bright).\n    return display.read_light_level()\n\ndrive()\nexamples = {}\nnext_spot()\nexamples["torch"] = look()\nnext_spot()\nexamples["moonlight"] = look()\n\nfor spot in range(5):\n    next_spot()\n    seen = look()\n    if abs(examples["torch"] - seen) < abs(examples["moonlight"] - seen):\n        rfa_robot.stop()\n        break\n';

test('the AI Lab level: Mpho learns torch and moonlight from examples in the simulator (NG-14)', async ({
  page
}) => {
  page.on('dialog', (dialog) => void dialog.accept());
  await page.goto('/nuggets/torch-or-moonlight/');
  await expect(page.getByTestId('nugget-band')).toContainText('Advanced');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Torch or moonlight');
  await fits(page);
  await page.getByTestId('nugget-start').click();
  const code = page.getByLabel('Your MicroPython program');
  await expect(code).toHaveValue(/^TORCH_AT = 120$/m);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  ).toBeLessThanOrEqual(0);
  await code.fill(TORCH_OR_MOONLIGHT);
  await runProgram(page);
  await expect(page.getByTestId('nugget-map').first()).toContainText('✓', { timeout: 60_000 });
  // The other two nights (darker, brighter) are checked on the firmware (firmware.test.ts).
});

test('a quiz Nugget in Cyber: answers marked, three stars at the first go then mixed up (NG-i2b)', async ({
  page
}) => {
  await page.goto('/nuggets/');
  const item = page.locator('[data-nugget="spot-the-fake-giveaway"]');
  await expect(item.getByTestId('quiz-chip')).toHaveText('In Cyber');
  await item.getByRole('link', { name: 'Spot the fake giveaway' }).click();
  await expect(page.getByTestId('nugget-topic')).toHaveAttribute('href', '/cyber/fake-giveaways/');
  await expect(page.getByTestId('nugget-goals').getByRole('listitem')).toHaveText([
    /Every answer right/,
    /Right at the first go/,
    /Right again with the choices mixed up/
  ]);
  await expect(page.getByTestId('nugget-start')).toHaveCount(0);
  await fits(page);

  const quiz = page.getByTestId('nugget-quiz');
  const answer = async (q: string, choice: string) =>
    quiz.getByRole('group', { name: q }).getByLabel(choice).check();
  // One wrong: marked, and nothing reached yet.
  await answer('A message says', 'A kind gift');
  await answer('What should you do first?', 'Stop and ask a trusted adult');
  await answer('Why is', "It hurries you so you don't think");
  await quiz.getByRole('button', { name: 'Check my answers' }).click();
  await expect(page.getByRole('status')).toHaveText(/1 not right yet/);
  await expect(page.locator('[data-goal="works"]')).toHaveAttribute('data-done', 'false');

  // Put right: it works, but not at the first go.
  await answer('A message says', 'A hook to get into your account');
  await quiz.getByRole('button', { name: 'Check my answers' }).click();
  await expect(page.getByRole('status')).toHaveText('Every answer is right!');
  await expect(page.locator('[data-goal="works"]')).toHaveAttribute('data-done', 'true');
  await expect(page.locator('[data-goal="short"]')).toHaveAttribute('data-done', 'false');

  // Mixed up and right again: the third goal.
  await quiz.getByRole('button', { name: 'Mix it up' }).click();
  await answer('A message says', 'A hook to get into your account');
  await answer('What should you do first?', 'Stop and ask a trusted adult');
  await answer('Why is', "It hurries you so you don't think");
  await quiz.getByRole('button', { name: 'Check my answers' }).click();
  await expect(page.locator('[data-goal="everyMap"]')).toHaveAttribute('data-done', 'true');
  await expect(page.locator('[data-stars]')).toContainText('★★☆');
  await page.goto('/nuggets/');
  await expect(item.locator('[data-stars]')).toContainText('★★☆');
});

test('a quiz Nugget in AI Lab links to its topic and gives three stars at the first go (NG-i2b)', async ({
  page
}) => {
  await page.goto('/nuggets/teach-it-shapes/');
  await expect(page.getByTestId('nugget-topic')).toHaveAttribute(
    'href',
    '/ai/topics/how-ai-learns/'
  );
  const quiz = page.getByTestId('nugget-quiz');
  await quiz.getByLabel('Many labelled examples').check();
  await quiz.getByLabel('The AI learns the mistakes too').check();
  await quiz.getByLabel('Show it new examples it has never seen').check();
  await quiz.getByRole('button', { name: 'Check my answers' }).click();
  await quiz.getByRole('button', { name: 'Mix it up' }).click();
  await quiz.getByLabel('Many labelled examples').check();
  await quiz.getByLabel('The AI learns the mistakes too').check();
  await quiz.getByLabel('Show it new examples it has never seen').check();
  await quiz.getByRole('button', { name: 'Check my answers' }).click();
  await expect(page.locator('[data-stars]')).toContainText('★★★');
});

test('a teacher course Nugget is practice, links to its module and ticks all three goals (NG-i3)', async ({
  page
}) => {
  await page.goto('/nuggets/');
  const item = page.locator('[data-nugget="plan-a-cardboard-build"]');
  await expect(item.getByTestId('quiz-chip')).toHaveText('In a teacher course');
  await page.goto('/nuggets/plan-a-cardboard-build/');
  await expect(page.getByTestId('nugget-practice')).toContainText('SACE');
  await expect(page.getByTestId('nugget-topic')).toHaveAttribute(
    'href',
    '/courses/crr-intermediate/cardboard-mechanisms/'
  );
  await fits(page);
  const quiz = page.getByTestId('nugget-quiz');
  const answer = async () => {
    await quiz.getByLabel("Which part isn't turning freely?").check();
    await quiz.getByLabel('It is a bushing that lets the axle turn').check();
    await quiz.getByLabel("In the part's Machines topic").check();
    await quiz.getByRole('button', { name: 'Check my answers' }).click();
  };
  await answer();
  await quiz.getByRole('button', { name: 'Mix it up' }).click();
  await answer();
  // Teachers get done ticks, not stars (NG-3).
  await expect(page.locator('[data-stars]')).toHaveCount(0);
  await expect(page.locator('[data-goal][data-done="true"]')).toHaveCount(3);
  await page.getByTestId('nugget-topic').click();
  await expect(page).toHaveURL(/\/courses\/crr-intermediate\/cardboard-mechanisms\/$/);
});
