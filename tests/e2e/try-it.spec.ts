// Try it on a Machines topic (machines spec §14, TI-1, TI-4 to TI-7), on a 360 px phone.
import { expect, test } from '@playwright/test';

test.describe('Try it (machines TI-a2)', () => {
  test('predict first, then the gear train runs and shows its numbers', async ({ page }) => {
    await page.goto('/machines/gear-train/');
    const section = page.getByRole('region', { name: 'Try it on screen' });
    await section.getByRole('button', { name: 'Start the machine on screen' }).click();
    await expect(section.getByRole('img', { name: 'The machine: Gear train' })).toBeVisible();
    // Predict before Start (TI-5).
    await expect(section.getByText('Will the last wheel turn the same way')).toBeVisible();
    await expect(section.getByRole('button', { name: 'Start', exact: true })).toHaveCount(0);
    await section.getByRole('button', { name: 'Opposite way' }).click();
    await expect(section.getByRole('status').first()).toContainText(
      'You were right: Opposite way.'
    );
    await expect(section.getByRole('button', { name: 'Pause' })).toBeVisible();
    // Grades 4–7 by default: whole numbers.
    await expect(section.getByText('Last part (turns a minute)', { exact: true })).toBeVisible();
    await expect(
      section.getByText('The first part turns 3 times for one turn of the last.')
    ).toBeVisible();
    // A third gear makes it turn the same way.
    await section.getByRole('slider', { name: /Teeth on gear 3/ }).fill('20');
    await expect(section.locator('dl')).toContainText('yes');
    // The screen reader hears that it moves.
    await expect(section.locator('[aria-live="polite"]')).toContainText('Moving');
    // No sideways scrolling on the phone.
    const scroll = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(scroll).toBeLessThanOrEqual(360);
  });

  test('Junior shows one big slider and no numbers; a wrong guess says why to watch', async ({
    page
  }) => {
    await page.addInitScript(() => window.localStorage.setItem('rfa-tryit-level', 'junior'));
    await page.goto('/machines/gear-train/');
    const section = page.getByRole('region', { name: 'Try it on screen' });
    await section.getByRole('button', { name: 'Start the machine on screen' }).click();
    await expect(section.getByRole('button', { name: 'Hear the question' })).toBeVisible();
    await section.getByRole('button', { name: 'Same way' }).click();
    await expect(section.getByText('Not this time. The answer is: Opposite way.')).toBeVisible();
    await expect(section.getByRole('slider')).toHaveCount(1);
    await expect(section.locator('dl')).toHaveCount(0);
  });

  test('Grades 8 and up save the crank and slider as CSV', async ({ page }) => {
    await page.addInitScript(() => window.localStorage.setItem('rfa-tryit-level', 'senior'));
    await page.goto('/machines/crank/');
    const section = page.getByRole('region', { name: 'Try it on screen' });
    await section
      .getByRole('button', { name: 'Start the machine on screen: Crank and slider' })
      .click();
    await section.getByRole('button', { name: 'Longer' }).click();
    await expect(section.getByText('You were right: Longer.')).toBeVisible();
    await expect(section.getByRole('img', { name: /^Graph of Slider distance/ })).toBeVisible();
    await page.waitForTimeout(600);
    const download = page.waitForEvent('download');
    await section.getByRole('button', { name: 'Save as CSV' }).click();
    const file = await download;
    expect(file.suggestedFilename()).toBe('try-it-crank-slider.csv');
    const csv = await file.createReadStream().then(async (stream) => {
      let text = '';
      for await (const chunk of stream) text += String(chunk);
      return text;
    });
    expect(csv.split('\n')[0]).toContain('seconds,Slider distance from the crank (mm)');
    expect(csv.split('\n').length).toBeGreaterThan(3);
    // Speed arrows on the moving parts (TI-4).
    await expect(section.locator('line.arrow')).toHaveCount(0);
    await section.getByRole('checkbox', { name: 'Show speed arrows' }).check();
    await expect(section.locator('line.arrow').first()).toBeAttached();
  });

  test('a lesson opens the machines of the topics it uses (TI-1)', async ({ page }) => {
    await page.goto('/lessons/p1-gear-01/');
    const section = page.getByRole('region', { name: 'Try it on screen' });
    await section
      .getByRole('button', { name: /^Start the machine on screen/ })
      .first()
      .click();
    await expect(section.getByRole('img', { name: /^The machine:/ })).toBeVisible();
    const scroll = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(scroll).toBeLessThanOrEqual(360);
  });

  test('a linkage that can’t be joined up says it locks', async ({ page }) => {
    await page.goto('/machines/linkage/');
    const section = page.getByRole('region', { name: 'Try it on screen' });
    await section.getByRole('button', { name: 'Start the machine on screen' }).click();
    await section.getByRole('button', { name: 'No' }).click();
    // The change was a crank of 90 mm: it rocks instead of turning.
    await expect(section.getByText('rocks back and forth')).toBeVisible();
    // A fixed bar as long as the other three together.
    await section.getByRole('slider', { name: /Joining bar length/ }).fill('40');
    await section.getByRole('slider', { name: /Rocker length/ }).fill('30');
    await section.getByRole('slider', { name: /Crank length/ }).fill('15');
    await section.getByRole('slider', { name: /Fixed bar length/ }).fill('160');
    await expect(section.getByRole('alert')).toContainText('This linkage locks');
    await expect(section.getByRole('button', { name: 'Start', exact: true })).toBeDisabled();
  });

  test('a challenge: a target of its own, hints after two tries, stars kept (TI-b2)', async ({
    page
  }) => {
    await page.goto('/machines/gear-train/');
    const section = page.getByRole('region', { name: 'Try it on screen' });
    await section.getByRole('button', { name: 'Start the machine on screen' }).click();
    // Challenges come after the prediction.
    await expect(section.getByRole('button', { name: 'Slow and strong' })).toHaveCount(0);
    await section.getByRole('button', { name: 'Opposite way' }).click();
    await section.getByRole('button', { name: 'Pause' }).click();
    await section.getByRole('button', { name: 'Slow and strong' }).click();
    const goal = await section.locator('.goal').innerText();
    const n = Number(/(\d+) times slower/.exec(goal)?.[1]);
    // The machine starts at 3 times slower, so the target is another one.
    expect([2, 4, 5]).toContain(n);
    // Two wrong tries, then a hint.
    await section.getByRole('button', { name: 'Check' }).click();
    await expect(section.getByText('Not yet. Keep trying.')).toBeVisible();
    await expect(section.locator('.hint')).toHaveCount(0);
    await section.getByRole('button', { name: 'Check' }).click();
    await expect(section.locator('.hint')).toHaveCount(1);
    // 8 teeth on the first gear: the last needs 8 × n.
    await section.getByRole('slider', { name: /Teeth on gear 1/ }).fill('8');
    await section.getByRole('slider', { name: /Teeth on gear 2/ }).fill(String(8 * n));
    await section.getByRole('button', { name: 'Check' }).click();
    await expect(section.getByText(/Solved! [123] of 3 stars\./)).toBeVisible();
    await section.getByRole('button', { name: 'Stop the challenge' }).click();
    await expect(section.locator('.stars')).toContainText('of 3 stars');
    // Kept on the device.
    await page.reload();
    await page
      .getByRole('region', { name: 'Try it on screen' })
      .getByRole('button', { name: 'Start the machine on screen' })
      .click();
    await page.getByRole('button', { name: 'Opposite way' }).click();
    await expect(page.locator('.stars')).toContainText('of 3 stars');
  });

  test('a teacher’s link gives the whole class the same target (TI-10)', async ({ page }) => {
    await page.goto('/machines/gear-train/?tryit=slow_and_strong&target=4');
    const section = page.getByRole('region', { name: 'Try it on screen' });
    await section.getByRole('button', { name: 'Start the machine on screen' }).click();
    await section.getByRole('button', { name: 'Same way' }).click();
    await expect(section.locator('.goal')).toContainText('4 times slower');
    await expect(
      section.getByText('Your teacher chose this target for the whole class.')
    ).toBeVisible();
    // While running on target for a moment, it is solved without Check.
    await section.getByRole('slider', { name: /Teeth on gear 1/ }).fill('8');
    await section.getByRole('slider', { name: /Teeth on gear 2/ }).fill('32');
    const start = section.getByRole('button', { name: 'Start', exact: true });
    if (await start.isVisible()) await start.click();
    await expect(section.getByText(/Solved! [123] of 3 stars\./)).toBeVisible();
  });

  test('a solved machine prints at true size with what else to get (TI-15)', async ({ page }) => {
    await page.goto('/machines/crank/?tryit=long_push&target=80');
    const section = page.getByRole('region', { name: 'Try it on screen' });
    await section
      .getByRole('button', { name: 'Start the machine on screen: Crank and slider' })
      .click();
    await section.getByRole('button', { name: 'Longer' }).click();
    await section.getByRole('slider', { name: /Crank length/ }).fill('40');
    await section.getByRole('button', { name: 'Check' }).click();
    await expect(section.getByText(/Solved!/)).toBeVisible();
    await section.getByRole('link', { name: 'Print this machine' }).click();
    await expect(page).toHaveURL(/\/machines\/print\/\?kind=crank-slider&.*crank=40/);
    await expect(page.getByRole('heading', { name: 'Print this machine' })).toBeVisible();
    await expect(page.locator('img.sheet')).toHaveCount(1);
    await expect(page.locator('img.sheet')).toHaveAttribute(
      'alt',
      'Crank and slider: sheet 1 of 1'
    );
    await expect(page.getByRole('region', { name: 'You also need' })).toContainText(
      'Wooden skewer'
    );
    await expect(
      page.getByRole('region', { name: 'Measurements, to draw the parts by hand' })
    ).toContainText('Crank arm: 55 mm long, 15 mm wide');
    const scroll = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(scroll).toBeLessThanOrEqual(360);
  });

  test('the print page without a machine says how to get one', async ({ page }) => {
    await page.goto('/machines/print/?kind=rocket');
    await expect(page.getByText('There is no machine to print here.')).toBeVisible();
    await expect(page.locator('img.sheet')).toHaveCount(0);
  });

  test('a Try it round goes back to the round page to be entered (TI-c2d2)', async ({ page }) => {
    const round = '11111111-2222-4333-8444-555555555555';
    await page.goto(`/machines/crank/?tryit=long_push&target=80&round=${round}`);
    const section = page.getByRole('region', { name: 'Try it on screen' });
    await section
      .getByRole('button', { name: 'Start the machine on screen: Crank and slider' })
      .click();
    await section.getByRole('button', { name: 'Longer' }).click();
    await section.getByRole('slider', { name: /Crank length/ }).fill('40');
    await section.getByRole('button', { name: 'Check' }).click();
    await expect(section.getByText(/Solved!/)).toBeVisible();
    await section.getByRole('link', { name: 'Enter it in the round' }).click();
    await expect(page.getByRole('heading', { name: 'Try it rounds' })).toBeVisible();
    // Read once: the settings leave the address. Signed out, it says how to enter.
    await expect(page).toHaveURL(/\/machines\/round\/$/);
    await expect(page.getByRole('alert')).toContainText('Sign in on this phone');
    const scroll = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(scroll).toBeLessThanOrEqual(360);
  });
});

test('the rack, worm and planetary gear Try its open and draw (TI-d1)', async ({ page }) => {
  for (const [topic, name] of [
    ['rack-and-pinion', 'Rack and pinion'],
    ['worm-gear', 'Worm and wheel'],
    ['ring-gear', 'Planetary gears']
  ] as const) {
    await page.goto(`/machines/${topic}/`);
    const section = page.getByRole('region', { name: 'Try it on screen' });
    await section.getByRole('button', { name: 'Start the machine on screen' }).click();
    const drawing = section.getByRole('img', { name: `The machine: ${name}` });
    await expect(drawing, topic).toBeVisible();
    await expect(drawing.locator('path').first(), topic).toBeAttached();
  }
});

test('the ratchet, lever, winch, scissor lift and universal joint Try its open and draw (TI-d2)', async ({
  page
}) => {
  for (const [topic, name] of [
    ['ratchet', 'Ratchet and pawl'],
    ['lever', 'Lever'],
    ['wheel-and-axle', 'Wheel and axle'],
    ['scissor-lift', 'Scissor lift'],
    ['universal-joint', 'Universal joint']
  ] as const) {
    await page.goto(`/machines/${topic}/`);
    const section = page.getByRole('region', { name: 'Try it on screen' });
    await section.getByRole('button', { name: 'Start the machine on screen' }).click();
    const drawing = section.getByRole('img', { name: `The machine: ${name}` });
    await expect(drawing, topic).toBeVisible();
    await expect(drawing.locator('line').first(), topic).toBeAttached();
  }
});

test('the flywheel, spring and damper Try its open and draw (TI-d3)', async ({ page }) => {
  for (const [topic, name] of [
    ['flywheel', 'Flywheel'],
    ['spring', 'Spring'],
    ['damper', 'Spring and damper']
  ] as const) {
    await page.goto(`/machines/${topic}/`);
    const section = page.getByRole('region', { name: 'Try it on screen' });
    await section.getByRole('button', { name: 'Start the machine on screen' }).click();
    const drawing = section.getByRole('img', { name: `The machine: ${name}` });
    await expect(drawing, topic).toBeVisible();
    await expect(drawing.locator('rect, circle').first(), topic).toBeAttached();
  }
});

test('the Feel the difference Try its open and draw (TI-d4)', async ({ page }) => {
  for (const [topic, name] of [
    ['bearing', 'Wheel on a ball bearing'],
    ['bushing', 'Wheel in a bushing'],
    ['thrust-washer', 'Turntable and thrust washer'],
    ['collar', 'Wheel and collar'],
    ['pin-and-key', 'Drum and key'],
    ['threaded-fastener', 'Nut and bolt']
  ] as const) {
    await page.goto(`/machines/${topic}/`);
    const section = page.getByRole('region', { name: 'Try it on screen' });
    await section.getByRole('button', { name: 'Start the machine on screen' }).click();
    const drawing = section.getByRole('img', { name: `The machine: ${name}` });
    await expect(drawing, topic).toBeVisible();
    await expect(drawing.locator('rect, circle').first(), topic).toBeAttached();
  }
});
