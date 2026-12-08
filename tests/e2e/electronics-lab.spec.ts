import { expect, test, waitForServiceWorker } from './fixtures';

// The electronics lab on a 360 px phone (electronics lab EL-b). Parts and wires go in by hole
// name here, the keyboard way; tapping holes does the same thing.
test.describe('Electronics lab (electronics lab EL-1, EL-2, EL-5)', () => {
  test('an LED with no resistor burns out; undo, add a resistor and it lights; works offline', async ({
    page,
    context
  }) => {
    await page.goto('/electronics/');
    await waitForServiceWorker(page);
    await page.getByRole('link', { name: 'Open the electronics lab' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Electronics lab');
    await expect(page.getByText('Nothing on the board yet.').first()).toBeVisible();

    const tray = page.getByRole('toolbar', { name: 'Parts' });
    await page.getByText('Place by hole name').click();
    const hole = page.getByRole('textbox', { name: 'Hole' });
    const place = async (part: string, at: string) => {
      await tray.getByRole('button', { name: part, exact: true }).click();
      await hole.fill(at);
      await page.getByRole('button', { name: 'Place', exact: true }).click();
    };
    const wire = async (from: string, to: string) => {
      await page.getByRole('textbox', { name: 'From' }).fill(from);
      await page.getByRole('textbox', { name: 'To', exact: true }).fill(to);
      await page.getByRole('button', { name: 'Add wire' }).click();
    };

    // A 3 V pack in the rails at row 1, an LED straight across: too much current.
    await place('Battery pack', 'a1');
    await place('LED', 'b1');
    await wire('+t1', 'e1');
    await wire('e2', '-t2');
    const problems = page.getByRole('region', { name: "What's happening" });
    await expect(problems).toContainText('Too much current: the LED burnt out.');
    await expect(
      page.getByRole('list').getByRole('button', { name: /LED \(Red\).*dark/ })
    ).toBeVisible();

    // One tap undoes the last change; then rebuild with a 220 Ω resistor in line.
    await problems.getByRole('button', { name: 'Undo' }).click();
    await expect(problems).not.toContainText('burnt out');
    await page.getByRole('list').getByRole('button', { name: /^LED/ }).click();
    await page.getByRole('button', { name: 'Remove' }).click();
    await place('Resistor', 'b1');
    await place('LED', 'c4');
    await wire('e5', '-t5');
    await expect(problems).toContainText('Everything is safe.');
    await expect(
      page.getByRole('list').getByRole('button', { name: /LED \(Red\).*lit/ })
    ).toBeVisible();
    await expect(
      page.getByRole('list').getByRole('button', { name: /Resistor 220 Ω, holes b1, b4/ })
    ).toBeVisible();

    // Turned round, the LED stays dark and says why.
    await page.getByRole('list').getByRole('button', { name: /^LED/ }).click();
    await page.getByRole('button', { name: 'Turn round' }).click();
    await expect(problems).toContainText('The LED is the wrong way round.');
    await page.getByRole('button', { name: 'Undo' }).first().click();

    // The circuit stays on the phone, and the lab opens with no signal.
    await context.setOffline(true);
    await page.reload();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Electronics lab');
    await expect(
      page.getByRole('list').getByRole('button', { name: /LED \(Red\).*lit/ })
    ).toBeVisible();
    await page.getByRole('button', { name: 'Start again' }).click();
    await expect(page.getByText('Nothing on the board yet.').first()).toBeVisible();
  });

  test('a short circuit makes the battery hot, and placing a part by tapping a hole works', async ({
    page
  }) => {
    await page.goto('/electronics/lab/');
    const tray = page.getByRole('toolbar', { name: 'Parts' });
    await tray.getByRole('button', { name: 'Battery pack', exact: true }).click();
    await expect(page.getByText('Tap a row to plug the battery pack')).toBeVisible();
    // Tap the hole a3 on the board.
    const box = await page.locator('svg.board').boundingBox();
    const a3 = await page.evaluate(() => {
      const svg = document.querySelector('svg.board') as SVGSVGElement;
      const r = svg.getBoundingClientRect();
      const scale = r.width / svg.viewBox.baseVal.width;
      // a is 2.5 pitches across, row 3 is 2 pitches down (pitch 20, margin 24).
      return { x: (24 + 2.5 * 20) * scale, y: (24 + 2 * 20) * scale };
    });
    await page.mouse.click((box?.x ?? 0) + a3.x, (box?.y ?? 0) + a3.y);
    await expect(
      page.getByRole('list').getByRole('button', { name: /Battery pack 3 V, holes \+t3, -t3/ })
    ).toBeVisible();
    await page.getByText('Place by hole name').click();
    await page.getByRole('textbox', { name: 'From' }).fill('+t9');
    await page.getByRole('textbox', { name: 'To', exact: true }).fill('-t9');
    await page.getByRole('button', { name: 'Add wire' }).click();
    await expect(page.getByRole('region', { name: "What's happening" })).toContainText(
      'Short circuit!'
    );
    await page.getByRole('button', { name: 'Start again' }).click();
  });
});
