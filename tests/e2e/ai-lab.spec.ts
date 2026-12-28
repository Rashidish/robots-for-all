import { expect, test, type Page, openMore } from './fixtures';

// AI Lab on a 360 px phone (docs/specs/ai-lab.md AI-1, AI-8, AI-15): the tab links the drawing
// trainer; a learner teaches it circles and zig-zags, trains it on the phone and draws a new
// shape to test it. Nothing is sent anywhere while training (AI-6, acceptance 9).

async function draw(page: Page, points: [number, number][]) {
  const pad = page.getByTestId('ai-draw-pad');
  await pad.scrollIntoViewIfNeeded();
  const box = await pad.boundingBox();
  if (!box) throw new Error('no drawing pad');
  const at = ([x, y]: [number, number]) =>
    [box.x + (x / 300) * box.width, box.y + (y / 300) * box.height] as const;
  const [x0, y0] = at(points[0] ?? [0, 0]);
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  for (const p of points.slice(1)) {
    const [x, y] = at(p);
    await page.mouse.move(x, y, { steps: 2 });
  }
  await page.mouse.up();
}

const circle = (r: number, k: number): [number, number][] =>
  Array.from({ length: 24 }, (_, i) => {
    const a = (i / 23) * Math.PI * 2 + k * 0.2;
    return [150 + r * Math.cos(a), 150 + r * Math.sin(a)];
  });
const zigzag = (w: number, k: number): [number, number][] =>
  Array.from({ length: 5 }, (_, i) => [40 + k * 4 + (i / 4) * w, 120 + (i % 2 ? w / 3 : 0)]);

test('a learner teaches the AI two shapes and tests it', async ({ page }) => {
  const sent: string[] = [];
  await page.goto('/ai/');
  await page.getByRole('link', { name: 'Teach it shapes' }).click();
  await expect(page.getByRole('heading', { name: 'Teach it shapes', level: 1 })).toBeVisible();
  page.on('request', (r) => {
    // The anonymous model count (AI-26) is the only thing allowed out; ai-words checks it.
    if (r.method() !== 'GET' && !r.url().endsWith('/rpc/count_ai_models')) sent.push(r.url());
  });

  const trainer = page.getByTestId('ai-trainer');
  await expect(trainer.getByLabel('Name').first()).toHaveValue('circle');
  await trainer.getByRole('button', { name: 'Next' }).click();

  for (let k = 0; k < 5; k++) {
    await trainer.getByRole('radio', { name: /circle/ }).check();
    await draw(page, circle(60 + k * 10, k));
    await trainer.getByRole('button', { name: 'Add to circle' }).click();
    await trainer.getByRole('radio', { name: /zig-zag/ }).check();
    await draw(page, zigzag(160 + k * 10, k));
    await trainer.getByRole('button', { name: 'Add to zig-zag' }).click();
  }
  await expect(trainer.getByText('5 examples').first()).toBeVisible();
  await trainer.getByRole('button', { name: 'Train', exact: true }).click();

  await expect(trainer.getByRole('heading', { name: '3. Test it' })).toBeVisible();
  await draw(page, circle(90, 2));
  await expect(page.getByTestId('ai-guess')).toContainText('circle');
  await trainer.getByRole('button', { name: 'Clear the drawing' }).click();
  await draw(page, zigzag(190, 2));
  await expect(page.getByTestId('ai-guess')).toContainText('zig-zag');

  const card = page.getByTestId('ai-model-card');
  await expect(card).toContainText('Trained on 10 examples');
  await expect(card).toContainText('This AI only knows the examples you gave it.');
  expect(sent).toEqual([]);

  // Kept on this phone: back on the page, the trained AI is still there.
  await page.reload();
  await expect(trainer.getByRole('heading', { name: '3. Test it' })).toBeVisible();
  await expect(trainer.getByRole('button', { name: 'Clear my examples' })).toBeVisible();
  await trainer.getByRole('button', { name: 'Clear my examples' }).click();
  await expect(trainer.getByRole('status')).toContainText('The trained AI is kept');
  await expect(page.getByTestId('ai-model-card')).toBeVisible();

  // A drawing AI needs the phone: its guesses can go to a micro:bit by USB (AI-14).
  await expect(page.getByTestId('ai-guess-link')).toContainText('Use it with a micro:bit');
  // Use it in code (AI-4): the editor opens a new program with the model and its own blocks.
  await trainer.getByRole('button', { name: 'Use it in code' }).click();
  await expect(page).toHaveURL(/\/code\/$/);
  await expect(page.locator('.drawer-bar .chip .rfaLabel', { hasText: /^AI$/ })).toBeVisible();
  await expect(
    page.locator('.blocklyWorkspace .blocklyText', { hasText: 'when the AI sees' })
  ).toHaveCount(2);
  await expect(
    page.locator('.blocklyWorkspace .blocklyText', { hasText: 'zig-zag' })
  ).toBeVisible();
  // A drawing AI needs the phone to see; the editor says so.
  await expect((await openMore(page)).getByTestId('ai-phone-only')).toBeVisible();
  // The model is kept with the program on this phone.
  await page.reload();
  await expect(page.locator('.drawer-bar .chip .rfaLabel', { hasText: /^AI$/ })).toBeVisible();
  expect(sent).toEqual([]);
});
