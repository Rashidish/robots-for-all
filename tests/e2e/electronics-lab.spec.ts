import { expect, test, waitForServiceWorker } from './fixtures';
import { circuitFile, labOpenLink } from '../../apps/web/src/lab/evidence';
import type { Circuit } from '../../packages/circuit/src/model';

// The electronics lab on a 360 px phone (electronics lab EL-b). Parts and wires go in by hole
// name here, the keyboard way; tapping holes does the same thing.
// These tests build on the breadboard, so the lab opens there unless a test picked a view;
// opening in Breakout first and a lesson's lock are in electronics-lab-views.spec.ts (EL-f2).
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    // These tests use every tool, so the lab shows everything (guides GD-7: a new device starts at stage 1).
    localStorage.setItem('rfa-lab-everything', '1');
    if (!localStorage.getItem('rfa-lab-view')) localStorage.setItem('rfa-lab-view', 'board');
  });
});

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

    // A 3 V pack in the rails at row 1 (the rails run the whole board), an LED straight across:
    // too much current.
    await place('Battery pack', 'a1');
    await place('LED', 'b1');
    await wire('+t3', 'e1');
    await wire('e2', '-t4');
    const problems = page.getByRole('region', { name: "What's happening" });
    await expect(problems).toContainText('Too much current: the LED burnt out.');
    await expect(
      page.getByRole('list').getByRole('button', { name: /LED \(Red\).*burnt out/ })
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
    // Tap the hole a3 on the board: holes go row by row, 14 across (a is the third).
    await page
      .locator('svg.board g.hole')
      .nth(2 * 14 + 2)
      .click();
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
    // Board care BC-6: a short would damage a real battery, and the status bar says why.
    const damage = page.getByTestId('lab-damage');
    await expect(damage).toContainText('This would damage a real board.');
    await expect(damage.getByRole('link', { name: 'Find out why' })).toHaveAttribute(
      'href',
      '/electronics/battery-safety/'
    );
    await page.getByRole('button', { name: 'Start again' }).click();
  });
});

test.describe('The lab on a topic page (electronics lab EL-b2, EL-d2)', () => {
  test('the LED topic opens the lab with its starting circuit; Start again goes back to it', async ({
    page
  }) => {
    await page.goto('/electronics/led/');
    const section = page.getByRole('region', { name: 'Try it in the lab' });
    // The lab's script loads only when asked for.
    await expect(section.getByRole('toolbar', { name: 'Parts' })).toHaveCount(0);
    await section.getByRole('button', { name: 'Open the lab here' }).click();
    const list = section.getByRole('list');
    await expect(list.getByRole('button', { name: /LED \(Red\).*lit/ })).toBeVisible();
    await expect(section.getByText('Everything is safe.')).toBeVisible();
    // Its challenge (EL-d2): every check met by the starting circuit.
    const challenge = section.getByRole('region', { name: 'Challenge' });
    await expect(challenge.getByRole('listitem')).toHaveText([
      /An LED is lit \(done\)/,
      /LED: at most 20 mA \(done\)/,
      /Nothing burns out or gets hot \(done\)/
    ]);
    await expect(challenge).toContainText('Challenge done!');

    // Change it: without the resistor the LED burns out.
    await list.getByRole('button', { name: /^Resistor/ }).click();
    await section.getByRole('button', { name: 'Remove' }).click();
    await section.getByText('Place by hole name').click();
    await section.getByRole('textbox', { name: 'From' }).fill('b3');
    await section.getByRole('textbox', { name: 'To', exact: true }).fill('b6');
    await section.getByRole('button', { name: 'Add wire' }).click();
    await expect(section).toContainText('Too much current: the LED burnt out.');
    await expect(challenge).toContainText('An LED is lit (not yet)');
    await expect(challenge).not.toContainText('Challenge done!');

    // Kept for this page on the phone; Start again restores the starting circuit.
    await page.reload();
    await page
      .getByRole('region', { name: 'Try it in the lab' })
      .getByRole('button', { name: 'Open the lab here' })
      .click();
    await expect(section).toContainText('Too much current: the LED burnt out.');
    await section.getByRole('button', { name: 'Start again' }).click();
    await expect(section.getByText('Everything is safe.')).toBeVisible();
    // The lab page keeps its own circuit, apart from this one.
    await page.goto('/electronics/lab/');
    await expect(page.getByText('Nothing on the board yet.').first()).toBeVisible();
  });
});

test.describe('The circuit diagram view (electronics lab EL-3)', () => {
  test('the same circuit as CAPS symbols; tap a symbol to choose its part', async ({ page }) => {
    await page.goto('/electronics/led/');
    const section = page.getByRole('region', { name: 'Try it in the lab' });
    await section.getByRole('button', { name: 'Open the lab here' }).click();
    await section.getByRole('button', { name: 'Circuit diagram' }).click();
    const diagram = section.getByRole('img', { name: 'Circuit diagram' });
    await expect(diagram).toBeVisible();
    await expect(section.getByRole('img', { name: 'Breadboard' })).toHaveCount(0);
    // Battery, resistor and LED: three symbols, with their values.
    await expect(diagram.locator('g.symbol')).toHaveCount(3);
    await expect(diagram).toContainText('4.5 V');
    await expect(diagram).toContainText('220 Ω');
    await diagram.locator('g.symbol').nth(1).click();
    await expect(section.getByRole('heading', { level: 2, name: /^Resistor 220 Ω/ })).toBeVisible();
    // Back to the breadboard.
    await section.getByRole('button', { name: 'Breadboard' }).click();
    await expect(section.getByRole('img', { name: 'Breadboard' })).toBeVisible();
  });
});

test.describe('Building in the diagram view (electronics lab EL-c4)', () => {
  test('add parts from the tray and join lines: the wires go on the breadboard', async ({
    page
  }) => {
    await page.goto('/electronics/lab/');
    await page.getByRole('button', { name: 'Circuit diagram' }).click();
    const tray = page.getByRole('toolbar', { name: 'Parts' });
    const diagram = page.getByRole('img', { name: 'Circuit diagram' });
    await tray.getByRole('button', { name: 'Battery pack', exact: true }).click();
    await tray.getByRole('button', { name: 'Resistor', exact: true }).click();
    await tray.getByRole('button', { name: 'LED', exact: true }).click();
    // Three parts, joined to nothing: each leg on its own line.
    await expect(diagram.locator('g.symbol')).toHaveCount(3);
    await expect(diagram.locator('g.node')).toHaveCount(0);
    const list = page.getByRole('list');
    await expect(list.getByRole('button', { name: /LED \(Red\).*: dark/ })).toBeVisible();

    // Join two lines: a wire goes on the breadboard between free holes on them.
    await tray.getByRole('button', { name: 'Join' }).click();
    const join = async (a: number, b: number) => {
      const lines = diagram.locator('g.node');
      await lines.nth(a).dispatchEvent('click');
      await lines.nth(b).dispatchEvent('click');
    };
    // Six lines, one per leg; joining two makes them one.
    await expect(diagram.locator('g.node')).toHaveCount(6);
    await join(0, 2);
    await expect(diagram.locator('g.node')).toHaveCount(5);
    await expect(page.getByRole('list').getByRole('button', { name: /^wire from/ })).toHaveCount(1);
  });
});

test.describe('The meter (electronics lab EL-6)', () => {
  test('volts between two holes, and a part’s current with Ohm’s law', async ({ page }) => {
    await page.goto('/electronics/led/');
    const section = page.getByRole('region', { name: 'Try it in the lab' });
    await section.getByRole('button', { name: 'Open the lab here' }).click();
    const tray = section.getByRole('toolbar', { name: 'Parts' });
    await expect(tray.getByRole('button', { name: 'Measure volts' })).toHaveCount(0);
    await section.getByRole('button', { name: 'Meter', exact: true }).click();

    // The resistor: about 11 mA, and V = I × R.
    await section
      .getByRole('list')
      .getByRole('button', { name: /^Resistor/ })
      .click();
    await expect(section.getByText(/Current: 11\.\d mA/)).toBeVisible();
    await expect(
      section.getByText(/Ohm's law, V = I × R:\s+2\.\d\d V\s+=\s+11\.\d mA\s+×\s+220 Ω/)
    ).toBeVisible();

    // Probes across the battery's rails: nearly 4.5 V.
    await tray.getByRole('button', { name: 'Measure volts' }).click();
    const holes = section.locator('svg.board g.hole');
    // Row 10: the + rail is second across, the − rail first.
    await holes.nth(9 * 14 + 1).click();
    await holes.nth(9 * 14).click();
    await expect(section.getByRole('region', { name: 'Meter' })).toContainText(
      /Volts between\s+\+t10\s+and\s+-t10:\s+4\.4\d V/
    );
  });
});

test.describe('The micro:bit in the lab (electronics lab EL-7)', () => {
  test('a program from the code editor sets P0 and lights an LED on the breadboard', async ({
    page
  }) => {
    // A program saved in the code editor on this phone (typed Python, kept as the editor keeps it).
    await page.addInitScript(() => {
      window.localStorage.setItem(
        'rfa-code-v1',
        JSON.stringify({
          current: 'p1',
          programs: {
            p1: {
              id: 'p1',
              name: 'Light P0',
              updated: 1,
              workspace: {},
              python: 'from microbit import *\npin0.write_digital(1)\nwhile True:\n    sleep(100)\n'
            }
          }
        })
      );
    });
    await page.goto('/electronics/lab/');
    const tray = page.getByRole('toolbar', { name: 'Parts' });
    await page.getByText('Place by hole name').click();
    const hole = page.getByRole('textbox', { name: 'Hole' });
    const place = async (part: string, at: string) => {
      await tray.getByRole('button', { name: part, exact: true }).click();
      await hole.fill(at);
      await page.getByRole('button', { name: 'Place', exact: true }).click();
    };
    // The micro:bit's pins in rows 1–5 (3V, GND, P0, P1, P2); P0 → 220 Ω → LED → GND.
    await place('micro:bit', 'a1');
    await place('Resistor', 'e3');
    await place('LED', 'a6');
    await page.getByRole('textbox', { name: 'From' }).fill('e7');
    await page.getByRole('textbox', { name: 'To', exact: true }).fill('e2');
    await page.getByRole('button', { name: 'Add wire' }).click();
    const list = page.getByRole('list');
    await expect(list.getByRole('button', { name: /LED \(Red\).*: dark/ })).toBeVisible();

    const program = page.getByRole('region', { name: 'micro:bit program' });
    await expect(program.getByRole('combobox', { name: 'Program' })).toHaveValue('p1');
    await program.getByRole('button', { name: 'Run' }).click();
    await expect(list.getByRole('button', { name: /LED \(Red\).*: lit/ })).toBeVisible({
      timeout: 30_000
    });
    await expect(list.getByRole('button', { name: /micro:bit.*P0 on \(3 V\)/ })).toBeVisible();

    // The diagram shows the micro:bit as a block with its pins.
    await page.getByRole('button', { name: 'Circuit diagram' }).click();
    const diagram = page.getByRole('img', { name: 'Circuit diagram' });
    await expect(diagram).toContainText('P0');
    await expect(diagram).toContainText('GND');

    await program.getByRole('button', { name: 'Stop' }).click();
    await expect(list.getByRole('button', { name: /LED \(Red\).*: dark/ })).toBeVisible();
  });
});

test.describe('The code panel (electronics lab EL-27)', () => {
  test('write the code under the circuit; one large Start runs it and lights the LED', async ({
    page
  }) => {
    await page.addInitScript(() => {
      if (window.localStorage.getItem('rfa-code-v1')) return;
      window.localStorage.setItem(
        'rfa-code-v1',
        JSON.stringify({
          current: 'p2',
          programs: {
            p1: {
              id: 'p1',
              name: 'Light P0',
              updated: 2,
              workspace: {},
              python: 'from microbit import *\npin0.write_digital(1)\nwhile True:\n    sleep(100)\n'
            },
            p2: { id: 'p2', name: 'Other', updated: 1, workspace: {}, python: 'pass\n' }
          }
        })
      );
    });
    await page.goto('/electronics/lab/');
    const tray = page.getByRole('toolbar', { name: 'Parts' });
    await page.getByText('Place by hole name').click();
    const hole = page.getByRole('textbox', { name: 'Hole' });
    const place = async (part: string, at: string) => {
      await tray.getByRole('button', { name: part, exact: true }).click();
      await hole.fill(at);
      await page.getByRole('button', { name: 'Place', exact: true }).click();
    };
    await place('micro:bit', 'a1');
    await place('Resistor', 'e3');
    await place('LED', 'a6');
    await page.getByRole('textbox', { name: 'From' }).fill('e7');
    await page.getByRole('textbox', { name: 'To', exact: true }).fill('e2');
    await page.getByRole('button', { name: 'Add wire' }).click();
    const list = page.getByRole('list');

    const program = page.getByRole('region', { name: 'micro:bit program' });
    await expect(program.getByRole('combobox', { name: 'Program' })).toHaveValue('p1');
    await program.getByRole('button', { name: 'Write the code here' }).click();
    const panel = page.getByRole('region', { name: 'Code panel' });
    // The editor opens the program chosen in the lab, without the site around it.
    const editor = panel.frameLocator('iframe');
    await expect(editor.locator('.blocklyWorkspace').first()).toBeAttached({ timeout: 30_000 });
    await expect(editor.getByRole('navigation')).toHaveCount(0);
    expect(
      await page.evaluate(
        () =>
          (JSON.parse(localStorage.getItem('rfa-code-v1') ?? '{}') as { current?: string }).current
      )
    ).toBe('p1');

    await panel.getByRole('button', { name: 'Start' }).click();
    await expect(list.getByRole('button', { name: /LED \(Red\).*: lit/ })).toBeVisible({
      timeout: 30_000
    });
    await panel.getByRole('button', { name: 'Stop' }).click();
    await expect(list.getByRole('button', { name: /LED \(Red\).*: dark/ })).toBeVisible();

    // Escape closes the panel; the lab still shows the program the editor had open.
    await page.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);
    await expect(program.getByRole('combobox', { name: 'Program' })).toHaveValue('p1');
  });
});

test.describe('The micro:bit reads the circuit (electronics lab EL-c3b)', () => {
  test('a push button on P2 turns the LED on P0 on through the program', async ({ page }) => {
    await page.addInitScript(() => {
      window.localStorage.setItem(
        'rfa-code-v1',
        JSON.stringify({
          current: 'p1',
          programs: {
            p1: {
              id: 'p1',
              name: 'Button to LED',
              updated: 1,
              workspace: {},
              python:
                'from microbit import *\nwhile True:\n    pin0.write_digital(pin2.read_digital())\n    sleep(50)\n'
            }
          }
        })
      );
    });
    await page.goto('/electronics/lab/');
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
    // P0 → 220 Ω → LED → GND; 3V → button → P2, with a 10 kΩ pull-down from P2 to GND.
    await place('micro:bit', 'a1');
    await place('Resistor', 'e3');
    await place('LED', 'a6');
    await wire('e7', 'e2');
    await place('Push button', 'c10');
    await wire('b1', 'b10');
    await wire('b12', 'b5');
    await place('Resistor', 'd12');
    await wire('c15', 'c2');
    await page
      .getByRole('list')
      .getByRole('button', { name: /^Resistor 220 Ω, holes d12/ })
      .click();
    await page.getByRole('combobox', { name: 'Resistance (ohms)' }).selectOption('10000');

    const list = page.getByRole('list');
    const program = page.getByRole('region', { name: 'micro:bit program' });
    await program.getByRole('button', { name: 'Run' }).click();
    await expect(list.getByRole('button', { name: /micro:bit.*P0 off \(0 V\)/ })).toBeVisible({
      timeout: 30_000
    });
    await expect(list.getByRole('button', { name: /LED \(Red\).*: dark/ })).toBeVisible();

    // Hold the button down: the program reads P2 high and lights the LED.
    await list.getByRole('button', { name: /^Push button/ }).click();
    await page.getByRole('checkbox', { name: 'Hold the button down' }).check();
    await expect(list.getByRole('button', { name: /LED \(Red\).*: lit/ })).toBeVisible({
      timeout: 10_000
    });
    await page.getByRole('checkbox', { name: 'Hold the button down' }).uncheck();
    await expect(list.getByRole('button', { name: /LED \(Red\).*: dark/ })).toBeVisible({
      timeout: 10_000
    });
  });
});

test.describe('My circuits and Print wiring (electronics lab EL-d1)', () => {
  test('a circuit is saved by name, opened again after a reload, and prints a wiring sheet', async ({
    page
  }) => {
    await page.goto('/electronics/lab/');
    const tray = page.getByRole('toolbar', { name: 'Parts' });
    await page.getByText('Place by hole name').click();
    const hole = page.getByRole('textbox', { name: 'Hole' });
    const place = async (part: string, at: string) => {
      await tray.getByRole('button', { name: part, exact: true }).click();
      await hole.fill(at);
      await page.getByRole('button', { name: 'Place', exact: true }).click();
    };
    await place('Battery pack', 'a1');
    await place('LED', 'b1');
    await page.getByRole('textbox', { name: 'From' }).fill('+t3');
    await page.getByRole('textbox', { name: 'To', exact: true }).fill('e1');
    await page.getByRole('button', { name: 'Add wire' }).click();

    const mine = page.getByRole('region', { name: 'My circuits' });
    await expect(mine).toContainText('No saved circuits yet.');
    await mine.getByRole('textbox', { name: 'Name' }).fill('Night light');
    await mine.getByRole('button', { name: 'Save' }).click();
    await expect(mine.getByRole('listitem')).toHaveText(/Night light/);

    // Start again, reload: the saved circuit is still listed and opens with its parts.
    await page.getByRole('button', { name: 'Start again' }).click();
    await page.reload();
    await expect(page.getByText('Nothing on the board yet.').first()).toBeVisible();
    await page
      .getByRole('region', { name: 'My circuits' })
      .getByRole('button', { name: 'Open', exact: true })
      .click();
    await expect(page.getByRole('list').getByRole('button', { name: /LED/ })).toBeVisible();

    // The wiring sheet shows only when printing: parts, numbered wires and what to buy.
    await expect(page.locator('.lab-sheet')).toBeHidden();
    await expect(page.getByRole('button', { name: 'Print wiring' })).toBeVisible();
    // Printing the page some other way prints no sheet.
    await page.emulateMedia({ media: 'print' });
    const sheet = page.locator('.lab-sheet');
    await expect(sheet).toBeHidden();
    await page.evaluate(() => {
      window.print = () => undefined;
    });
    await page.emulateMedia({ media: 'screen' });
    await page.getByRole('button', { name: 'Print wiring' }).click();
    await page.emulateMedia({ media: 'print' });
    await expect(sheet).toBeVisible();
    await expect(sheet).toContainText('Night light');
    await expect(sheet).toContainText('You will need');
    await expect(sheet).toContainText('AA battery');
    await expect(sheet).toContainText('Jumper wire');
    await expect(sheet).toContainText('+t3 → e1');
  });
});

test.describe('Snapshots (electronics lab EL-30)', () => {
  test('one tap keeps the three views as pictures; the circuit opens again after a reload', async ({
    page
  }) => {
    await page.goto('/electronics/lab/');
    const tray = page.getByRole('toolbar', { name: 'Parts' });
    await page.getByText('Place by hole name').click();
    const hole = page.getByRole('textbox', { name: 'Hole' });
    for (const [part, at] of [
      ['Battery pack', 'a1'],
      ['LED', 'b1']
    ] as const) {
      await tray.getByRole('button', { name: part, exact: true }).click();
      await hole.fill(at);
      await page.getByRole('button', { name: 'Place', exact: true }).click();
    }
    const snaps = page.getByRole('region', { name: 'My snapshots' });
    await expect(snaps).toContainText('No snapshots yet.');
    const viewBefore = await page.getByRole('button', { pressed: true }).first().textContent();
    await page.getByRole('button', { name: 'Snapshot', exact: true }).click();
    await expect(page.getByText('Snapshot kept on this phone')).toBeVisible();
    // The lab goes back to the view it was in.
    expect(await page.getByRole('button', { pressed: true }).first().textContent()).toBe(
      viewBefore
    );
    const item = snaps.getByRole('listitem');
    await expect(item).toHaveCount(1);
    await expect(item).toContainText('no program');
    for (const name of ['Breakout', 'Breadboard', 'Circuit diagram']) {
      const img = item.getByRole('img', { name });
      await expect(img).toHaveAttribute('src', /^data:image\/png;base64,/);
      // A real picture, drawn: wider than it is empty.
      expect(await img.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(1080);
    }
    await expect(item.getByRole('link', { name: 'Save the Breadboard picture' })).toHaveAttribute(
      'download',
      'snapshot-board.png'
    );

    // Start again and reload: the snapshot is still there and its circuit opens.
    await page.getByRole('button', { name: 'Start again' }).click();
    await page.reload();
    await expect(page.getByText('Nothing on the board yet.').first()).toBeVisible();
    await page
      .getByRole('region', { name: 'My snapshots' })
      .getByRole('button', { name: 'Open circuit' })
      .click();
    await expect(page.getByRole('list').getByRole('button', { name: /LED/ })).toBeVisible();
    await page
      .getByRole('region', { name: 'My snapshots' })
      .getByRole('button', { name: /^Remove/ })
      .click();
    await expect(page.getByRole('region', { name: 'My snapshots' })).toContainText(
      'No snapshots yet.'
    );
  });
});

test.describe('A handed-in circuit opens in the lab (electronics lab EL-d3)', () => {
  test("the teacher's link shows the learner's circuit, kept apart from the lab's own", async ({
    page
  }) => {
    const circuit: Circuit = {
      parts: [
        { id: 'bat1', kind: 'battery', at: { '+': '+t1', '-': '-t1' }, props: { volts: 3 } },
        { id: 'r1', kind: 'resistor', at: { a: 'c3', b: 'c6' }, props: { ohms: 220 } },
        { id: 'led1', kind: 'led', at: { anode: 'd6', cathode: 'd7' }, props: { colour: 'red' } }
      ],
      wires: [
        { id: 'w1', from: '+t3', to: 'a3' },
        { id: 'w2', from: 'a7', to: '-t7' }
      ]
    };
    await page.goto(labOpenLink(circuitFile({ id: 'lesson', name: 'x', circuit })));
    const list = page.getByRole('list');
    await expect(list.getByRole('button', { name: /LED \(Red\).*lit/ })).toBeVisible();
    await expect(page.getByText('Everything is safe.')).toBeVisible();
    // The lab's own circuit is untouched.
    await page.goto('/electronics/lab/');
    await expect(page.getByText('Nothing on the board yet.').first()).toBeVisible();
    // A broken link opens the lab as usual.
    await page.goto('/electronics/lab/#open=e30');
    await expect(page.getByText('Nothing on the board yet.').first()).toBeVisible();
  });
});

test.describe('The lab lessons (electronics lab EL-e2)', () => {
  test('Light an LED safely: the burnt LED is fixed with a resistor and the challenge is done', async ({
    page
  }) => {
    await page.goto('/lessons/p2-lab-01/');
    const section = page.getByRole('region', { name: 'Try it in the lab' });
    await section.getByRole('button', { name: 'Open the lab here' }).click();
    await expect(section).toContainText('Too much current: the LED burnt out.');
    const challenge = section.getByRole('region', { name: 'Challenge' });
    await expect(challenge).toContainText('An LED is lit (not yet)');

    // Modify: take out the wire from the + rail and put a 220 Ω resistor in its place.
    const list = section.getByRole('list');
    await list.getByRole('button', { name: /^wire from \+t6/ }).click();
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
  });
});

test.describe('The micro:bit lab lessons (electronics lab EL-e3)', () => {
  test('The micro:bit lights an LED: the starter program overloads the pin until a resistor goes in', async ({
    page
  }) => {
    test.setTimeout(90_000);
    // The starter program opens in the code editor and is kept in My programs.
    await page.goto('/lessons/p2-lab-06/');
    await page.getByRole('link', { name: 'Open the starter program in the code editor' }).click();
    await expect(page).toHaveURL(/\/code\//);
    await expect(page.locator('.blocklySvg').first()).toBeVisible({ timeout: 15_000 });
    // The editor starts in frame-sized steps (PERF-1): wait until the starter is in My programs.
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem('rfa-code-v1') ?? ''), {
        timeout: 15_000
      })
      .toContain('LED on P0');

    await page.goto('/lessons/p2-lab-06/');
    const section = page.getByRole('region', { name: 'Try it in the lab' });
    await section.getByRole('button', { name: 'Open the lab here' }).click();
    const program = section.getByRole('region', { name: 'micro:bit program' });
    await expect(program.getByRole('combobox', { name: 'Program' })).toContainText('LED on P0');
    await program.getByRole('button', { name: 'Run' }).click();
    await expect(section).toContainText('Too much current for the micro:bit pin.', {
      timeout: 30_000
    });
    const challenge = section.getByRole('region', { name: 'Challenge' });
    await expect(challenge).not.toContainText('Challenge done!');

    // Modify: the wire from P0 out, a 220 Ω resistor from P0's row, and a wire to the LED.
    await program.getByRole('button', { name: 'Stop' }).click();
    const list = section.getByRole('list');
    await list.getByRole('button', { name: /^wire from e3/ }).click();
    await section.getByRole('button', { name: 'Remove' }).click();
    await section.getByText('Place by hole name').click();
    await section
      .getByRole('toolbar', { name: 'Parts' })
      .getByRole('button', { name: 'Resistor', exact: true })
      .click();
    await section.getByRole('textbox', { name: 'Hole' }).fill('c3');
    await section.getByRole('button', { name: 'Place', exact: true }).click();
    await section.getByRole('textbox', { name: 'From' }).fill('e6');
    await section.getByRole('textbox', { name: 'To', exact: true }).fill('e10');
    await section.getByRole('button', { name: 'Add wire' }).click();
    await program.getByRole('button', { name: 'Run' }).click();
    await expect(challenge).toContainText('Challenge done!', { timeout: 30_000 });
    await program.getByRole('button', { name: 'Stop' }).click();
  });
});

test.describe('Three linked views (electronics lab EL-13 to EL-16)', () => {
  test('the breakout view shows each leg and the pin it joins; the view is remembered', async ({
    page
  }) => {
    await page.goto('/electronics/led/');
    const section = page.getByRole('region', { name: 'Try it in the lab' });
    await section.getByRole('button', { name: 'Open the lab here' }).click();
    await section.getByRole('button', { name: 'Breakout' }).click();
    const breakout = section.getByRole('img', { name: 'Breakout' });
    await expect(breakout).toBeVisible();
    await expect(section.getByRole('img', { name: 'Breadboard' })).toHaveCount(0);
    // The battery pack stands in for the board: its + and − are the pins; the resistor and the
    // LED are beside it, each leg tagged with what it joins.
    await expect(breakout.locator('g.part')).toHaveCount(2);
    await expect(breakout.locator('path.wire:not(.join)')).toHaveCount(2);
    // EL-13a: the resistor and the LED meet on the breadboard: one wire between them.
    await expect(breakout.locator('path.join')).toHaveCount(1);
    await expect(section.getByRole('button', { name: 'r1 a → +' })).toBeVisible();
    await expect(section.getByRole('button', { name: 'led1 − short leg → −' })).toBeVisible();
    // Tap a part to choose it.
    await breakout.locator('g.part').first().dispatchEvent('click');
    await expect(section.getByRole('heading', { level: 2, name: /^Resistor 220 Ω/ })).toBeVisible();
    // Remembered on this phone.
    await page.reload();
    await section.getByRole('button', { name: 'Open the lab here' }).click();
    await expect(section.getByRole('button', { name: 'Breakout' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    await expect(section.getByRole('img', { name: 'Breakout' })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > 360);
    expect(overflow).toBe(false);
  });

  test('tap a leg, then pick where it goes: unsafe choices are greyed with the reason', async ({
    page
  }) => {
    await page.goto('/electronics/lab/');
    await page.getByRole('button', { name: 'Breakout' }).click();
    const tray = page.getByRole('toolbar', { name: 'Parts' });
    await tray.getByRole('button', { name: 'micro:bit', exact: true }).click();
    await tray.getByRole('button', { name: 'LED', exact: true }).click();
    const picker = page.getByRole('region', { name: /^Where does/ });
    // The short leg to GND.
    await page.getByRole('button', { name: 'led1 − short leg → not joined' }).click();
    await expect(picker).toBeVisible();
    // The short leg on 3V would put the LED the wrong way round, so that choice is greyed.
    const wrongWay = picker.getByRole('button', { name: /^3V/ });
    await expect(wrongWay).toBeDisabled();
    await expect(wrongWay).toContainText('wrong way round');
    await picker.getByRole('button', { name: /^GND/ }).click();
    await expect(picker).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'led1 − short leg → GND' })).toBeVisible();
    // The long leg: straight to 3V would burn the LED out, so that choice is greyed.
    await page.getByRole('button', { name: 'led1 + long leg → not joined' }).click();
    const threeV = picker.getByRole('button', { name: /^3V/ });
    await expect(threeV).toBeDisabled();
    await expect(threeV).toContainText('would burn out');
    // Add a resistor in between, then pick where its other leg goes.
    await picker.getByRole('button', { name: 'Add a resistor in between', exact: true }).click();
    await expect(picker.getByRole('heading')).toHaveText('Where does r1 b go?');
    await picker.getByRole('button', { name: 'P0', exact: true }).click();
    await expect(page.getByRole('button', { name: 'r1 b → P0' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'led1 + long leg → r1 a' })).toBeVisible();
    const breakout = page.getByRole('img', { name: 'Breakout' });
    await expect(breakout.locator('path.wire:not(.join)')).toHaveCount(2);
    await expect(breakout.locator('path.join')).toHaveCount(1);
    // Every change can be undone.
    await page.getByRole('button', { name: 'Undo' }).first().click();
    await expect(page.getByRole('button', { name: 'r1 b → not joined' })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > 360);
    expect(overflow).toBe(false);
  });

  test('connect all grounds joins the battery − to the micro:bit GND in one tap', async ({
    page
  }) => {
    await page.goto('/electronics/lab/');
    await page.getByRole('button', { name: 'Breakout' }).click();
    const tray = page.getByRole('toolbar', { name: 'Parts' });
    await tray.getByRole('button', { name: 'micro:bit', exact: true }).click();
    await tray.getByRole('button', { name: 'Battery pack', exact: true }).click();
    await page.getByRole('button', { name: 'Connect all grounds' }).click();
    await expect(page.getByRole('button', { name: 'bat1 - → GND' })).toBeVisible();
    // Only grounds are joined: the battery's + stays free, and a second tap says so.
    await expect(page.getByRole('button', { name: 'bat1 + → not joined' })).toBeVisible();
    await page.getByRole('button', { name: 'Connect all grounds' }).click();
    await expect(page.getByText('The grounds are joined already.')).toBeVisible();
    // Both legs of an LED on GND would leave it out, and the battery's + on GND is greyed too.
    await tray.getByRole('button', { name: 'LED', exact: true }).click();
    const picker = page.getByRole('region', { name: /^Where does/ });
    await page.getByRole('button', { name: 'led1 − short leg → not joined' }).click();
    await picker.getByRole('button', { name: /^GND/ }).click();
    await page.getByRole('button', { name: 'led1 + long leg → not joined' }).click();
    await expect(picker.getByRole('button', { name: /^GND/ })).toBeDisabled();
    await page.getByRole('button', { name: 'bat1 + → not joined' }).click();
    await expect(picker.getByRole('button', { name: /^GND/ })).toBeDisabled();
  });

  test('the status bar names the first problem and Fix joins the grounds; pin facts', async ({
    page
  }) => {
    await page.goto('/electronics/lab/');
    await page.getByRole('button', { name: 'Breakout' }).click();
    const tray = page.getByRole('toolbar', { name: 'Parts' });
    for (const part of ['micro:bit', 'Battery pack', 'Motor'])
      await tray.getByRole('button', { name: part, exact: true }).click();
    const status = page.getByRole('status', { name: 'Status' });
    await expect(status).toContainText('All connections check out.');
    const picker = page.getByRole('region', { name: /^Where does/ });
    // The motor on the battery pack, which isn't joined to the micro:bit's ground yet.
    await page.getByRole('button', { name: 'm1 a → not joined' }).click();
    await picker.getByRole('button', { name: 'Battery pack bat1: +', exact: true }).click();
    await page.getByRole('button', { name: 'm1 b → not joined' }).click();
    await picker.getByRole('button', { name: 'Battery pack bat1: -', exact: true }).click();
    await expect(status).toContainText("The grounds aren't joined");
    await expect(status).toContainText(/Total current from the battery: \d+ mA/);
    await status.getByRole('button', { name: 'Fix: join the grounds' }).click();
    await expect(status).toContainText('All connections check out.');
    await expect(page.getByRole('button', { name: 'bat1 - → GND' })).toBeVisible();
    // Pin facts: what a pin can do.
    const facts = page.getByRole('group', { name: 'Pin facts' });
    await facts.getByRole('button', { name: '3V', exact: true }).click();
    await expect(page.getByText(/Not for motors or servos/)).toBeVisible();
    await facts.getByRole('button', { name: 'P0', exact: true }).click();
    await expect(page.getByText(/touch, servo and dimming/)).toBeVisible();
    // MB-5: pins shared with the display or the board's sensors are greyed, with the reason.
    await page.getByLabel('Show all pins').check();
    await facts.getByRole('button', { name: 'P3: busy, shared with the board' }).click();
    await expect(page.getByTestId('lab-pin-fact')).toContainText('Shared with the LED display');
    await expect(page.getByTestId('lab-pin-fact')).toContainText('Busy now');
    await facts.getByRole('button', { name: 'P8', exact: true }).click();
    await expect(page.getByTestId('lab-pin-fact')).not.toContainText('Busy now');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > 360);
    expect(overflow).toBe(false);
  });

  test('a motor on the micro:bit’s 3V is warned about: use a battery pack', async ({ page }) => {
    await page.goto('/electronics/lab/');
    await page.getByRole('button', { name: 'Breakout' }).click();
    const tray = page.getByRole('toolbar', { name: 'Parts' });
    await tray.getByRole('button', { name: 'micro:bit', exact: true }).click();
    await tray.getByRole('button', { name: 'Motor', exact: true }).click();
    const picker = page.getByRole('region', { name: /^Where does/ });
    await page.getByRole('button', { name: 'm1 a → not joined' }).click();
    await picker.getByRole('button', { name: '3V', exact: true }).click();
    await page.getByRole('button', { name: 'm1 b → not joined' }).click();
    await picker.getByRole('button', { name: /^GND/ }).click();
    await expect(page.getByRole('region', { name: "What's happening" })).toContainText(
      'A motor needs more current than the micro:bit can give.'
    );
    await expect(page.getByTestId('lab-damage').getByRole('link')).toHaveAttribute(
      'href',
      '/electronics/motor-driver/'
    );
  });

  test('tapping a hole on the breadboard highlights every hole joined to it', async ({ page }) => {
    await page.goto('/electronics/lab/');
    const board = page.getByRole('img', { name: 'Breadboard' });
    await expect(board.locator('rect.pin.joined')).toHaveCount(0);
    await board.locator('g.hole').first().dispatchEvent('click');
    expect(await board.locator('rect.pin.joined').count()).toBeGreaterThanOrEqual(5);
  });
});

test.describe('The parts library (electronics lab EL-17 to EL-19)', () => {
  test('families, search and pictures; a part tapped lands on the board', async ({ page }) => {
    await page.goto('/electronics/lab/');
    const pictures: string[] = [];
    page.on('response', (r) => {
      if (r.url().endsWith('/picture.svg')) pictures.push(`${String(r.status())} ${r.url()}`);
    });
    await page.getByRole('button', { name: 'Parts library' }).click();
    const library = page.getByRole('dialog', { name: 'Parts library' });
    await expect(library).toBeVisible();
    // No lesson here, so every part shows and there's no kit to lift.
    await expect(library.getByRole('listitem')).toHaveCount(12);
    await expect(library.getByRole('button', { name: 'Show all parts' })).toHaveCount(0);
    await library.getByRole('button', { name: 'Muscles' }).click();
    await expect(library.getByRole('button', { name: /^Add / })).toHaveText([
      'Add LED',
      'Add Buzzer',
      'Add Motor'
    ]);
    await library.getByRole('button', { name: 'All', exact: true }).click();
    await library.getByLabel('Search parts').fill('motor');
    await expect(library.getByRole('button', { name: /^Add / })).toHaveText([
      'Add Motor',
      'Add Motor driver'
    ]);
    await expect(library.getByRole('link', { name: 'About this part' }).first()).toHaveAttribute(
      'href',
      '/electronics/dc-motor/'
    );
    await expect.poll(() => pictures.some((p) => p.startsWith('200 '))).toBe(true);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > 360);
    expect(overflow).toBe(false);
    await library.getByRole('button', { name: 'Add Motor', exact: true }).click();
    await expect(library).toBeHidden();
    await expect(page.getByRole('img', { name: 'Breadboard' }).locator('g.part')).toHaveCount(1);
  });

  test('the library’s pictures still show offline once it has been opened', async ({
    page,
    context
  }) => {
    await page.goto('/electronics/lab/');
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    await page.reload();
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    const library = page.getByRole('dialog', { name: 'Parts library' });
    await page.getByRole('button', { name: 'Parts library' }).click();
    const first = library.locator('img').first();
    await expect
      .poll(() => first.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0))
      .toBe(true);
    await library.getByRole('button', { name: 'Close' }).click();
    await context.setOffline(true);
    await page.reload();
    await page.getByRole('button', { name: 'Parts library' }).click();
    await expect
      .poll(() =>
        library
          .locator('img')
          .first()
          .evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)
      )
      .toBe(true);
  });

  test('a lesson’s kit shows first; Show all parts lifts it', async ({ page }) => {
    await page.goto('/electronics/led/');
    const section = page.getByRole('region', { name: 'Try it in the lab' });
    await section.getByRole('button', { name: 'Open the lab here' }).click();
    await section.getByRole('button', { name: 'Parts library' }).click();
    const library = page.getByRole('dialog', { name: 'Parts library' });
    await expect(library.getByRole('button', { name: /^Add / })).toHaveText([
      'Add Battery pack',
      'Add Resistor',
      'Add LED'
    ]);
    await library.getByRole('button', { name: 'Show all parts' }).click();
    await expect(library.getByRole('button', { name: /^Add / })).toHaveCount(12);
  });
});

test.describe('Guided build (electronics lab EL-24)', () => {
  test('step by step: each outline shows where the next part goes, and the step is checked', async ({
    page
  }) => {
    await page.goto('/electronics/led/');
    const section = page.getByRole('region', { name: 'Try it in the lab' });
    await section.getByRole('button', { name: 'Open the lab here' }).click();
    const guide = section.getByRole('region', { name: 'Step by step' });
    await guide.getByRole('button', { name: 'Build it step by step' }).click();
    await expect(guide).toContainText('Step 1 of 4:');
    await expect(guide).toContainText('Resistor (c3, c6)');
    const board = section.getByRole('img', { name: 'Breadboard' });
    await expect(board.locator('g.outline')).toHaveCount(1);
    // Only the battery is left; the resistor goes where its outline is.
    await section.getByText('Place by hole name').click();
    const tray = section.getByRole('toolbar', { name: 'Parts' });
    await tray.getByRole('button', { name: 'Resistor', exact: true }).click();
    await section.getByRole('textbox', { name: 'Hole' }).fill('c3');
    await section.getByRole('button', { name: 'Place', exact: true }).click();
    await expect(guide).toContainText('Step 2 of 4:');
    await expect(guide).toContainText('LED (d6, d7)');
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
    await expect(board.locator('g.outline')).toHaveCount(0);
    await expect(section.getByRole('region', { name: 'Challenge' })).toContainText(
      'Challenge done!'
    );
  });
});

test.describe('The serial window (electronics lab EL-29)', () => {
  const saveProgram = (python: string) => {
    window.localStorage.setItem(
      'rfa-code-v1',
      JSON.stringify({
        current: 'p1',
        programs: { p1: { id: 'p1', name: 'Light meter', updated: 1, workspace: {}, python } }
      })
    );
  };

  test('with a micro:bit on the board, the window waits for printing', async ({ page }) => {
    await page.goto('/electronics/lab/');
    await page.getByText('Place by hole name').click();
    await page
      .getByRole('toolbar', { name: 'Parts' })
      .getByRole('button', { name: 'micro:bit', exact: true })
      .click();
    await page.getByRole('textbox', { name: 'Hole' }).fill('a1');
    await page.getByRole('button', { name: 'Place', exact: true }).click();
    const serial = page.getByRole('region', { name: 'Serial window' });
    await expect(serial).toContainText('Nothing printed yet.');
    await expect(serial.getByRole('button', { name: 'Save as CSV' })).toBeDisabled();
    await expect(serial.getByRole('button', { name: 'Clear' })).toBeDisabled();
  });

  test('what the program prints shows as text and a graph, and saves as CSV', async ({ page }) => {
    test.setTimeout(60_000);
    await page.addInitScript(
      saveProgram,
      'from microbit import *\nn = 0\nwhile True:\n    n += 1\n    print("light:", n * 10)\n    sleep(100)\n'
    );
    await page.goto('/electronics/lab/');
    await page.getByText('Place by hole name').click();
    await page
      .getByRole('toolbar', { name: 'Parts' })
      .getByRole('button', { name: 'micro:bit', exact: true })
      .click();
    await page.getByRole('textbox', { name: 'Hole' }).fill('a1');
    await page.getByRole('button', { name: 'Place', exact: true }).click();
    const panel = page.getByRole('region', { name: 'micro:bit program' });
    await panel.getByRole('button', { name: 'Run' }).click();
    const serial = page.getByRole('region', { name: 'Serial window' });
    await expect(serial.getByRole('log')).toContainText('light: 30', { timeout: 30_000 });
    await expect(serial.getByRole('img', { name: /^Graph of the numbers printed/ })).toBeVisible();
    await serial.getByRole('button', { name: 'Pause' }).click();
    const download = page.waitForEvent('download');
    await serial.getByRole('button', { name: 'Save as CSV' }).click();
    const file = await download;
    expect(file.suggestedFilename()).toBe('serial-log.csv');
    const csv = await file.createReadStream().then(async (stream) => {
      let text = '';
      for await (const chunk of stream) text += String(chunk);
      return text;
    });
    expect(csv.split('\n')[0]).toBe('seconds,line,1');
    expect(csv).toContain(',light: 10,10');
    await serial.getByRole('button', { name: 'Clear' }).click();
    await expect(serial).toContainText('Nothing printed yet.');
  });
});

test.describe('Sensors to play with while running (electronics lab EL-28)', () => {
  test('the light slider changes what the running program reads', async ({ page }) => {
    test.setTimeout(60_000);
    await page.addInitScript((python: string) => {
      window.localStorage.setItem(
        'rfa-code-v1',
        JSON.stringify({
          current: 'p1',
          programs: { p1: { id: 'p1', name: 'Light meter', updated: 1, workspace: {}, python } }
        })
      );
    }, 'from microbit import *\nwhile True:\n    print(display.read_light_level())\n    sleep(100)\n');
    await page.goto('/electronics/lab/');
    await page.getByText('Place by hole name').click();
    await page
      .getByRole('toolbar', { name: 'Parts' })
      .getByRole('button', { name: 'micro:bit', exact: true })
      .click();
    await page.getByRole('textbox', { name: 'Hole' }).fill('a1');
    await page.getByRole('button', { name: 'Place', exact: true }).click();
    const panel = page.getByRole('region', { name: 'micro:bit program' });
    await panel.getByRole('button', { name: 'Run' }).click();
    await expect(panel.getByText('Play with the micro:bit')).toBeVisible({ timeout: 30_000 });
    await expect(panel.getByRole('button', { name: 'shake' })).toBeVisible();
    await expect(panel.getByRole('checkbox', { name: /Tilt the phone/ })).toBeVisible();
    await panel.getByRole('slider', { name: /^Light level/ }).fill('200');
    const serial = page.getByRole('region', { name: 'Serial window' });
    await expect(serial.getByRole('log')).toContainText('200', { timeout: 15_000 });
    await panel.getByRole('button', { name: 'Stop' }).click();
    await expect(panel.getByText('Play with the micro:bit')).toBeHidden();
  });
});

test.describe('Electronics lab: the distance sensor (EL-28)', () => {
  test('drag the hand nearer and OUT goes up; letting go is one Undo', async ({ page }) => {
    await page.goto('/electronics/lab/');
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
    await place('Battery pack', 'a1');
    await place('Distance sensor (3 V)', 'b10');
    const sensor = page.getByRole('list').getByRole('button', { name: /^Distance sensor/ });
    await expect(sensor).toContainText('Needs 3 V between VCC and GND');
    await wire('+t3', 'e10');
    await wire('e11', '-t4');
    await expect(sensor).toContainText('Hand 80 cm away, OUT 0.3 V');

    // Drag the hand to the right, up to the sensor's eyes.
    const hand = page.getByTestId('lab-hand');
    await hand.scrollIntoViewIfNeeded();
    const box = await hand.boundingBox();
    if (!box) throw new Error('no hand on the board');
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 40, y, { steps: 4 });
    await page.mouse.move(x + 300, y, { steps: 4 });
    await page.mouse.up();
    await expect(sensor).toContainText('Hand 2 cm away, OUT 2.7 V');

    await page.getByRole('button', { name: 'Undo' }).first().click();
    await expect(sensor).toContainText('Hand 80 cm away');
  });
});
