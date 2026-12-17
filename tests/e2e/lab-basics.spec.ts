import { expect, test } from './fixtures';

// The Lab basics lesson (guides spec GD-8) on a 360 px phone: the lab opens at stage 1 on the
// breadboard, the guide ticks off each step as the learner builds it, and the challenge is done
// at the end.
test('Lab basics: stage 1, the steps tick off one by one, and the challenge is done', async ({
  page
}) => {
  await page.addInitScript(() => localStorage.setItem('rfa-guide-tour:lab', '1'));
  await page.goto('/lessons/p2-labbasics-01/');
  const section = page.getByRole('region', { name: 'Try it in the lab' });
  await section.getByRole('button', { name: 'Open the lab here' }).click();

  // Stage 1: five parts, no micro:bit, no view switch; the breadboard is where the guide draws.
  const tray = section.getByRole('toolbar', { name: 'Parts' });
  await expect(tray.getByRole('button', { name: 'Resistor', exact: true })).toBeVisible();
  await expect(tray.getByRole('button', { name: 'micro:bit' })).toHaveCount(0);
  await expect(section.getByRole('group', { name: 'View', exact: true })).toHaveCount(0);
  const board = section.getByRole('img', { name: 'Breadboard' });
  await expect(board).toBeVisible();

  const guide = section.getByRole('region', { name: 'Step by step' });
  await guide.getByRole('button', { name: 'Build it step by step' }).click();
  await expect(guide).toContainText('Step 1 of 4:');
  await section.getByText('Place by hole name').click();
  await tray.getByRole('button', { name: 'Resistor', exact: true }).click();
  await section.getByRole('textbox', { name: 'Hole' }).fill('c3');
  await section.getByRole('button', { name: 'Place', exact: true }).click();
  await expect(guide).toContainText('Step 2 of 4:');
  await tray.getByRole('button', { name: 'LED', exact: true }).click();
  await section.getByRole('textbox', { name: 'Hole' }).fill('d6');
  await section.getByRole('button', { name: 'Place', exact: true }).click();
  await expect(guide).toContainText('Step 3 of 4:');
  for (const [from, to] of [
    ['+t3', 'a3'],
    ['-t7', 'a7']
  ] as const) {
    await section.getByRole('textbox', { name: 'From' }).fill(from);
    await section.getByRole('textbox', { name: 'To', exact: true }).fill(to);
    await section.getByRole('button', { name: 'Add wire' }).click();
  }
  await expect(guide).toContainText('You built it! Every step is done.');
  await expect(section.getByRole('region', { name: 'Challenge' })).toContainText('Challenge done!');

  // The lesson comes before Light an LED safely.
  await expect(page.getByRole('link', { name: /Light an LED safely/ }).first()).toBeVisible();
});
