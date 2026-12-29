// Competitions CPT-2b (CP-5a): a run entered from the editor, rerun headless with the same
// simulator firmware on the server's virtual clock, makes the same robot calls at the same times.
// The learner's button press is recorded with the run and played back.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { runProgram } from './fixtures';
import { compareCalls } from '../../packages/rerun/src/compare';
import { checkInputs } from '../../packages/rerun/src/inputs';
import { type Firmware, MAX_RUN_MS, rerunProgram } from '../../packages/rerun/src/rerun';
import { SIMULATOR_RFA_ROBOT_PY } from '../../packages/robots/src/index';
import { buildWorld, type CallRecord } from '../../packages/sim/src/index';

// Board care first (board-care BC-3): these lessons open only after Board care.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('rfa-board-care-done', '1');
    // The on-screen micro:bit's first-time tour would cover the editor (as in fixtures.ts).
    localStorage.setItem('rfa-guide-tour:sim', '1');
  });
});

const simulator = (page: Page) => page.frameLocator('iframe[title="On-screen micro:bit"]');
const root = process.cwd();

async function firmware(): Promise<Firmware> {
  const sim = JSON.parse(readFileSync(join(root, 'apps/web/simulator.json'), 'utf8')) as {
    upstream: string;
    build: string;
  };
  const dir = join(root, 'apps/web/public/simulator', `${sim.upstream}-${sim.build}`, 'build');
  const mod = (await import(pathToFileURL(join(dir, 'firmware.mjs')).href)) as {
    default: Firmware['createModule'];
  };
  return {
    createModule: mod.default,
    wasm: await WebAssembly.compile(readFileSync(join(dir, 'firmware.wasm')))
  };
}

test('an entered run reruns headless to the same robot calls', async ({ page }) => {
  test.setTimeout(90_000);
  await page.addInitScript(() => {
    localStorage.setItem(
      'rfa-session',
      JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 4102444800, userId: 'u1' })
    );
  });
  const now = Date.now();
  await page.route('**/db/**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(
        route.request().url().endsWith('/rpc/competitions_to_enter')
          ? [
              {
                id: '33333333-3333-4333-8333-333333333333',
                name: 'Tunnel Cup',
                format: 'sim_challenge',
                world_id: 'dark-tunnel',
                opens_at: new Date(now - 86_400_000).toISOString(),
                closes_at: new Date(now + 86_400_000).toISOString(),
                max_attempts: 3,
                attempts: 0,
                maze_number: 7,
                maze_size: 4
              }
            ]
          : []
      )
    })
  );
  let sent: Record<string, unknown> | undefined;
  await page.route('**/compete/enter', async (route) => {
    sent = route.request().postDataJSON() as Record<string, unknown>;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        entry: 'e1',
        attempts: 1,
        best: true,
        report: { status: 'done', timeMs: 4200, score: 100 }
      })
    });
  });

  await page.goto('/lessons/p2-robot-01/');
  await page.getByRole('link', { name: 'Open the starter program in the code editor' }).click();
  await expect(page.getByLabel('World', { exact: true })).toHaveValue('dark-tunnel');
  await runProgram(page);
  const a = simulator(page).locator('#ButtonA');
  await expect(a).toBeAttached({ timeout: 15_000 });
  await page.waitForTimeout(1500);
  await a.dispatchEvent('mousedown');
  await page.waitForTimeout(150);
  await a.dispatchEvent('mouseup');
  await expect(page.locator('.robot-world .result')).toHaveText(/Challenge done!/, {
    timeout: 20_000
  });
  const panel = page.getByRole('region', { name: 'Enter a competition' });
  await panel.getByRole('button', { name: 'Enter this run' }).click();
  await expect(panel.getByText(/Tunnel Cup:\s*Entered\./)).toBeVisible({ timeout: 10_000 });

  const entry = sent ?? {};
  expect(typeof entry['seed']).toBe('number');
  const inputs = checkInputs(entry['inputs'], MAX_RUN_MS);
  expect(inputs?.map(([, id, v]) => [id, v])).toEqual([
    ['buttonA', 1],
    ['buttonA', 0]
  ]);
  const spec = JSON.parse(
    readFileSync(join(root, 'content/worlds/dark-tunnel.json'), 'utf8')
  ) as unknown;
  const program = String(entry['program']);
  const result = await rerunProgram(await firmware(), {
    world: buildWorld(spec, { seed: 7, mazeSize: 4 }),
    files: { 'main.py': program, 'rfa_robot.py': SIMULATOR_RFA_ROBOT_PY },
    seed: entry['seed'] as number,
    inputs: inputs ?? [],
    oneMotor: !/rfa_robot\.motor\(\s*["']right["']/.test(program)
  });
  expect(result.outcome).toBe('ran');
  if (result.outcome !== 'ran') return;
  const recorded = entry['calls'] as CallRecord[];
  const check = compareCalls(recorded, result.calls);
  expect(check, JSON.stringify({ recorded, rerun: result.calls })).toMatchObject({
    result: 'match'
  });
});
